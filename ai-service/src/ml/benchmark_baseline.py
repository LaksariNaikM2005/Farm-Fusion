import os
import csv
import json
import time
import tracemalloc
from collections import Counter
from PIL import Image
from src.ml.build_module import PlantDiseaseVisionModel
from src.ml.preprocessing import PlantDiseasePreprocessor
from src.ml.train import DiseaseModelTrainer
from src.ml.evaluate import ModelEvaluator


def benchmark_existing_baseline(
    splits_dir: str = "data/processed/splits_v3",
    weights_path: str = "models/disease_model_weights.pkl",
    classes_path: str = "models/disease_classes.json",
    output_path: str = "models/benchmarks/existing_baseline_report.json",
    max_test_samples: int = 2000,
):
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(os.path.join(splits_dir, "class_mapping.json"), "r", encoding="utf-8") as f:
        clean_map = json.load(f)
    clean_classes = [clean_map["idx_to_class"][str(i)] for i in range(clean_map["num_classes"])]
    clean_c2i = clean_map["class_to_idx"]

    tracemalloc.start()
    t0 = time.perf_counter()
    model = PlantDiseaseVisionModel(classes_path, weights_path)
    load_time_ms = (time.perf_counter() - t0) * 1000.0
    _, peak_load_bytes = tracemalloc.get_traced_memory()

    # Load clean test split
    with open(os.path.join(splits_dir, "test.csv"), "r", encoding="utf-8") as f:
        test_rows = list(csv.DictReader(f))
    if max_test_samples and len(test_rows) > max_test_samples:
        # Stratified subsample for fast pure-Python baseline benchmark
        by_cls = {}
        for r in test_rows:
            by_cls.setdefault(r["class_name"], []).append(r)
        sampled = []
        per_cls = max(1, max_test_samples // len(by_cls))
        for cls_name in sorted(by_cls):
            sampled.extend(by_cls[cls_name][:per_cls])
        test_rows = sampled

    y_true, y_pred, confs = [], [], []
    latencies_ms = []
    pred_name_counts = Counter()

    for row in test_rows:
        t_start = time.perf_counter()
        with Image.open(row["file_path"]) as img:
            pixels = PlantDiseasePreprocessor.preprocess_pil_image(img, (64, 64))
        feats = DiseaseModelTrainer.extract_spatial_features(pixels, feature_dim=model.feature_dim)
        out = model.predict(feats)
        latencies_ms.append((time.perf_counter() - t_start) * 1000.0)

        pred_name = out["diagnosed_disease"]
        pred_name_counts[pred_name] += 1
        y_true.append(int(row["class_index"]))
        # Map predicted name to clean taxonomy (-1 if corrupted/unmapped class like "test" or "01_maydis_leaf_blight")
        y_pred.append(clean_c2i.get(pred_name, -1))
        confs.append(float(out["confidence"]))

    _, peak_infer_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    # Compute exact accuracy including predictions that fell into corrupted classes (-1)
    correct = sum(1 for t, p in zip(y_true, y_pred) if t == p)
    exact_accuracy = round(correct / max(1, len(y_true)), 4)

    # Remap -1 predictions to a dummy index for per-class precision/recall on valid classes
    eval_metrics = ModelEvaluator.evaluate_classifier(y_true, y_pred, clean_classes)
    eval_metrics["accuracy_including_corrupted_preds"] = exact_accuracy

    # Evaluate on 35 independent test images
    with open(os.path.join(splits_dir, "independent_test.csv"), "r", encoding="utf-8") as f:
        ind_rows = list(csv.DictReader(f))
    ind_id = [r for r in ind_rows if r["is_ood"] == "False"]
    ind_correct = 0
    for r in ind_id:
        with Image.open(r["file_path"]) as img:
            pixels = PlantDiseasePreprocessor.preprocess_pil_image(img, (64, 64))
        feats = DiseaseModelTrainer.extract_spatial_features(pixels, feature_dim=model.feature_dim)
        out = model.predict(feats)
        if out["diagnosed_disease"] == r["class_name"]:
            ind_correct += 1

    report = {
        "model_id": "legacy_mlp_64x32x71",
        "architecture": "Pure-Python 2-layer MLP (64 pooled spatial features -> 32 ReLU -> 71 Softmax)",
        "yolo_weights_present": os.path.isfile(os.getenv("MODEL_PATH", "models/disease_yolov8.pt")),
        "legacy_declared_classes": model.n_classes,
        "clean_taxonomy_classes": len(clean_classes),
        "test_samples_evaluated": len(y_true),
        "accuracy": exact_accuracy,
        "macro_precision": eval_metrics["macro_precision"],
        "macro_recall": eval_metrics["macro_recall"],
        "macro_f1": eval_metrics["macro_f1"],
        "mean_confidence": round(sum(confs) / max(1, len(confs)), 4),
        "top_predicted_classes": pred_name_counts.most_common(5),
        "independent_test_in_dist_total": len(ind_id),
        "independent_test_in_dist_correct": ind_correct,
        "independent_test_accuracy": round(ind_correct / max(1, len(ind_id)), 4),
        "latency_ms_mean": round(sum(latencies_ms) / max(1, len(latencies_ms)), 3),
        "latency_ms_p95": round(sorted(latencies_ms)[int(0.95 * len(latencies_ms))], 3),
        "load_time_ms": round(load_time_ms, 2),
        "peak_memory_mb": round(peak_infer_bytes / (1024 * 1024), 2),
    }

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    return report


if __name__ == "__main__":
    rep = benchmark_existing_baseline()
    print(json.dumps(rep, indent=2))
