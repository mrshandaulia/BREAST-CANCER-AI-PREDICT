"""Local Flask inference API for the *verified* EfficientNetB0+CBAM+HQNN checkpoint.

Only run locally during development. This is a research classifier,
not a clinical diagnostic service. Do not expose this server publicly
without authentication, upload security, and proper patient-data controls.
"""
import io
import os
import logging
import base64
import hashlib
import json
import math
import threading
import time
from collections import OrderedDict
from gemini_routes import gemini_bp
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, quote
from urllib.request import Request, urlopen

import cv2
import numpy as np
import torch
from dotenv import load_dotenv
from flask import Flask, jsonify, request
from PIL import Image, UnidentifiedImageError
from torchvision import transforms as T

from histo_gate import HistoGate
from model_factory import HybridModel

BASE = Path(__file__).resolve().parent
load_dotenv(BASE / '.env')
MODEL_PATH = BASE / 'models' / 'hybrid_qnn_efficientnetb0_cbam_highacc.pt'
DEVICE = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
IMAGE_LIMIT_BYTES = 10 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 18_000_000

app = Flask(__name__)
app.register_blueprint(gemini_bp)
app.config['MAX_CONTENT_LENGTH'] = IMAGE_LIMIT_BYTES
_ALLOWED_ORIGINS = {
    origin.strip().rstrip('/')
    for origin in os.getenv(
        'FRONTEND_ORIGINS',
        'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174'
    ).split(',')
    if origin.strip()
}
_cached_model = None
_cached_classes = None
_cached_size = None
_cached_metadata = None
GEMINI_MODEL = os.getenv('GEMINI_MODEL', 'gemini-3.8-flash')
# Dicoba berurutan bila model utama kena kuota (429), sibuk (503), atau timeout.
GEMINI_FALLBACK_MODELS = os.getenv(
    'GEMINI_FALLBACK_MODELS',
    'gemini-3.1-flash-lite,gemini-flash-lite-latest,gemini-3.5-flash,gemini-flash-latest',
)
_GEMINI_CLASSES = {
    'adenosis', 'ductal_carcinoma', 'fibroadenoma', 'lobular_carcinoma',
    'mucinous_carcinoma', 'papillary_carcinoma', 'phyllodes_tumor',
    'tubular_adenoma',
}


@app.after_request
def local_cors(response):
    origin = request.headers.get('Origin')
    if origin in _ALLOWED_ORIGINS:
        response.headers['Access-Control-Allow-Origin'] = origin
        response.headers['Vary'] = 'Origin'
        response.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
        response.headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization'
    return response


def load_checkpoint_safely(path):
    """Keep weights_only=True. Explicitly allow only NumPy scalar metadata types.

    The verified file stores a NumPy scalar for validation accuracy. Disabling
    safe loading with weights_only=False is unnecessary and unsafe.
    """
    numpy_core = np._core if hasattr(np, '_core') else np.core
    trusted_numpy_types = [
        numpy_core.multiarray.scalar, np.dtype,
        *[type(np.dtype(dtype)) for dtype in ('float64','float32','int64','int32','uint64')]
    ]
    with torch.serialization.safe_globals(trusted_numpy_types):
        return torch.load(path, map_location='cpu', weights_only=True)


def get_model():
    global _cached_model, _cached_classes, _cached_size, _cached_metadata
    if _cached_model is not None:
        return _cached_model, _cached_classes, _cached_size, _cached_metadata
    if not MODEL_PATH.is_file():
        raise FileNotFoundError(f'Tidak ditemukan: {MODEL_PATH.name}. Letakkan di backend/models/')
    ck = load_checkpoint_safely(MODEL_PATH)
    expected = {
        'backbone': 'EfficientNetB0', 'img_size': 256,
        'use_cbam': True, 'use_quantum': True,
        'n_qubits': 8, 'n_layers': 4, 'q_out': 16,
        'apply_clahe': False,
    }
    for key, want in expected.items():
        if ck.get(key) != want:
            raise ValueError(f'Metadata {key} tidak cocok: {ck.get(key)!r}, diharapkan {want!r}')
    names = ck.get('class_names')
    if not isinstance(names, (list, tuple)) or len(names) != 8:
        raise ValueError('Checkpoint harus memiliki class_names berisi 8 kelas')
    if ck.get('label_map') != {name: i for i, name in enumerate(names)}:
        raise ValueError('Label map tidak sesuai dengan class_names')
    if 'model_state_dict' not in ck:
        raise ValueError('Checkpoint kehilangan model_state_dict')
    model = HybridModel('efficientnetb0', len(names), 8, 4,
                        reupload=True, measure_zz=True)
    model.load_state_dict(ck['model_state_dict'], strict=True)
    model = model.to(DEVICE).eval()
    _cached_model, _cached_classes, _cached_size = model, list(names), 256
    _cached_metadata = {
        'backbone': 'EfficientNetB0',
        'n_qubits': 8,
        'n_layers': 4,
        'img_size': 256,
        'reported_test_accuracy': float(ck['test_accuracy']),
        'reported_macro_f1': float(ck['macro_f1']),
        'split_by_patient': bool(ck['split_by_patient']),
    }
    return _cached_model, _cached_classes, _cached_size, _cached_metadata


def preprocess_image(image, size):
    # Notebook validation/test: Resize(256,256) -> ToTensor -> ImageNet Normalize.
    transform = T.Compose([
        T.Resize((size, size)),
        T.ToTensor(),
        T.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    return transform(image.convert('RGB')).unsqueeze(0).to(DEVICE)


class NotHistopathologyError(ValueError):
    """Citra tidak menyerupai preparat histopatologi berpewarnaan H&E."""


def color_histopathology_check(image):
    """Periksa apakah warna dan tekstur citra menyerupai preparat H&E.

    Model hanya mengenal 8 kelas sehingga selalu memaksa citra apa pun ke salah
    satu kelas. Pemeriksaan heuristik ini mengandalkan sifat warna pewarnaan H&E:
    jaringan tampak pink (eosin) hingga ungu (hematoksilin), kanal hijau paling
    rendah, latar putih terang, serta hampir tidak ada area hitam pekat, hijau,
    kuning, atau biru langit. Ditambah cek tekstur agar citra polos dan noise
    acak tidak lolos. Mengembalikan (warna lolos, tekstur lolos, statistik).
    """
    small = image.convert('RGB').copy()
    small.thumbnail((256, 256))
    rgb = np.asarray(small, dtype=np.float32) / 255.0
    gray = rgb.mean(axis=2)
    centered = gray - gray.mean()
    # Korelasi piksel bertetangga: jaringan punya struktur, noise acak tidak.
    neighbor_corr = (
        (centered[:, 1:] * centered[:, :-1]).mean()
        + (centered[1:, :] * centered[:-1, :]).mean()
    ) / 2 / max(float(centered.var()), 1e-8)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    value = rgb.max(axis=2)
    chroma = value - rgb.min(axis=2)
    saturation = np.where(value > 0, chroma / np.maximum(value, 1e-6), 0)

    hue = np.zeros_like(value)
    nonzero = chroma > 1e-6
    safe_chroma = np.maximum(chroma, 1e-6)
    r_max = nonzero & (value == r)
    g_max = nonzero & (value == g) & ~r_max
    b_max = nonzero & ~r_max & ~g_max
    hue[r_max] = (((g - b) / safe_chroma) % 6)[r_max]
    hue[g_max] = (((b - r) / safe_chroma) + 2)[g_max]
    hue[b_max] = (((r - g) / safe_chroma) + 4)[b_max]
    hue *= 60.0

    total = value.size
    dark = value < 0.18
    background = (value > 0.82) & (saturation < 0.12)
    tissue = ~dark & ~background
    # Ambang saturasi rendah agar preparat H&E yang pucat tetap terhitung berwarna.
    colored = tissue & (saturation >= 0.04)
    # Rentang hue H&E: biru-ungu (hematoksilin) sampai merah muda (eosin).
    stain_hue = (hue >= 215) | (hue <= 25)
    off_stain = (saturation >= 0.15) & (hue > 40) & (hue < 200)
    # Inti sel (hematoksilin) selalu tampak ungu-biru pada preparat H&E.
    hematoxylin = colored & (hue >= 220) & (hue <= 320)
    # Merah jenuh murni (mis. latar foto) dan warna kulit tidak muncul pada BreakHis.
    pure_red = (saturation > 0.7) & ((hue <= 12) | (hue >= 352)) & (value > 0.45)
    skin = (hue > 12) & (hue <= 40) & (saturation >= 0.15) & (value > 0.45)

    dark_frac = dark.sum() / total
    tissue_frac = tissue.sum() / total
    colored_frac = colored.sum() / max(tissue.sum(), 1)
    stain_frac = (colored & stain_hue).sum() / max(colored.sum(), 1)
    off_stain_frac = off_stain.sum() / total
    hematoxylin_frac = hematoxylin.sum() / max(colored.sum(), 1)
    pure_red_frac = pure_red.sum() / total
    skin_frac = skin.sum() / total

    stats = {
        'dark': round(float(dark_frac), 3),
        'tissue': round(float(tissue_frac), 3),
        'colored': round(float(colored_frac), 3),
        'stain': round(float(stain_frac), 3),
        'off_stain': round(float(off_stain_frac), 3),
        'hematoxylin': round(float(hematoxylin_frac), 3),
        'pure_red': round(float(pure_red_frac), 3),
        'skin': round(float(skin_frac), 3),
        'gray_std': round(float(gray.std()), 3),
        'neighbor_corr': round(float(neighbor_corr), 3),
    }
    app.logger.info('Validasi warna citra histopatologi: %s', stats)

    # Ambang dikalibrasi pada 7.909 citra BreakHis (hanya ~0,6% ditolak),
    # namun tetap menolak foto gelap, hijau, kuning, atau biru langit.
    # Proporsi hue H&E sengaja tidak termasuk di sini: preparat berlatar kehijauan
    # (mis. SOB_M_MC-14-10147-400-006) hanya 30% dan tetap histopatologi asli.
    color_failed = (
        dark_frac > 0.10
        or tissue_frac < 0.05
        or colored_frac < 0.30
        or off_stain_frac > 0.12
        # Tiga aturan tambahan ini menolak 0,25% citra BreakHis, tetapi menangkap
        # foto potret berlatar merah yang lolos dari aturan di atas.
        or hematoxylin_frac < 0.015
        or pure_red_frac > 0.02
        or skin_frac > 0.2
    )
    # BreakHis: std abu-abu minimum 0,033 dan korelasi tetangga minimum 0,28.
    texture_failed = gray.std() < 0.025 or neighbor_corr < 0.2
    return not color_failed, not texture_failed, stats


_NOT_HISTO_MESSAGE = (
    'Citra yang diunggah tidak terdeteksi sebagai citra histopatologi '
    'payudara (pewarnaan H&E). Unggah citra mikroskopis jaringan, '
    'bukan foto objek lain seperti kendaraan, orang, atau pemandangan.'
)
HISTO_GATE_GEMINI = os.getenv('HISTO_GATE_GEMINI', 'true').lower() != 'false'


def gemini_classify_histopathology(image):
    """Tanyakan ke Gemini (vision) apakah citra adalah preparat histopatologi H&E.

    Mengembalikan (bool, alasan). Melempar GeminiAPIError bila Gemini tidak
    tersedia atau jawabannya tidak dapat dibaca.
    """
    preview = image.convert('RGB').copy()
    preview.thumbnail((768, 768))
    buffer = io.BytesIO()
    preview.save(buffer, format='JPEG', quality=90)
    encoded = base64.b64encode(buffer.getvalue()).decode('ascii')
    prompt = (
        'Apakah gambar ini citra mikroskopis histopatologi jaringan (preparat '
        'berpewarnaan H&E atau sejenisnya, termasuk yang pucat, buram, atau '
        'perbesaran rendah/tinggi)? Foto objek sehari-hari, orang, kendaraan, '
        'pemandangan, ilustrasi, tangkapan layar, atau pola abstrak bukan '
        'histopatologi. Jawab HANYA JSON: '
        '{"is_histopathology": true/false, "reason": "<alasan singkat bahasa Indonesia>"}'
    )
    text, _model = generate_gemini_text(
        [{'role': 'user', 'parts': [
            {'inline_data': {'mime_type': 'image/jpeg', 'data': encoded}},
            {'text': prompt},
        ]}],
        'Anda pemeriksa jenis citra untuk sistem CAD histopatologi. Jawab hanya JSON.',
        # Gerbang unggah harus cepat; bila Gemini lambat, langsung pakai heuristik.
        timeout=10,
        max_attempts=1,
        deadline=15,
    )
    start, end = text.find('{'), text.rfind('}')
    try:
        verdict = json.loads(text[start:end + 1])
        is_histo = verdict['is_histopathology']
    except (ValueError, KeyError, TypeError):
        raise GeminiAPIError('Jawaban verifikasi citra Gemini tidak dapat dibaca.') from None
    if not isinstance(is_histo, bool):
        raise GeminiAPIError('Jawaban verifikasi citra Gemini tidak valid.')
    return is_histo, str(verdict.get('reason', ''))[:300]


_histo_gate = None
_histo_gate_lock = threading.Lock()
_histo_gate_failed = False
_verify_cache = OrderedDict()  # sha256 citra -> (lolos, pesan, sumber)
_VERIFY_CACHE_SIZE = 64


def get_histo_gate():
    """Muat detektor fitur CNN sekali saja; None bila bobot/statistik tidak tersedia."""
    global _histo_gate, _histo_gate_failed
    if _histo_gate is not None or _histo_gate_failed:
        return _histo_gate
    with _histo_gate_lock:
        if _histo_gate is None and not _histo_gate_failed:
            try:
                _histo_gate = HistoGate()
            except (OSError, KeyError, RuntimeError, ValueError) as error:
                _histo_gate_failed = True
                app.logger.warning('Detektor histopatologi lokal tidak aktif (%s)', error)
    return _histo_gate


def _ask_gemini_histopathology(image):
    """(lolos, pesan) dari Gemini, atau None bila Gemini tidak aktif/gagal."""
    if not (HISTO_GATE_GEMINI and os.getenv('GEMINI_API_KEY', '').strip()):
        return None
    try:
        is_histo, reason = gemini_classify_histopathology(image)
    except GeminiAPIError as error:
        app.logger.warning('Verifikasi Gemini gagal (%s); memakai detektor lokal', error)
        return None
    app.logger.info('Verifikasi Gemini: histopatologi=%s (%s)', is_histo, reason)
    detail = f' Analisis AI: {reason}' if reason else ''
    return is_histo, '' if is_histo else _NOT_HISTO_MESSAGE + detail


def _decide_histopathology(image):
    """Kembalikan (lolos, pesan, sumber).

    1. Detektor fitur CNN + cek tekstur (puluhan milidetik) memutuskan kasus
       yang jelas: foto objek lain langsung ditolak, citra H&E langsung lolos.
    2. Hanya kasus ragu-ragu yang ditanyakan ke Gemini vision (beberapa detik).
    3. Bila Gemini tidak tersedia atau gagal, kasus ragu diputuskan oleh cek warna.
    """
    color_ok, texture_ok, _stats = color_histopathology_check(image)
    gate = get_histo_gate()
    verdict, distance = gate.score(image) if gate is not None else ('uncertain', None)
    app.logger.info('Detektor lokal: %s (jarak %s), warna lolos=%s, tekstur lolos=%s',
                    verdict, distance, color_ok, texture_ok)

    # Citra polos/noise acak: tidak pernah terjadi pada BreakHis (0 dari 7.909).
    if verdict == 'not_histo' or not texture_ok:
        return False, _NOT_HISTO_MESSAGE, 'local'
    if verdict == 'histo':
        return True, '', 'local'

    # Zona ragu (~0,9% citra BreakHis): minta pendapat Gemini bila tersedia.
    gemini = _ask_gemini_histopathology(image)
    if gemini is not None:
        return (*gemini, 'gemini')
    if color_ok:
        return True, '', 'local'
    return False, _NOT_HISTO_MESSAGE, 'local'


def verify_histopathology_image(image, raw=None):
    """Gerbang sebelum inferensi. Hasil di-cache per isi file agar prediksi
    setelah validasi unggah tidak memeriksa ulang citra yang sama."""
    key = hashlib.sha256(raw).hexdigest() if raw is not None else None
    cached = _verify_cache.get(key) if key else None
    if cached is None:
        cached = _decide_histopathology(image)
        if key:
            _verify_cache[key] = cached
            while len(_verify_cache) > _VERIFY_CACHE_SIZE:
                _verify_cache.popitem(last=False)
    ok, message, source = cached
    if not ok:
        raise NotHistopathologyError(message)
    return source


def create_gradcam(model, x, class_index, image):
    activations = {}

    def capture_activations(_module, _inputs, output):
        activations['features'] = output

    hook = model.features[-1].register_forward_hook(capture_activations)
    try:
        with torch.enable_grad():
            logits = model(x)
            feature_map = activations.get('features')
            if feature_map is None:
                raise RuntimeError('Aktivasi blok terakhir EfficientNet untuk Grad-CAM tidak tersedia')
            gradients = torch.autograd.grad(logits[0, class_index], feature_map)[0]
    finally:
        hook.remove()

    weights = gradients.mean(dim=(2, 3), keepdim=True)
    cam = torch.relu((weights * feature_map).sum(dim=1, keepdim=True))
    cam = torch.nn.functional.interpolate(
        cam, size=x.shape[-2:], mode='bilinear', align_corners=False
    )
    flat = cam.flatten(start_dim=1)
    minimum = flat.min(dim=1)[0].view(-1, 1, 1, 1)
    maximum = flat.max(dim=1)[0].view(-1, 1, 1, 1)
    cam = (cam - minimum) / (maximum - minimum + 1e-8)
    heat = cam[0, 0].clamp(0, 1).detach().cpu().numpy()
    heatmap_bgr = cv2.applyColorMap(np.uint8(255 * heat), cv2.COLORMAP_JET)
    heatmap_rgb = cv2.cvtColor(heatmap_bgr, cv2.COLOR_BGR2RGB)
    heatmap = Image.fromarray(heatmap_rgb, mode='RGB')

    mean = x.new_tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
    std = x.new_tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
    original_pixels = (
        (x.detach() * std + mean).clamp(0, 1)[0]
        .permute(1, 2, 0)
        .cpu()
        .numpy()
    )
    heat_pixels = np.asarray(heatmap, dtype=np.float32) / 255
    overlay_pixels = np.clip(0.55 * original_pixels + 0.45 * heat_pixels, 0, 1)
    overlay = Image.fromarray((overlay_pixels * 255).astype(np.uint8), mode='RGB')
    if heatmap.size != image.size:
        heatmap = heatmap.resize(image.size, Image.Resampling.BILINEAR)
        overlay = overlay.resize(image.size, Image.Resampling.BILINEAR)

    def as_data_url(output_image):
        buffer = io.BytesIO()
        output_image.save(buffer, format='PNG')
        encoded = base64.b64encode(buffer.getvalue()).decode('ascii')
        return f'data:image/png;base64,{encoded}'

    return as_data_url(heatmap), as_data_url(overlay)


class GeminiAPIError(Exception):
    def __init__(self, message, status_code=502):
        super().__init__(message)
        self.status_code = status_code


class _TryNextModel(Exception):
    """Model ini sedang tidak dapat dipakai (kuota/sibuk/tidak ada); coba model berikutnya."""


_gemini_cooldown = {}  # model -> waktu (time.monotonic) hingga model boleh dicoba lagi


def _gemini_models():
    models = [GEMINI_MODEL] + [
        name.strip() for name in GEMINI_FALLBACK_MODELS.split(',') if name.strip()
    ]
    return list(dict.fromkeys(models))


def _gemini_models_to_try():
    """Model yang baru saja gagal ditaruh di akhir agar tidak memperlambat setiap permintaan."""
    now = time.monotonic()
    models = _gemini_models()
    ready = [m for m in models if _gemini_cooldown.get(m, 0) <= now]
    cooling = sorted(
        (m for m in models if m not in ready), key=lambda m: _gemini_cooldown[m],
    )
    return ready + cooling


def _gemini_request_once(model, api_key, request_data, timeout, max_attempts):
    endpoint = (
        f'https://generativelanguage.googleapis.com/v1beta/models/'
        f'{quote(model, safe="-.")}:generateContent?'
        f'{urlencode({"key": api_key})}'
    )
    gemini_request = Request(
        endpoint,
        data=request_data,
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    for attempt in range(max_attempts):
        try:
            with urlopen(gemini_request, timeout=timeout) as response:
                return json.loads(response.read())
        except HTTPError as error:
            if error.code in (500, 502, 503) and attempt < max_attempts - 1:
                app.logger.warning(
                    'Gemini %s sementara gagal (HTTP %s); mencoba ulang (%s/%s)',
                    model, error.code, attempt + 1, max_attempts - 1,
                )
                time.sleep(2 ** attempt)
                continue
            app.logger.warning('Gemini %s mengembalikan HTTP %s', model, error.code)
            # 400: model tertentu bisa menolak opsi seperti thinkingConfig.
            if error.code in (400, 429, 500, 502, 503, 404):
                raise _TryNextModel(error.code) from None
            if error.code in (401, 403):
                raise GeminiAPIError(
                    'Gemini menolak API key atau akses ke model. Periksa API key '
                    'dan izin Gemini API di Google AI Studio.',
                    502,
                ) from None
            raise GeminiAPIError(
                f'Gemini API menolak permintaan (HTTP {error.code}).',
            ) from None
        except (URLError, TimeoutError, OSError) as error:
            # Timeout biasanya berarti model kelebihan beban; langsung pindah model.
            app.logger.warning(
                'Gemini %s tidak dapat dijangkau/timeout (%s)', model, type(error).__name__,
            )
            raise _TryNextModel(type(error).__name__) from None
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise GeminiAPIError(
                'Gemini API mengembalikan respons yang tidak valid.',
            ) from None
    raise _TryNextModel('no-response')


def generate_gemini_text(contents, system_instruction, max_output_tokens=1600,
                         timeout=40, max_attempts=2, deadline=90):
    """Panggil Gemini dengan rantai model cadangan. Mengembalikan (teks, model).

    `deadline` membatasi total waktu (detik) untuk semua model agar pengguna
    tidak menunggu terlalu lama ketika server Gemini sedang padat.
    """
    started = time.monotonic()
    api_key = os.getenv('GEMINI_API_KEY', '').strip()
    if not api_key:
        raise GeminiAPIError(
            'Gemini belum dikonfigurasi. Atur environment variable GEMINI_API_KEY pada backend.',
            503,
        )

    payload = {
        'systemInstruction': {'parts': [{'text': system_instruction}]},
        'contents': contents,
        'generationConfig': {
            'temperature': 0.2,
            'maxOutputTokens': max_output_tokens,
            # Penalaran rendah: jawaban jauh lebih cepat dan token tidak habis untuk "berpikir".
            'thinkingConfig': {'thinkingLevel': 'low'},
        },
    }
    request_data = json.dumps(payload).encode('utf-8')

    failures = []
    for model in _gemini_models_to_try():
        remaining = deadline - (time.monotonic() - started)
        if remaining < 3:
            failures.append('batas waktu habis')
            break
        try:
            result = _gemini_request_once(
                model, api_key, request_data, min(timeout, remaining), max_attempts,
            )
        except _TryNextModel as reason:
            failures.append(f'{model}: {reason}')
            # Kuota habis (429) bertahan lama; sibuk/timeout biasanya cepat pulih.
            pause = 600 if str(reason) == '429' else 120
            _gemini_cooldown[model] = time.monotonic() + pause
            continue
        _gemini_cooldown.pop(model, None)
        try:
            candidate = result['candidates'][0]
            if candidate.get('finishReason') == 'MAX_TOKENS':
                raise GeminiAPIError(
                    'Jawaban Gemini terpotong karena batas panjang. Silakan coba lagi.',
                )
            parts = candidate['content']['parts']
            text = ''.join(
                part['text'] for part in parts
                if isinstance(part, dict) and isinstance(part.get('text'), str)
            ).strip()
        except (KeyError, IndexError, TypeError, AttributeError):
            raise GeminiAPIError('Gemini API tidak menghasilkan teks jawaban.') from None
        if not text:
            raise GeminiAPIError('Gemini API mengembalikan jawaban kosong.')
        if failures:
            app.logger.info('Gemini memakai model cadangan %s (gagal: %s)', model, failures)
        return text, model

    app.logger.warning('Semua model Gemini gagal: %s', failures)
    raise GeminiAPIError(
        'Semua model Gemini sedang sibuk, kuotanya habis, atau tidak dapat dijangkau '
        f'({"; ".join(failures)}). Tunggu sebentar, periksa kuota di Google AI Studio, '
        'lalu coba lagi.',
        503,
    )


def _validated_context(body):
    context = body.get('context', {})
    if context is None:
        return {}
    if not isinstance(context, dict):
        raise ValueError('Konteks chat harus berupa objek.')
    fields = ('category', 'subtype', 'stainMethod')
    clean = {}
    for field in fields:
        value = context.get(field)
        if value is not None:
            if not isinstance(value, str):
                raise ValueError(f'Konteks {field} harus berupa teks.')
            clean[field] = value[:160]
    confidence = context.get('confidence')
    if confidence is not None:
        if (
            isinstance(confidence, bool)
            or not isinstance(confidence, (int, float))
            or not math.isfinite(confidence)
            or not 0 <= confidence <= 100
        ):
            raise ValueError('Skor konteks tidak valid.')
        clean['confidence'] = round(float(confidence), 2)
    probabilities = context.get('probabilities', [])
    if not isinstance(probabilities, list) or len(probabilities) > 8:
        raise ValueError('Distribusi skor konteks tidak valid.')
    clean_probabilities = []
    for item in probabilities:
        if (
            not isinstance(item, dict)
            or not isinstance(item.get('class_name'), str)
            or item['class_name'] not in _GEMINI_CLASSES
        ):
            raise ValueError('Nama kelas pada konteks tidak valid.')
        percent = item.get('percent')
        if isinstance(percent, bool) or not isinstance(percent, (int, float)) or not math.isfinite(percent) or not 0 <= percent <= 100:
            raise ValueError('Skor kelas pada konteks tidak valid.')
        clean_probabilities.append({
            'class_name': item['class_name'],
            'percent': round(float(percent), 2),
        })
    if clean_probabilities:
        clean['probabilities'] = clean_probabilities
    return clean


@app.get('/api/health')
def health():
    return jsonify(status='ok', device=str(DEVICE),
                   checkpoint_found=MODEL_PATH.is_file())


@app.get('/api/gemini/status')
def gemini_status():
    return jsonify(
        configured=bool(os.getenv('GEMINI_API_KEY', '').strip()),
        model=GEMINI_MODEL,
        fallback_models=_gemini_models()[1:],
    )


@app.get('/api/model')
def model_info():
    try:
        _, classes, _, metadata = get_model()
        return jsonify(model='efficientnetb0_hqnn', class_names=classes, **metadata)
    except (FileNotFoundError, ValueError, RuntimeError) as e:
        app.logger.exception('Model gagal dimuat')
        return jsonify(error=str(e)), 500


@app.post('/api/validate-image')
def validate_image():
    """Periksa jenis citra segera setelah diunggah, tanpa menjalankan model."""
    upload = request.files.get('image')
    if upload is None or not upload.filename:
        return jsonify(error='Please select an image first (field: image).'), 400
    if upload.mimetype not in ('image/png', 'image/jpeg'):
        return jsonify(error='Only PNG or JPEG images are accepted.'), 400
    try:
        raw = upload.read()
        image = Image.open(io.BytesIO(raw))
        if image.format not in ('PNG', 'JPEG'):
            return jsonify(error='Isi file bukan PNG/JPEG.'), 400
        image.load()
        image_check = verify_histopathology_image(image, raw)
    except NotHistopathologyError as e:
        return jsonify(error=str(e), code='not_histopathology'), 422
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as e:
        return jsonify(error=f'Gambar tidak dapat diproses: {str(e)[:120]}'), 400
    return jsonify(valid=True, image_check=image_check)


@app.post('/api/predict')
def predict():
    upload = request.files.get('image')
    if upload is None or not upload.filename:
        return jsonify(error='Pilih gambar terlebih dahulu (field: image).'), 400
    if upload.mimetype not in ('image/png', 'image/jpeg'):
        return jsonify(error='Hanya menerima gambar PNG atau JPEG.'), 400
    try:
        raw = upload.read()
        image = Image.open(io.BytesIO(raw))
        if image.format not in ('PNG', 'JPEG'):
            return jsonify(error='Isi file bukan PNG/JPEG.'), 400
        image.load()
        try:
            image_check = verify_histopathology_image(image, raw)
        except NotHistopathologyError as e:
            return jsonify(error=str(e), code='not_histopathology'), 422
        model, classes, size, _ = get_model()
        x = preprocess_image(image, size)
        tta = request.form.get('tta', 'true').lower() == 'true'
        with torch.inference_mode():
            views = [x]
            if tta:
                # Sama dengan evaluasi TTA Kaggle: original, hflip, vflip, rot90.
                views += [x.flip(3), x.flip(2), x.rot90(1, (2, 3))]
            probabilities = torch.stack([
                torch.softmax(model(v).float(), dim=1)[0].cpu()
                for v in views
            ]).mean(dim=0)
        idx = int(probabilities.argmax().item())
        heatmap_url, overlay_url = create_gradcam(
            model, x, idx, image.convert('RGB')
        )
        return jsonify({
            'model': 'efficientnetb0_hqnn',
            'predicted_class': classes[idx],
            'confidence': round(float(probabilities[idx]) * 100, 2),
            'gradcam_image': heatmap_url,
            'overlay_image': overlay_url,
            'probabilities': [
                {'class_name': name, 'percent': round(float(val) * 100, 2)}
                for name, val in zip(classes, probabilities.tolist())
            ],
            'tta': tta,
            'image_check': image_check,
            'notice': 'Hanya model riset. Bukan alat diagnosis medis mandiri.',
        })
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as e:
        return jsonify(error=f'Gambar tidak dapat diproses: {str(e)[:120]}'), 400
    except (FileNotFoundError, RuntimeError, KeyError) as e:
        app.logger.exception('Kesalahan inferensi')
        return jsonify(error='Model gagal melakukan prediksi; periksa log backend.'), 500


@app.post('/api/gemini/explain')
def gemini_explain():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify(error='Data prediksi tidak valid.'), 400

    predicted_class = body.get('predicted_class')
    confidence = body.get('confidence')
    probabilities = body.get('probabilities')
    if not isinstance(predicted_class, str) or predicted_class not in _GEMINI_CLASSES:
        return jsonify(error='Kelas prediksi tidak dikenal.'), 400
    if isinstance(confidence, bool) or not isinstance(confidence, (int, float)) or not math.isfinite(confidence) or not 0 <= confidence <= 100:
        return jsonify(error='Skor prediksi tidak valid.'), 400
    try:
        context = _validated_context({'context': {'probabilities': probabilities}})
    except ValueError as error:
        return jsonify(error=str(error)), 400
    if not context.get('probabilities'):
        return jsonify(error='Distribusi skor kelas tidak tersedia.'), 400

    ranked = sorted(context['probabilities'], key=lambda item: item['percent'], reverse=True)
    class_names = [item['class_name'] for item in ranked]
    if len(ranked) != len(_GEMINI_CLASSES) or len(set(class_names)) != len(_GEMINI_CLASSES):
        return jsonify(error='Distribusi harus memuat satu skor untuk setiap kelas.'), 400
    if abs(sum(item['percent'] for item in ranked) - 100) > 0.1:
        return jsonify(error='Jumlah distribusi skor kelas tidak valid.'), 400
    predicted_score = next(
        item['percent'] for item in ranked if item['class_name'] == predicted_class
    )
    if predicted_score != round(float(confidence), 2) or any(
        item['percent'] > predicted_score for item in ranked
    ):
        return jsonify(error='Kelas prediksi tidak sesuai dengan skor tertinggi.'), 400
    class_labels = {
        'adenosis': 'Adenosis (A)',
        'ductal_carcinoma': 'Ductal Carcinoma (DC)',
        'fibroadenoma': 'Fibroadenoma (F)',
        'lobular_carcinoma': 'Lobular Carcinoma (LC)',
        'mucinous_carcinoma': 'Mucinous Carcinoma (MC)',
        'papillary_carcinoma': 'Papillary Carcinoma (PC)',
        'phyllodes_tumor': 'Phyllodes Tumor (PT)',
        'tubular_adenoma': 'Tubular Adenoma (TA)',
    }
    selected, runner_up = ranked[:2]
    margin = round(selected['percent'] - runner_up['percent'], 2)
    model_metadata = _cached_metadata or {}
    metrics = {
        'reported_test_accuracy_percent': (
            round(model_metadata['reported_test_accuracy'] * 100, 2)
            if isinstance(model_metadata.get('reported_test_accuracy'), (int, float))
            and not isinstance(model_metadata.get('reported_test_accuracy'), bool)
            else None
        ),
        'reported_macro_f1_percent': (
            round(model_metadata['reported_macro_f1'] * 100, 2)
            if isinstance(model_metadata.get('reported_macro_f1'), (int, float))
            and not isinstance(model_metadata.get('reported_macro_f1'), bool)
            else None
        ),
        'split_by_patient': model_metadata.get('split_by_patient'),
    }
    summary_data = {
        'selected_class': class_labels[selected['class_name']],
        'selected_model_score_percent': selected['percent'],
        'runner_up_class': class_labels[runner_up['class_name']],
        'runner_up_model_score_percent': runner_up['percent'],
        'score_margin_percentage_points': margin,
        'all_class_model_scores': [
            {
                'class': class_labels[item['class_name']],
                'score_percent': item['percent'],
            }
            for item in ranked
        ],
        'checkpoint_evaluation_metadata': metrics,
    }
    prompt = (
        'Write an English clinical review summary for an anatomical pathologist based '
        'on this structured data. Target 220–320 words, informative but focused. Do not '
        'use a main title because the UI panel is already titled Result Summary. Use '
        'only the following Markdown subheadings: '
        '"Hasil dan dasar pemilihan kelas", '
        '"Interpretasi skor", "Poin telaah dokter", dan "Keterbatasan". '
        'Jangan gunakan tanda bintang untuk penekanan teks, istilah, atau nama kelas; '
        'tulis istilah secara langsung tanpa format miring atau tebal. '
        'Gunakan paragraf pendek dan poin daftar hanya untuk langkah telaah dokter. '
        'Jelaskan bahwa kelas terpilih adalah kelas dengan skor output tertinggi '
        'di antara delapan kelas; bandingkan dengan runner-up dan hitungannya '
        'disediakan sebagai selisih poin persentase. Bila skornya seri, nyatakan seri '
        'dan jelaskan tie-break sesuai urutan kelas checkpoint, jangan sebut unggul. '
        'Uraikan arti skor relatif secara hati-hati, bukan probabilitas klinis atau '
        'tingkat keyakinan diagnosis; selisih skor bukan ambang validasi klinis. '
        'PENTING: data tidak memuat piksel, citra, morfologi, heatmap, atau aktivasi '
        'model. Karena itu jangan mengarang ciri jaringan, jangan menyatakan alasan '
        'morfologis, dan jangan menyebut telah melihat citra/Grad-CAM. Tegaskan bahwa '
        'skor hanya menunjukkan peringkat keluaran, bukan alasan biologis/internal '
        'jaringan. Berikan poin telaah yang dapat dilakukan dokter sendiri: kecukupan '
        'dan representativitas sampel, pencocokan label dengan morfologi pada slide '
        'yang benar-benar ditinjau, serta korelasi klinis/radiologis dan pemeriksaan '
        'tambahan bila diindikasikan. Jika metadata evaluasi tersedia, sebut sebagai '
        'metrik yang DILAPORKAN checkpoint, bukan validasi independen untuk kasus ini; '
        'jelaskan bahwa split_by_patient=false berarti pembagian tidak berbasis pasien, '
        'sehingga generalisasi ke pasien baru belum terbukti dan metrik dapat optimistis. '
        'Jangan menyatakan telah terjadi data leakage karena metadata ini saja tidak '
        'membuktikannya. Bila field evaluasi null, nyatakan metrik evaluasi tidak '
        'tersedia. Jangan menyarankan terapi, jangan '
        'menetapkan diagnosis, dan tutup bahwa keputusan akhir memerlukan verifikasi '
        'dokter spesialis patologi anatomi. Jangan mengubah angka sumber. '
        'Data: ' + json.dumps(summary_data, ensure_ascii=False)
    )
    system_instruction = (
        'Anda menulis ringkasan pendukung telaah histopatologi untuk dokter. Akurat, '
        'bernalar, profesional, dan transparan tentang bukti yang tidak tersedia. '
        'Bedakan skor klasifikasi dari diagnosis. Jangan pernah mengarang temuan '
        'morfologi atau klaim validasi.'
    )
    try:
        explanation, used_model = generate_gemini_text(
            [{'role': 'user', 'parts': [{'text': prompt}]}],
            system_instruction,
            max_output_tokens=3072,
        )
    except GeminiAPIError as error:
        return jsonify(error=str(error)), error.status_code
    return jsonify(text=explanation, model=used_model)


CHAT_HISTORY_ITEM_LIMIT = 4000


@app.post('/api/gemini/chat')
def gemini_chat():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify(error='Isi pesan chat tidak valid.'), 400
    message = body.get('message')
    if not isinstance(message, str) or not message.strip() or len(message) > 2000:
        return jsonify(error='Pesan harus berisi 1–2000 karakter.'), 400

    try:
        context = _validated_context(body)
    except ValueError as error:
        return jsonify(error=str(error)), 400

    history = body.get('history', [])
    if not isinstance(history, list):
        return jsonify(error='Riwayat chat tidak valid.'), 400
    contents = []
    for item in history[-12:]:
        if not isinstance(item, dict) or item.get('role') not in ('user', 'model'):
            continue
        text = item.get('text')
        if not isinstance(text, str) or not text.strip():
            continue
        # Jawaban Gemini sebelumnya bisa panjang; potong agar riwayat tetap terkirim, bukan ditolak.
        text = text.strip()
        if len(text) > CHAT_HISTORY_ITEM_LIMIT:
            text = text[:CHAT_HISTORY_ITEM_LIMIT] + ' …'
        # Gabungkan peran yang berurutan (mis. pertanyaan yang sebelumnya gagal dijawab).
        if contents and contents[-1]['role'] == item['role']:
            contents[-1]['parts'][0]['text'] += '\n\n' + text
        else:
            contents.append({'role': item['role'], 'parts': [{'text': text}]})
    # Percakapan untuk Gemini harus dimulai oleh pengguna.
    while contents and contents[0]['role'] != 'user':
        contents.pop(0)
    if contents and contents[-1]['role'] == 'user':
        contents[-1]['parts'][0]['text'] += '\n\n' + message.strip()
    else:
        contents.append({'role': 'user', 'parts': [{'text': message.strip()}]})
    prompt = (
        'The user may type quickly, use abbreviations, informal English, or omit '
        'punctuation. Infer the most likely meaning from context (for example, '
        '"gradcam" means "Grad-CAM") and answer directly without correcting spelling. '
        'Ask for clarification only when the meaning is genuinely ambiguous. '
        'Pertanyaan umum boleh dijawab dengan pengetahuan umum, misalnya arti warna pada '
        'peta panas Grad-CAM (skala warna jet: merah/kuning = kontribusi tinggi terhadap '
        'prediksi, biru = kontribusi rendah). '
        'Anda adalah asisten edukasi histopatologi payudara untuk membantu dokter '
        'menelaah pertanyaan klinis secara kritis. Jawab pertanyaan terbaru secara '
        'langsung, dalam bahasa Inggris profesional, dengan penalaran yang transparan '
        'dan informasi yang memadai—jangan sekadar memberi satu kalimat generik. '
        'Pilih format yang sesuai: untuk pertanyaan konsep, jelaskan inti konsep, '
        'relevansi pada interpretasi patologi, dan batasan penting; untuk pertanyaan '
        'tentang sampel ini, pisahkan fakta yang tersedia, interpretasi yang mungkin, '
        'dan hal yang perlu dikonfirmasi; untuk pertanyaan tindakan/terapi, berikan '
        'kerangka pertimbangan umum dan data yang perlu ditinjau bersama tim klinis, '
        'bukan instruksi terapi pasien tertentu. Gunakan judul Markdown dan butir '
        'secukupnya agar mudah dipindai. Jawaban sederhana boleh lebih singkat, tetapi '
        'tetap berikan alasan atau konteks yang berguna. '
        'Jangan mengaku melihat citra, slide, atau Grad-CAM: tidak ada citra yang '
        'dikirim ke Anda. Jangan mengarang morfologi, diagnosis, grade, stadium, '
        'biomarker, prognosis, riwayat pasien, referensi, atau pedoman. Jangan '
        'menyamakan skor softmax model dengan probabilitas klinis. Perlakukan label '
        'subtipe/kategori dan skor dalam konteks sebagai metadata aplikasi atau keluaran '
        'model yang belum diverifikasi, bukan temuan patologi; jangan menetapkan status '
        'jinak/ganas hanya dari metadata tersebut. Bila informasi penting tidak tersedia '
        'atau pertanyaan meminta keputusan spesifik pasien, nyatakan keterbatasan dan '
        'sebutkan data yang perlu diverifikasi oleh dokter spesialis patologi '
        'anatomi/tim multidisiplin. Hindari rekomendasi terapi individual dan nyatakan '
        'bahwa keputusan akhir berada pada dokter. Konteks pemeriksaan yang tersedia: '
        + json.dumps(context, ensure_ascii=False)
    )
    try:
        answer, used_model = generate_gemini_text(contents, prompt)
    except GeminiAPIError as error:
        return jsonify(error=str(error)), error.status_code
    return jsonify(text=answer, model=used_model)


@app.errorhandler(413)
def file_too_big(_):
    return jsonify(error='Ukuran maksimal gambar 10 MB.'), 413


if __name__ == '__main__':
    logging.basicConfig(level=logging.INFO)
    # Muat detektor histopatologi di latar agar unggahan pertama tetap cepat.
    threading.Thread(target=get_histo_gate, daemon=True).start()
    app.run(host='127.0.0.1', port=int(os.getenv('FLASK_PORT', '5000')), debug=False)
