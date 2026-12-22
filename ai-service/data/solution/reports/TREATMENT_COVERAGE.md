# Plant Disease Treatment Coverage Report

**Generated:** 2026-12-22
**Dataset Classes Covered:** `54` (`53` in `splits_v3` + `Apple___Apple_scab` discovered nested under `Apple___Cedar_apple_rust/`)
**Total Master Records (including `UNKNOWN_OR_UNCERTAIN` fallback):** `55`

## 1. Coverage by Verification Status (54 Dataset Classes)

| Verification Status | Class Count | Share | Policy |
|---|---:|---:|---|
| `CIBRC_LABEL_VERIFIED` | 0 | 0.0% | Verified label PDF checked directly (0 assigned offline) |
| `ICAR_GUIDANCE_VERIFIED` | 20 | 37.0% | ICAR-backed advisory; verify bottle label before spraying |
| `UNIVERSITY_GUIDANCE_VERIFIED` | 12 | 22.2% | TNAU/SAU-backed advisory; verify bottle label before spraying |
| `RELATED_CROP_EVIDENCE_ONLY` | 11 | 20.4% | Chemical spray blocked; cultural & expert guidance only |
| `HISTORICAL_RECOMMENDATION` | 0 | 0.0% | Superseded / restricted — blocked |
| `NOT_VERIFIED` | 0 | 0.0% | Insufficient evidence — blocked |
| `DIAGNOSIS_REQUIRED` | 8 | 14.8% | Insect/mite pests & symptom classes; ETL scouting required |
| `NO_CHEMICAL_CURE` | 3 | 5.6% | Viral / incurable HLB; vector & sanitation management only |

## 2. Coverage by Category (54 Dataset Classes)

| Category | Class Count |
|---|---:|
| Bacterial Disease | 6 |
| Fungal Disease | 23 |
| Healthy | 12 |
| Insect Pest | 6 |
| Mite Pest | 1 |
| Oomycete Disease | 3 |
| Pest Damage Symptoms | 1 |
| Viral Disease | 2 |

## 3. Key Coverage & Safety Highlights

- **100% class coverage:** Every single one of the `54` dataset classes (plus `UNKNOWN_OR_UNCERTAIN`) has a dedicated, non-empty management record in CSV, XLSX, and JSON.
- **Classes with `NO_CHEMICAL_CURE`:** `3` (`Tomato Yellow Leaf Curl Virus`, `Tomato Mosaic Virus`, `Citrus Greening / HLB`).
- **Classes requiring `DIAGNOSIS_REQUIRED` before any chemical spray:** `8` (all insect/mite pests & damage-symptom classes, plus `UNKNOWN_OR_UNCERTAIN` fallback).
- **Classes with `RELATED_CROP_EVIDENCE_ONLY` (chemicals withheld):** `11`.
- **Classes flagged `expert_review_required: true`:** `41` / `54`.
- **Restricted antibiotics blocked:** `Streptocycline` (Streptomycin + Tetracycline) is excluded from all bacterial disease recommendations.
- **Historical restricted fungicides blocked:** `Captafol` is excluded from all apple/maize recommendations.

## 4. Remaining Verification Gap

Download the latest official CIBRC/PPQS *Major Uses of Pesticides* PDF tables and have a qualified agronomist verify each crop-disease-formulation-dose-PHI row before promoting any record from `ICAR_GUIDANCE_VERIFIED` / `UNIVERSITY_GUIDANCE_VERIFIED` to `CIBRC_LABEL_VERIFIED`.
