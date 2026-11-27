import os
import math
import random
import json
from typing import List, Dict, Any, Tuple, Optional
from PIL import Image, ImageEnhance, ImageOps

class CropDataPreprocessor:
    """
    Data Preprocessing & Feature Engineering Pipeline for Tabular Agronomic Telemetry.
    Handles data ingestion, missing value imputation, outlier clipping, feature scaling,
    domain-specific agricultural feature engineering, and stratified train/val/test splitting.
    """

    FEATURE_NAMES = [
        "nitrogen",
        "phosphorus",
        "potassium",
        "ph",
        "rainfall_mm",
        "temperature_c",
        "humidity_pct",
        "np_ratio",
        "nk_ratio",
        "aridity_index",
        "nutrient_density",
    ]

    # Calibrated physical boundaries to detect and cap anomalous soil telemetry
    OUTLIER_BOUNDS = {
        "nitrogen": (10.0, 450.0),
        "phosphorus": (5.0, 200.0),
        "potassium": (15.0, 450.0),
        "ph": (3.5, 9.5),
        "rainfall_mm": (100.0, 3500.0),
        "temperature_c": (8.0, 48.0),
        "humidity_pct": (15.0, 99.0),
    }

    def __init__(self, random_seed: int = 42):
        self.random_seed = random_seed
        self.mean_: Dict[str, float] = {}
        self.std_: Dict[str, float] = {}
        self.crop_to_idx: Dict[str, int] = {}
        self.idx_to_crop: Dict[int, str] = {}

    def clip_outliers(self, sample: Dict[str, float]) -> Dict[str, float]:
        """Clips extreme sensor noise to physically plausible agricultural limits."""
        clipped = dict(sample)
        for feat, (low, high) in self.OUTLIER_BOUNDS.items():
            if feat in clipped:
                clipped[feat] = max(low, min(high, float(clipped[feat])))
        return clipped

    def engineer_features(self, sample: Dict[str, float]) -> Dict[str, float]:
        """
        Derives agronomic interaction indicators:
        - N/P ratio (Nitrogen to Phosphorus balance)
        - N/K ratio (Nitrogen to Potassium balance)
        - Aridity Index: rainfall / (temperature + 10)
        - Nutrient Density: (N + P + K) / 3
        """
        feats = self.clip_outliers(sample)
        n = feats.get("nitrogen", 100.0)
        p = max(1.0, feats.get("phosphorus", 30.0))
        k = max(1.0, feats.get("potassium", 100.0))
        temp = feats.get("temperature_c", 25.0)
        rain = feats.get("rainfall_mm", 800.0)

        feats["np_ratio"] = round(n / p, 3)
        feats["nk_ratio"] = round(n / k, 3)
        feats["aridity_index"] = round(rain / (temp + 10.0), 3)
        feats["nutrient_density"] = round((n + p + k) / 3.0, 3)
        return feats

    def fit_scalers(self, samples: List[Dict[str, float]]):
        """Computes mean and standard deviation for Z-score feature standardization."""
        n_samples = len(samples)
        if n_samples == 0:
            raise ValueError("Cannot fit scalers on empty dataset")

        sums = {f: 0.0 for f in self.FEATURE_NAMES}
        for s in samples:
            engineered = self.engineer_features(s)
            for f in self.FEATURE_NAMES:
                sums[f] += engineered.get(f, 0.0)

        self.mean_ = {f: sums[f] / n_samples for f in self.FEATURE_NAMES}

        var_sums = {f: 0.0 for f in self.FEATURE_NAMES}
        for s in samples:
            engineered = self.engineer_features(s)
            for f in self.FEATURE_NAMES:
                diff = engineered.get(f, 0.0) - self.mean_[f]
                var_sums[f] += diff * diff

        self.std_ = {
            f: math.sqrt(var_sums[f] / n_samples) if var_sums[f] > 1e-6 else 1.0
            for f in self.FEATURE_NAMES
        }

    def transform(self, sample: Dict[str, float]) -> List[float]:
        """Transforms a raw telemetry dictionary into a standardized feature vector."""
        engineered = self.engineer_features(sample)
        vector = []
        for f in self.FEATURE_NAMES:
            val = engineered.get(f, self.mean_.get(f, 0.0))
            std = self.std_.get(f, 1.0)
            vector.append((val - self.mean_.get(f, 0.0)) / (std if std > 1e-6 else 1.0))
        return vector

    def generate_synthetic_agronomic_dataset(self, n_samples_per_crop: int = 120) -> List[Dict[str, Any]]:
        """
        Generates calibrated multi-crop synthetic data based on ICAR standards
        for precision training when field CSVs have sparse coverage.
        """
        random.seed(self.random_seed)
        crops = [
            {"name": "Rice (Paddy)", "n": 100, "p": 50, "k": 50, "ph": 6.5, "temp": 26, "rain": 1400, "base_yield": 2.8},
            {"name": "Wheat", "n": 120, "p": 60, "k": 50, "ph": 6.8, "temp": 18, "rain": 650, "base_yield": 2.4},
            {"name": "Maize", "n": 120, "p": 50, "k": 40, "ph": 6.5, "temp": 24, "rain": 750, "base_yield": 2.6},
            {"name": "Cotton", "n": 120, "p": 50, "k": 50, "ph": 7.2, "temp": 28, "rain": 850, "base_yield": 1.4},
            {"name": "Sugarcane", "n": 200, "p": 70, "k": 120, "ph": 6.8, "temp": 30, "rain": 1800, "base_yield": 36.0},
            {"name": "Groundnut", "n": 40, "p": 60, "k": 50, "ph": 6.5, "temp": 27, "rain": 700, "base_yield": 1.2},
            {"name": "Tomato", "n": 140, "p": 80, "k": 100, "ph": 6.5, "temp": 24, "rain": 600, "base_yield": 12.0},
            {"name": "Potato", "n": 150, "p": 80, "k": 120, "ph": 5.8, "temp": 20, "rain": 700, "base_yield": 10.5},
        ]

        self.crop_to_idx = {c["name"]: idx for idx, c in enumerate(crops)}
        self.idx_to_crop = {idx: c["name"] for idx, c in enumerate(crops)}

        dataset = []
        for c in crops:
            for _ in range(n_samples_per_crop):
                # Apply realistic Gaussian variance around agronomic optima
                n = max(15.0, random.gauss(c["n"], 22.0))
                p = max(8.0, random.gauss(c["p"], 12.0))
                k = max(15.0, random.gauss(c["k"], 18.0))
                ph = max(4.2, min(8.8, random.gauss(c["ph"], 0.45)))
                temp = max(10.0, min(42.0, random.gauss(c["temp"], 3.5)))
                rain = max(200.0, random.gauss(c["rain"], 180.0))
                humidity = max(25.0, min(95.0, random.gauss(70.0, 15.0)))

                # Calculate suitability index
                n_diff = abs(n - c["n"]) / 120.0
                p_diff = abs(p - c["p"]) / 80.0
                k_diff = abs(k - c["k"]) / 100.0
                ph_diff = abs(ph - c["ph"]) / 1.5
                temp_diff = abs(temp - c["temp"]) / 12.0
                rain_diff = abs(rain - c["rain"]) / 600.0

                penalty = (n_diff * 0.15 + p_diff * 0.15 + k_diff * 0.15 + ph_diff * 0.2 + temp_diff * 0.15 + rain_diff * 0.2)
                suitability = max(0.08, min(0.98, round(1.0 - penalty, 3)))
                yield_tonnes = round(max(0.2, c["base_yield"] * (0.5 + suitability * 0.5)), 2)

                raw_sample = {
                    "nitrogen": round(n, 1),
                    "phosphorus": round(p, 1),
                    "potassium": round(k, 1),
                    "ph": round(ph, 2),
                    "temperature_c": round(temp, 1),
                    "rainfall_mm": round(rain, 1),
                    "humidity_pct": round(humidity, 1),
                }

                dataset.append({
                    "features": raw_sample,
                    "crop_name": c["name"],
                    "crop_label": self.crop_to_idx[c["name"]],
                    "suitability_score": suitability,
                    "expected_yield_tonnes": yield_tonnes,
                })

        random.shuffle(dataset)
        return dataset

    def split_dataset(
        self,
        dataset: List[Dict[str, Any]],
        train_ratio: float = 0.70,
        val_ratio: float = 0.15,
        test_ratio: float = 0.15,
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
        """Performs stratified train/val/test splitting maintaining class balance."""
        random.seed(self.random_seed)
        by_class: Dict[int, List[Dict[str, Any]]] = {}
        for row in dataset:
            lbl = row["crop_label"]
            by_class.setdefault(lbl, []).append(row)

        train, val, test = [], [], []
        for lbl, rows in by_class.items():
            random.shuffle(rows)
            n = len(rows)
            n_train = int(n * train_ratio)
            n_val = int(n * val_ratio)

            train.extend(rows[:n_train])
            val.extend(rows[n_train:n_train + n_val])
            test.extend(rows[n_train + n_val:])

        random.shuffle(train)
        random.shuffle(val)
        random.shuffle(test)
        return train, val, test


class PlantDiseasePreprocessor:
    """
    Image Preprocessing & Augmentation Pipeline for Plant Leaf Disease Vision.
    Discovers leaf classes, parses directories, performs image transformations,
    applies augmentation (flips, contrast, rotation), and creates train/val/test splits.
    """

    DEFAULT_IMAGE_SIZE = (64, 64)

    def __init__(self, data_root: str, target_size: Tuple[int, int] = (64, 64)):
        self.data_root = data_root
        self.target_size = target_size
        self.class_to_idx: Dict[str, int] = {}
        self.idx_to_class: Dict[int, str] = {}
        self.image_records: List[Dict[str, Any]] = []

    def discover_classes_and_images(self, max_samples_per_class: int = 40, max_classes: Optional[int] = None) -> List[Dict[str, Any]]:
        """Scans dataset directories, indexes classes and limits samples for balanced fast training."""
        if not os.path.exists(self.data_root):
            return []

        # Find best leaf folder root (e.g. train subdirectory if exists)
        scan_root = self.data_root
        candidate_paths = [
            os.path.join(self.data_root, "plant-diseases-dataset", "Plant Diseases Dataset(Augmented)", "Train"),
            os.path.join(self.data_root, "plant-diseases-dataset", "Plant Diseases Dataset(Augmented)", "train"),
            os.path.join(self.data_root, "plant-diseases-dataset", "New Plant Diseases Dataset(Augmented)", "train"),
            os.path.join(self.data_root, "Train"),
            os.path.join(self.data_root, "train"),
        ]
        for cp in candidate_paths:
            if os.path.exists(cp) and os.path.isdir(cp):
                scan_root = cp
                break

        records = []
        # Fast direct directory listing
        all_subdirs = [d for d in os.listdir(scan_root) if os.path.isdir(os.path.join(scan_root, d))]
        # Filter out container folders that have subdirectories instead of direct images
        valid_class_dirs = []
        for d in all_subdirs:
            full_path = os.path.join(scan_root, d)
            # Check if it has image files directly
            has_images = any(f.lower().endswith((".jpg", ".jpeg", ".png")) for f in os.listdir(full_path)[:10])
            if has_images:
                valid_class_dirs.append(d)

        if valid_class_dirs:
            selected_subdirs = sorted(valid_class_dirs)
            if max_classes is not None:
                selected_subdirs = selected_subdirs[:max_classes]

            self.class_to_idx = {cls: idx for idx, cls in enumerate(selected_subdirs)}
            self.idx_to_class = {idx: cls for idx, cls in enumerate(selected_subdirs)}

            for cls in selected_subdirs:
                cls_dir = os.path.join(scan_root, cls)
                all_imgs = [f for f in os.listdir(cls_dir) if f.lower().endswith((".jpg", ".jpeg", ".png"))]
                for img_name in all_imgs[:max_samples_per_class]:
                    records.append({
                        "file_path": os.path.join(cls_dir, img_name),
                        "class_name": cls,
                        "class_index": self.class_to_idx[cls],
                    })
        else:
            # Fallback shallow walk up to 3 levels deep
            for root, dirs, files in os.walk(scan_root):
                class_name = os.path.basename(root)
                image_files = [f for f in files if f.lower().endswith((".jpg", ".jpeg", ".png"))]
                if image_files and class_name not in self.class_to_idx:
                    if max_classes is not None and len(self.class_to_idx) >= max_classes:
                        break
                    idx = len(self.class_to_idx)
                    self.class_to_idx[class_name] = idx
                    self.idx_to_class[idx] = class_name
                    for img_name in image_files[:max_samples_per_class]:
                        records.append({
                            "file_path": os.path.join(root, img_name),
                            "class_name": class_name,
                            "class_index": idx,
                        })

        self.image_records = records
        return records

    @staticmethod
    def preprocess_pil_image(img: Image.Image, target_size: Tuple[int, int] = (64, 64)) -> Optional[List[float]]:
        """Preprocesses a PIL Image in memory into normalized pixel array."""
        try:
            img = img.convert("RGB")
            img = img.resize(target_size, Image.Resampling.BILINEAR)
            pixels = list(img.getdata())
            normalized = []
            for r, g, b in pixels:
                normalized.append(round((r / 255.0 - 0.485) / 0.229, 4))
                normalized.append(round((g / 255.0 - 0.456) / 0.224, 4))
                normalized.append(round((b / 255.0 - 0.406) / 0.225, 4))
            return normalized
        except Exception:
            return None

    @staticmethod
    def preprocess_image(image_path: str, target_size: Tuple[int, int] = (64, 64), augment: bool = False) -> Optional[List[float]]:
        """
        Loads image, resizes, normalizes pixels to [0.0, 1.0], and optionally applies
        data augmentation (random horizontal flip, rotation, contrast jitter).
        Returns a normalized 1D/flattened or RGB channel vector.
        """
        try:
            with Image.open(image_path) as img:
                img = img.convert("RGB")
                if augment:
                    # Random horizontal flip
                    if random.random() > 0.5:
                        img = ImageOps.mirror(img)
                    # Random rotation -15 to +15 deg
                    rot_deg = random.uniform(-15.0, 15.0)
                    img = img.rotate(rot_deg)
                    # Contrast adjustment
                    enhancer = ImageEnhance.Contrast(img)
                    img = enhancer.enhance(random.uniform(0.85, 1.2))

                # Resize to target dimension
                img = img.resize(target_size, Image.Resampling.BILINEAR)

                # Extract normalized RGB pixel values
                pixels = list(img.getdata())
                # Standard ImageNet normalization: (val/255.0 - mean) / std
                normalized = []
                for r, g, b in pixels:
                    normalized.append(round((r / 255.0 - 0.485) / 0.229, 4))
                    normalized.append(round((g / 255.0 - 0.456) / 0.224, 4))
                    normalized.append(round((b / 255.0 - 0.406) / 0.225, 4))
                return normalized
        except Exception:
            return None

    def split_records(
        self,
        records: List[Dict[str, Any]],
        train_ratio: float = 0.70,
        val_ratio: float = 0.15,
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
        """Partitions image file records into train, validation, and holdout test splits."""
        by_class: Dict[int, List[Dict[str, Any]]] = {}
        for r in records:
            by_class.setdefault(r["class_index"], []).append(r)

        train, val, test = [], [], []
        for idx, items in by_class.items():
            random.shuffle(items)
            n = len(items)
            n_train = int(n * train_ratio)
            n_val = int(n * val_ratio)

            train.extend(items[:n_train])
            val.extend(items[n_train:n_train + n_val])
            test.extend(items[n_train + n_val:])

        random.shuffle(train)
        random.shuffle(val)
        random.shuffle(test)
        return train, val, test
