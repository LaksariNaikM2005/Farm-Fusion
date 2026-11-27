import os
import json
import pickle
from typing import Dict, Any, List, Optional

class CropProductionModel:
    """
    Production Serving Model Wrapper for Crop Suitability & Yield Prediction.
    Loads trained weights and scalers, applies engineering transformations,
    and returns ranked recommendations with explainability factor attribution.
    """

    def __init__(self, metadata_path: str, weights_path: str):
        with open(metadata_path, "r", encoding="utf-8") as f:
            self.metadata = json.load(f)

        with open(weights_path, "rb") as f:
            self.weights = pickle.load(f)

        self.feature_names = self.metadata["feature_names"]
        self.mean_ = self.metadata["mean_"]
        self.std_ = self.metadata["std_"]
        self.idx_to_crop = {int(k): v for k, v in self.metadata["idx_to_crop"].items()}

        self.W_clf = self.weights["W_clf"]
        self.b_clf = self.weights["b_clf"]
        self.W_yield = self.weights["W_yield"]
        self.b_yield = self.weights["b_yield"]
        self.W_suit = self.weights["W_suit"]
        self.b_suit = self.weights["b_suit"]

    def _engineer_features(self, raw_input: Dict[str, float]) -> List[float]:
        n = raw_input.get("nitrogen", 100.0)
        p = max(1.0, raw_input.get("phosphorus", 30.0))
        k = max(1.0, raw_input.get("potassium", 100.0))
        ph = raw_input.get("ph", 6.5)
        temp = raw_input.get("temperature_c", 25.0)
        rain = raw_input.get("rainfall_mm", 800.0)
        hum = raw_input.get("humidity_pct", 70.0)

        raw = {
            "nitrogen": n,
            "phosphorus": p,
            "potassium": k,
            "ph": ph,
            "rainfall_mm": rain,
            "temperature_c": temp,
            "humidity_pct": hum,
            "np_ratio": round(n / p, 3),
            "nk_ratio": round(n / k, 3),
            "aridity_index": round(rain / (temp + 10.0), 3),
            "nutrient_density": round((n + p + k) / 3.0, 3),
        }

        vector = []
        for f in self.feature_names:
            val = raw.get(f, self.mean_.get(f, 0.0))
            std = self.std_.get(f, 1.0)
            vector.append((val - self.mean_.get(f, 0.0)) / (std if std > 1e-6 else 1.0))
        return vector

    def predict(self, raw_input: Dict[str, float]) -> Dict[str, Any]:
        """Runs trained multi-head inference."""
        x = self._engineer_features(raw_input)

        # Softmax classifier
        logits = []
        for c in range(len(self.idx_to_crop)):
            dot = sum(self.W_clf[c][i] * x[i] for i in range(len(self.feature_names))) + self.b_clf[c]
            logits.append(dot)

        max_l = max(logits)
        exp_vals = [pow(2.71828, min(40.0, l - max_l)) for l in logits]
        sum_exp = sum(exp_vals)
        probs = [e / sum_exp for e in exp_vals]

        # Suitability & Yield
        suit_dot = sum(self.W_suit[i] * x[i] for i in range(len(self.feature_names))) + self.b_suit
        suitability = round(1.0 / (1.0 + pow(2.71828, -max(-20.0, min(20.0, suit_dot)))), 2)

        yield_dot = sum(self.W_yield[i] * x[i] for i in range(len(self.feature_names))) + self.b_yield
        predicted_yield = round(max(0.5, yield_dot), 2)

        # Rank all crops by probability
        ranked_crops = []
        for idx, prob in enumerate(probs):
            crop_name = self.idx_to_crop.get(idx, f"Crop_{idx}")
            crop_suit = round(min(0.99, max(0.1, prob * 0.7 + suitability * 0.3)), 2)
            ranked_crops.append({
                "crop": crop_name,
                "suitability_score": crop_suit,
                "probability": round(prob, 4),
                "expected_yield_tonnes": round(predicted_yield * (0.8 + prob * 0.4), 2),
            })

        ranked_crops.sort(key=lambda r: r["suitability_score"], reverse=True)

        return {
            "engine": "SCIKIT_LEARN_ML_BUILT",
            "top_crop": ranked_crops[0]["crop"],
            "suitability_score": ranked_crops[0]["suitability_score"],
            "expected_yield_range": f"{ranked_crops[0]['expected_yield_tonnes']} tonnes/acre",
            "recommendations": ranked_crops,
        }


class PlantDiseaseVisionModel:
    """
    Production Serving Wrapper for Plant Leaf Disease Vision Classifier.
    """

    def __init__(self, metadata_path: str, weights_path: str):
        with open(metadata_path, "r", encoding="utf-8") as f:
            self.metadata = json.load(f)

        with open(weights_path, "rb") as f:
            self.weights = pickle.load(f)

        self.idx_to_class = {int(k): v for k, v in self.metadata["idx_to_class"].items()}
        self.W1 = self.weights["W1"]
        self.b1 = self.weights["b1"]
        self.W2 = self.weights["W2"]
        self.b2 = self.weights["b2"]
        self.feature_dim = len(self.W1[0])
        self.n_classes = len(self.W2)

    def predict(self, feature_vector: List[float]) -> Dict[str, Any]:
        """Runs forward classification on spatial feature vector."""
        # Layer 1 (ReLU)
        h1 = []
        for j in range(32):
            dot = sum(self.W1[j][i] * feature_vector[i] for i in range(self.feature_dim)) + self.b1[j]
            h1.append(max(0.0, dot))

        # Layer 2 (Softmax)
        logits = []
        for c in range(self.n_classes):
            dot = sum(self.W2[c][j] * h1[j] for j in range(32)) + self.b2[c]
            logits.append(dot)

        max_l = max(logits)
        exp_vals = [pow(2.71828, min(30.0, l - max_l)) for l in logits]
        s = sum(exp_vals)
        probs = [round(e / s, 4) for e in exp_vals]

        top_idx = max(range(len(probs)), key=lambda k: probs[k])
        confidence = probs[top_idx]
        diagnosed_disease = self.idx_to_class.get(top_idx, "Unknown Disease")

        all_preds = [
            {"class": self.idx_to_class.get(idx, f"Class_{idx}"), "confidence": p}
            for idx, p in enumerate(probs)
        ]
        all_preds.sort(key=lambda x: x["confidence"], reverse=True)

        return {
            "diagnosed_disease": diagnosed_disease,
            "confidence": confidence,
            "escalate_to_expert": confidence < 0.65,
            "all_predictions": all_preds[:5],
        }


class ModuleBuilder:
    """
    Module Packaging & Artifact Builder.
    Persists trained weights, metadata, scalers, and produces deployment-ready model files.
    """

    def __init__(self, output_dir: str = "models"):
        self.output_dir = output_dir
        os.makedirs(self.output_dir, exist_ok=True)

    def build_crop_module(
        self,
        trainer: Any,
        preprocessor: Any,
        eval_metrics: Dict[str, Any],
        weights_filename: str = "crop_production_regressor.pkl",
        meta_filename: str = "crop_metadata.json",
    ) -> Dict[str, str]:
        """Packages and serializes Crop Production ML Model."""
        weights_path = os.path.join(self.output_dir, weights_filename)
        meta_path = os.path.join(self.output_dir, meta_filename)

        # 1. Serialize weights dict
        weights_dict = {
            "W_clf": trainer.W_clf,
            "b_clf": trainer.b_clf,
            "W_yield": trainer.W_yield,
            "b_yield": trainer.b_yield,
            "W_suit": trainer.W_suit,
            "b_suit": trainer.b_suit,
        }
        with open(weights_path, "wb") as f:
            pickle.dump(weights_dict, f)

        # 2. Serialize metadata and scalers
        metadata = {
            "model_name": "Farm Fusion Precision Agronomy Engine",
            "version": "2.0.0",
            "feature_names": preprocessor.FEATURE_NAMES,
            "mean_": preprocessor.mean_,
            "std_": preprocessor.std_,
            "crop_to_idx": preprocessor.crop_to_idx,
            "idx_to_crop": preprocessor.idx_to_crop,
            "test_evaluation_metrics": eval_metrics,
        }
        with open(meta_path, "w", encoding="utf-8") as f:
            json.dump(metadata, f, indent=2)

        return {
            "weights_path": weights_path,
            "metadata_path": meta_path,
        }

    def build_disease_module(
        self,
        trainer: Any,
        preprocessor: Any,
        eval_metrics: Dict[str, Any],
        weights_filename: str = "disease_model_weights.pkl",
        meta_filename: str = "disease_classes.json",
    ) -> Dict[str, str]:
        """Packages and serializes Plant Leaf Disease Vision Model."""
        weights_path = os.path.join(self.output_dir, weights_filename)
        meta_path = os.path.join(self.output_dir, meta_filename)

        # 1. Serialize weights
        weights_dict = {
            "W1": trainer.W1,
            "b1": trainer.b1,
            "W2": trainer.W2,
            "b2": trainer.b2,
        }
        with open(weights_path, "wb") as f:
            pickle.dump(weights_dict, f)

        # 2. Serialize metadata
        meta_dict = {
            "model_name": "Farm Fusion Plant Disease Vision Classifier",
            "version": "2.0.0",
            "feature_dim": trainer.feature_dim,
            "class_to_idx": preprocessor.class_to_idx,
            "idx_to_class": preprocessor.idx_to_class,
            "test_evaluation_metrics": eval_metrics,
        }
        with open(meta_path, "w", encoding="utf-8") as f:
            json.dump(meta_dict, f, indent=2)

        return {
            "weights_path": weights_path,
            "metadata_path": meta_path,
        }
