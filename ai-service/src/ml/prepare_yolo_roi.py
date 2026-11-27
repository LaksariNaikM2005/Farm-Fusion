import os
import csv
import json
import hashlib
from collections import defaultdict
from typing import Dict, Any


def _sanitize_name(fname: str) -> str:
    rel = fname.replace("?", "_").replace(":", "_")
    if len(rel) > 100:
        ext = os.path.splitext(rel)[1]
        rel = rel[:60] + "_" + hashlib.md5(rel.encode()).hexdigest()[:8] + ext
    return rel


def build_yolo_roi_dataset(
    plantdoc_dir: str = "data/external/plantdoc_clean",
    output_dir: str = "data/processed/yolo_leaf_roi",
) -> Dict[str, Any]:
    """
    Converts PlantDoc human-annotated bounding boxes (train_labels.csv / test_labels.csv)
    into a clean YOLO single-class (`leaf_region`) object detection dataset for
    retaining YOLOv8 as an affected-leaf / ROI localizer.
    """
    os.makedirs(output_dir, exist_ok=True)
    summary = {}

    for split_name, csv_name in [("train", "train_labels.csv"), ("val", "test_labels.csv")]:
        split_img_dir = os.path.join(plantdoc_dir, "train" if split_name == "train" else "test")
        csv_path = os.path.join(plantdoc_dir, csv_name)
        if not os.path.isfile(csv_path):
            continue

        # Index images in split folder
        img_lookup = {}
        for r, _, fs in os.walk(split_img_dir):
            for f in fs:
                if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                    img_lookup[f] = os.path.abspath(os.path.join(r, f))

        boxes_by_img = defaultdict(list)
        with open(csv_path, "r", encoding="utf-8", errors="ignore") as f:
            for row in csv.DictReader(f):
                fname = _sanitize_name(row["filename"])
                if fname not in img_lookup:
                    continue
                try:
                    w = float(row["width"])
                    h = float(row["height"])
                    xmin = max(0.0, min(w, float(row["xmin"])))
                    ymin = max(0.0, min(h, float(row["ymin"])))
                    xmax = max(0.0, min(w, float(row["xmax"])))
                    ymax = max(0.0, min(h, float(row["ymax"])))
                    if w <= 0 or h <= 0 or xmax <= xmin or ymax <= ymin:
                        continue
                    xc = ((xmin + xmax) / 2.0) / w
                    yc = ((ymin + ymax) / 2.0) / h
                    bw = (xmax - xmin) / w
                    bh = (ymax - ymin) / h
                    boxes_by_img[fname].append(f"0 {xc:.6f} {yc:.6f} {bw:.6f} {bh:.6f}")
                except Exception:
                    continue

        out_imgs = os.path.join(output_dir, "images", split_name)
        out_lbls = os.path.join(output_dir, "labels", split_name)
        os.makedirs(out_imgs, exist_ok=True)
        os.makedirs(out_lbls, exist_ok=True)

        total_boxes = 0
        for idx, (fname, lbl_lines) in enumerate(sorted(boxes_by_img.items())):
            src_img = img_lookup[fname]
            stem = f"{idx:05d}_{os.path.splitext(fname)[0][:40]}"
            ext = os.path.splitext(fname)[1]
            dst_img = os.path.join(out_imgs, stem + ext)
            dst_lbl = os.path.join(out_lbls, stem + ".txt")
            if not os.path.exists(dst_img):
                try:
                    os.link(src_img, dst_img)
                except Exception:
                    import shutil
                    shutil.copy2(src_img, dst_img)
            with open(dst_lbl, "w", encoding="utf-8") as lf:
                lf.write("\n".join(lbl_lines))
            total_boxes += len(lbl_lines)

        summary[split_name] = {"images": len(boxes_by_img), "boxes": total_boxes}

    yaml_path = os.path.abspath(os.path.join(output_dir, "leaf_roi.yaml"))
    abs_root = os.path.abspath(output_dir).replace("\\", "/")
    with open(yaml_path, "w", encoding="utf-8") as yf:
        yf.write(
            f"path: {abs_root}\n"
            f"train: images/train\n"
            f"val: images/val\n"
            f"names:\n"
            f"  0: leaf_region\n"
        )
    summary["yaml_path"] = yaml_path
    return summary


if __name__ == "__main__":
    print(json.dumps(build_yolo_roi_dataset(), indent=2))
