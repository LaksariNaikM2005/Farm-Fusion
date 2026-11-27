import os
from typing import Dict, Any, List, Optional
import numpy as np
from PIL import Image

os.environ.setdefault(
    "YOLO_CONFIG_DIR",
    os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".ultralytics_config"),
)


class YoloRegionDetector:
    """
    Affected-region & leaf ROI detector.
    Uses trained YOLOv8 object detection weights when available (e.g., fine-tuned on PlantDoc
    leaf/lesion bounding boxes), or OpenCV/NumPy foliage-lesion ROI segmentation as a deterministic
    localization fallback so downstream EfficientNet-B3 classification and Grad-CAM still inspect
    the primary affected leaf region.
    """

    def __init__(self, weights_path: Optional[str] = None):
        self.weights_path = weights_path
        self.yolo = None
        self.mode = "COLOR_LESION_ROI_FALLBACK"

        if weights_path and os.path.isfile(weights_path):
            try:
                from ultralytics import YOLO
                self.yolo = YOLO(weights_path)
                self.mode = "YOLOV8_DETECTOR"
            except Exception as e:
                print(f"Warning: Could not load YOLO ROI weights from {weights_path}: {e}")

    def detect_regions(self, image: Image.Image, conf_threshold: float = 0.25) -> Dict[str, Any]:
        rgb = image.convert("RGB")
        w, h = rgb.size

        if self.yolo is not None:
            results = self.yolo.predict(rgb, conf=conf_threshold, verbose=False)
            boxes_out: List[Dict[str, Any]] = []
            for r in results:
                if r.boxes is None:
                    continue
                for box in r.boxes:
                    coords = box.xyxy[0].tolist()
                    cls_id = int(box.cls[0].item())
                    boxes_out.append({
                        "label": r.names.get(cls_id, f"region_{cls_id}"),
                        "confidence": round(float(box.conf[0].item()), 4),
                        "boundingBox": {
                            "xMin": round(coords[0], 1),
                            "yMin": round(coords[1], 1),
                            "xMax": round(coords[2], 1),
                            "yMax": round(coords[3], 1),
                        },
                    })
            boxes_out.sort(key=lambda b: b["confidence"], reverse=True)
            if boxes_out:
                return {
                    "detector_mode": self.mode,
                    "regions_detected": len(boxes_out),
                    "primary_box": boxes_out[0]["boundingBox"],
                    "regions": boxes_out[:5],
                }

        # Deterministic HSV-like foliage & chlorotic/necrotic lesion ROI proposal
        arr = np.asarray(rgb, dtype=np.float32)
        r_ch, g_ch, b_ch = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

        # Detect both healthy green leaf area and yellow/brown symptomatic lesion pixels
        foliage_mask = (g_ch > b_ch * 1.05) & (g_ch > 28)
        lesion_mask = (r_ch > 55) & (g_ch > 35) & (r_ch > b_ch * 1.25)
        combined = foliage_mask | lesion_mask

        if np.mean(combined) > 0.03:
            ys, xs = np.where(combined)
            x_min, x_max = int(xs.min()), int(xs.max())
            y_min, y_max = int(ys.min()), int(ys.max())
            # Pad slightly without exceeding image bounds
            pad_x, pad_y = int(0.04 * w), int(0.04 * h)
            box = {
                "xMin": max(0, x_min - pad_x),
                "yMin": max(0, y_min - pad_y),
                "xMax": min(w, x_max + pad_x),
                "yMax": min(h, y_max + pad_y),
            }
            return {
                "detector_mode": "FOLIAGE_LESION_ROI_PROPOSAL" if self.yolo is None else f"{self.mode}_NO_BOX_FALLBACK",
                "regions_detected": 1,
                "primary_box": box,
                "regions": [{"label": "leaf_roi", "confidence": None, "boundingBox": box}],
            }

        return {
            "detector_mode": "FULL_FRAME",
            "regions_detected": 0,
            "primary_box": {"xMin": 0, "yMin": 0, "xMax": w, "yMax": h},
            "regions": [],
        }
