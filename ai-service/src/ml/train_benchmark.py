import os
import csv

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("YOLO_CONFIG_DIR", os.path.join(BASE_DIR, ".ultralytics_config"))
os.environ.setdefault("MPLCONFIGDIR", os.path.join(BASE_DIR, ".model_cache", "mpl"))
os.environ.setdefault("HF_HOME", os.path.join(BASE_DIR, ".model_cache", "hf"))
os.environ.setdefault("TORCH_HOME", os.path.join(BASE_DIR, ".model_cache", "torch"))
if os.path.isdir(os.path.join(BASE_DIR, ".model_cache", "hf", "hub")):
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
import json
import time
import math
import shutil
import argparse
import tracemalloc
from collections import Counter
from typing import Dict, Any, List, Tuple, Optional

import numpy as np
from PIL import Image

import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import Dataset, DataLoader, WeightedRandomSampler
from torchvision import transforms

from src.ml.evaluate import ModelEvaluator
from src.ml.vision_models import (
    SUPPORTED_ARCHITECTURES,
    build_classifier,
    extract_backbone_embeddings,
    fit_temperature_scaling,
    compute_calibration_metrics,
    evaluate_ood_decision,
)

IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)


class ManifestImageDataset(Dataset):
    def __init__(self, csv_path: str, transform=None, max_samples: Optional[int] = None):
        with open(csv_path, "r", encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
        if max_samples and len(rows) > max_samples:
            rows = rows[:max_samples]
        self.rows = rows
        self.transform = transform

    def __len__(self) -> int:
        return len(self.rows)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, int]:
        row = self.rows[idx]
        with Image.open(row["file_path"]) as img:
            rgb = img.convert("RGB")
        if self.transform:
            tensor = self.transform(rgb)
        else:
            tensor = transforms.ToTensor()(rgb)
        return tensor, int(row["class_index"])


def build_transforms(img_size: int):
    train_tf = transforms.Compose([
        transforms.RandomResizedCrop(img_size, scale=(0.70, 1.0)),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.RandomVerticalFlip(p=0.2),
        transforms.RandomRotation(degrees=20),
        transforms.ColorJitter(brightness=0.25, contrast=0.25, saturation=0.2, hue=0.05),
        transforms.ToTensor(),
        transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
    ])
    eval_tf = transforms.Compose([
        transforms.Resize(int(img_size * 1.12)),
        transforms.CenterCrop(img_size),
        transforms.ToTensor(),
        transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
    ])
    return train_tf, eval_tf


def compute_balanced_sampler(rows: List[Dict[str, str]]) -> WeightedRandomSampler:
    """
    Uses capped inverse sqrt frequency sampling so low-count Indian Maize/Rice classes (~35 train imgs)
    are represented well without overfitting too severely relative to PlantVillage (~1400 imgs).
    """
    counts = Counter(int(r["class_index"]) for r in rows)
    weights = [1.0 / math.sqrt(max(1, counts[int(r["class_index"])])) for r in rows]
    return WeightedRandomSampler(weights=torch.DoubleTensor(weights), num_samples=len(rows), replacement=True)


@torch.no_grad()
def evaluate_pytorch_model(
    model: nn.Module,
    loader: DataLoader,
    device: torch.device,
    use_amp: bool = True,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Returns (logits, embeddings, labels)."""
    model.eval()
    all_logits, all_feats, all_labels = [], [], []
    for imgs, labels in loader:
        imgs = imgs.to(device, non_blocking=True)
        with torch.amp.autocast(device_type=device.type, enabled=use_amp and device.type == "cuda"):
            logits, feats = extract_backbone_embeddings(model, imgs)
        all_logits.append(logits.float().cpu().numpy())
        all_feats.append(feats.float().cpu().numpy())
        all_labels.append(labels.numpy())
    return (
        np.concatenate(all_logits, axis=0),
        np.concatenate(all_feats, axis=0),
        np.concatenate(all_labels, axis=0),
    )


def compute_class_centroids(embeddings: np.ndarray, labels: np.ndarray, num_classes: int) -> np.ndarray:
    dim = embeddings.shape[1]
    centroids = np.zeros((num_classes, dim), dtype=np.float32)
    for c in range(num_classes):
        mask = labels == c
        if np.any(mask):
            mean_vec = embeddings[mask].mean(axis=0)
            norm = np.linalg.norm(mean_vec)
            centroids[c] = mean_vec / (norm if norm > 1e-8 else 1.0)
    return centroids


@torch.no_grad()
def benchmark_inference_latency(
    model: nn.Module,
    sample_paths: List[str],
    eval_tf,
    device: torch.device,
) -> Dict[str, float]:
    model.eval()
    latencies = []
    if device.type == "cuda":
        torch.cuda.reset_peak_memory_stats(device)
    tracemalloc.start()

    for p in sample_paths[:50]:
        t0 = time.perf_counter()
        with Image.open(p) as img:
            x = eval_tf(img.convert("RGB")).unsqueeze(0).to(device)
        _ = model(x)
        if device.type == "cuda":
            torch.cuda.synchronize(device)
        latencies.append((time.perf_counter() - t0) * 1000.0)

    _, peak_ram_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    peak_vram_mb = (torch.cuda.max_memory_allocated(device) / (1024 * 1024)) if device.type == "cuda" else 0.0

    lat_sorted = sorted(latencies)
    return {
        "latency_ms_mean": round(sum(latencies) / max(1, len(latencies)), 2),
        "latency_ms_p95": round(lat_sorted[int(0.95 * (len(lat_sorted) - 1))], 2) if lat_sorted else 0.0,
        "peak_ram_mb": round(peak_ram_bytes / (1024 * 1024), 2),
        "peak_vram_mb": round(peak_vram_mb, 2),
    }


def evaluate_external_csv(
    model: nn.Module,
    csv_path: str,
    eval_tf,
    device: torch.device,
    temperature: float,
    centroids: np.ndarray,
    class_names: List[str],
) -> Dict[str, Any]:
    if not os.path.isfile(csv_path):
        return {"available": False}

    with open(csv_path, "r", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if not rows:
        return {"available": False}

    model.eval()
    id_true, id_pred, id_confs = [], [], []
    ood_rejected, ood_total = 0, 0
    id_unknown_rejected = 0

    with torch.no_grad():
        for r in rows:
            with Image.open(r["file_path"]) as img:
                x = eval_tf(img.convert("RGB")).unsqueeze(0).to(device)
            logits, feats = extract_backbone_embeddings(model, x)
            cal_probs = F.softmax(logits[0] / temperature, dim=0).cpu().numpy()
            emb = feats[0].cpu().numpy()
            ood_res = evaluate_ood_decision(cal_probs, emb, centroids)

            is_ood = str(r.get("is_ood", "False")).lower() == "true"
            if is_ood:
                ood_total += 1
                if ood_res["is_unknown"] or ood_res["escalate_to_expert"]:
                    ood_rejected += 1
            else:
                cls_idx = int(r["class_index"])
                if cls_idx >= 0:
                    id_true.append(cls_idx)
                    id_pred.append(ood_res["top_class_idx"])
                    id_confs.append(ood_res["calibrated_confidence"])
                    if ood_res["is_unknown"]:
                        id_unknown_rejected += 1

    id_correct = sum(1 for t, p in zip(id_true, id_pred) if t == p)
    metrics = ModelEvaluator.evaluate_classifier(id_true, id_pred, class_names) if id_true else {}
    return {
        "available": True,
        "in_dist_total": len(id_true),
        "in_dist_correct": id_correct,
        "in_dist_accuracy": round(id_correct / max(1, len(id_true)), 4),
        "in_dist_macro_f1": metrics.get("macro_f1", 0.0),
        "in_dist_mean_confidence": round(sum(id_confs) / max(1, len(id_confs)), 4),
        "in_dist_false_unknown_count": id_unknown_rejected,
        "ood_total": ood_total,
        "ood_flagged_unknown_or_escalated": ood_rejected,
        "ood_rejection_rate": round(ood_rejected / max(1, ood_total), 4) if ood_total else None,
    }


def train_and_benchmark_arch(
    arch: str,
    splits_dir: str,
    output_dir: str,
    epochs_head: int = 2,
    epochs_fine: int = 4,
    batch_size: int = 32,
    num_workers: int = 4,
    max_train_samples: Optional[int] = None,
    external_csvs: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    cfg = SUPPORTED_ARCHITECTURES[arch]
    img_size = cfg["img_size"]

    with open(os.path.join(splits_dir, "class_mapping.json"), "r", encoding="utf-8") as f:
        class_map = json.load(f)
    num_classes = class_map["num_classes"]
    class_names = [class_map["idx_to_class"][str(i)] for i in range(num_classes)]

    train_tf, eval_tf = build_transforms(img_size)
    train_ds = ManifestImageDataset(os.path.join(splits_dir, "train.csv"), transform=train_tf, max_samples=max_train_samples)
    val_ds = ManifestImageDataset(os.path.join(splits_dir, "val.csv"), transform=eval_tf)
    test_ds = ManifestImageDataset(os.path.join(splits_dir, "test.csv"), transform=eval_tf)

    sampler = compute_balanced_sampler(train_ds.rows)
    pw = num_workers > 0
    train_loader = DataLoader(train_ds, batch_size=batch_size, sampler=sampler, num_workers=num_workers, pin_memory=True, persistent_workers=pw)
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False, num_workers=num_workers, pin_memory=True, persistent_workers=pw)
    test_loader = DataLoader(test_ds, batch_size=batch_size, shuffle=False, num_workers=num_workers, pin_memory=True, persistent_workers=pw)

    print(f"\n{'='*70}")
    print(f"Training & Benchmarking {arch} on {device} (img_size={img_size}, train={len(train_ds)}, val={len(val_ds)}, test={len(test_ds)})")
    print(f"{'='*70}")

    model = build_classifier(arch, num_classes=num_classes, pretrained=True).to(device)
    param_count = sum(p.numel() for p in model.parameters())
    criterion = nn.CrossEntropyLoss(label_smoothing=0.05)
    scaler = torch.amp.GradScaler("cuda", enabled=(device.type == "cuda"))

    ckpt_path = os.path.join(output_dir, f"{arch}_disease_v3.pt")
    best_val_f1 = -1.0
    best_state = None
    history = []

    t_train_start = time.perf_counter()

    # Phase 1: Freeze backbone and warm up classifier head
    classifier = model.get_classifier()
    classifier_param_ids = {id(p) for p in classifier.parameters()}
    for p in model.parameters():
        p.requires_grad = (id(p) in classifier_param_ids)

    opt_head = torch.optim.AdamW(classifier.parameters(), lr=1e-3, weight_decay=1e-4)
    total_epochs = epochs_head + epochs_fine

    for epoch in range(1, total_epochs + 1):
        if epoch == epochs_head + 1:
            # Phase 2: Unfreeze entire network for full fine-tuning
            for p in model.parameters():
                p.requires_grad = True
            opt = torch.optim.AdamW(model.parameters(), lr=2e-4, weight_decay=1e-4)
            sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=max(1, epochs_fine))
        elif epoch <= epochs_head:
            opt = opt_head
            sched = None

        model.train()
        running_loss = 0.0
        n_batches = 0
        for imgs, labels in train_loader:
            imgs = imgs.to(device, non_blocking=True)
            labels = labels.to(device, non_blocking=True)
            opt.zero_grad(set_to_none=True)
            with torch.amp.autocast(device_type=device.type, enabled=(device.type == "cuda")):
                logits = model(imgs)
                loss = criterion(logits, labels)
            scaler.scale(loss).backward()
            scaler.step(opt)
            scaler.update()
            running_loss += float(loss.item())
            n_batches += 1

        if sched is not None:
            sched.step()

        # Validation evaluation
        val_logits, _, val_labels = evaluate_pytorch_model(model, val_loader, device)
        val_preds = np.argmax(val_logits, axis=1)
        val_eval = ModelEvaluator.evaluate_classifier(val_labels.tolist(), val_preds.tolist(), class_names)
        val_f1 = float(val_eval["macro_f1"])
        val_acc = float(val_eval["accuracy"])
        avg_loss = round(running_loss / max(1, n_batches), 4)

        print(f"  Epoch {epoch}/{total_epochs} | Train Loss: {avg_loss:.4f} | Val Acc: {val_acc*100:.2f}% | Val Macro-F1: {val_f1*100:.2f}%")
        history.append({"epoch": epoch, "train_loss": avg_loss, "val_accuracy": val_acc, "val_macro_f1": val_f1})

        if val_f1 > best_val_f1:
            best_val_f1 = val_f1
            best_state = {k: v.cpu() for k, v in model.state_dict().items()}

    train_duration_sec = round(time.perf_counter() - t_train_start, 2)
    if best_state is not None:
        model.load_state_dict({k: v.to(device) for k, v in best_state.items()})

    # 1. Fit Temperature Scaling strictly on Validation Set
    val_logits, val_feats, val_labels = evaluate_pytorch_model(model, val_loader, device)
    temperature, cal_val_report = fit_temperature_scaling(val_logits, val_labels)

    # 2. Compute class centroids on clean train embeddings (eval transform, no aug) for OOD cosine rejection
    train_eval_ds = ManifestImageDataset(os.path.join(splits_dir, "train.csv"), transform=eval_tf, max_samples=max_train_samples or 15000)
    train_eval_loader = DataLoader(train_eval_ds, batch_size=batch_size, shuffle=False, num_workers=num_workers, pin_memory=True)
    _, train_feats, train_labels = evaluate_pytorch_model(model, train_eval_loader, device)
    centroids = compute_class_centroids(train_feats, train_labels, num_classes)

    # 3. Evaluate on Leakage-Free Held-out Test Set
    test_logits, _, test_labels = evaluate_pytorch_model(model, test_loader, device)
    raw_test_probs = F.softmax(torch.tensor(test_logits), dim=1).numpy()
    cal_test_probs = F.softmax(torch.tensor(test_logits) / temperature, dim=1).numpy()
    test_preds = np.argmax(cal_test_probs, axis=1)

    test_metrics = ModelEvaluator.evaluate_classifier(test_labels.tolist(), test_preds.tolist(), class_names)
    test_cal_before = compute_calibration_metrics(raw_test_probs, test_labels)
    test_cal_after = compute_calibration_metrics(cal_test_probs, test_labels)

    # Weighted F1
    total_support = sum(m["support"] for m in test_metrics["per_class_metrics"].values())
    weighted_f1 = round(
        sum(m["f1_score"] * m["support"] for m in test_metrics["per_class_metrics"].values()) / max(1, total_support),
        4,
    )

    # 4. Latency & Memory Benchmark
    sample_paths = [r["file_path"] for r in test_ds.rows[:50]]
    perf_stats = benchmark_inference_latency(model, sample_paths, eval_tf, device)

    # 5. Evaluate on Independent Test & External Field Datasets
    ind_eval = evaluate_external_csv(
        model, os.path.join(splits_dir, "independent_test.csv"), eval_tf, device, temperature, centroids, class_names
    )
    ext_evals = {}
    for ext_name, ext_csv in (external_csvs or {}).items():
        ext_evals[ext_name] = evaluate_external_csv(
            model, ext_csv, eval_tf, device, temperature, centroids, class_names
        )

    # Save checkpoint bundle
    os.makedirs(output_dir, exist_ok=True)
    torch.save(
        {
            "version": "3.0.0",
            "arch": arch,
            "timm_name": cfg["timm_name"],
            "img_size": img_size,
            "num_classes": num_classes,
            "class_to_idx": class_map["class_to_idx"],
            "idx_to_class": class_map["idx_to_class"],
            "temperature": temperature,
            "class_centroids": centroids,
            "ood_thresholds": {
                "min_confidence": 0.50,
                "max_norm_entropy": 0.65,
                "min_cosine_similarity": 0.48,
                "min_margin": 0.12,
            },
            "state_dict": best_state or {k: v.cpu() for k, v in model.state_dict().items()},
        },
        ckpt_path,
    )
    model_size_mb = round(os.path.getsize(ckpt_path) / (1024 * 1024), 2)

    # Save full confusion matrix & per-class breakdown separately to keep summary compact
    detail_path = os.path.join(output_dir, "benchmarks", f"{arch}_detailed_metrics.json")
    os.makedirs(os.path.dirname(detail_path), exist_ok=True)
    with open(detail_path, "w", encoding="utf-8") as f:
        json.dump(
            {
                "arch": arch,
                "per_class_metrics": test_metrics["per_class_metrics"],
                "confusion_matrix": test_metrics["confusion_matrix"],
                "calibration_bins_after": test_cal_after["bins"],
            },
            f,
            indent=2,
        )

    return {
        "model_id": arch,
        "timm_name": cfg["timm_name"],
        "device_trained": str(device),
        "img_size": img_size,
        "param_count": param_count,
        "checkpoint_size_mb": model_size_mb,
        "checkpoint_path": ckpt_path,
        "train_duration_sec": train_duration_sec,
        "history": history,
        "test_samples": test_metrics["total_test_samples"],
        "accuracy": test_metrics["accuracy"],
        "macro_precision": test_metrics["macro_precision"],
        "macro_recall": test_metrics["macro_recall"],
        "macro_f1": test_metrics["macro_f1"],
        "weighted_f1": weighted_f1,
        "temperature": temperature,
        "calibration_before": {k: v for k, v in test_cal_before.items() if k != "bins"},
        "calibration_after": {k: v for k, v in test_cal_after.items() if k != "bins"},
        "independent_test": ind_eval,
        "external_field_evals": ext_evals,
        "latency_and_memory": perf_stats,
        "detailed_metrics_file": detail_path,
    }


def train_and_benchmark_yolo_cls(
    splits_dir: str,
    output_dir: str,
    epochs: int = 5,
    imgsz: int = 224,
) -> Dict[str, Any]:
    """
    Trains an Ultralytics YOLOv8n-cls model using hardlinks/symlinks from the exact
    leakage-free train.csv and val.csv manifests and evaluates it on test.csv & independent_test.csv.
    """
    from ultralytics import YOLO

    with open(os.path.join(splits_dir, "class_mapping.json"), "r", encoding="utf-8") as f:
        class_map = json.load(f)
    num_classes = class_map["num_classes"]
    class_names = [class_map["idx_to_class"][str(i)] for i in range(num_classes)]
    c2i = class_map["class_to_idx"]

    yolo_ds_dir = os.path.join(splits_dir, "yolo_cls_view")
    if not os.path.isdir(os.path.join(yolo_ds_dir, "train")):
        for split_name in ("train", "val"):
            with open(os.path.join(splits_dir, f"{split_name}.csv"), "r", encoding="utf-8") as f:
                rows = list(csv.DictReader(f))
            for idx, r in enumerate(rows):
                dst_dir = os.path.join(yolo_ds_dir, split_name, r["class_name"])
                os.makedirs(dst_dir, exist_ok=True)
                dst_file = os.path.join(dst_dir, f"{idx}_{os.path.basename(r['file_path'])}")
                if not os.path.exists(dst_file):
                    try:
                        os.link(r["file_path"], dst_file)
                    except Exception:
                        shutil.copy2(r["file_path"], dst_file)

    device_arg = 0 if torch.cuda.is_available() else "cpu"
    t0 = time.perf_counter()
    yolo_cls_weights = os.path.join(BASE_DIR, ".model_cache", "yolo", "yolov8n-cls.pt")
    yolo = YOLO(yolo_cls_weights if os.path.isfile(yolo_cls_weights) else "yolov8n-cls.pt")
    results = yolo.train(
        data=yolo_ds_dir,
        epochs=epochs,
        imgsz=imgsz,
        batch=32,
        device=device_arg,
        project=os.path.join(output_dir, "benchmarks"),
        name="yolov8n_cls_run",
        exist_ok=True,
        verbose=False,
    )
    train_sec = round(time.perf_counter() - t0, 2)

    best_pt = str(getattr(getattr(yolo, "trainer", None), "best", "")) or os.path.join(output_dir, "benchmarks", "yolov8n_cls_run", "weights", "best.pt")
    target_pt = os.path.join(output_dir, "disease_yolov8_cls_v3.pt")
    if os.path.isfile(best_pt):
        shutil.copy2(best_pt, target_pt)
    else:
        target_pt = best_pt

    eval_model = YOLO(target_pt)
    with open(os.path.join(splits_dir, "test.csv"), "r", encoding="utf-8") as f:
        test_rows = list(csv.DictReader(f))

    y_true, y_pred, raw_probs = [], [], []
    latencies = []
    # Map YOLO internal names to canonical class indices
    yolo_names = eval_model.names

    for batch_start in range(0, len(test_rows), 32):
        batch = test_rows[batch_start:batch_start + 32]
        paths = [r["file_path"] for r in batch]
        t_b = time.perf_counter()
        preds = eval_model.predict(paths, imgsz=imgsz, verbose=False, device=device_arg)
        dt_ms = ((time.perf_counter() - t_b) * 1000.0) / max(1, len(batch))
        for r, pred in zip(batch, preds):
            latencies.append(dt_ms)
            probs_vec = pred.probs.data.cpu().numpy()
            # Reorder probabilities to canonical class order
            reordered = np.zeros(num_classes, dtype=np.float32)
            for y_idx, cname in yolo_names.items():
                if cname in c2i:
                    reordered[c2i[cname]] = probs_vec[int(y_idx)]
            raw_probs.append(reordered)
            y_true.append(int(r["class_index"]))
            y_pred.append(int(np.argmax(reordered)))

    raw_probs_np = np.stack(raw_probs, axis=0)
    test_metrics = ModelEvaluator.evaluate_classifier(y_true, y_pred, class_names)
    cal_metrics = compute_calibration_metrics(raw_probs_np, np.array(y_true))

    # Independent test
    with open(os.path.join(splits_dir, "independent_test.csv"), "r", encoding="utf-8") as f:
        ind_rows = [r for r in csv.DictReader(f) if r["is_ood"] == "False"]
    ind_preds = eval_model.predict([r["file_path"] for r in ind_rows], imgsz=imgsz, verbose=False, device=device_arg)
    ind_correct = sum(1 for r, p in zip(ind_rows, ind_preds) if yolo_names[int(p.probs.top1)] == r["class_name"])

    return {
        "model_id": "yolov8n_cls",
        "architecture": "Ultralytics YOLOv8n-cls",
        "checkpoint_path": target_pt,
        "checkpoint_size_mb": round(os.path.getsize(target_pt) / (1024 * 1024), 2) if os.path.isfile(target_pt) else 0.0,
        "train_duration_sec": train_sec,
        "test_samples": test_metrics["total_test_samples"],
        "accuracy": test_metrics["accuracy"],
        "macro_precision": test_metrics["macro_precision"],
        "macro_recall": test_metrics["macro_recall"],
        "macro_f1": test_metrics["macro_f1"],
        "calibration_before": {k: v for k, v in cal_metrics.items() if k != "bins"},
        "independent_test": {
            "in_dist_total": len(ind_rows),
            "in_dist_correct": ind_correct,
            "in_dist_accuracy": round(ind_correct / max(1, len(ind_rows)), 4),
        },
        "latency_and_memory": {
            "latency_ms_mean": round(sum(latencies) / max(1, len(latencies)), 2),
            "latency_ms_p95": round(sorted(latencies)[int(0.95 * (len(latencies) - 1))], 2) if latencies else 0.0,
        },
    }


def main():
    parser = argparse.ArgumentParser(description="Farm Fusion Disease Model Benchmarking Suite")
    parser.add_argument("--splits-dir", default="data/processed/splits_v3")
    parser.add_argument("--output-dir", default="models")
    parser.add_argument("--archs", nargs="+", default=["efficientnet_b3", "convnext_tiny", "dinov2_vits14"])
    parser.add_argument("--epochs-head", type=int, default=2)
    parser.add_argument("--epochs-fine", type=int, default=4)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--num-workers", type=int, default=4)
    parser.add_argument("--yolo-cls", action="store_true")
    parser.add_argument("--yolo-epochs", type=int, default=5)
    parser.add_argument("--yolo-roi", action="store_true")
    parser.add_argument("--yolo-roi-yaml", default="data/processed/yolo_leaf_roi/leaf_roi.yaml")
    parser.add_argument("--yolo-roi-epochs", type=int, default=15)
    args = parser.parse_args()

    external_csvs = {}
    plantdoc_csv = os.path.join(args.splits_dir, "external_plantdoc.csv")
    if os.path.isfile(plantdoc_csv):
        external_csvs["plantdoc"] = plantdoc_csv

    comparison = {"models": {}}
    baseline_path = os.path.join(args.output_dir, "benchmarks", "existing_baseline_report.json")
    if os.path.isfile(baseline_path):
        with open(baseline_path, "r", encoding="utf-8") as f:
            comparison["models"]["legacy_mlp_64x32x71"] = json.load(f)

    if args.yolo_roi and os.path.isfile(args.yolo_roi_yaml):
        from ultralytics import YOLO
        device_arg = 0 if torch.cuda.is_available() else "cpu"
        target_roi = os.path.join(args.output_dir, "disease_yolo_roi.pt")
        t0 = time.perf_counter()
        if not os.path.isfile(target_roi):
            yolo_det_weights = os.path.join(BASE_DIR, ".model_cache", "yolo", "yolov8n.pt")
            yolo_det = YOLO(yolo_det_weights if os.path.isfile(yolo_det_weights) else "yolov8n.pt")
            yolo_det.train(
                data=args.yolo_roi_yaml,
                epochs=args.yolo_roi_epochs,
                imgsz=640,
                batch=16,
                device=device_arg,
                project=os.path.join(args.output_dir, "benchmarks"),
                name="yolov8n_roi_run",
                exist_ok=True,
                verbose=False,
            )
            best_roi = str(getattr(getattr(yolo_det, "trainer", None), "best", "")) or os.path.join(
                BASE_DIR, "runs", "detect", args.output_dir, "benchmarks", "yolov8n_roi_run", "weights", "best.pt"
            )
            if os.path.isfile(best_roi):
                shutil.copy2(best_roi, target_roi)
        val_res = YOLO(target_roi).val(data=args.yolo_roi_yaml, imgsz=640, device=device_arg, verbose=False)
        comparison["yolo_roi_detector"] = {
            "model_id": "yolov8n_leaf_roi",
            "dataset": "PlantDoc bounding boxes (2332 train / 236 val images)",
            "checkpoint_path": target_roi,
            "train_duration_sec": round(time.perf_counter() - t0, 2),
            "precision": round(float(val_res.box.mp), 4),
            "recall": round(float(val_res.box.mr), 4),
            "map50": round(float(val_res.box.map50), 4),
            "map50_95": round(float(val_res.box.map), 4),
        }

    if args.yolo_cls:
        comparison["models"]["yolov8n_cls"] = train_and_benchmark_yolo_cls(
            splits_dir=args.splits_dir,
            output_dir=args.output_dir,
            epochs=args.yolo_epochs,
        )

    for arch in args.archs:
        comparison["models"][arch] = train_and_benchmark_arch(
            arch=arch,
            splits_dir=args.splits_dir,
            output_dir=args.output_dir,
            epochs_head=args.epochs_head,
            epochs_fine=args.epochs_fine,
            batch_size=args.batch_size,
            num_workers=args.num_workers,
            external_csvs=external_csvs,
        )

    out_file = os.path.join(args.output_dir, "benchmarks", "benchmark_comparison.json")
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(comparison, f, indent=2)
    print(f"\nSaved full benchmark comparison to {out_file}")


if __name__ == "__main__":
    main()
