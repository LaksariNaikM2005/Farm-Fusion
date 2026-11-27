import base64
import io
import math
from typing import Dict, Any, List, Tuple, Optional

import numpy as np
from PIL import Image

import torch
import torch.nn as nn
import torch.nn.functional as F
import timm


SUPPORTED_ARCHITECTURES = {
    "efficientnet_b3": {
        "timm_name": "efficientnet_b3.ra2_in1k",
        "img_size": 256,
        "drop_rate": 0.3,
    },
    "convnext_tiny": {
        "timm_name": "convnext_tiny.fb_in22k_ft_in1k",
        "img_size": 224,
        "drop_rate": 0.2,
    },
    "dinov2_vits14": {
        "timm_name": "vit_small_patch14_dinov2.lvd142m",
        "img_size": 224,
        "drop_rate": 0.1,
    },
}


def build_classifier(arch: str, num_classes: int, pretrained: bool = True) -> nn.Module:
    if arch not in SUPPORTED_ARCHITECTURES:
        raise ValueError(f"Unsupported architecture '{arch}'. Choose from {list(SUPPORTED_ARCHITECTURES)}")

    cfg = SUPPORTED_ARCHITECTURES[arch]
    kwargs: Dict[str, Any] = {
        "pretrained": pretrained,
        "num_classes": num_classes,
        "drop_rate": cfg["drop_rate"],
    }
    if arch == "dinov2_vits14":
        kwargs["img_size"] = cfg["img_size"]

    return timm.create_model(cfg["timm_name"], **kwargs)


def extract_backbone_embeddings(model: nn.Module, x: torch.Tensor) -> Tuple[torch.Tensor, torch.Tensor]:
    """
    Returns (logits, l2_normalized_penultimate_features) for both classification
    and cosine-similarity OOD detection.
    """
    feats = model.forward_features(x)
    pooled = model.forward_head(feats, pre_logits=True)
    if pooled.ndim > 2:
        pooled = pooled.flatten(1)
    logits = model.get_classifier()(pooled)
    norm_feats = F.normalize(pooled, p=2, dim=1)
    return logits, norm_feats


def get_gradcam_target_layer(model: nn.Module, arch: str) -> Optional[nn.Module]:
    if arch == "efficientnet_b3" and hasattr(model, "conv_head"):
        return model.conv_head
    if arch == "convnext_tiny" and hasattr(model, "stages"):
        return model.stages[-1]
    return None


class GradCAMGenerator:
    """Computes Grad-CAM spatial attribution overlay for CNN disease classifiers."""

    def __init__(self, model: nn.Module, target_layer: nn.Module):
        self.model = model
        self.target_layer = target_layer
        self.activations: Optional[torch.Tensor] = None
        self.gradients: Optional[torch.Tensor] = None
        self._fwd_handle = target_layer.register_forward_hook(self._save_activation)
        self._bwd_handle = target_layer.register_full_backward_hook(self._save_gradient)

    def _save_activation(self, _module, _inp, out):
        self.activations = out.detach()

    def _save_gradient(self, _module, _grad_in, grad_out):
        self.gradients = grad_out[0].detach()

    def remove(self):
        self._fwd_handle.remove()
        self._bwd_handle.remove()

    def generate(
        self,
        input_tensor: torch.Tensor,
        original_image: Image.Image,
        target_class_idx: int,
    ) -> Dict[str, Any]:
        self.model.zero_grad(set_to_none=True)
        with torch.enable_grad():
            logits = self.model(input_tensor)
            score = logits[0, target_class_idx]
            score.backward()

        if self.activations is None or self.gradients is None:
            return {"available": False, "reason": "Hook did not capture spatial activations"}

        acts = self.activations[0]  # (C, H, W)
        grads = self.gradients[0]   # (C, H, W)
        weights = grads.mean(dim=(1, 2), keepdim=True)
        cam = torch.relu((weights * acts).sum(dim=0))

        cam_np = cam.cpu().numpy()
        max_val = float(cam_np.max())
        if max_val > 1e-8:
            cam_np = cam_np / max_val
        else:
            cam_np = np.zeros_like(cam_np)

        orig_rgb = original_image.convert("RGB")
        w, h = orig_rgb.size
        cam_img = Image.fromarray((cam_np * 255).astype(np.uint8)).resize((w, h), Image.Resampling.BILINEAR)
        cam_resized = np.asarray(cam_img, dtype=np.float32) / 255.0

        # Build JET-like RGB colormap without requiring matplotlib display backend
        r = np.clip(1.5 - np.abs(4.0 * cam_resized - 3.0), 0.0, 1.0)
        g = np.clip(1.5 - np.abs(4.0 * cam_resized - 2.0), 0.0, 1.0)
        b = np.clip(1.5 - np.abs(4.0 * cam_resized - 1.0), 0.0, 1.0)
        heatmap = np.stack([r, g, b], axis=-1) * 255.0

        orig_arr = np.asarray(orig_rgb, dtype=np.float32)
        alpha = (0.15 + 0.45 * cam_resized)[..., None]
        overlay = np.clip((1.0 - alpha) * orig_arr + alpha * heatmap, 0, 255).astype(np.uint8)

        # Compute bounding box of peak activation (>= 0.55)
        hot_mask = cam_resized >= 0.55
        if np.any(hot_mask):
            ys, xs = np.where(hot_mask)
            focus_box = {
                "xMin": int(xs.min()),
                "yMin": int(ys.min()),
                "xMax": int(xs.max()),
                "yMax": int(ys.max()),
            }
            focus_area_pct = round(float(np.mean(hot_mask)) * 100.0, 2)
        else:
            focus_box = None
            focus_area_pct = 0.0

        buf = io.BytesIO()
        Image.fromarray(overlay).save(buf, format="PNG")
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")

        return {
            "available": True,
            "method": "Grad-CAM",
            "target_layer": type(self.target_layer).__name__,
            "activation_focus_area_pct": focus_area_pct,
            "top_activation_bbox": focus_box,
            "overlay_data_url": f"data:image/png;base64,{b64}",
        }


def fit_temperature_scaling(val_logits: np.ndarray, val_labels: np.ndarray) -> Tuple[float, Dict[str, Any]]:
    """Fits scalar temperature T > 0 on validation logits by minimizing Cross-Entropy NLL."""
    logits_t = torch.tensor(val_logits, dtype=torch.float32)
    labels_t = torch.tensor(val_labels, dtype=torch.long)

    log_temp = nn.Parameter(torch.zeros(1))
    optimizer = torch.optim.LBFGS([log_temp], lr=0.05, max_iter=100)
    criterion = nn.CrossEntropyLoss()

    def closure():
        optimizer.zero_grad()
        temp = torch.exp(log_temp).clamp(min=0.05, max=10.0)
        loss = criterion(logits_t / temp, labels_t)
        loss.backward()
        return loss

    optimizer.step(closure)
    best_temp = float(torch.exp(log_temp).clamp(min=0.05, max=10.0).item())

    raw_probs = F.softmax(logits_t, dim=1).numpy()
    cal_probs = F.softmax(logits_t / best_temp, dim=1).numpy()

    return round(best_temp, 4), {
        "temperature": round(best_temp, 4),
        "before_calibration": compute_calibration_metrics(raw_probs, val_labels),
        "after_calibration": compute_calibration_metrics(cal_probs, val_labels),
    }


def compute_calibration_metrics(probs: np.ndarray, labels: np.ndarray, n_bins: int = 15) -> Dict[str, Any]:
    """Computes Expected Calibration Error (ECE), Maximum Calibration Error (MCE), NLL, and Brier score."""
    n = len(labels)
    if n == 0:
        return {"ece": 0.0, "mce": 0.0, "brier_score": 0.0, "nll": 0.0}

    confs = np.max(probs, axis=1)
    preds = np.argmax(probs, axis=1)
    accs = (preds == labels).astype(np.float32)

    # NLL
    clipped = np.clip(probs[np.arange(n), labels], 1e-8, 1.0)
    nll = float(-np.mean(np.log(clipped)))

    # Multi-class Brier score
    one_hot = np.zeros_like(probs)
    one_hot[np.arange(n), labels] = 1.0
    brier = float(np.mean(np.sum((probs - one_hot) ** 2, axis=1)))

    # ECE / MCE
    bin_edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    mce = 0.0
    bins_summary = []

    for b in range(n_bins):
        low, high = bin_edges[b], bin_edges[b + 1]
        if b == n_bins - 1:
            mask = (confs >= low) & (confs <= high)
        else:
            mask = (confs >= low) & (confs < high)
        cnt = int(np.sum(mask))
        if cnt == 0:
            continue
        avg_conf = float(np.mean(confs[mask]))
        avg_acc = float(np.mean(accs[mask]))
        gap = abs(avg_acc - avg_conf)
        ece += (cnt / n) * gap
        mce = max(mce, gap)
        bins_summary.append({
            "bin": f"{low:.2f}-{high:.2f}",
            "count": cnt,
            "avg_confidence": round(avg_conf, 4),
            "avg_accuracy": round(avg_acc, 4),
        })

    return {
        "ece": round(float(ece), 5),
        "mce": round(float(mce), 5),
        "brier_score": round(brier, 5),
        "nll": round(nll, 5),
        "bins": bins_summary,
    }


def evaluate_ood_decision(
    cal_probs: np.ndarray,
    norm_embedding: Optional[np.ndarray],
    class_centroids: Optional[np.ndarray],
    min_confidence: float = 0.50,
    max_norm_entropy: float = 0.65,
    min_cosine_similarity: float = 0.48,
    min_margin: float = 0.12,
) -> Dict[str, Any]:
    """
    Combines calibrated softmax confidence, normalized predictive entropy,
    top-2 probability margin, and feature-space cosine similarity to reject
    unknown / out-of-distribution diseases and flag uncertain predictions for expert review.
    """
    n_classes = len(cal_probs)
    sorted_idx = np.argsort(cal_probs)[::-1]
    top1_idx = int(sorted_idx[0])
    top1_prob = float(cal_probs[top1_idx])
    top2_prob = float(cal_probs[sorted_idx[1]]) if n_classes > 1 else 0.0
    margin = top1_prob - top2_prob

    p_safe = np.clip(cal_probs, 1e-8, 1.0)
    entropy = float(-np.sum(p_safe * np.log(p_safe)))
    norm_entropy = entropy / math.log(max(2, n_classes))

    max_cosine = None
    if norm_embedding is not None and class_centroids is not None and len(class_centroids) > 0:
        sims = class_centroids @ norm_embedding
        max_cosine = float(np.max(sims))

    rejection_reasons = []
    if top1_prob < min_confidence:
        rejection_reasons.append(f"LOW_CALIBRATED_CONFIDENCE ({top1_prob:.2f} < {min_confidence})")
    if norm_entropy > max_norm_entropy:
        rejection_reasons.append(f"HIGH_PREDICTIVE_ENTROPY ({norm_entropy:.2f} > {max_norm_entropy})")
    if max_cosine is not None and max_cosine < min_cosine_similarity:
        rejection_reasons.append(f"LOW_EMBEDDING_SIMILARITY ({max_cosine:.2f} < {min_cosine_similarity})")

    is_unknown = len(rejection_reasons) > 0
    escalate_to_expert = is_unknown or (top1_prob < 0.72) or (margin < min_margin)

    return {
        "top_class_idx": top1_idx,
        "calibrated_confidence": round(top1_prob, 4),
        "top2_margin": round(margin, 4),
        "normalized_entropy": round(norm_entropy, 4),
        "max_cosine_similarity": round(max_cosine, 4) if max_cosine is not None else None,
        "is_unknown": is_unknown,
        "rejection_reasons": rejection_reasons,
        "escalate_to_expert": escalate_to_expert,
    }
