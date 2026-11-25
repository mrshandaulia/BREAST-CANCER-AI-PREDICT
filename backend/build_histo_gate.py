"""Kalibrasi gerbang "apakah ini citra histopatologi?" dari dataset BreakHis.

Fitur ResNet18 (bobot ImageNet) diekstrak untuk citra train, lalu disimpan
rata-rata dan matriks presisi (kovarians terbalik) sebagai model satu-kelas.
Citra baru dinilai dengan jarak Mahalanobis ke distribusi tersebut: citra
H&E dekat, foto objek lain (kendaraan, orang, pemandangan) jauh.
Ambang diambil dari persentil jarak citra validation, lalu dilaporkan
tingkat penolakan pada citra test.

Pemakaian:
    python build_histo_gate.py D:/skripsi-hybrid-qnn/breakhis_split [folder_citra_negatif]
"""
import sys
from pathlib import Path

import numpy as np
import torch

from histo_gate import FEATURE_PATH, HistoGate

ACCEPT_PERCENTILE = 99.0   # di bawah ini: pasti histopatologi
REJECT_PERCENTILE = 99.9   # di atas (x margin) ini: pasti bukan; di antaranya: ragu-ragu
REJECT_MARGIN = 1.3
SHRINKAGE = 0.05


def list_images(folder):
    return sorted(
        p for p in Path(folder).rglob('*')
        if p.suffix.lower() in ('.png', '.jpg', '.jpeg', '.tif', '.bmp')
    )


def extract(gate, paths, batch=64):
    from PIL import Image
    feats = []
    for start in range(0, len(paths), batch):
        images = [Image.open(p).convert('RGB') for p in paths[start:start + batch]]
        feats.append(gate.features(images))
        print(f'  {min(start + batch, len(paths))}/{len(paths)}', end='\r')
    print()
    return np.concatenate(feats)


def main():
    root = Path(sys.argv[1])
    negatives = sys.argv[2] if len(sys.argv) > 2 else None
    torch.set_grad_enabled(False)
    gate = HistoGate(load_stats=False)

    train = list_images(root / 'train')
    print(f'Ekstraksi fitur train ({len(train)} citra)')
    x = extract(gate, train)
    mean = x.mean(axis=0)
    cov = np.cov(x - mean, rowvar=False)
    # Shrinkage ke diagonal agar kovarians stabil dan dapat dibalik.
    cov = (1 - SHRINKAGE) * cov + SHRINKAGE * np.diag(np.diag(cov)) + 1e-6 * np.eye(len(mean))
    precision = np.linalg.inv(cov)
    gate.set_stats(mean, precision, 0.0, 0.0)

    val = list_images(root / 'validation')
    print(f'Ekstraksi fitur validation ({len(val)} citra)')
    val_dist = gate.distance_from_features(extract(gate, val))
    accept = float(np.percentile(val_dist, ACCEPT_PERCENTILE))
    reject = float(np.percentile(val_dist, REJECT_PERCENTILE)) * REJECT_MARGIN
    gate.set_stats(mean, precision, accept, reject)

    test = list_images(root / 'test')
    print(f'Ekstraksi fitur test ({len(test)} citra)')
    test_dist = gate.distance_from_features(extract(gate, test))
    print(f'Ambang accept={accept:.2f} reject={reject:.2f}')
    print(f'Test: pasti-ya {np.mean(test_dist <= accept):.4f}, '
          f'ragu {np.mean((test_dist > accept) & (test_dist <= reject)):.4f}, '
          f'ditolak {np.mean(test_dist > reject):.4f} (maks jarak {test_dist.max():.2f})')

    if negatives:
        neg = list_images(negatives)
        neg_dist = gate.distance_from_features(extract(gate, neg))
        for path, d in sorted(zip(neg, neg_dist), key=lambda item: item[1]):
            verdict = 'tolak' if d > reject else 'ragu' if d > accept else 'LOLOS'
            print(f'  {d:8.2f}  {verdict:5}  {path.name}')

    np.savez_compressed(
        FEATURE_PATH,
        mean=mean.astype(np.float32),
        precision=precision.astype(np.float32),
        accept=np.float32(accept),
        reject=np.float32(reject),
    )
    print(f'Disimpan: {FEATURE_PATH}')


if __name__ == '__main__':
    main()
