# Farm Fusion Institutional Data Dictionary

| Field | Type | Description |
|---|---|---|
| `institution_id` | String (Unique) | Deterministic ID (`FF-<STATE>-<CAT>-<SEQ>`) |
| `institution_name` | String | Official canonical name from government registry |
| `institution_name_local` | String | Local/regional official name when provided |
| `abbreviation` | String | Standard institutional acronym (e.g. IARI, UASB, IIHR) |
| `institution_type` | Enum | Controlled sub-classification matching MongoDB `Institution` |
| `institution_category` | Enum | 8-tier sector taxonomy matching Farm Fusion categories |
| `ownership_type` | Enum | `PUBLIC_CENTRAL_GOVERNMENT`, `PUBLIC_STATE_GOVERNMENT`, `NGO_ICAR_FUNDED`, `PRIVATE`, `PRIVATE_AIDED`, `PRIVATE_UNAIDED`, `DEEMED_PRIVATE` |
| `recognition_authority` | String | Governing/accrediting body (`ICAR`, `UGC`, `VCI`, `ICFRE`, `MoFPI`, `DoF`, etc.) |
| `recognition_status` | Enum | `VERIFIED`, `PROVISIONAL`, `REQUIRES_VERIFICATION` |
| `latitude` / `longitude` | Float / Empty | Strictly verified WGS84 coordinates (never synthetic) |
| `source_name` / `source_url` | String | Original verifiable official URL & registry name |
| `verification_date` | ISO Date | Date raw official files were collected & verified |