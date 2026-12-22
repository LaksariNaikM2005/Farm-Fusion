# Farm Fusion — Plant Disease Treatment Solution Data

Source-traceable, farmer-friendly, and safety-gated **treatment solution dataset** for Farm Fusion's plant disease diagnostics pipeline.

This folder contains **only solution data, schemas, official sources, and treatment coverage documentation**. Application code, UI components, tests, runtime logs, and project-wide reports live in their standard monorepo locations.

## Folder Structure

```text
ai-service/data/solution/
├── README.md                           # Folder overview & integration map
├── master/
│   ├── DISEASE_TREATMENT_MASTER.json   # Canonical master database (55 records: 54 classes + UNKNOWN_OR_UNCERTAIN)
│   ├── DISEASE_TREATMENT_MASTER.csv    # Tabular export (55 records)
│   └── DISEASE_TREATMENT_MASTER.xlsx   # Multi-format Excel master workbook
├── reference/
│   ├── disease_aliases.json            # Legacy, nested & common-name alias mappings
│   ├── disease_classes.json            # 54-class inventory, split stats & taxonomy flags
│   ├── pesticide_verification.json     # Reviewed & blocked active ingredients registry
│   └── treatment_recommendations.json  # Plain array export of master treatment records
├── schemas/
│   ├── disease_schema.json             # JSON Schema (Draft 2020-12) for class records
│   └── treatment_schema.json           # JSON Schema (Draft 2020-12) for treatment records
├── sources/
│   ├── SOURCE_REGISTER.md              # 15 official Indian & global reference sources
│   └── SOURCE_VERIFICATION.md          # Verification rules, blocked actives & offline gaps
└── reports/
    └── TREATMENT_COVERAGE.md           # Coverage by verification status & category
```

## Related Module Locations in the Monorepo

| Component | Path |
|---|---|
| Backend service | `backend/src/services/treatment.service.js` |
| Backend safety validator | `backend/src/services/treatmentValidator.service.js` |
| Backend Express routes (`/api/treatments`, `/api/v1/treatments`) | `backend/src/routes/treatment.routes.js` |
| Frontend UI component & styles | `frontend/src/components/treatment/TreatmentPanel.jsx`, `treatment.css` |
| Automated tests | `backend/tests/treatmentDiseaseMapping.test.js`, `treatmentValidation.test.js`, `treatmentApi.test.js` |
| Runtime audit & feedback logs | `data/logs/recommendation_audit.jsonl`, `data/logs/treatment_feedback.jsonl` |
| Project & implementation docs | `docs/technical/PROJECT_ANALYSIS.md`, `docs/technical/TREATMENT_IMPLEMENTATION_REPORT.md` |
| ML dataset audit | `ai-service/docs/DATASET_AUDIT.md` |

## Safety & Verification Policy

- **Never claims `CIBRC_LABEL_VERIFIED`** without checking the current printed official CIBRC/PPQS label PDF (`0` records currently assigned this status offline).
- **Blocked actives:** `Streptocycline` (`Streptomycin + Tetracycline`), `Plantomycin`, and `Captafol` are strictly blocked from recommendations.
- **Confidence gating:** Predictions below `0.72` confidence (or `UNKNOWN_OR_UNCERTAIN` / `isUnknown`) withhold all chemical options and request expert review / clearer image.
- **Category gating:** Viral diseases (`NO_CHEMICAL_CURE`), insect/mite pests & symptom-only classes (`DIAGNOSIS_REQUIRED`), and `RELATED_CROP_EVIDENCE_ONLY` classes never surface chemicals as approved spray prescriptions.
- **Standard fallback message** whenever chemical treatment is withheld/unverified:
  > *"Specific chemical treatment has not been verified for this crop and disease. Please consult your nearest KVK or agricultural officer before applying pesticides."*

## Running Verification Tests

```powershell
node backend/tests/treatmentDiseaseMapping.test.js
node backend/tests/treatmentValidation.test.js
node backend/tests/treatmentApi.test.js
```

Override data or log directories if needed via `TREATMENT_DATA_DIR` and `TREATMENT_LOG_DIR`.
