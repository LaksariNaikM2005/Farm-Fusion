#!/usr/bin/env python3
"""
Validates all Phase 7 Farm Fusion institutional datasets and category files.
Checks schema completeness, uniqueness, official source URLs, state/category
vocabularies, coordinate sanity, and campus-parent foreign key integrity.
Exits non-zero if any validation failure is detected.
"""

from __future__ import annotations

import csv
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
INST_DIR = ROOT / "datasets" / "institutions"

REQUIRED_FILES = [
    "README.md",
    "institution_master.csv",
    "institution_master.xlsx",
    "institution_master.json",
    "institution_master.jsonl",
    "institution_aliases.csv",
    "institution_campuses.csv",
    "institution_recognition.csv",
    "institution_departments.csv",
    "institution_sources.csv",
    "institution_data_dictionary.md",
    "institution_registry.json",
    "agricultural_universities.csv",
    "agricultural_colleges.csv",
    "icar_institutes.csv",
    "kvks.csv",
    "atari_centres.csv",
    "horticulture_institutes.csv",
    "veterinary_institutes.csv",
    "fisheries_institutes.csv",
    "agricultural_engineering_institutes.csv",
    "forestry_institutes.csv",
    "soil_water_institutes.csv",
    "food_technology_institutes.csv",
    "agricultural_research_institutes.csv",
    "agricultural_extension_institutes.csv",
]

REQUIRED_MASTER_FIELDS = [
    "institution_id",
    "institution_name",
    "institution_name_local",
    "abbreviation",
    "institution_type",
    "institution_category",
    "sub_category",
    "ownership_type",
    "government_affiliation",
    "recognition_authority",
    "recognition_status",
    "recognition_reference",
    "establishment_year",
    "state",
    "district",
    "city",
    "address",
    "pincode",
    "latitude",
    "longitude",
    "official_website",
    "official_email",
    "official_phone",
    "departments",
    "courses",
    "specializations",
    "research_areas",
    "facilities",
    "affiliated_university",
    "parent_organization",
    "source_name",
    "source_url",
    "verification_date",
    "active_status",
    "data_quality_status",
]

VALID_CATEGORIES = {
    "AGRICULTURAL_UNIVERSITY",
    "AGRICULTURAL_RESEARCH",
    "AGRICULTURAL_EXTENSION",
    "HORTICULTURE",
    "VETERINARY_ANIMAL_SCIENCES",
    "FISHERIES_AQUACULTURE",
    "AGRICULTURAL_ENGINEERING",
    "ALLIED_INSTITUTION",
}

VALID_TYPES = {
    "STATE_AGRICULTURAL_UNIVERSITY",
    "CENTRAL_AGRICULTURAL_UNIVERSITY",
    "DEEMED_UNIVERSITY",
    "CENTRAL_UNIVERSITY_FACULTY",
    "PRIVATE_UNIVERSITY",
    "AGRICULTURAL_COLLEGE",
    "ICAR_INSTITUTE",
    "NATIONAL_RESEARCH_CENTRE",
    "NATIONAL_BUREAU",
    "RESEARCH_DIRECTORATE",
    "REGIONAL_RESEARCH_STATION",
    "GOVERNMENT_RESEARCH_CENTRE",
    "KRISHI_VIGYAN_KENDRA",
    "ATARI_CENTRE",
    "EXTENSION_TRAINING_CENTRE",
    "HORTICULTURAL_UNIVERSITY",
    "HORTICULTURAL_COLLEGE",
    "HORTICULTURAL_INSTITUTE",
    "VETERINARY_UNIVERSITY",
    "VETERINARY_COLLEGE",
    "ANIMAL_DAIRY_POULTRY_INSTITUTE",
    "FISHERIES_UNIVERSITY",
    "FISHERIES_COLLEGE",
    "FISHERIES_MARINE_INSTITUTE",
    "AGRICULTURAL_ENGINEERING_COLLEGE",
    "AGRICULTURAL_ENGINEERING_INSTITUTE",
    "FORESTRY_INSTITUTE",
    "SOIL_WATER_INSTITUTE",
    "FOOD_TECHNOLOGY_INSTITUTE",
    "AGRIBUSINESS_MANAGEMENT_INSTITUTE",
    "OTHER_ALLIED_INSTITUTE",
}

VALID_STATES_UTS = {
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh",
    "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka",
    "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram",
    "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
    "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
    "Andaman and Nicobar Islands", "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu", "Delhi",
    "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
}


def main() -> None:
    errors = []

    for fn in REQUIRED_FILES:
        p = INST_DIR / fn
        if not p.exists():
            errors.append(f"Missing required deliverable file: {fn}")
        elif p.stat().st_size == 0:
            errors.append(f"Empty deliverable file: {fn}")

    master_csv = INST_DIR / "institution_master.csv"
    master_json = INST_DIR / "institution_master.json"
    master_jsonl = INST_DIR / "institution_master.jsonl"
    campuses_csv = INST_DIR / "institution_campuses.csv"

    if not master_csv.exists() or not master_json.exists():
        print(json.dumps({"passed": False, "errors": errors}, indent=2))
        sys.exit(1)

    with open(master_csv, "r", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        csv_cols = set(reader.fieldnames or [])
        missing_cols = [c for c in REQUIRED_MASTER_FIELDS if c not in csv_cols]
        if missing_cols:
            errors.append(f"institution_master.csv missing required columns: {missing_cols}")
        csv_rows = list(reader)

    json_rows = json.loads(master_json.read_text(encoding="utf-8"))
    jsonl_rows = [json.loads(line) for line in master_jsonl.read_text(encoding="utf-8").splitlines() if line.strip()]

    if not (len(csv_rows) == len(json_rows) == len(jsonl_rows)):
        errors.append(
            f"Format parity mismatch: csv={len(csv_rows)}, json={len(json_rows)}, jsonl={len(jsonl_rows)}"
        )

    if len(csv_rows) == 0:
        errors.append("institution_master.csv contains 0 rows")

    seen_ids = set()
    seen_name_state = set()
    id_to_row = {}

    for i, r in enumerate(csv_rows):
        iid = (r.get("institution_id") or "").strip()
        name = (r.get("institution_name") or "").strip()
        state = (r.get("state") or "").strip()
        district = (r.get("district") or "").strip()
        cat = (r.get("institution_category") or "").strip()
        src_name = (r.get("source_name") or "").strip()
        src_url = (r.get("source_url") or "").strip()
        rec_status = (r.get("recognition_status") or "").strip()

        if not iid or not name:
            errors.append(f"Row {i}: empty institution_id or institution_name")
        if iid in seen_ids:
            errors.append(f"Duplicate institution_id: {iid}")
        seen_ids.add(iid)
        id_to_row[iid] = r

        norm_key = (" ".join(name.lower().split()), state.lower(), district.lower())
        if norm_key in seen_name_state:
            errors.append(f"Potential duplicate (name, state, district): {norm_key}")
        seen_name_state.add(norm_key)

        if cat not in VALID_CATEGORIES:
            errors.append(f"{iid}: invalid institution_category '{cat}'")
        itype = (r.get("institution_type") or "").strip()
        if itype not in VALID_TYPES:
            errors.append(f"{iid}: invalid institution_type '{itype}'")
        if state and state not in VALID_STATES_UTS:
            errors.append(f"{iid}: non-standard state '{state}'")
        if not src_name or not src_url.startswith(("http://", "https://")):
            errors.append(f"{iid}: invalid or missing official source evidence ({src_name!r}, {src_url!r})")
        if not rec_status:
            errors.append(f"{iid}: missing recognition_status")

        lat_s = (r.get("latitude") or "").strip()
        lon_s = (r.get("longitude") or "").strip()
        if bool(lat_s) != bool(lon_s):
            errors.append(f"{iid}: mismatched latitude/longitude presence")
        elif lat_s and lon_s:
            try:
                lat = float(lat_s)
                lon = float(lon_s)
                if not (5.5 <= lat <= 38.5 and 67.0 <= lon <= 98.5):
                    errors.append(f"{iid}: coordinates outside India bounding box ({lat}, {lon})")
            except ValueError:
                errors.append(f"{iid}: non-numeric coordinates ({lat_s}, {lon_s})")

    with open(campuses_csv, "r", encoding="utf-8-sig") as f:
        campus_rows = list(csv.DictReader(f))
    campus_ids = set()
    for c in campus_rows:
        cid = (c.get("campus_id") or "").strip()
        pid = (c.get("institution_id") or "").strip()
        if not cid or cid in campus_ids:
            errors.append(f"Missing or duplicate campus_id: {cid!r}")
        campus_ids.add(cid)
        if pid not in seen_ids:
            errors.append(f"Campus {cid} references missing parent institution_id {pid}")

    summary = {
        "passed": len(errors) == 0,
        "master_records": len(csv_rows),
        "campus_records": len(campus_rows),
        "states_covered": len({r["state"] for r in csv_rows if r.get("state")}),
        "karnataka_records": sum(1 for r in csv_rows if r.get("state") == "Karnataka"),
        "by_category": dict(Counter(r["institution_category"] for r in csv_rows)),
        "by_recognition_status": dict(Counter(r["recognition_status"] for r in csv_rows)),
        "geolocated_records": sum(1 for r in csv_rows if r.get("latitude") and r.get("longitude")),
        "errors_count": len(errors),
        "errors": errors[:50],
    }
    print(json.dumps(summary, indent=2))
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
