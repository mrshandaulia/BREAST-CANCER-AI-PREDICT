"""Detektor cepat "apakah citra ini histopatologi?" berbasis fitur CNN.

ResNet18 (bobot ImageNet) mengubah citra menjadi vektor fitur 512 dimensi.
Statistik fitur citra BreakHis (lihat build_histo_gate.py) dipakai sebagai
model satu-kelas: jarak Mahalanobis kecil berarti citra mirip preparat H&E,
jarak besar berarti citra objek lain. Satu citra diproses sekitar puluhan
milidetik di CPU, jauh lebih cepat daripada bertanya ke Gemini.
"""
from pathlib import Path

import numpy as np
import torch
from torchvision import models
from torchvision import transforms as T

FEATURE_PATH = Path(__file__).resolve().parent / 'models' / 'histo_gate_resnet18.npz'


class HistoGate:
    def __init__(self, load_stats=True, device='cpu'):
        self.device = torch.device(device)
        backbone = models.resnet18(weights=models.ResNet18_Weights.IMAGENET1K_V1)
        backbone.fc = torch.nn.Identity()
        self.backbone = backbone.to(self.device).eval()
        self.transform = T.Compose([
            T.Resize((224, 224)),
            T.ToTensor(),
            T.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ])
        if load_stats:
            stats = np.load(FEATURE_PATH)
            self.set_stats(stats['mean'], stats['precision'],
                           float(stats['accept']), float(stats['reject']))

    def set_stats(self, mean, precision, accept, reject):
        self.mean = torch.as_tensor(mean, dtype=torch.float32)
        self.precision = torch.as_tensor(precision, dtype=torch.float32)
        self.accept = accept
        self.reject = reject

    @torch.inference_mode()
    def features(self, images):
        batch = torch.stack([self.transform(image.convert('RGB')) for image in images])
        return self.backbone(batch.to(self.device)).float().cpu().numpy()

    def distance_from_features(self, feats):
        diff = torch.as_tensor(feats, dtype=torch.float32) - self.mean
        squared = ((diff @ self.precision) * diff).sum(dim=1).clamp_min(0)
        return squared.sqrt().numpy()

    def score(self, image):
        """Kembalikan (verdict, jarak); verdict: 'histo', 'uncertain', atau 'not_histo'."""
        distance = float(self.distance_from_features(self.features([image]))[0])
        if distance <= self.accept:
            return 'histo', distance
        if distance > self.reject:
            return 'not_histo', distance
        return 'uncertain', distance
