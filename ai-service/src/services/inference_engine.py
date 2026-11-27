import os
import time
import logging
from typing import Dict, Any, Optional

import numpy as np
from PIL import Image

import torch
import torch.nn.functional as F
from torchvision import transforms

from src.ml.vision_models import (
    build_classifier,
    extract_backbone_embeddings,
    get_gradcam_target_layer,
    GradCAMGenerator,
    evaluate_ood_decision,
)
from src.services.yolo_roi import YoloRegionDetector
from src.services.icar_guidance import get_icar_guidance

logger = logging.getLogger("farm_fusion.inference")

IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)


class UpgradedDiseaseDiagnosisEngine:
    """
    Industry-oriented plant disease inference engine combining:
    1. YOLO / ROI affected-region localization
    2. Transfer-learned EfficientNet-B3 classification
    3. Validation-fitted Temperature Scaling calibration
    4. Multi-signal OOD / unknown-disease rejection
    5. Grad-CAM visual explainability overlay
    6. Grounded ICAR / KVK guidance (and honest disabled severity without labelled severity data)
    """

    def __init__(self, checkpoint_path: str, yolo_roi_weights_path: Optional[str] = None, base_dir: Optional[str] = None):
        if not os.path.isfile(checkpoint_path):
            raise FileNotFoundError(f"Disease model checkpoint not found: {checkpoint_path}")

        self.checkpoint_path = checkpoint_path
        self.base_dir = base_dir or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

        ckpt = torch.load(checkpoint_path, map_location=self.device, weights_only=False)
        self.version: str = ckpt.get("version", "3.0.0")
        self.arch: str = ckpt.get("arch", "efficientnet_b3")
        self.img_size: int = int(ckpt.get("img_size", 256))
        self.num_classes: int = int(ckpt["num_classes"])
        self.idx_to_class: Dict[int, str] = {int(k): v for k, v in ckpt["idx_to_class"].items()}
        self.temperature: float = float(ckpt.get("temperature", 1.0))
        self.class_centroids: Optional[np.ndarray] = ckpt.get("class_centroids")
        self.ood_thresholds: Dict[str, float] = ckpt.get("ood_thresholds", {
            "min_confidence": 0.50,
            "max_norm_entropy": 0.65,
            "min_cosine_similarity": 0.48,
            "min_margin": 0.12,
        })

        self.model = build_classifier(self.arch, num_classes=self.num_classes, pretrained=False)
        self.model.load_state_dict(ckpt["state_dict"])
        self.model.to(self.device)
        self.model.eval()

        self.eval_tf = transforms.Compose([
            transforms.Resize(int(self.img_size * 1.12)),
            transforms.CenterCrop(self.img_size),
            transforms.ToTensor(),
            transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
        ])

        self.roi_detector = YoloRegionDetector(yolo_roi_weights_path)
        self.gradcam_layer = get_gradcam_target_layer(self.model, self.arch)

        logger.info(
            "Loaded disease engine v%s (%s, classes=%d, T=%.4f, device=%s, roi_mode=%s)",
            self.version,
            self.arch,
            self.num_classes,
            self.temperature,
            self.device,
            self.roi_detector.mode,
        )

    def predict(self, image: Image.Image, include_gradcam: bool = True) -> Dict[str, Any]:
        t0 = time.perf_counter()
        rgb = image.convert("RGB")

        # 1. Affected-region localization (YOLO / ROI proposal)
        region_info = self.roi_detector.detect_regions(rgb)

        # 2. Classification + Embeddings on full leaf frame
        x = self.eval_tf(rgb).unsqueeze(0).to(self.device)
        with torch.no_grad():
            logits, norm_feats = extract_backbone_embeddings(self.model, x)
            raw_probs = F.softmax(logits[0], dim=0).cpu().numpy()
            cal_probs = F.softmax(logits[0] / self.temperature, dim=0).cpu().numpy()
            emb = norm_feats[0].cpu().numpy()

        # 3. OOD / Unknown-disease rejection & expert escalation check
        ood_res = evaluate_ood_decision(
            cal_probs=cal_probs,
            norm_embedding=emb,
            class_centroids=self.class_centroids,
            min_confidence=self.ood_thresholds.get("min_confidence", 0.50),
            max_norm_entropy=self.ood_thresholds.get("max_norm_entropy", 0.65),
            min_cosine_similarity=self.ood_thresholds.get("min_cosine_similarity", 0.48),
            min_margin=self.ood_thresholds.get("min_margin", 0.12),
        )

        top_idx = ood_res["top_class_idx"]
        raw_top_conf = float(raw_probs[top_idx])
        cal_top_conf = float(ood_res["calibrated_confidence"])
        candidate_label = self.idx_to_class.get(top_idx, f"Class_{top_idx}")

        is_unknown = bool(ood_res["is_unknown"])
        escalate = bool(ood_res["escalate_to_expert"])
        diagnosed_label = "UNKNOWN_OR_UNCERTAIN" if is_unknown else candidate_label

        if is_unknown:
            prediction_status = "UNKNOWN_OR_UNCERTAIN"
        elif escalate:
            prediction_status = "UNCERTAIN_ESCALATE_TO_EXPERT"
        else:
            prediction_status = "DIAGNOSED"

        # Top-5 calibrated candidates
        top5_idx = np.argsort(cal_probs)[::-1][:5]
        all_predictions = [
            {
                "disease": self.idx_to_class.get(int(idx), f"Class_{idx}"),
                "confidence": round(float(cal_probs[idx]), 4),
                "raw_confidence": round(float(raw_probs[idx]), 4),
                "boundingBox": region_info.get("primary_box") if rank == 0 else None,
            }
            for rank, idx in enumerate(top5_idx)
        ]

        # 4. Grad-CAM spatial attribution on top predicted class
        explainability: Dict[str, Any] = {"available": False}
        if include_gradcam and self.gradcam_layer is not None:
            cam_gen = GradCAMGenerator(self.model, self.gradcam_layer)
            try:
                explainability = cam_gen.generate(x, rgb, target_class_idx=top_idx)
            finally:
                cam_gen.remove()

        # 5. Verified ICAR/KVK Guidance
        icar_guidance = get_icar_guidance(diagnosed_label, base_dir=self.base_dir)

        # 6. Severity policy (Item 11: only with valid labelled data)
        severity = {
            "available": False,
            "status": "UNAVAILABLE_NO_LABELLED_SEVERITY_DATA",
            "message": (
                "Quantitative severity estimation is not enabled because the available training datasets "
                "(PlantVillage / Maize / Rice) contain disease class labels without ground-truth % lesion severity annotations."
            ),
        }

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        top_prediction = {
            "disease": diagnosed_label,
            "candidate_disease": candidate_label,
            "confidence": round(cal_top_conf, 4),
            "raw_confidence": round(raw_top_conf, 4),
            "boundingBox": region_info.get("primary_box"),
        }

        warning = None
        if is_unknown:
            warning = (
                "Unknown or out-of-distribution leaf condition detected. "
                "Diagnosis withheld to protect crop safety — escalated for Agricultural Expert review."
            )
        elif escalate:
            warning = (
                f"Calibrated confidence ({cal_top_conf * 100:.1f}%) or top-2 margin is uncertain. "
                "Please verify with an Agricultural Expert before applying treatments."
            )

        return {
            "model_version": self.version,
            "model_arch": self.arch,
            "prediction_status": prediction_status,
            "is_unknown": is_unknown,
            "top_prediction": top_prediction,
            "all_predictions": all_predictions,
            "escalate_to_expert": escalate,
            "warning": warning,
            "calibration": {
                "method": "temperature_scaling",
                "temperature": self.temperature,
                "raw_confidence": round(raw_top_conf, 4),
                "calibrated_confidence": round(cal_top_conf, 4),
            },
            "ood_analysis": ood_res,
            "region_detection": region_info,
            "explainability": explainability,
            "severity": severity,
            "icar_guidance": icar_guidance,
            "inference_latency_ms": latency_ms,
        }
