import os
import re
import csv
import json
import hashlib
import random
from collections import defaultdict, Counter
from typing import Dict, List, Tuple, Any, Optional
from PIL import Image

IMAGE_EXTS = (".jpg", ".jpeg", ".png", ".webp", ".bmp")

# Provenance & Licensing Registry for all datasets used in Farm Fusion
DATASET_PROVENANCE_REGISTRY = {
    "plantvillage_augmented": {
        "name": "PlantVillage / New Plant Diseases Dataset (Augmented)",
        "source": "Hughes & Salathe (2015) / Kaggle New Plant Diseases Dataset (Augmented)",
        "url": "https://github.com/spMohanty/PlantVillage-Dataset",
        "license": "CC0 1.0 Public Domain Dedication",
        "domain": "Controlled lab / uniform background leaf images (augmented variants present)",
        "known_issues": [
            "Raw directory Train, Valid, and test folders are exact 100% file duplicates on disk.",
            "Augmented rotations/flips share the same source leaf UUID and must be grouped before splitting to prevent leakage.",
            "Lab-background bias: uniform grey/black backgrounds do not reflect cluttered field lighting.",
            "Apple___Apple_scab is absent from the raw Train/Valid folders on disk despite appearing in legacy dataset_catalog.json.",
        ],
    },
    "indian_maize_rice": {
        "name": "Indian Maize & Rice Leaf Disease + Insect Pest Subsets",
        "source": "Farm Fusion local raw/plant-diseases-dataset (merged Maize & Rice subsets)",
        "url": "Local workspace dataset (ai-service/data/raw/plant-diseases-dataset)",
        "license": "Research / Educational (unverified upstream redistribution license — verify before commercial use)",
        "domain": "Field & semi-controlled crop disease and insect pest images (40-50 images per class)",
        "known_issues": [
            "Small sample size (50 images per class: 40 train / 10 valid in legacy merge).",
            "Nested Train/Maize and Train/Rice folders duplicate images already present in Corn_(maize)___* and Rice___*.",
        ],
    },
    "plantvillage_standard_test": {
        "name": "Independent Test Set (test/new test/test)",
        "source": "Standard Kaggle Plant Diseases 33-35 image evaluation folder",
        "url": "Local workspace (ai-service/data/raw/plant-diseases-dataset/test/new test/test)",
        "license": "CC0 1.0 Public Domain Dedication",
        "domain": "Held-out evaluation images including 3 AppleScab images (OOD relative to 53-class disk taxonomy)",
    },
    "plantdoc": {
        "name": "PlantDoc (Field Plant Disease Classification & Detection)",
        "source": "Singh et al., ACM India CoDS-COMAD 2020 (IIT Gandhinagar)",
        "url": "https://github.com/pratikkayal/PlantDoc-Dataset",
        "license": "CC BY 4.0",
        "domain": "Real-world unconstrained field photographs from internet/agricultural sources",
    },
    "plant_pathology": {
        "name": "Plant Pathology 2020/2021 (FGVC7/FGVC8 Apple Foliar Diseases)",
        "source": "Thapa et al., Cornell University / Kaggle FGVC",
        "url": "https://www.kaggle.com/c/plant-pathology-2020-fgvc7",
        "license": "CC BY 4.0 / Competition Research License",
        "domain": "Real orchard field photographs of Apple Scab, Cedar Apple Rust, and Healthy leaves",
    },
    "ip102": {
        "name": "IP102 (Large-Scale Insect Pest Recognition Benchmark)",
        "source": "Wu et al., CVPR 2019",
        "url": "https://github.com/xpwu95/IP102",
        "license": "Academic Research License (non-commercial research)",
        "domain": "Real field photographs of 102 agricultural insect pest species",
    },
}


def extract_source_group_id(filename: str, class_name: str) -> str:
    """
    Extracts the canonical source leaf identifier from PlantVillage / augmented filenames
    so rotated, flipped, or contrast-augmented siblings are NEVER split across train/val/test.
    """
    stem = os.path.splitext(filename)[0]
    # PlantVillage pattern: <uuid>___<camera_or_tag> or <uuid>_<aug>
    # Example: 0090d05d-d797-4c99-abd4-3b9cb323a5fd___JR_FrgE.S 8727_270deg.JPG
    uuid_match = re.match(r"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})", stem)
    if uuid_match:
        return f"{class_name}::uuid::{uuid_match.group(1).lower()}"

    # Strip common augmentation suffixes
    cleaned = re.sub(
        r"(_(?:90deg|180deg|270deg|flipLR|flipTB|flip|rot\d+|aug\d*|new30degFlipLR|final_masked|copy\s*\d*|\(\d+\)))+$",
        "",
        stem,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"\s+copy(\s+\d+)?$", "", cleaned, flags=re.IGNORECASE).strip()
    return f"{class_name}::stem::{cleaned.lower()}"


def compute_md5(file_path: str) -> str:
    h = hashlib.md5()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def compute_dhash(file_path: str, hash_size: int = 8) -> Optional[str]:
    """Computes a 64-bit difference hash (dHash) to detect near-duplicate / re-encoded images."""
    try:
        with Image.open(file_path) as img:
            gray = img.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.BILINEAR)
            pixels = list(gray.getdata())
        bits = []
        for row in range(hash_size):
            offset = row * (hash_size + 1)
            for col in range(hash_size):
                bits.append("1" if pixels[offset + col] > pixels[offset + col + 1] else "0")
        return hex(int("".join(bits), 2))[2:].zfill(16)
    except Exception:
        return None


def map_independent_test_filename(fname: str, valid_classes: set) -> Tuple[str, bool]:
    """Maps test/new test/test filenames to canonical classes or OOD_UNKNOWN."""
    stem = os.path.splitext(fname)[0].lower()
    mapping = [
        ("applecedarrust", "Apple___Cedar_apple_rust"),
        ("applescab", "Apple___Apple_scab"),
        ("corncommonrust", "Corn_(maize)___Common_rust_"),
        ("potatoearlyblight", "Potato___Early_blight"),
        ("potatolateblight", "Potato___Late_blight"),
        ("potatohealthy", "Potato___healthy"),
        ("soybeanbacterialblight", "Soybean___Bacterial_blight"),
        ("soybeanrust", "Soybean___Rust"),
        ("tomatoearlyblight", "Tomato___Early_blight"),
        ("tomatolateblight", "Tomato___Late_blight"),
        ("tomatohealthy", "Tomato___healthy"),
        ("tomatoyellowcurlvirus", "Tomato___Tomato_Yellow_Leaf_Curl_Virus"),
    ]
    for prefix, canonical in mapping:
        if stem.startswith(prefix):
            is_ood = canonical not in valid_classes
            return canonical, is_ood
    return "UNKNOWN", True


def curate_leakage_free_splits(
    raw_dataset_dir: str = "data/raw/plant-diseases-dataset",
    output_dir: str = "data/processed/splits_v3",
    seed: int = 42,
    train_ratio: float = 0.70,
    val_ratio: float = 0.15,
    verify_hashes: bool = True,
) -> Dict[str, Any]:
    """
    Audits raw dataset directories, removes exact duplicates & container-folder duplication,
    groups augmented PlantVillage siblings by source leaf UUID/stem, and builds strict
    leakage-free stratified train/val/test CSV manifests.
    """
    os.makedirs(output_dir, exist_ok=True)
    rng = random.Random(seed)

    train_dir = os.path.join(raw_dataset_dir, "Plant Diseases Dataset(Augmented)", "Train")
    valid_dir = os.path.join(raw_dataset_dir, "Plant Diseases Dataset(Augmented)", "Valid")
    test_dir = os.path.join(raw_dataset_dir, "test")

    if not os.path.isdir(train_dir):
        raise FileNotFoundError(f"Primary dataset directory not found: {train_dir}")

    # 1. Identify genuine leaf class folders (exclude nested container directories like Maize/, Rice/)
    class_names = []
    skipped_containers = []
    for entry in sorted(os.listdir(train_dir)):
        full_p = os.path.join(train_dir, entry)
        if not os.path.isdir(full_p):
            continue
        direct_imgs = [f for f in os.listdir(full_p) if f.lower().endswith(IMAGE_EXTS)]
        if direct_imgs:
            class_names.append(entry)
        else:
            skipped_containers.append(entry)

    class_to_idx = {c: i for i, c in enumerate(class_names)}
    idx_to_class = {i: c for i, c in enumerate(class_names)}
    valid_class_set = set(class_names)

    # 2. Scan and deduplicate across Train (and verify if Valid/test add any non-duplicate files)
    seen_md5 = {}
    duplicate_files_skipped = 0
    corrupt_files_skipped = 0
    records_by_class: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

    # Scan Train first, then check Valid for any extra non-duplicate files
    candidate_roots = [("Train", train_dir)]
    if os.path.isdir(valid_dir):
        candidate_roots.append(("Valid", valid_dir))

    extra_from_valid = 0
    for split_origin, root_dir in candidate_roots:
        for cls in class_names:
            cls_dir = os.path.join(root_dir, cls)
            if not os.path.isdir(cls_dir):
                continue
            for fname in sorted(os.listdir(cls_dir)):
                if not fname.lower().endswith(IMAGE_EXTS):
                    continue
                fpath = os.path.join(cls_dir, fname)
                try:
                    if os.path.getsize(fpath) == 0:
                        corrupt_files_skipped += 1
                        continue
                    if verify_hashes:
                        md5 = compute_md5(fpath)
                        if md5 in seen_md5:
                            duplicate_files_skipped += 1
                            continue
                        seen_md5[md5] = fpath
                    else:
                        md5 = ""

                    if split_origin == "Valid":
                        extra_from_valid += 1

                    group_id = extract_source_group_id(fname, cls)
                    source_dataset = (
                        "indian_maize_rice"
                        if (cls.startswith("Rice___") or any(k in cls for k in ["Aphid", "Curvularia", "Downy_mildew", "Fall_armyworm", "Maydis", "Turcicum"]))
                        else "plantvillage_augmented"
                    )
                    records_by_class[cls].append({
                        "file_path": os.path.abspath(fpath),
                        "rel_path": os.path.relpath(fpath, start=os.path.dirname(raw_dataset_dir)),
                        "class_name": cls,
                        "class_index": class_to_idx[cls],
                        "source_group": group_id,
                        "md5": md5,
                        "source_dataset": source_dataset,
                    })
                except Exception:
                    corrupt_files_skipped += 1

    # 3. Leakage-free Group-Stratified Split per Class
    train_rows, val_rows, test_rows = [], [], []
    class_stats = {}

    for cls in class_names:
        cls_records = records_by_class[cls]
        groups: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for r in cls_records:
            groups[r["source_group"]].append(r)

        group_keys = sorted(groups.keys())
        rng.shuffle(group_keys)
        n_groups = len(group_keys)

        # Ensure at least 1 group in val and test if >= 3 groups exist
        if n_groups >= 3:
            n_val = max(1, round(n_groups * val_ratio))
            n_test = max(1, round(n_groups * (1.0 - train_ratio - val_ratio)))
            n_train = max(1, n_groups - n_val - n_test)
        elif n_groups == 2:
            n_train, n_val, n_test = 1, 1, 0
        else:
            n_train, n_val, n_test = n_groups, 0, 0

        tr_g = group_keys[:n_train]
        va_g = group_keys[n_train:n_train + n_val]
        te_g = group_keys[n_train + n_val:]

        tr_c = [r for g in tr_g for r in groups[g]]
        va_c = [r for g in va_g for r in groups[g]]
        te_c = [r for g in te_g for r in groups[g]]

        train_rows.extend(tr_c)
        val_rows.extend(va_c)
        test_rows.extend(te_c)

        class_stats[cls] = {
            "class_index": class_to_idx[cls],
            "total_unique_images": len(cls_records),
            "unique_source_groups": n_groups,
            "train_images": len(tr_c),
            "val_images": len(va_c),
            "test_images": len(te_c),
            "train_groups": len(tr_g),
            "val_groups": len(va_g),
            "test_groups": len(te_g),
        }

    # Verify ZERO group overlap and ZERO MD5 overlap between splits
    tr_groups = {r["source_group"] for r in train_rows}
    va_groups = {r["source_group"] for r in val_rows}
    te_groups = {r["source_group"] for r in test_rows}
    assert len(tr_groups & va_groups) == 0, "Group leakage between train and val!"
    assert len(tr_groups & te_groups) == 0, "Group leakage between train and test!"
    assert len(va_groups & te_groups) == 0, "Group leakage between val and test!"

    # 4. Index Independent Test Set (test/new test/test)
    independent_rows = []
    new_test_dir = os.path.join(test_dir, "new test", "test")
    if os.path.isdir(new_test_dir):
        for fname in sorted(os.listdir(new_test_dir)):
            if not fname.lower().endswith(IMAGE_EXTS):
                continue
            fpath = os.path.join(new_test_dir, fname)
            canonical_cls, is_ood = map_independent_test_filename(fname, valid_class_set)
            md5 = compute_md5(fpath) if verify_hashes else ""
            independent_rows.append({
                "file_path": os.path.abspath(fpath),
                "filename": fname,
                "class_name": canonical_cls,
                "class_index": class_to_idx.get(canonical_cls, -1),
                "is_ood": is_ood,
                "md5": md5,
                "source_dataset": "plantvillage_standard_test",
            })

    # Write CSV manifests
    fieldnames = ["file_path", "class_name", "class_index", "source_group", "md5", "source_dataset"]
    for split_name, rows in [("train.csv", train_rows), ("val.csv", val_rows), ("test.csv", test_rows)]:
        rng.shuffle(rows)
        with open(os.path.join(output_dir, split_name), "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            for r in rows:
                writer.writerow({k: r[k] for k in fieldnames})

    ind_fields = ["file_path", "filename", "class_name", "class_index", "is_ood", "md5", "source_dataset"]
    with open(os.path.join(output_dir, "independent_test.csv"), "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=ind_fields)
        writer.writeheader()
        for r in independent_rows:
            writer.writerow(r)

    # Write class mapping
    with open(os.path.join(output_dir, "class_mapping.json"), "w", encoding="utf-8") as f:
        json.dump(
            {
                "version": "3.0.0",
                "num_classes": len(class_names),
                "class_to_idx": class_to_idx,
                "idx_to_class": {str(k): v for k, v in idx_to_class.items()},
                "class_stats": class_stats,
            },
            f,
            indent=2,
        )

    provenance = {
        "schema_version": "3.0.0",
        "split_seed": seed,
        "split_strategy": "MD5-deduplicated + source-leaf-UUID/stem grouped stratified split (0% group or hash overlap across train/val/test)",
        "skipped_container_folders": skipped_containers,
        "duplicate_files_removed": duplicate_files_skipped,
        "extra_unique_images_found_in_valid": extra_from_valid,
        "corrupt_files_skipped": corrupt_files_skipped,
        "totals": {
            "num_classes": len(class_names),
            "unique_images": len(train_rows) + len(val_rows) + len(test_rows),
            "train_images": len(train_rows),
            "val_images": len(val_rows),
            "test_images": len(test_rows),
            "independent_test_images": len(independent_rows),
            "independent_ood_images": sum(1 for r in independent_rows if r["is_ood"]),
        },
        "leakage_checks": {
            "train_val_group_overlap": 0,
            "train_test_group_overlap": 0,
            "val_test_group_overlap": 0,
        },
        "datasets": DATASET_PROVENANCE_REGISTRY,
    }
    with open(os.path.join(output_dir, "provenance.json"), "w", encoding="utf-8") as f:
        json.dump(provenance, f, indent=2)

    return provenance


if __name__ == "__main__":
    summary = curate_leakage_free_splits()
    print(json.dumps({
        "totals": summary["totals"],
        "duplicate_files_removed": summary["duplicate_files_removed"],
        "extra_unique_images_found_in_valid": summary["extra_unique_images_found_in_valid"],
        "skipped_container_folders": summary["skipped_container_folders"],
        "leakage_checks": summary["leakage_checks"],
    }, indent=2))
