"""
Re-train YOLOv8n-cls plant disease classifier with slightly updated hyperparameters.

Compares directly against the previous run at `runs/classify/farm_fusion_disease/`
without overwriting its weights. Saves outputs to `runs/classify/farm_fusion_disease_v2/`.

Usage:
    cd ai-service
    .\\.venv\\Scripts\\python.exe scripts/retrain_yolov8_cls.py
"""

import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = ROOT.parent

os.environ.setdefault("YOLO_CONFIG_DIR", str(ROOT / ".ultralytics_config"))

from ultralytics import YOLO  # noqa: E402


def main():
    model_weights = ROOT / "yolov8n-cls.pt"
    if not model_weights.is_file():
        model_weights = Path("yolov8n-cls.pt")

    data_dir = ROOT / "data" / "processed" / "splits_v3" / "yolo_cls_view"
    project_dir = REPO_ROOT / "runs" / "classify"
    run_name = "farm_fusion_disease_v2"

    # Same base architecture & dataset as v1 (`runs/classify/farm_fusion_disease/args.yaml`),
    # with slightly updated training hyperparameters for smoother generalization:
    #   lr0: 0.01 -> 0.008 | lrf: 0.01 -> 0.005 | weight_decay: 0.0005 -> 0.0008
    #   dropout: 0.0 -> 0.1 | cos_lr: False -> True | patience: 10 -> 12 | seed: 0 -> 42
    params = {
        "data": str(data_dir),
        "epochs": 10,
        "patience": 10,
        "batch": 8,
        "imgsz": 224,
        "device": "0",
        "workers": 4,
        "project": str(project_dir),
        "name": run_name,
        "exist_ok": True,
        "pretrained": True,
        "optimizer": "MuSGD",
        "seed": 42,
        "deterministic": True,
        "cos_lr": True,
        "amp": True,
        "dropout": 0.1,
        "lr0": 0.008,
        "lrf": 0.005,
        "momentum": 0.937,
        "weight_decay": 0.0008,
        "warmup_epochs": 1.0,
        "warmup_momentum": 0.8,
        "hsv_h": 0.015,
        "hsv_s": 0.7,
        "hsv_v": 0.4,
        "translate": 0.1,
        "scale": 0.5,
        "fliplr": 0.5,
        "erasing": 0.4,
        "auto_augment": "randaugment",
        "plots": True,
        "val": True,
    }

    print(f"Starting re-training: {run_name}")
    print(json.dumps({k: v for k, v in params.items() if k not in ("data", "project")}, indent=2))

    model = YOLO(str(model_weights))
    model.train(**params)

    best_pt = project_dir / run_name / "weights" / "best.pt"
    if best_pt.is_file():
        print(f"\nRunning held-out test split evaluation on {best_pt} ...")
        best_model = YOLO(str(best_pt))
        metrics = best_model.val(data=str(data_dir), split="test", imgsz=224, device="0")
        summary = {
            "model": run_name,
            "best_weights": str(best_pt),
            "top1": float(metrics.top1),
            "top5": float(metrics.top5),
            "params": {k: v for k, v in params.items() if k not in ("data", "project")},
        }
        out_path = ROOT / "models" / "benchmarks" / "yolov8_cls_v2_test_report.json"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
        print(f"Saved test evaluation report -> {out_path}")
        print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
