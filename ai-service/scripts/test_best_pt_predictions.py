"""Test predictions using a trained YOLOv8 classification best.pt model on sample crop leaf images.

Usage:
    python scripts/test_best_pt_predictions.py
    python scripts/test_best_pt_predictions.py --model ../runs/classify/farm_fusion_disease/weights/best.pt
    python scripts/test_best_pt_predictions.py --image path/to/leaf.jpg
"""

import argparse
import os
import sys
import time
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent
os.environ.setdefault("YOLO_CONFIG_DIR", str(BASE_DIR / ".ultralytics_config"))

from PIL import Image
import torch
from ultralytics import YOLO

DEFAULT_MODEL = PROJECT_ROOT / "runs" / "classify" / "farm_fusion_disease_v2" / "weights" / "best.pt"
DEFAULT_TEST_DIR = BASE_DIR / "data" / "processed" / "splits_v3" / "yolo_cls_view" / "test"
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def collect_sample_images(test_dir: Path, max_samples: int = 10):
    """Collect one representative image per class across diverse crops."""
    if not test_dir.is_dir():
        return []
    class_dirs = sorted(d for d in test_dir.iterdir() if d.is_dir())
    # Spread picks evenly across the sorted class directories
    if len(class_dirs) > max_samples:
        step = len(class_dirs) / max_samples
        selected = [class_dirs[int(i * step)] for i in range(max_samples)]
    else:
        selected = class_dirs

    samples = []
    for cls_dir in selected:
        imgs = sorted(p for p in cls_dir.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS)
        if imgs:
            samples.append((cls_dir.name, imgs[0]))
    return samples


def inspect_model(model_path: Path):
    ckpt = torch.load(str(model_path), map_location="cpu", weights_only=False)
    model = YOLO(str(model_path))
    yaml_cfg = getattr(model.model, "yaml", {}) or {}
    train_args = ckpt.get("train_args", {}) if isinstance(ckpt, dict) else {}
    imgsz = train_args.get("imgsz", 224) if isinstance(train_args, dict) else 224
    params = sum(p.numel() for p in model.model.parameters())

    print("=== Model Summary ===")
    print(f"Path       : {model_path}")
    print(f"Size       : {model_path.stat().st_size:,} bytes")
    print(f"Task       : {model.task}")
    print(f"Class      : {type(model.model).__name__}")
    print(f"YAML       : {yaml_cfg.get('yaml_file', 'unknown')}")
    print(f"Input size : {imgsz}x{imgsz}x3")
    print(f"Params     : {params:,}")
    print(f"Classes    : {len(model.names)}")
    print(f"Device     : {'cuda' if torch.cuda.is_available() else 'cpu'}")
    print()
    return model, int(imgsz)


def run_predictions(model: YOLO, imgsz: int, samples):
    print(f"=== Running Predictions on {len(samples)} Sample Image(s) ===")
    correct = 0
    total_ms = 0.0

    for i, (true_label, img_path) in enumerate(samples, 1):
        img = Image.open(img_path).convert("RGB")
        t0 = time.perf_counter()
        results = model(img, imgsz=imgsz, verbose=False)
        latency_ms = (time.perf_counter() - t0) * 1000.0
        total_ms += latency_ms

        r = results[0]
        probs = r.probs
        if probs is None:
            print(f"[{i}] {img_path.name}: No classification probabilities returned.")
            continue

        top5_idx = probs.top5
        top5_conf = probs.top5conf.tolist()
        pred_label = r.names[int(top5_idx[0])]
        pred_conf = float(top5_conf[0])
        is_match = (true_label == pred_label) if true_label else None
        if is_match:
            correct += 1

        status_tag = "MATCH" if is_match else ("MISMATCH" if is_match is False else "PRED")
        print(f"[{i}] [{status_tag}] {img_path.name} ({latency_ms:.1f} ms)")
        if true_label:
            print(f"    Actual    : {true_label}")
        print(f"    Predicted : {pred_label} ({pred_conf * 100:.2f}%)")
        top3_str = ", ".join(f"{r.names[int(idx)]}: {conf * 100:.2f}%" for idx, conf in zip(top5_idx[:3], top5_conf[:3]))
        print(f"    Top-3     : {top3_str}")

    labeled_count = sum(1 for lbl, _ in samples if lbl is not None)
    if labeled_count > 0:
        acc = (correct / labeled_count) * 100.0
        print()
        print(f"Sample Accuracy: {correct}/{labeled_count} ({acc:.1f}%) | Avg latency: {total_ms / len(samples):.1f} ms/image")


def main():
    parser = argparse.ArgumentParser(description="Test YOLOv8 best.pt plant disease predictions.")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL, help="Path to best.pt checkpoint")
    parser.add_argument("--image", type=Path, default=None, help="Optional single image path to predict")
    parser.add_argument("--test-dir", type=Path, default=DEFAULT_TEST_DIR, help="Directory of class subfolders with test images")
    parser.add_argument("--max-samples", type=int, default=10, help="Max sample images when using --test-dir")
    args = parser.parse_args()

    if not args.model.is_file():
        print(f"ERROR: Model file not found: {args.model}", file=sys.stderr)
        sys.exit(1)

    model, imgsz = inspect_model(args.model)

    if args.image is not None:
        if not args.image.is_file():
            print(f"ERROR: Image file not found: {args.image}", file=sys.stderr)
            sys.exit(1)
        samples = [(None, args.image)]
    else:
        samples = collect_sample_images(args.test_dir, max_samples=args.max_samples)
        if not samples:
            print(f"ERROR: No sample images found under {args.test_dir}", file=sys.stderr)
            sys.exit(1)

    run_predictions(model, imgsz, samples)


if __name__ == "__main__":
    main()
