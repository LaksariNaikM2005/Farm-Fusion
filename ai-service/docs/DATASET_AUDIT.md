# Plant Disease Dataset Audit Report

**Audit Date:** 2026-12-22  
**Raw Dataset Path:** `C:\Users\AAA\farm fusion\ai-service\data\raw\plant-diseases-dataset\Plant Diseases Dataset(Augmented)`  
**Clean Deduplicated Split:** `C:\Users\AAA\farm fusion\ai-service\data\processed\splits_v3`

## 1. Executive Summary

| Metric | Raw `Train` / `Valid` | Clean `splits_v3` |
|---|---:|---:|
| Top-level folders | `55` (incl. `Maize`, `Rice` containers) | `53` clean classes |
| Files in `Train` | `67,690` | `45,350` |
| Files in `Valid` | `67,690` *(100% duplicate of Train)* | `9,735` |
| Held-out `Test` | `67,725` *(leaked duplicate + extra `new test/`)* | `9,699` *(zero overlap)* |
| Total unique images | `64,784` (after MD5 dedup) | `64,784` |
| Duplicate files removed | — | **`64,860`** |
| Train/Val/Test group overlap | ~100% leakage | **`0` / `0` / `0`** |

## 2. Critical Dataset Defects Discovered

1. **100% Train/Valid/Test Duplication:** Raw `Train`, `Valid`, and `classification-ready/test` contain identical filenames and image bytes (including rotated/flipped augmentations like `_90deg`, `_270deg`, `_flipLR`). Splitting after augmentation leaks the exact same leaf across splits.
2. **Hidden Nested Class (`Apple___Apple_scab`):** `2,016` images of `Apple___Apple_scab` are stored inside `Apple___Cedar_apple_rust/Apple___Apple_scab/` in raw `Train`/`Valid` — inflating `Apple___Cedar_apple_rust` count to `3,776` (`1,760` + `2,016`) and excluding `Apple___Apple_scab` from `splits_v3` (`3` images exist in independent test).
3. **Duplicate Container Folders:** `Maize/` (`400` files) and `Rice/` (`452` files) duplicate images already flattened under `Corn_(maize)___*` and `Rice___*`.
4. **Severe Class Imbalance (~50:1):**
   - High-support PlantVillage classes: **`1,590–2,022`** raw images each (e.g., `Soybean___healthy`: `2,022`, `Orange___Haunglongbing_(Citrus_greening)`: `2,010`, `Tomato___Tomato_Yellow_Leaf_Curl_Virus`: `1,961`).
   - Low-support Indian Maize & Rice classes: **`40–41`** raw images each (`16` classes: `Corn_(maize)___Aphid`, `Curvularia_leaf_spot`, `Downy_mildew`, `Fall_armyworm`, `Fall_armyworm_symptoms`, `Maydis_leaf_blight`, `Turcicum_leaf_blight`, plus all `9` `Rice___*` classes).
   - Intermediate classes: `Soybean___Bacterial_blight` (`99`), `Soybean___Rust` (`96`).
5. **Naming Inconsistencies:**
   - `Orange__Healthy` (double underscore, capital `H`) vs standard `___healthy`.
   - `Orange___Haunglongbing_(Citrus_greening)` (misspelling of *Huanglongbing*).
   - `Corn_(maize)___Common_rust_` (trailing underscore).

## 3. High-Risk Ambiguous & Overlapping Class Reviews

| Class Pair / Group | Assessment | Handling in Treatment Module |
|---|---|---|
| `Corn_(maize)___Northern_Leaf_Blight` (`1,908` raw) vs `Corn_(maize)___Turcicum_leaf_blight` (`40` raw) | Same fungal pathogen (*Exserohilum turcicum*), **different visual domains** (PlantVillage lab vs Indian field). Kept as separate classes for traceability and domain-shift awareness. | Both mapped separately and linked via `related_groups` in `disease_aliases.json`. |
| `Corn_(maize)___Fall_armyworm` (`40`) vs `Corn_(maize)___Fall_armyworm_symptoms` (`40`) | Live pest image vs feeding-damage symptom image. Symptoms alone do not prove active larvae or Economic Threshold Level (ETL). | Both marked **`DIAGNOSIS_REQUIRED`**; require whorl scouting before any insecticide consideration. |
| Unspecified leaf spot / blight classes (`Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot`, `Curvularia_leaf_spot`, `Maydis_leaf_blight`, `Grape___Leaf_blight_(Isariopsis_Leaf_Spot)`) | Field lesions frequently resemble other foliar pathogens or nutrient stress. | Documented distinctly; expert confirmation flagged where evidence is limited (`RELATED_CROP_EVIDENCE_ONLY`). |
| `Rice___White_stem_borer` (`41`) vs `Rice___Yellow_stem_borer` (`40`) | Distinct species (*Scirpophaga innotata* vs *S. incertulas*) with overlapping dead-heart / white-ear field symptoms. | Kept separate; both marked **`DIAGNOSIS_REQUIRED`** pending adult moth / egg-mass verification. |
| Tomato Bacterial, Fungal, Oomycete & Viral classes (`10` classes) | Distinct pathogen biology: `Bacterial_spot` (bacterial), `Early_blight`/`Leaf_Mold`/`Septoria_leaf_spot`/`Target_Spot` (fungal), `Late_blight` (oomycete), `TYLCV`/`ToMV` (viral), `Spider_mites` (mite), `healthy`. | Strict category-specific management: viruses marked **`NO_CHEMICAL_CURE`**; bacteria exclude `Streptocycline`; mites marked **`DIAGNOSIS_REQUIRED`**. |

## 4. Model Validation Context

- **Active Backend Default (`efficientnet_b3_disease_v3.pt`):** `99.57%` test accuracy on `splits_v3` (`9,699` images), `0.9534` macro F1, `100%` independent OOD rejection (`3/3` `Apple___Apple_scab`), vs **`21.02%`** zero-shot accuracy on external `PlantDoc` field images.
- **Newly Trained `YOLOv8n-cls` (`runs/classify/farm_fusion_disease/weights/best.pt`, `3.10 MB`):** **`99.29%`** peak val Top-1 (Epoch 28–29), **`99.2%`** held-out `splits_v3` test Top-1 (`100.0%` Top-5) at **`1.1 ms`** inference on RTX 3050.
