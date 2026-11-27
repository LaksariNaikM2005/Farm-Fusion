# Farm Fusion National Agricultural & Allied Institutions Dataset

Verified national dataset of Indian agricultural, horticultural, veterinary, fisheries, agricultural engineering, forestry, soil/water, food technology, and extension institutions (`1270` master records, `180` campus/unit records).

## Reproducible Pipeline

1. Fetch raw sources into `raw_sources/` using scripts in `../../scripts/institutions/`.
2. Run `build_institution_datasets.py` to normalize, deduplicate, export CSV/XLSX/JSON/JSONL/category slices, and generate audit reports.
3. Run `validate_institutions_dataset.py` to verify schema, source provenance, and integrity.
4. Import into MongoDB with `backend/scripts/importInstitutions.js`.