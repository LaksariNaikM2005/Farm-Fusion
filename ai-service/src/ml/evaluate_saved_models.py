import os
import csv
import json
import time
import tracemalloc
import numpy as np
from PIL import Image
import torch
import torch.nn.functional as F
from torch.utils.data import DataLoader

from src.ml.evaluate import ModelEvaluator
from src.ml.vision_models import build_classifier, extract_backbone_embeddings, compute_calibration_metrics, evaluate_ood_decision
from src.ml.train_benchmark import ManifestImageDataset, build_transforms, evaluate_pytorch_model, benchmark_inference_latency, evaluate_external_csv


def main():
    splits_dir = "data/processed/splits_v3"
    output_dir = "models"
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    with open(os.path.join(splits_dir, "class_mapping.json"), "r", encoding="utf-8") as f:
        cmap = json.load(f)
    num_classes = cmap["num_classes"]
    class_names = [cmap["idx_to_class"][str(i)] for i in range(num_classes)]

    comparison = {"device": str(device), "models": {}}

    # 1. Legacy MLP baseline
    base_rep = os.path.join(output_dir, "benchmarks", "existing_baseline_report.json")
    if os.path.isfile(base_rep):
        comparison["models"]["legacy_mlp_64x32x71"] = json.load(open(base_rep, encoding="utf-8"))

    # 2. YOLOv8n-ROI detector
    roi_pt = os.path.join(output_dir, "disease_yolo_roi.pt")
    roi_yaml = "data/processed/yolo_leaf_roi/leaf_roi.yaml"
    if os.path.isfile(roi_pt) and os.path.isfile(roi_yaml):
        from ultralytics import YOLO
        val_res = YOLO(roi_pt).val(data=roi_yaml, imgsz=640, device=0 if device.type == "cuda" else "cpu", verbose=False)
        comparison["yolo_roi_detector"] = {
            "model_id": "yolov8n_leaf_roi",
            "dataset": "PlantDoc bounding boxes (2332 train / 236 val images)",
            "checkpoint_path": roi_pt,
            "checkpoint_size_mb": round(os.path.getsize(roi_pt) / (1024 * 1024), 2),
            "precision": round(float(val_res.box.mp), 4),
            "recall": round(float(val_res.box.mr), 4),
            "map50": round(float(val_res.box.map50), 4),
            "map50_95": round(float(val_res.box.map), 4),
        }

    # 3. Saved PyTorch models (EfficientNet-B3 & ConvNeXt-Tiny)
    for arch in ["efficientnet_b3", "convnext_tiny"]:
        ckpt_path = os.path.join(output_dir, f"{arch}_disease_v3.pt")
        if not os.path.isfile(ckpt_path):
            continue
        ckpt = torch.load(ckpt_path, map_location=device, weights_only=False)
        img_size = int(ckpt.get("img_size", 256 if arch == "efficientnet_b3" else 224))
        model = build_classifier(arch, num_classes=num_classes, pretrained=False)
        model.load_state_dict(ckpt["state_dict"])
        model.to(device).eval()

        temperature = float(ckpt.get("temperature", 1.0))
        centroids = ckpt.get("class_centroids")
        _, eval_tf = build_transforms(img_size)

        test_ds = ManifestImageDataset(os.path.join(splits_dir, "test.csv"), transform=eval_tf)
        test_loader = DataLoader(test_ds, batch_size=64, shuffle=False, num_workers=0)
        test_logits, _, test_labels = evaluate_pytorch_model(model, test_loader, device)
        raw_probs = F.softmax(torch.tensor(test_logits), dim=1).numpy()
        cal_probs = F.softmax(torch.tensor(test_logits) / temperature, dim=1).numpy()
        preds = np.argmax(cal_probs, axis=1)

        m = ModelEvaluator.evaluate_classifier(test_labels.tolist(), preds.tolist(), class_names)
        cal_before = compute_calibration_metrics(raw_probs, test_labels)
        cal_after = compute_calibration_metrics(cal_probs, test_labels)
        total_sup = sum(v["support"] for v in m["per_class_metrics"].values())
        w_f1 = round(sum(v["f1_score"] * v["support"] for v in m["per_class_metrics"].values()) / max(1, total_sup), 4)

        perf = benchmark_inference_latency(model, [r["file_path"] for r in test_ds.rows[:50]], eval_tf, device)
        ind_eval = evaluate_external_csv(model, os.path.join(splits_dir, "independent_test.csv"), eval_tf, device, temperature, centroids, class_names)
        ext_plantdoc = evaluate_external_csv(model, os.path.join(splits_dir, "external_plantdoc.csv"), eval_tf, device, temperature, centroids, class_names)

        comparison["models"][arch] = {
            "model_id": arch,
            "checkpoint_path": ckpt_path,
            "checkpoint_size_mb": round(os.path.getsize(ckpt_path) / (1024 * 1024), 2),
            "param_count": sum(p.numel() for p in model.parameters()),
            "test_samples": m["total_test_samples"],
            "accuracy": m["accuracy"],
            "macro_precision": m["macro_precision"],
            "macro_recall": m["macro_recall"],
            "macro_f1": m["macro_f1"],
            "weighted_f1": w_f1,
            "temperature": temperature,
            "calibration_before": {k: v for k, v in cal_before.items() if k != "bins"},
            "calibration_after": {k: v for k, v in cal_after.items() if k != "bins"},
            "independent_test": ind_eval,
            "external_field_plantdoc": ext_plantdoc,
            "latency_and_memory": perf,
        }
        del model
        if device.type == "cuda":
            torch.cuda.empty_cache()

    out_path = os.path.join(output_dir, "benchmarks", "benchmark_comparison.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(comparison, f, indent=2)
    print(json.dumps(comparison, indent=2))


if __name__ == "__main__":
    main()
