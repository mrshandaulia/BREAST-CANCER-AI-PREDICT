"""Arsitektur inferensi untuk checkpoint notebook baseline dan Hybrid QNN.

Disesuaikan dengan notebook yang dibuat di percakapan ini. Jangan
mengganti struktur layer tanpa mengecek state_dict checkpoint asli.
"""
import math
import torch
import torch.nn as nn
import torch.nn.functional as F
from torchvision import models


def backbone_factory(name: str):
    # weights=None: inferensi memakai SEMUA bobot dari checkpoint Kaggle,
    # tidak mengunduh ImageNet lagi.
    if name == "vgg16":
        m = models.vgg16(weights=None)
        return m.features, 512
    if name == "resnet50":
        m = models.resnet50(weights=None)
        stem = nn.Sequential(m.conv1, m.bn1, m.relu, m.maxpool)
        return nn.Sequential(stem, m.layer1, m.layer2, m.layer3, m.layer4), 2048
    if name == "efficientnetb0":
        m = models.efficientnet_b0(weights=None)
        return m.features, 1280
    if name == "mobilenetv2":
        m = models.mobilenet_v2(weights=None)
        return m.features, 1280
    raise ValueError(f"Backbone tidak didukung: {name}")


class BaselineModel(nn.Module):
    def __init__(self, backbone: str, num_classes: int):
        super().__init__()
        self.features, channels = backbone_factory(backbone)
        self.avg_pool = nn.AdaptiveAvgPool2d(1)
        self.max_pool = nn.AdaptiveMaxPool2d(1)
        activation = {
            "vgg16": nn.ReLU,
            "resnet50": nn.ReLU,
            "efficientnetb0": nn.SiLU,
            "mobilenetv2": nn.ReLU6,
        }[backbone]
        self.classifier = nn.Sequential(
            nn.Linear(channels * 2, 512),
            nn.LayerNorm(512),
            activation(inplace=True),
            nn.Dropout(0.30),
            nn.Linear(512, 256),
            nn.LayerNorm(256),
            activation(inplace=True),
            nn.Dropout(0.20),
            nn.Linear(256, num_classes),
        )

    def forward(self, x):
        feature_map = self.features(x)
        pooled = torch.cat([
            self.avg_pool(feature_map).flatten(1),
            self.max_pool(feature_map).flatten(1),
        ], dim=1)
        return self.classifier(pooled)


class CBAM(nn.Module):
    def __init__(self, channels, reduction_ratio=16, kernel_size=7):
        super().__init__()
        hidden = max(channels // reduction_ratio, 1)
        self.shared_mlp = nn.Sequential(
            nn.Conv2d(channels, hidden, 1, bias=True),
            nn.ReLU(inplace=True),
            nn.Conv2d(hidden, channels, 1, bias=True),
        )
        self.spatial_conv = nn.Conv2d(
            2, 1, kernel_size, padding=kernel_size // 2, bias=False
        )

    def forward(self, x):
        avg = self.shared_mlp(F.adaptive_avg_pool2d(x, 1))
        mx = self.shared_mlp(F.adaptive_max_pool2d(x, 1))
        x = x * torch.sigmoid(avg + mx)
        spatial = torch.cat([
            x.mean(dim=1, keepdim=True),
            x.amax(dim=1, keepdim=True),
        ], dim=1)
        return x * torch.sigmoid(self.spatial_conv(spatial))


class TorchQuantumLayer(nn.Module):
    """Statevector PyTorch persis seperti versi GPU pada notebook HQNN.

    Menjalankan inferensi pada CPU *atau* CUDA. 8 qubit x 4 lapis,
    RX angle encoding re-upload, Rot + CNOT ring, pengukuran Z + ZZ.
    Tidak perlu PennyLane untuk forward pass dari checkpoint GPU.
    """
    def __init__(self, n_qubits, n_layers, reupload=True, measure_zz=True):
        super().__init__()
        self.n, self.L = n_qubits, n_layers
        self.reupload, self.measure_zz = reupload, measure_zz
        self.weights = nn.Parameter(
            torch.rand(n_layers, n_qubits, 3) * 2 * math.pi
        )
        n = n_qubits
        self.cnot_pairs = [] if n == 1 else (
            [(0, 1), (1, 0)] if n == 2 else
            [(i, (i + 1) % n) for i in range(n)]
        )
        idx = torch.arange(2 ** n)
        z = torch.stack([
            1 - 2 * ((idx >> (n - 1 - i)) & 1) for i in range(n)
        ]).float()
        obs = [z]
        if measure_zz and n > 1:
            pairs = [(0, 1)] if n == 2 else [
                (i, (i + 1) % n) for i in range(n)
            ]
            obs.append(torch.stack([z[i] * z[j] for i, j in pairs]))
        self.register_buffer("obs", torch.cat(obs), persistent=False)
        self.out_features = self.obs.shape[0]

    @staticmethod
    def _apply_1q(state, wire, a, b, c, d):
        dim = wire + 1
        s0, s1 = state.select(dim, 0), state.select(dim, 1)
        shape = (-1,) + (1,) * (s0.dim() - 1)
        a, b, c, d = [
            t.reshape(shape) if t.dim() == 1 else t
            for t in (a, b, c, d)
        ]
        return torch.stack([a * s0 + b * s1, c * s0 + d * s1], dim=dim)

    def _rx(self, state, wire, th):
        c = torch.cos(th / 2).to(state.dtype)
        s = (-1j * torch.sin(th / 2)).to(state.dtype)
        return self._apply_1q(state, wire, c, s, s, c)

    def _ry(self, state, wire, th):
        c = torch.cos(th / 2).to(state.dtype)
        s = torch.sin(th / 2).to(state.dtype)
        return self._apply_1q(state, wire, c, -s, s, c)

    def _rz(self, state, wire, th):
        e = torch.exp(-0.5j * th.to(state.dtype))
        zero = torch.zeros_like(e)
        return self._apply_1q(state, wire, e, zero, zero, e.conj())

    @staticmethod
    def _cnot(state, control, target):
        dc, dt = control + 1, target + 1
        s0, s1 = state.select(dc, 0), state.select(dc, 1)
        return torch.stack([
            s0, s1.flip(dt if dt < dc else dt - 1)
        ], dim=dc)

    def forward(self, x):
        n, batch = self.n, x.shape[0]
        cdtype = torch.complex128 if x.dtype == torch.float64 else torch.complex64
        state = torch.zeros(batch, 2**n, dtype=cdtype, device=x.device)
        state[:, 0] = 1
        state = state.view(batch, *([2] * n))
        w = self.weights.to(x.dtype)
        for layer in range(self.L):
            if self.reupload or layer == 0:
                for i in range(n):
                    state = self._rx(state, i, x[:, i])
            for i in range(n):
                state = self._rz(state, i, w[layer, i, 0])
                state = self._ry(state, i, w[layer, i, 1])
                state = self._rz(state, i, w[layer, i, 2])
            for control, target in self.cnot_pairs:
                state = self._cnot(state, control, target)
        probs = (state.abs() ** 2).reshape(batch, -1)
        return probs @ self.obs.to(probs.dtype).T


class QuantumLayer(nn.Module):
    def __init__(self, n_qubits, n_layers, reupload=True, measure_zz=True):
        super().__init__()
        self.qlayer = TorchQuantumLayer(n_qubits, n_layers, reupload, measure_zz)

    def forward(self, x):
        with torch.autocast(device_type=x.device.type, enabled=False):
            return self.qlayer(x.float())


class HybridModel(nn.Module):
    def __init__(self, backbone, num_classes, n_qubits=8, n_layers=4,
                 reupload=True, measure_zz=True):
        super().__init__()
        self.features, channels = backbone_factory(backbone)
        self.cbam = CBAM(channels)
        self.avg_pool = nn.AdaptiveAvgPool2d(1)
        self.max_pool = nn.AdaptiveMaxPool2d(1)
        self.additional_layers = nn.Sequential(
            nn.Linear(channels * 2, 512),
            nn.LayerNorm(512),
            nn.SiLU(inplace=True),
            nn.Dropout(0.20),
        )
        self.bridge = nn.Linear(512, n_qubits)
        self.quantum_layer = QuantumLayer(
            n_qubits, n_layers, reupload, measure_zz
        )
        q_out = n_qubits + (n_qubits if measure_zz else 0)
        self.quantum_proj = nn.Sequential(
            nn.Linear(q_out, 64),
            nn.LayerNorm(64),
            nn.SiLU(inplace=True),
        )
        self.fusion = nn.Sequential(
            nn.Linear(512 + 64, 256),
            nn.LayerNorm(256),
            nn.SiLU(inplace=True),
            nn.Dropout(0.20),
        )
        self.fc_final = nn.Linear(256, num_classes)

    def forward(self, x):
        fmap = self.cbam(self.features(x))
        pooled = torch.cat([
            self.avg_pool(fmap).flatten(1),
            self.max_pool(fmap).flatten(1),
        ], dim=1)
        classical = self.additional_layers(pooled)
        q_in = torch.tanh(self.bridge(classical)) * math.pi
        q_raw = self.quantum_layer(q_in)
        q_features = self.quantum_proj(q_raw)
        fused = self.fusion(torch.cat([classical, q_features], dim=1))
        return self.fc_final(fused)
