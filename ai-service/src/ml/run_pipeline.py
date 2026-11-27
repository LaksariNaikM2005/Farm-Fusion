import os
import sys
import json
import argparse

# Ensure module path resolution
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

from src.ml.preprocessing import CropDataPreprocessor
from src.ml.train import CropModelTrainer
from src.ml.evaluate import ModelEvaluator
from src.ml.build_module import ModuleBuilder, CropProductionModel
from src.ml.dataset_curator import curate_leakage_free_splits


def run_crop_pipeline(epochs: int = 30, output_dir: str = "models"):
    print("\n" + "=" * 70)
    print("STAGE 1: CROP SUITABILITY & YIELD PREDICTION PIPELINE")
    print("=" * 70)

    preprocessor = CropDataPreprocessor(random_seed=42)
    raw_dataset = preprocessor.generate_synthetic_agronomic_dataset(n_samples_per_crop=150)
    train_data, val_data, test_data = preprocessor.split_dataset(raw_dataset, 0.70, 0.15, 0.15)
    preprocessor.fit_scalers([row["features"] for row in train_data])

    X_train = [preprocessor.transform(r["features"]) for r in train_data]
    y_train_cls = [r["crop_label"] for r in train_data]
    y_train_yield = [r["expected_yield_tonnes"] for r in train_data]
    y_train_suit = [r["suitability_score"] for r in train_data]

    X_val = [preprocessor.transform(r["features"]) for r in val_data]
    y_val_cls = [r["crop_label"] for r in val_data]

    X_test = [preprocessor.transform(r["features"]) for r in test_data]
    y_test_cls = [r["crop_label"] for r in test_data]
    y_test_yield = [r["expected_yield_tonnes"] for r in test_data]

    trainer = CropModelTrainer(
        n_features=len(preprocessor.FEATURE_NAMES),
        n_classes=len(preprocessor.idx_to_crop),
        learning_rate=0.04,
        l2_reg=1e-4,
    )
    trainer.fit(X_train, y_train_cls, y_train_yield, y_train_suit, X_val, y_val_cls, epochs=epochs)

    pred_classes = [max(range(len(trainer.forward_classify(x))), key=lambda k: trainer.forward_classify(x)[k]) for x in X_test]
    pred_yields = [trainer.forward_regress_yield(x) for x in X_test]

    class_names = [preprocessor.idx_to_crop[i] for i in range(len(preprocessor.idx_to_crop))]
    clf_metrics = ModelEvaluator.evaluate_classifier(y_test_cls, pred_classes, class_names)
    reg_metrics = ModelEvaluator.evaluate_regressor(y_test_yield, pred_yields)
    feat_importances = ModelEvaluator.compute_feature_importances(trainer.W_clf, preprocessor.FEATURE_NAMES)

    builder = ModuleBuilder(output_dir=output_dir)
    paths = builder.build_crop_module(
        trainer=trainer,
        preprocessor=preprocessor,
        eval_metrics={"classification": clf_metrics, "regression": reg_metrics, "feature_importance": feat_importances},
    )
    print(f" -> Serialized crop weights: {paths['weights_path']}")


def run_disease_pipeline(data_root: str, epochs_head: int = 2, epochs_fine: int = 4, output_dir: str = "models"):
    print("\n" + "=" * 70)
    print("STAGE 2: LEAKAGE-FREE TRANSFER LEARNING DISEASE PIPELINE (v3.0)")
    print("=" * 70)

    if not os.path.isdir(data_root):
        raise FileNotFoundError(
            f"Disease dataset directory not found at '{data_root}'. "
            "Synthetic image fallback has been removed to guarantee genuine agricultural models."
        )

    splits_dir = "data/processed/splits_v3"
    if not os.path.isfile(os.path.join(splits_dir, "train.csv")):
        print("[1/3] Curating MD5-deduplicated, source-grouped leakage-free splits...")
        curate_leakage_free_splits(raw_dataset_dir=data_root, output_dir=splits_dir)

    from src.ml.train_benchmark import train_and_benchmark_arch
    external_csvs = {}
    plantdoc_csv = os.path.join(splits_dir, "external_plantdoc.csv")
    if os.path.isfile(plantdoc_csv):
        external_csvs["plantdoc"] = plantdoc_csv

    report = train_and_benchmark_arch(
        arch="efficientnet_b3",
        splits_dir=splits_dir,
        output_dir=output_dir,
        epochs_head=epochs_head,
        epochs_fine=epochs_fine,
        external_csvs=external_csvs,
    )
    print(json.dumps({k: v for k, v in report.items() if k != "history"}, indent=2))


def main():
    parser = argparse.ArgumentParser(description="Farm Fusion ML Pipeline v3.0")
    parser.add_argument("--module", choices=["crop", "disease", "all"], default="disease")
    parser.add_argument("--crop-epochs", type=int, default=30)
    parser.add_argument("--epochs-head", type=int, default=2)
    parser.add_argument("--epochs-fine", type=int, default=4)
    parser.add_argument("--data-root", type=str, default="data/raw/plant-diseases-dataset")
    parser.add_argument("--output-dir", type=str, default="models")
    args = parser.parse_args()

    if args.module in ["crop", "all"]:
        run_crop_pipeline(epochs=args.crop_epochs, output_dir=args.output_dir)
    if args.module in ["disease", "all"]:
        run_disease_pipeline(
            data_root=args.data_root,
            epochs_head=args.epochs_head,
            epochs_fine=args.epochs_fine,
            output_dir=args.output_dir,
        )


if __name__ == "__main__":
    main()
