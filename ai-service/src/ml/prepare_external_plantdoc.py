import os
import csv
import json
import hashlib
from typing import Dict, Any

IMAGE_EXTS = (".jpg", ".jpeg", ".png", ".webp", ".bmp")

# Verified mapping from PlantDoc folder taxonomy -> Farm Fusion 53-class canonical taxonomy
# Classes marked None are explicitly out-of-distribution (absent from 53-class disk training set)
PLANTDOC_TO_CANONICAL = {
    "Apple Scab Leaf": ("Apple___Apple_scab", True),
    "Apple leaf": ("Apple___healthy", False),
    "Apple rust leaf": ("Apple___Cedar_apple_rust", False),
    "Bell_pepper leaf": ("Pepper,_bell___healthy", False),
    "Bell_pepper leaf spot": ("Pepper,_bell___Bacterial_spot", False),
    "Blueberry leaf": ("Blueberry___healthy", True),
    "Cherry leaf": ("Cherry_(including_sour)___healthy", False),
    "Corn Gray leaf spot": ("Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot", False),
    "Corn leaf blight": ("Corn_(maize)___Northern_Leaf_Blight", False),
    "Corn rust leaf": ("Corn_(maize)___Common_rust_", False),
    "Peach leaf": ("Peach___healthy", False),
    "Potato leaf early blight": ("Potato___Early_blight", False),
    "Potato leaf late blight": ("Potato___Late_blight", False),
    "Raspberry leaf": ("Raspberry___healthy", True),
    "Soyabean leaf": ("Soybean___healthy", False),
    "Squash Powdery mildew leaf": ("Squash___Powdery_mildew", True),
    "Strawberry leaf": ("Strawberry___healthy", False),
    "Tomato Early blight leaf": ("Tomato___Early_blight", False),
    "Tomato Septoria leaf spot": ("Tomato___Septoria_leaf_spot", False),
    "Tomato leaf": ("Tomato___healthy", False),
    "Tomato leaf bacterial spot": ("Tomato___Bacterial_spot", False),
    "Tomato leaf late blight": ("Tomato___Late_blight", False),
    "Tomato leaf mosaic virus": ("Tomato___Tomato_mosaic_virus", False),
    "Tomato leaf yellow virus": ("Tomato___Tomato_Yellow_Leaf_Curl_Virus", False),
    "Tomato mold leaf": ("Tomato___Leaf_Mold", False),
    "Tomato two spotted spider mites leaf": ("Tomato___Spider_mites Two-spotted_spider_mite", False),
    "grape leaf": ("Grape___healthy", False),
    "grape leaf black rot": ("Grape___Black_rot", False),
}


def build_plantdoc_external_manifest(
    plantdoc_dir: str = "data/external/plantdoc_clean",
    splits_dir: str = "data/processed/splits_v3",
) -> Dict[str, Any]:
    with open(os.path.join(splits_dir, "class_mapping.json"), "r", encoding="utf-8") as f:
        cmap = json.load(f)
    c2i = cmap["class_to_idx"]

    rows = []
    in_dist = 0
    ood = 0
    corrupt = 0

    for split_sub in ("train", "test"):
        split_path = os.path.join(plantdoc_dir, split_sub)
        if not os.path.isdir(split_path):
            continue
        for folder in sorted(os.listdir(split_path)):
            folder_path = os.path.join(split_path, folder)
            if not os.path.isdir(folder_path) or folder not in PLANTDOC_TO_CANONICAL:
                continue
            canonical, is_ood = PLANTDOC_TO_CANONICAL[folder]
            cls_idx = -1 if is_ood else c2i.get(canonical, -1)
            if cls_idx == -1:
                is_ood = True

            for fname in sorted(os.listdir(folder_path)):
                if not fname.lower().endswith(IMAGE_EXTS):
                    continue
                fpath = os.path.abspath(os.path.join(folder_path, fname))
                if os.path.getsize(fpath) == 0:
                    corrupt += 1
                    continue
                md5 = hashlib.md5(open(fpath, "rb").read()).hexdigest()
                rows.append({
                    "file_path": fpath,
                    "plantdoc_split": split_sub,
                    "plantdoc_class": folder,
                    "class_name": canonical,
                    "class_index": cls_idx,
                    "is_ood": is_ood,
                    "md5": md5,
                    "source_dataset": "plantdoc",
                })
                if is_ood:
                    ood += 1
                else:
                    in_dist += 1

    out_csv = os.path.join(splits_dir, "external_plantdoc.csv")
    fields = ["file_path", "plantdoc_split", "plantdoc_class", "class_name", "class_index", "is_ood", "md5", "source_dataset"]
    with open(out_csv, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)

    summary = {
        "out_csv": out_csv,
        "total_images": len(rows),
        "in_distribution_images": in_dist,
        "ood_images": ood,
        "corrupt_skipped": corrupt,
    }
    return summary


if __name__ == "__main__":
    print(json.dumps(build_plantdoc_external_manifest(), indent=2))
