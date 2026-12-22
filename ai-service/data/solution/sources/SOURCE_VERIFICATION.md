# Source Verification Audit — Farm Fusion

**Audit Date:** 2026-12-22  
**Regulatory Authority:** Central Insecticides Board & Registration Committee (CIBRC) / Directorate of Plant Protection, Quarantine & Storage (PPQS), GoI

## 1. Verification Status Definitions & Current Counts

| Status | Dataset Classes | + Fallback | Chemical Spray Allowed in UI? | Meaning |
|---|---:|---:|---|---|
| `CIBRC_LABEL_VERIFIED` | 0 | 0 | Yes (after printed label check) | Current official crop-specific CIBRC label PDF checked directly |
| `ICAR_GUIDANCE_VERIFIED` | 20 | 20 | Yes, with label-verification warning | Backed by ICAR institute advisory; verify bottle label & PHI |
| `UNIVERSITY_GUIDANCE_VERIFIED` | 12 | 12 | Yes, with label-verification warning | Backed by TNAU/SAU compendium; verify CIBRC registration & PHI |
| `RELATED_CROP_EVIDENCE_ONLY` | 11 | 11 | **No (blocked)** | Evidence only from related crops or limited documentation |
| `HISTORICAL_RECOMMENDATION` | 0 | 0 | **No (blocked)** | Legacy/superseded/restricted guidance |
| `NOT_VERIFIED` | 0 | 0 | **No (blocked)** | Insufficient documented evidence |
| `DIAGNOSIS_REQUIRED` | 8 | 9 | **No (blocked until ETL / expert confirmation)** | Insect/mite pests, damage symptoms, or `UNKNOWN_OR_UNCERTAIN` |
| `NO_CHEMICAL_CURE` | 3 | 3 | **No (blocked)** | Viral diseases & HLB; prevention/sanitation/vector control only |
| **Total** | **54** | **55** | **14 displayable / 41 gated** | **100% dataset coverage** |

## 2. Blocked & Restricted Active Ingredients

| Active Ingredient | Regulatory Status | Action in Module |
|---|---|---|
| Streptomycin sulphate + Tetracycline hydrochloride (`Streptocycline` / `Plantomycin`) | Prohibition proposed (MoA&FW Draft Order S.O. 5295(E), Dec 2021) & AMR risk; FSSAI Oct 2024 streptomycin restriction in animal food production | **Strictly blocked** in master JSON (`0` leaks verified) AND blocked at runtime by `treatment_validator.js` |
| `Captafol` | Historical university page entry; restricted/banned for general agricultural use in India | **Strictly blocked** in master JSON (`0` leaks verified) AND blocked at runtime by `treatment_validator.js` |

## 3. Master File Safety Audit (Verified 2026-12-22)

- **Blocked active leaks inside `chemical_management`:** `0`
- **Records with `chemical_management` entries:** `21`
  - **`14`** marked `chemical_verified_for_display: true` (fungal/oomycete/healthy-verified guidance backed by ICAR/SAU).
  - **`7`** pest/mite/symptom records gated with `verification_status: "DIAGNOSIS_REQUIRED"` and `chemical_verified_for_display: false` — withheld from approved spray display until field scouting / ETL confirmation.
- **Records with empty `dose` left intentionally blank (not fabricated):** `16` of `41` chemical entries (`25` entries contain source-documented doses).
- **Cross-crop transfer rule:** No treatment is automatically copied from tomato → bell pepper or peach → cherry.

## 4. Documented Limitations & Next Steps to Reach `CIBRC_LABEL_VERIFIED`

1. Full official CIBRC/PPQS *Major Uses of Pesticides* PDF tables must be downloaded directly from `https://ppqs.gov.in/divisions/cib-rc/major-uses-of-pesticides`.
2. A qualified Indian agronomist should confirm each crop × disease × active ingredient × formulation × dose × PHI row against the latest gazetted label before promoting any record from `ICAR_GUIDANCE_VERIFIED` or `UNIVERSITY_GUIDANCE_VERIFIED` to `CIBRC_LABEL_VERIFIED`.
3. Specific revision dates for portal homepages remain `null` until exact dated circulars/PDFs are archived locally.
