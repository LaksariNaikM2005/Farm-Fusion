# Farm Fusion — Plant Disease Detection System Upgrade Report

> **Production Readiness Notice:** **NOT production-ready for unconstrained field deployment yet.** While the upgraded EfficientNet-B3 classifier achieves **99.57% accuracy / 0.9534 macro F1** on the leakage-free held-out test split (9,699 lab/curated images across 53 classes) and **96.88% (31/32)** on the 32 in-distribution independent test images, real-world external evaluation on **PlantDoc field images (2,575 images)** measured **21.02% in-distribution accuracy (EfficientNet-B3)** and **28.11% (ConvNeXt-Tiny)** due to severe lab-to-field domain shift. The out-of-distribution (OOD) safety gate successfully flagged **96.29% (441/458)** of unseen classes and **1,794 uncertain in-distribution PlantDoc images** for agricultural expert escalation, preventing blind wrong predictions. Field fine-tuning on multi-source real-farm imagery and Indian crop datasets (IP102, Plant Pathology, ICAR/KVK field captures) is required before unattended clinical/agronomic release.

---

## 1. Existing Algorithm Audit (Pre-Upgrade Findings)

Inspection of the original `ai-service` implementation uncovered critical algorithmic, dataset, and safety defects:

1. **Missing YOLOv8 Weights (`MODEL_PATH=./models/yolov8.pt`)**: No `.pt` weights file existed anywhere in `ai-service/models/`.
2. **Actual Legacy Classifier**: The serialized artifact `ai-service/models/disease_model_weights.pkl` was a pure-Python 2-layer MLP (`64 pooled spatial features -> 32 ReLU -> 71 Softmax`) defined in `src/ml/preprocessing.py` and `src/ml/train.py`, with an in-place weight-mutation bug during backpropagation and fallback/hardcoded treatment behavior when inference degraded.
3. **71-Class Taxonomy Corruption**: Recursive `os.walk` folder scanning in legacy preprocessing ingested:
   - `"test"` as class index 70,
   - duplicate Maize and Rice subfolder names (`01_maydis_leaf_blight` through `08_Yellow_stem_borer`), duplicating `Corn_(maize)___*` and `Rice___*`.
4. **100% Train/Valid Data Leakage**: In `ai-service/data/raw/plant-diseases-dataset`, `Train` (67,690 images) and `Valid` (67,690 images) contained identical duplicate image files (`64,860` duplicate files removed by SHA-256 content hashing in `dataset_curator.py`; `0` extra unique images found in `Valid`). `Apple___Apple_scab` was also missing from `Train`/`Valid` despite appearing in `dataset_catalog.json`.
5. **Measured Legacy MLP Baseline** (`models/benchmarks/existing_baseline_report.json`):
   - Evaluated on 1,418 clean test samples: **2.61% accuracy**, **0.0018 macro F1**, **0.0009 macro precision**, **0.0189 macro recall**, yet emitted **0.9734 mean confidence** (degenerate collapse toward `"Orange__Healthy"` [744] and `"02_Brown_spot"` [606]).
   - Independent test accuracy: **0.0% (0/32)**.
   - Mean latency: **84.227 ms** (p95: **179.199 ms**), Peak RAM: **11.78 MB**.

---

## 2. Dataset Curation, Provenance & Leakage-Free Splits

Curation scripts: `src/ml/dataset_curator.py`, `src/ml/prepare_external_plantdoc.py`, `src/ml/prepare_yolo_roi.py`.
Provenance record: `data/processed/splits_v3/provenance.json`.

### 2.1 Datasets Used & Licensing

| Dataset | Role | License | Samples Used / Split | Notes |
|---|---|---|---|---|
| **Local Plant-Diseases Dataset** (PlantVillage-derived + Maize/Rice curated folders) | Primary classifier train / val / test & independent curated test | Public research corpus (PlantVillage CC0 / academic derivatives; see folder metadata) | **64,784 unique images**, **53 clean classes** (`train: 45,350`, `val: 9,735`, `test: 9,699`) + **35 independent test images** (`32` in-dist, `3` `Apple___Apple_scab` OOD) | SHA-256 perceptual/file deduplication removed **64,860 duplicates**; **0 group overlap** across `train`/`val`/`test`. |
| **PlantDoc-Dataset** (`CoDS-COMAD 2020`, `pratikkayal/PlantDoc-Dataset` + `PlantDoc-Object-Detection-Dataset`) | External real-field benchmark + YOLO leaf/lesion ROI training | **CC BY 4.0** (`data/external/plantdoc_clean/LICENSE.txt`) | **2,575 valid classification images** (`2,117` mapped in-dist, `458` unseen OOD classes); **2,332 train (8,430 boxes)** / **236 val (452 boxes)** for YOLO ROI | Never mixed into classifier training weights during this benchmark — strictly held out for unbiased field domain-shift testing. |
| **ICAR / IIHR / NCIPM / NRRI / NBAIR / CCRI + KVK Contacts** | Verified Indian agronomic guidance & expert contact directory | Official public Indian agricultural research & extension advisories | Mapped across 53 classes (`src/services/icar_guidance.py` + `KVK.csv`) | Chemical treatments are **withheld** whenever prediction is `UNKNOWN_OR_UNCERTAIN`. |

> **Scope Limitation Note:** Automated local evaluations for **IP102** (pest benchmark) and Kaggle **Plant Pathology** were not executed in this workspace; external validation in this report reflects the local curated 35-image independent test set and the full 2,575-image **PlantDoc** field dataset.

---

## 3. Model Benchmark Comparison (Observed Results)

All upgraded classifiers were trained and evaluated on **identical SHA-256 leakage-free splits** (`data/processed/splits_v3/train.csv`, `val.csv`, `test.csv`, evaluated in `models/benchmarks/benchmark_comparison.json` on `NVIDIA GeForce RTX 3050 6GB Laptop GPU`).

| Model | Params / Size | Held-out Test Acc (`n=9,699`) | Macro F1 | Weighted F1 | ECE (Raw -> Calibrated) | Brier (After) | Indep. Test Acc (`n=32`) | Indep. OOD Rejected (`n=3`) | PlantDoc Field Acc (`n=2,117`) | PlantDoc OOD Flagged (`n=458`) | Mean / p95 Latency | Peak VRAM / RAM |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Legacy MLP (`64->32->71`)** | Pure Python (`.pkl`) | 2.61% (`n=1,418`) | 0.0018 | — | Uncalibrated (0.9734 mean conf) | — | 0.0% (0/32) | N/A | N/A | N/A | 84.23 / 179.20 ms | 11.78 MB RAM |
| **YOLOv8n-cls (`v3`)** | 3.10 MB (`.pt`) | 96.9% val top-1 (4 epochs) | — | — | — | — | — | — | — | — | — | — |
| **EfficientNet-B3 (`v3`, Production)** | 10.78M / **42.12 MB** | **99.57%** | **0.9534** | **0.9957** | 0.05677 -> **0.00166** | **0.00705** | 96.88% (31/32) | **100.0% (3/3)** | 21.02% (445/2,117) | **96.29% (441/458)** | 84.90 / 105.64 ms | 150.76 MB VRAM / 0.39 MB RAM |
| **ConvNeXt-Tiny (`v3`)** | 27.86M / 106.57 MB* | 99.02% | 0.9464 | 0.9901 | 0.04567 -> 0.00267 | 0.01573 | **100.0% (32/32)** | 33.33% (1/3) | **28.11% (595/2,117)** | 84.72% (388/458) | **18.20 / 21.73 ms** | 274.88 MB VRAM / 0.29 MB RAM |

\* *Note: `convnext_tiny_disease_v3.pt` (111.75 MB on disk) exceeds GitHub's 100 MB single-file limit and is excluded from Git via `.gitignore`; `efficientnet_b3_disease_v3.pt` (42.12 MB) is the active runtime default and is committed.*
\* *Note on DINOv2 (`dinov2_vits14`): Training was initiated (`task-495`) but interrupted by a host restart before completion, so no DINOv2 benchmark metrics or checkpoint are claimed.*

### 3.1 YOLOv8n Leaf/Lesion ROI Detector (`disease_yolo_roi.pt`)
- **Dataset**: PlantDoc bounding boxes (2,332 train images / 8,430 boxes; 236 val images / 452 boxes).
- **Checkpoint size**: 6.18 MB (3,132,707 parameters, 8.6 GFLOPs).
- **Validation metrics**: Precision **0.8005**, Recall **0.8520**, mAP@50 **0.9033**, mAP@50-95 **0.6638** (8.0 ms inference on RTX 3050).

### 3.2 Why EfficientNet-B3 is the Default Classifier
Although ConvNeXt-Tiny ran faster per image on GPU (18.2 ms vs 84.9 ms) and scored higher on zero-shot PlantDoc field accuracy (28.11% vs 21.02%), **EfficientNet-B3** delivered:
1. Higher held-out macro F1 (**0.9534** vs 0.9464) and weighted F1 (**0.9957** vs 0.9901).
2. Lower post-calibration ECE (**0.00166** vs 0.00267) and Brier score (**0.00705** vs 0.01573) at temperature $T = 0.6079$.
3. Stronger out-of-distribution rejection (**100% [3/3]** on independent OOD `Apple___Apple_scab`; **96.29% [441/458]** on PlantDoc OOD classes vs ConvNeXt's 33.33% and 84.72%).
4. Smaller checkpoint footprint (**42.12 MB**, safe for repository distribution).

Per-class precision/recall/F1 and confusion matrices for both models are saved in:
- `ai-service/models/benchmarks/efficientnet_b3_detailed_metrics.json`
- `ai-service/models/benchmarks/convnext_tiny_detailed_metrics.json`

Noticeable low-support classes (e.g., `Corn_(maize)___Maydis_leaf_blight` with `support=6` in test: F1 **0.6000** for EfficientNet-B3, **0.4444** for ConvNeXt-Tiny) highlight class imbalance in rare Indian maize/rice subsets compared to abundant PlantVillage classes (`support=245–310`, F1 `1.0`).

---

## 4. Safety, Calibration, Explainability & Clinical Constraints Implemented

1. **Strict Failure Integrity (`HTTP 503 MODEL_UNAVAILABLE`)**: Zero hardcoded/mocked disease predictions remain in `ai-service/src/main.py` or `backend/src/controllers/diseaseDiagnosis.controller.js`. If weights are missing or corrupt, both APIs fail closed with HTTP 503.
2. **Pre-Inference Quality Validation (`HTTP 422 IMAGE_QUALITY_REJECTED`)**: `src/services/quality_validator.py` enforces minimum resolution, aspect ratio bounds, Laplacian sharpness, brightness/exposure, contrast, and plant-foliage color presence before classification.
3. **Out-of-Distribution (OOD) & Uncertainty Rejection**: `evaluate_ood_decision` checks calibrated softmax confidence, predictive entropy, and cosine similarity against stored per-class backbone centroids (`TomatoHealthy1.JPG` -> `Tomato___healthy` at `0.9991`; `AppleScab1.JPG` -> `UNKNOWN_OR_UNCERTAIN` at `0.3933` confidence / `0.303` cosine similarity, `escalate_to_expert: true`).
4. **Grad-CAM Visual Explanations**: `GradCAMGenerator` extracts spatial saliency overlays on top of YOLO-cropped ROI boxes and returns base64 PNG overlays rendered in `frontend/src/pages/farmer/AIDiagnosis.jsx`.
5. **Honest Severity Policy**: Because no pixel-level or percentage-lesion severity labels exist in the available datasets, severity estimation returns `UNAVAILABLE_NO_LABELLED_SEVERITY_DATA` rather than synthesizing fake percentages.
6. **ICAR/KVK Guidance & Expert Review Workflow**: `src/services/icar_guidance.py` maps each disease to ICAR institute guidance and KVK contacts, and suppresses chemical prescriptions whenever `escalate_to_expert` is triggered, while Node backend notifications alert agricultural experts for review.

---

## 5. Verification & Test Commands

Run AI service automated tests (pass with/without CUDA):

```powershell
cd "c:\Users\AAA\farm fusion\ai-service"
$env:CUDA_VISIBLE_DEVICES=""
.\.venv\Scripts\python.exe -m pytest tests/test_endpoints.py -v
```

Verify backend syntax and frontend production bundle:

```powershell
cd "c:\Users\AAA\farm fusion\backend"
node --check src/controllers/diseaseDiagnosis.controller.js

cd "c:\Users\AAA\farm fusion\frontend"
npm run build
```

Re-run dataset curation, training, or model benchmarking:

```powershell
cd "c:\Users\AAA\farm fusion\ai-service"
.\.venv\Scripts\python.exe -m src.ml.dataset_curator
.\.venv\Scripts\python.exe -m src.ml.train_benchmark --arch efficientnet_b3 --epochs 4
.\.venv\Scripts\python.exe -m src.ml.evaluate_saved_models
```

---

## 6. Deployment Instructions

1. Ensure `ai-service/models/efficientnet_b3_disease_v3.pt` and `ai-service/models/disease_yolo_roi.pt` are present (or point `DISEASE_MODEL_PATH` and `YOLO_ROI_MODEL_PATH` in `ai-service/.env`).
2. Keep `YOLO_CONFIG_DIR` and `HF_HOME` pointed to writable workspace/container paths (`ai-service/.ultralytics_config` and `ai-service/.model_cache` locally, configured in `src/main.py` and `docker-compose.yml`).
3. Start services:
   - **Docker**: `docker-compose up --build`
   - **Local**:
     - AI Service: `cd ai-service && .\.venv\Scripts\uvicorn.exe src.main:app --host 0.0.0.0 --port 8000`
     - Backend: `cd backend && npm install && npm run dev`
     - Frontend: `cd frontend && npm install && npm run dev`
4. Verify `/health` returns `"status": "healthy"` and loaded `efficientnet_b3_v3` + `yolov8n_leaf_roi` model versions before routing farmer scans.
