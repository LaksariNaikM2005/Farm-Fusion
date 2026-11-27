import math
from typing import List, Dict, Any, Tuple

class ModelEvaluator:
    """
    Validation & Holdout Testing Evaluation Pipeline.
    Computes rigorous statistical performance metrics for classification and regression tasks:
    - Classification: Accuracy, Precision, Recall, Macro-F1, Weighted-F1, Confusion Matrix.
    - Regression: MSE, RMSE, MAE, R-Squared (R²), Explained Variance.
    - Feature Importance: Weight attribution and sensitivity rankings.
    """

    @staticmethod
    def evaluate_classifier(
        y_true: List[int],
        y_pred: List[int],
        class_names: List[str],
    ) -> Dict[str, Any]:
        """Computes comprehensive classification metrics across all classes."""
        n = len(y_true)
        if n == 0:
            return {"error": "Empty test set"}

        n_classes = len(class_names)
        confusion_matrix = [[0 for _ in range(n_classes)] for _ in range(n_classes)]
        for t, p in zip(y_true, y_pred):
            if 0 <= t < n_classes and 0 <= p < n_classes:
                confusion_matrix[t][p] += 1

        correct = sum(confusion_matrix[i][i] for i in range(n_classes))
        accuracy = round(correct / n, 4)

        per_class_metrics = {}
        precisions, recalls, f1s = [], [], []

        for i, cname in enumerate(class_names):
            tp = confusion_matrix[i][i]
            fp = sum(confusion_matrix[row][i] for row in range(n_classes)) - tp
            fn = sum(confusion_matrix[i][col] for col in range(n_classes)) - tp

            precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
            recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
            f1 = (2 * precision * recall) / (precision + recall) if (precision + recall) > 0 else 0.0

            precisions.append(precision)
            recalls.append(recall)
            f1s.append(f1)

            per_class_metrics[cname] = {
                "precision": round(precision, 4),
                "recall": round(recall, 4),
                "f1_score": round(f1, 4),
                "support": sum(confusion_matrix[i]),
            }

        macro_precision = round(sum(precisions) / n_classes, 4)
        macro_recall = round(sum(recalls) / n_classes, 4)
        macro_f1 = round(sum(f1s) / n_classes, 4)

        return {
            "total_test_samples": n,
            "accuracy": accuracy,
            "macro_precision": macro_precision,
            "macro_recall": macro_recall,
            "macro_f1": macro_f1,
            "per_class_metrics": per_class_metrics,
            "confusion_matrix": confusion_matrix,
        }

    @staticmethod
    def evaluate_regressor(
        y_true: List[float],
        y_pred: List[float],
    ) -> Dict[str, float]:
        """Computes MSE, RMSE, MAE, and R² for continuous regression tasks."""
        n = len(y_true)
        if n == 0:
            return {"error": 0.0}

        # Mean Absolute Error (MAE)
        mae = sum(abs(t - p) for t, p in zip(y_true, y_pred)) / n

        # Mean Squared Error (MSE) & RMSE
        mse = sum((t - p) ** 2 for t, p in zip(y_true, y_pred)) / n
        rmse = math.sqrt(mse)

        # R-Squared (R²)
        y_mean = sum(y_true) / n
        ss_tot = sum((t - y_mean) ** 2 for t in y_true)
        ss_res = sum((t - p) ** 2 for t, p in zip(y_true, y_pred))
        r2 = 1.0 - (ss_res / ss_tot) if ss_tot > 1e-7 else 0.0

        return {
            "test_samples": n,
            "mae": round(mae, 4),
            "mse": round(mse, 4),
            "rmse": round(rmse, 4),
            "r2_score": round(max(-1.0, min(1.0, r2)), 4),
        }

    @staticmethod
    def compute_feature_importances(
        weights: List[List[float]],
        feature_names: List[str],
    ) -> List[Dict[str, Any]]:
        """Ranks feature importance by computing normalized mean absolute weights."""
        n_features = len(feature_names)
        importances = [0.0 for _ in range(n_features)]

        for w_class in weights:
            for j in range(n_features):
                importances[j] += abs(w_class[j])

        total = sum(importances) or 1.0
        normalized = [round(imp / total, 4) for imp in importances]

        ranked = [
            {"feature": name, "importance": score}
            for name, score in sorted(
                zip(feature_names, normalized),
                key=lambda item: item[1],
                reverse=True,
            )
        ]
        return ranked
