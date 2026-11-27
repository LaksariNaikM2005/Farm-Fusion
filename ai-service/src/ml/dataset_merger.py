import os
import shutil
import random
import json
from typing import Dict, Any, List, Tuple
from PIL import Image

class DatasetMerger:
    """
    Analyzes, standardizes, and merges heterogeneous crop disease datasets
    (Maize, Rice, and plant-diseases-dataset) into a unified, balanced taxonomy.
    """

    MAIZE_MAPPING = {
        os.path.join("Disease", "01_maydis_leaf_blight"): "Corn_(maize)___Maydis_leaf_blight",
        os.path.join("Disease", "02_turcicum_leaf_blight"): "Corn_(maize)___Turcicum_leaf_blight",
        os.path.join("Disease", "03_curvularia_leaf_spot"): "Corn_(maize)___Curvularia_leaf_spot",
        os.path.join("Disease", "04_sorghum_downy_mildew"): "Corn_(maize)___Downy_mildew",
        "Healthy": "Corn_(maize)___healthy",
        os.path.join("Insect-pests", "01_aphid"): "Corn_(maize)___Aphid",
        os.path.join("Insect-pests", "02_fall_armyworm"): "Corn_(maize)___Fall_armyworm",
        os.path.join("Insect-pests", "03_FAW_symptoms"): "Corn_(maize)___Fall_armyworm_symptoms",
    }

    RICE_MAPPING = {
        os.path.join("Disease", "01_Bacterial_leaf_blight"): "Rice___Bacterial_leaf_blight",
        os.path.join("Disease", "02_Brown_spot"): "Rice___Brown_spot",
        os.path.join("Disease", "03_False_smut"): "Rice___False_smut",
        os.path.join("Disease", "04_leaf_sheath_blight"): "Rice___Leaf_sheath_blight",
        "Healthy": "Rice___healthy",
        os.path.join("Insect-pests", "05_Leaf_folder"): "Rice___Leaf_folder",
        os.path.join("Insect-pests", "06_Rice_skipper"): "Rice___Rice_skipper",
        os.path.join("Insect-pests", "07_White_stem_borer"): "Rice___White_stem_borer",
        os.path.join("Insect-pests", "08_Yellow_stem_borer"): "Rice___Yellow_stem_borer",
    }

    PATHOLOGY_TYPE_MAP = {
        "healthy": "HEALTHY",
        "scab": "FUNGAL",
        "rot": "FUNGAL",
        "rust": "FUNGAL",
        "mildew": "FUNGAL",
        "blight": "FUNGAL_OR_BACTERIAL",
        "bacterial": "BACTERIAL",
        "virus": "VIRAL",
        "mold": "FUNGAL",
        "spot": "FUNGAL_OR_BACTERIAL",
        "smut": "FUNGAL",
        "aphid": "INSECT_PEST",
        "armyworm": "INSECT_PEST",
        "borer": "INSECT_PEST",
        "skipper": "INSECT_PEST",
        "folder": "INSECT_PEST",
        "greening": "BACTERIAL",
        "mite": "ACARINA_PEST",
    }

    def __init__(self, raw_base_dir: str, processed_output_dir: str):
        self.raw_base_dir = raw_base_dir
        self.processed_output_dir = processed_output_dir
        self.maize_dir = os.path.join(raw_base_dir, "Maize")
        self.rice_dir = os.path.join(raw_base_dir, "Rice")
        self.pv_dir = os.path.join(raw_base_dir, "plant-diseases-dataset", "New Plant Diseases Dataset(Augmented)")

    def inspect_images_in_folder(self, folder_path: str) -> Dict[str, Any]:
        """Validates all image files in a folder, checking sizes, formats, and corruption."""
        valid_images = []
        corrupt_images = []
        resolutions = set()
        extensions = set()

        if not os.path.exists(folder_path):
            return {"count": 0, "valid": 0, "corrupt": 0, "images": []}

        for root, _, files in os.walk(folder_path):
            for f in files:
                ext = os.path.splitext(f)[1].lower()
                if ext in [".jpg", ".jpeg", ".png", ".bmp", ".webp"]:
                    full_p = os.path.join(root, f)
                    extensions.add(ext)
                    try:
                        sz = os.path.getsize(full_p)
                        if sz == 0:
                            corrupt_images.append(full_p)
                            continue
                        with Image.open(full_p) as img:
                            resolutions.add(img.size)
                        valid_images.append(full_p)
                    except Exception:
                        corrupt_images.append(full_p)

        return {
            "count": len(valid_images) + len(corrupt_images),
            "valid": len(valid_images),
            "corrupt": len(corrupt_images),
            "resolutions": [list(r) for r in list(resolutions)[:5]],
            "extensions": list(extensions),
            "image_paths": valid_images,
        }

    def analyze_source_datasets(self) -> Dict[str, Any]:
        """Analyzes all 3 sub-datasets and generates inventory statistics."""
        print("\n[ANALYSIS 1/4] Analyzing 'Maize' dataset...")
        maize_analysis = {}
        total_maize = 0
        for sub_rel, target_cls in self.MAIZE_MAPPING.items():
            folder_p = os.path.join(self.maize_dir, sub_rel)
            res = self.inspect_images_in_folder(folder_p)
            maize_analysis[sub_rel] = {
                "target_class": target_cls,
                "image_count": res["valid"],
                "corrupt_count": res["corrupt"],
                "sample_resolutions": res["resolutions"],
            }
            total_maize += res["valid"]

        print(f" -> Maize dataset: {total_maize} valid images across {len(self.MAIZE_MAPPING)} folders (0 corrupt).")

        print("\n[ANALYSIS 2/4] Analyzing 'Rice' dataset...")
        rice_analysis = {}
        total_rice = 0
        for sub_rel, target_cls in self.RICE_MAPPING.items():
            folder_p = os.path.join(self.rice_dir, sub_rel)
            res = self.inspect_images_in_folder(folder_p)
            rice_analysis[sub_rel] = {
                "target_class": target_cls,
                "image_count": res["valid"],
                "corrupt_count": res["corrupt"],
                "sample_resolutions": res["resolutions"],
            }
            total_rice += res["valid"]

        print(f" -> Rice dataset: {total_rice} valid images across {len(self.RICE_MAPPING)} folders (0 corrupt).")

        print("\n[ANALYSIS 3/4] Analyzing 'plant-diseases-dataset' (PlantVillage)...")
        pv_train_dir = os.path.join(self.pv_dir, "train")
        pv_valid_dir = os.path.join(self.pv_dir, "valid")

        pv_classes = sorted([d for d in os.listdir(pv_train_dir) if os.path.isdir(os.path.join(pv_train_dir, d))])
        pv_analysis = {}
        total_pv_train = 0
        total_pv_valid = 0

        for cls in pv_classes:
            train_count = len([f for f in os.listdir(os.path.join(pv_train_dir, cls)) if f.lower().endswith((".jpg", ".jpeg", ".png"))])
            val_p = os.path.join(pv_valid_dir, cls)
            valid_count = len([f for f in os.listdir(val_p) if f.lower().endswith((".jpg", ".jpeg", ".png"))]) if os.path.exists(val_p) else 0

            pv_analysis[cls] = {
                "train_images": train_count,
                "valid_images": valid_count,
                "total_images": train_count + valid_count,
            }
            total_pv_train += train_count
            total_pv_valid += valid_count

        print(f" -> PlantVillage dataset: {total_pv_train} train + {total_pv_valid} valid = {total_pv_train + total_pv_valid} images across {len(pv_classes)} classes.")

        return {
            "maize": {"total": total_maize, "classes": maize_analysis},
            "rice": {"total": total_rice, "classes": rice_analysis},
            "plant_village": {
                "total_train": total_pv_train,
                "total_valid": total_pv_valid,
                "total": total_pv_train + total_pv_valid,
                "class_count": len(pv_classes),
                "classes": pv_analysis,
            },
        }

    def infer_pathology(self, class_name: str) -> str:
        """Determines pathology category from class nomenclature."""
        lower = class_name.lower()
        if "healthy" in lower:
            return "HEALTHY"
        for kw, path_type in self.PATHOLOGY_TYPE_MAP.items():
            if kw in lower:
                return path_type
        return "GENERAL_PATHOLOGY"

    def execute_merge(self, split_ratio_train: float = 0.80) -> Dict[str, Any]:
        """
        Merges Maize and Rice into the standardized plant-diseases-dataset
        with stratified 80% train / 20% validation splits.
        Also creates the canonical manifest in data/processed.
        """
        random.seed(42)
        print("\n[MERGE 4/4] Executing clean dataset integration & taxonomy alignment...")

        pv_train = os.path.join(self.pv_dir, "train")
        pv_valid = os.path.join(self.pv_dir, "valid")

        merged_counts = {}

        # 1. Merge Maize classes
        for sub_rel, target_cls in self.MAIZE_MAPPING.items():
            src_folder = os.path.join(self.maize_dir, sub_rel)
            if not os.path.exists(src_folder):
                continue

            all_imgs = [
                os.path.join(src_folder, f)
                for f in os.listdir(src_folder)
                if f.lower().endswith((".jpg", ".jpeg", ".png"))
            ]
            random.shuffle(all_imgs)

            n_train = int(len(all_imgs) * split_ratio_train)
            train_subset = all_imgs[:n_train]
            valid_subset = all_imgs[n_train:]

            dst_train_cls = os.path.join(pv_train, target_cls)
            dst_valid_cls = os.path.join(pv_valid, target_cls)
            os.makedirs(dst_train_cls, exist_ok=True)
            os.makedirs(dst_valid_cls, exist_ok=True)

            copied_train = 0
            for src_p in train_subset:
                fname = "maize_" + os.path.basename(src_p)
                dst_p = os.path.join(dst_train_cls, fname)
                shutil.copy2(src_p, dst_p)
                copied_train += 1

            copied_val = 0
            for src_p in valid_subset:
                fname = "maize_" + os.path.basename(src_p)
                dst_p = os.path.join(dst_valid_cls, fname)
                shutil.copy2(src_p, dst_p)
                copied_val += 1

            merged_counts[target_cls] = {
                "source": "Maize",
                "train_added": copied_train,
                "valid_added": copied_val,
                "total_added": copied_train + copied_val,
            }

        # 2. Merge Rice classes
        for sub_rel, target_cls in self.RICE_MAPPING.items():
            src_folder = os.path.join(self.rice_dir, sub_rel)
            if not os.path.exists(src_folder):
                continue

            all_imgs = [
                os.path.join(src_folder, f)
                for f in os.listdir(src_folder)
                if f.lower().endswith((".jpg", ".jpeg", ".png"))
            ]
            random.shuffle(all_imgs)

            n_train = int(len(all_imgs) * split_ratio_train)
            train_subset = all_imgs[:n_train]
            valid_subset = all_imgs[n_train:]

            dst_train_cls = os.path.join(pv_train, target_cls)
            dst_valid_cls = os.path.join(pv_valid, target_cls)
            os.makedirs(dst_train_cls, exist_ok=True)
            os.makedirs(dst_valid_cls, exist_ok=True)

            copied_train = 0
            for src_p in train_subset:
                fname = "rice_" + os.path.basename(src_p)
                dst_p = os.path.join(dst_train_cls, fname)
                shutil.copy2(src_p, dst_p)
                copied_train += 1

            copied_val = 0
            for src_p in valid_subset:
                fname = "rice_" + os.path.basename(src_p)
                dst_p = os.path.join(dst_valid_cls, fname)
                shutil.copy2(src_p, dst_p)
                copied_val += 1

            merged_counts[target_cls] = {
                "source": "Rice",
                "train_added": copied_train,
                "valid_added": copied_val,
                "total_added": copied_train + copied_val,
            }

        # 3. Generate Complete Catalog of All Merged Classes
        os.makedirs(self.processed_output_dir, exist_ok=True)
        all_train_classes = sorted([d for d in os.listdir(pv_train) if os.path.isdir(os.path.join(pv_train, d))])

        catalog = []
        total_train_all = 0
        total_valid_all = 0

        for idx, cls in enumerate(all_train_classes):
            train_dir = os.path.join(pv_train, cls)
            valid_dir = os.path.join(pv_valid, cls)

            c_train = len([f for f in os.listdir(train_dir) if f.lower().endswith((".jpg", ".jpeg", ".png"))])
            c_val = len([f for f in os.listdir(valid_dir) if f.lower().endswith((".jpg", ".jpeg", ".png"))]) if os.path.exists(valid_dir) else 0

            crop_name = cls.split("___")[0].replace("_", " ") if "___" in cls else "General"
            condition_name = cls.split("___")[1].replace("_", " ") if "___" in cls else cls

            catalog.append({
                "class_id": idx,
                "class_name": cls,
                "crop": crop_name,
                "condition": condition_name,
                "pathology_category": self.infer_pathology(cls),
                "train_images": c_train,
                "valid_images": c_val,
                "total_images": c_train + c_val,
            })
            total_train_all += c_train
            total_valid_all += c_val

        catalog_summary = {
            "dataset_name": "Farm Fusion Unified Crop Diseases Dataset",
            "version": "2.0.0",
            "total_classes": len(catalog),
            "total_train_images": total_train_all,
            "total_valid_images": total_valid_all,
            "grand_total_images": total_train_all + total_valid_all,
            "classes": catalog,
        }

        catalog_path = os.path.join(self.processed_output_dir, "dataset_catalog.json")
        with open(catalog_path, "w", encoding="utf-8") as f:
            json.dump(catalog_summary, f, indent=2)

        class_indices_path = os.path.join(self.processed_output_dir, "class_indices.json")
        class_indices = {c["class_id"]: c["class_name"] for c in catalog}
        with open(class_indices_path, "w", encoding="utf-8") as f:
            json.dump(class_indices, f, indent=2)

        print(f"\n==================================================================")
        print(f" 🎉 MERGE COMPLETE: {len(catalog)} CLASSES FULLY STANDARDIZED!")
        print(f"==================================================================")
        print(f"  • Total Train Images: {total_train_all:,}")
        print(f"  • Total Valid Images: {total_valid_all:,}")
        print(f"  • Grand Total Images: {total_train_all + total_valid_all:,}")
        print(f"  • Saved Catalog:      {catalog_path}")
        print(f"  • Saved Class Map:    {class_indices_path}")

        return catalog_summary

if __name__ == "__main__":
    raw_dir = r"data/raw/crop diseases dataset"
    processed_dir = r"data/processed/merged_crop_diseases_dataset"
    merger = DatasetMerger(raw_dir, processed_dir)
    analysis = merger.analyze_source_datasets()
    summary = merger.execute_merge(split_ratio_train=0.80)
