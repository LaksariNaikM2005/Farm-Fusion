import os
import csv
from typing import Dict, Any, List, Optional

# Verified ICAR / IIHR / NCIPM / UAS / KVK Package of Practices Compendium
# Covers all canonical crop pathology categories & healthy maintenance guidelines.
PATHOLOGY_GUIDANCE = {
    "healthy": {
        "authority": "ICAR - National Centre for Integrated Pest Management (NCIPM)",
        "symptoms": [
            "Uniform natural chlorophyll coloration without chlorotic halos, necrotic spots, or wilt lesions",
        ],
        "organic_control": [
            "Continue balanced 4R nutrient stewardship and drip irrigation scheduling",
            "Apply preventive Beejamrit / Jeevamrit or Trichoderma-enriched FYM during basal stage",
        ],
        "chemical_control": [
            "No chemical fungicide or pesticide spray required for healthy foliage",
        ],
        "escalation_advice": "Maintain weekly field scouting for early pest or blight onset.",
    },
    "apple_scab": {
        "authority": "ICAR - Central Institute of Temperate Horticulture (CITH), Srinagar",
        "symptoms": [
            "Olive-green to dark velvety circular lesions on upper and lower leaf surfaces",
            "Severe infection causes leaf yellowing, premature defoliation, and corky fruit scabs",
        ],
        "organic_control": [
            "Collect and compost/destroy fallen infected leaves in autumn to eliminate overwintering ascospores",
            "Spray neem-based bio-formulation or potassium bicarbonate + horticultural soap during early bud break",
        ],
        "chemical_control": [
            "Protective spray of Captan 50% WP @ 2.5g/L or Mancozeb 75% WP @ 2.5g/L at silver-tip to petal-fall stages",
            "Consult local KVK horticulturist before systemic triazole application",
        ],
        "escalation_advice": "Verify orchard spray schedule and pre-harvest interval (PHI) with a temperate horticulture expert.",
    },
    "apple_black_rot": {
        "authority": "ICAR - CITH & SKUAST-K Package of Practices",
        "symptoms": [
            "Purple specks expanding into circular 'frog-eye' lesions with tan centers and purple margins",
            "Canker formation on twigs and firm dark rot on maturing fruits",
        ],
        "organic_control": [
            "Prune out dead twigs, mummified fruits, and fire-blight/canker wood well below visible discoloration",
            "Sanitize pruning shears with 70% alcohol or 1% sodium hypochlorite between cuts",
        ],
        "chemical_control": [
            "Apply Copper Oxychloride 50% WP @ 3g/L or Captan 50% WP @ 2g/L post-pruning and petal fall",
        ],
        "escalation_advice": "Inspect main scaffold branches for sunken cankers; escalate to KVK specialist if bark dieback spreads.",
    },
    "apple_cedar_rust": {
        "authority": "ICAR - Temperate Fruit Pathology Guidelines",
        "symptoms": [
            "Bright yellow-orange circular spots on upper leaf surface with tiny black pycnia",
            "Tube-like aecial projections developing on lower leaf surface",
        ],
        "organic_control": [
            "Remove nearby alternate Juniper/Cedar galls within 300m where feasible before spring rain",
            "Apply wettable sulphur 80% WP @ 2g/L at pink bud stage",
        ],
        "chemical_control": [
            "Spray Myclobutanil 10% WP @ 0.4g/L or Mancozeb 75% WP @ 2.5g/L during bloom-to-petal fall",
        ],
        "escalation_advice": "Verify fungicide rotation with local KVK to prevent resistance.",
    },
    "powdery_mildew": {
        "authority": "ICAR - Indian Institute of Horticultural Research (IIHR), Bengaluru",
        "symptoms": [
            "White to greyish powdery fungal mycelial patches on upper leaf surfaces and tender shoots",
            "Leaf curling, distortion, and stunted shoot elongation",
        ],
        "organic_control": [
            "Spray Wettable Sulphur 80% WP @ 2g/L or bio-fungicide Ampelomyces quisqualis",
            "Spray potassium bicarbonate (5g/L) or diluted fermented buttermilk during cool morning hours",
        ],
        "chemical_control": [
            "If severe, apply Hexaconazole 5% EC @ 1ml/L or Azoxystrobin 23% SC @ 1ml/L (avoid sulphur during >35C heat)",
        ],
        "escalation_advice": "Avoid spraying sulphur above 35C to prevent phytotoxic leaf scorch.",
    },
    "early_blight": {
        "authority": "ICAR - IIHR Integrated Pest Management (IPM) Protocol",
        "symptoms": [
            "Dark brown necrotic spots with characteristic concentric target-board rings on older lower leaves",
            "Yellow chlorotic halo surrounding lesions leading to progressive defoliation",
        ],
        "organic_control": [
            "Foliar spray of Trichoderma harzianum @ 5g/L or neem oil (10,000 ppm) @ 2-3ml/L at 10-day intervals",
            "Prune infected lower leaves and switch from overhead sprinklers to root-zone drip irrigation",
        ],
        "chemical_control": [
            "Spray Mancozeb 75% WP @ 2.5g/L or Chlorothalonil 75% WP @ 2g/L",
            "For severe outbreaks, rotate with Azoxystrobin 18.2% + Difenoconazole 11.4% SC @ 1ml/L",
        ],
        "escalation_advice": "Check lower stem collar for dark lesions; consult plant pathologist if spread exceeds 25% canopy.",
    },
    "late_blight": {
        "authority": "ICAR - Central Potato Research Institute (CPRI) & IIHR",
        "symptoms": [
            "Water-soaked irregular pale-green to dark-brown blotches starting at leaf tips or margins",
            "White cottony sporangial growth visible on leaf undersides under high humidity (>80%)",
        ],
        "organic_control": [
            "Immediate removal and deep burial/burning of severely blighted foliage",
            "Preventive spray of Copper Hydroxide/Bordeaux mixture (1%) before cool humid spells",
        ],
        "chemical_control": [
            "Prophylactic spray of Copper Oxychloride 50% WP @ 2.5g/L or Mancozeb 75% WP @ 2g/L",
            "Curative systemic spray (Cymoxanil 8% + Mancozeb 64% WP @ 2.5g/L) strictly under expert guidance",
        ],
        "escalation_advice": "Late blight spreads rapidly in cool, wet weather — escalate immediately to KVK expert.",
    },
    "bacterial_spot_blight": {
        "authority": "ICAR - NCIPM & NRRI Cuttack Bacterial Disease Guidelines",
        "symptoms": [
            "Small water-soaked translucent spots turning dark brown/black with yellow halos or greasy streaks",
            "In rice bacterial leaf blight, straw-yellow undulating lesions starting from leaf tips/margins",
        ],
        "organic_control": [
            "Seed treatment with Pseudomonas fluorescens @ 10g/kg seed and foliar spray @ 10g/L",
            "Avoid excess nitrogen top-dressing and drain stagnant standing water where applicable",
        ],
        "chemical_control": [
            "Spray Copper Oxychloride 50% WP @ 2.5g/L + Streptocycline @ 0.1g/L only on verified bacterial confirmation",
        ],
        "escalation_advice": "Bacterial diseases are unresponsive to standard fungicides — confirm diagnosis with an expert first.",
    },
    "rice_pathology": {
        "authority": "ICAR - National Rice Research Institute (NRRI), Cuttack",
        "symptoms": [
            "Oval brown spots with grey centers (Brown Spot), orange-yellow spore balls on panicles (False Smut), or sheath lesions",
        ],
        "organic_control": [
            "Use certified disease-free seed treated with Trichoderma viride or Pseudomonas fluorescens @ 10g/kg",
            "Maintain balanced K and Zn nutrition; avoid excessive urea during cloudy weather",
        ],
        "chemical_control": [
            "For Brown Spot/Sheath Blight: Propiconazole 25% EC @ 1ml/L or Hexaconazole 5% EC @ 2ml/L at boot-leaf stage",
        ],
        "escalation_advice": "Consult state Rice Research Station / KVK before panicle emergence sprays.",
    },
    "insect_pest": {
        "authority": "ICAR - National Bureau of Agricultural Insect Resources (NBAIR), Bengaluru",
        "symptoms": [
            "Leaf rolling/folding, shot-holes, ragged defoliation, dead-heart/white-ear symptoms, or visible aphids/caterpillars",
        ],
        "organic_control": [
            "Install 4-5 pheromone traps per acre for stem borers / fall armyworm monitoring",
            "Spray Azadirachtin (Neem Oil 1500 ppm) @ 3-5ml/L or Bacillus thuringiensis (Bt) @ 2g/L for caterpillars",
            "Encourage natural predators (Trichogramma egg cards, ladybird beetles)",
        ],
        "chemical_control": [
            "Apply targeted ETL-based insecticides (e.g., Emamectin benzoate 5% SG @ 0.4g/L for FAW) only if Economic Threshold Level is crossed",
        ],
        "escalation_advice": "Avoid broad-spectrum pyrethroids that kill beneficial pollinators; verify ETL with a KVK entomologist.",
    },
    "viral_disease": {
        "authority": "ICAR - IIHR Vector & Viral Disease Management",
        "symptoms": [
            "Upward leaf curling, mottling/mosaic light-and-dark green patches, vein clearing, and stunted plant growth",
        ],
        "organic_control": [
            "Rogue out (uproot and bury) early infected plants immediately to prevent whitefly/aphid spread",
            "Install yellow sticky traps (10-12/acre) and spray neem oil @ 3ml/L to suppress whitefly/thrips vectors",
        ],
        "chemical_control": [
            "No chemical cures a plant virus; manage vectors with Imidacloprid 17.8% SL @ 0.3ml/L or Thiamethoxam 25% WG @ 0.2g/L only at early vector buildup",
        ],
        "escalation_advice": "Confirm vector species with an agronomist; resistant hybrids are recommended for next season.",
    },
    "citrus_greening": {
        "authority": "ICAR - Central Citrus Research Institute (CCRI), Nagpur",
        "symptoms": [
            "Asymmetric blotchy mottle on leaves (unlike symmetric zinc deficiency) and lopsided bitter fruit",
        ],
        "organic_control": [
            "Control Asian citrus psyllid vector using yellow sticky traps and horticultural mineral oil / neem sprays",
            "Apply balanced micronutrient foliar spray (Zn, Mn, Fe) to support canopy vigor",
        ],
        "chemical_control": [
            "Use certified disease-free budwood and manage psyllid flush cycles with recommended systemic insecticides per CCRI advisory",
        ],
        "escalation_advice": "Escalate to CCRI / KVK citrus specialist for PCR confirmation and orchard sanitation.",
    },
    "maize_foliar_fungal": {
        "authority": "ICAR - Indian Institute of Maize Research (IIMR), Ludhiana",
        "symptoms": [
            "Cigar-shaped greyish-green elliptical lesions (Turcicum/Northern blight), tan diamond lesions (Maydis), or pustules (Rust)",
        ],
        "organic_control": [
            "Adopt crop rotation with legumes and deep summer ploughing to bury infected crop residue",
            "Spray Trichoderma viride or bio-consortia during vegetative stage",
        ],
        "chemical_control": [
            "Apply Mancozeb 75% WP @ 2.5g/L or Azoxystrobin + Propiconazole @ 1ml/L at initial lesion appearance",
        ],
        "escalation_advice": "Select resistant maize hybrids for next Kharif/Rabi season via local KVK.",
    },
    "general_fungal_leaf_spot": {
        "authority": "ICAR / State Agricultural University (SAU) Extension Advisory",
        "symptoms": [
            "Circular or irregular necrotic spots, target lesions, scorch margins, or velvety mold on leaf undersides",
        ],
        "organic_control": [
            "Prune heavily infected leaves, avoid evening overhead watering, and spray 5% NSKE or Trichoderma @ 5g/L",
        ],
        "chemical_control": [
            "Apply broad-spectrum contact fungicide (Mancozeb 75% WP @ 2g/L or Copper Oxychloride @ 2.5g/L) if spread persists",
        ],
        "escalation_advice": "Monitor spread over 48 hours and consult an agronomist if new upper foliage develops spots.",
    },
    "unknown_uncertain": {
        "authority": "Farm Fusion Safety Protocol & ICAR/KVK Expert Escalation",
        "symptoms": [
            "Visual features did not match any known trained disease class with sufficient calibrated confidence",
        ],
        "organic_control": [
            "Do NOT apply chemical pesticides or fungicides before accurate identification",
            "Isolate suspected plants if symptoms appear infectious and photograph both upper and lower leaf surfaces in daylight",
        ],
        "chemical_control": [
            "Withheld intentionally — chemical spraying without confirmed pathogen diagnosis risks crop injury and residue violations",
        ],
        "escalation_advice": "Mandatory escalation: route this scan to a verified Agricultural Extension Expert or local KVK.",
    },
}


def resolve_guidance_key(class_name: str) -> str:
    lower = (class_name or "").lower()
    if "unknown" in lower or "uncertain" in lower or "offline" in lower:
        return "unknown_uncertain"
    if "healthy" in lower:
        return "healthy"
    if "apple_scab" in lower:
        return "apple_scab"
    if "apple___black_rot" in lower or "grape___black_rot" in lower:
        return "apple_black_rot"
    if "cedar_apple_rust" in lower:
        return "apple_cedar_rust"
    if "powdery_mildew" in lower:
        return "powdery_mildew"
    if "early_blight" in lower:
        return "early_blight"
    if "late_blight" in lower:
        return "late_blight"
    if "haunglongbing" in lower or "greening" in lower:
        return "citrus_greening"
    if "virus" in lower:
        return "viral_disease"
    if any(k in lower for k in ["aphid", "armyworm", "borer", "skipper", "leaf_folder", "spider_mite", "mite"]):
        return "insect_pest"
    if "bacterial" in lower:
        return "bacterial_spot_blight"
    if "rice___" in lower:
        return "rice_pathology"
    if "corn_(maize)" in lower:
        return "maize_foliar_fungal"
    return "general_fungal_leaf_spot"


def get_icar_guidance(class_name: str, base_dir: Optional[str] = None) -> Dict[str, Any]:
    key = resolve_guidance_key(class_name)
    entry = PATHOLOGY_GUIDANCE.get(key, PATHOLOGY_GUIDANCE["general_fungal_leaf_spot"])

    # Attach sample verified KVK contacts if institutions dataset exists
    kvk_contacts: List[Dict[str, str]] = []
    if base_dir:
        kvk_csv = os.path.join(base_dir, "data", "datasets", "institutions", "kvks.csv")
        if os.path.isfile(kvk_csv):
            try:
                with open(kvk_csv, "r", encoding="utf-8", errors="ignore") as f:
                    reader = csv.DictReader(f)
                    for row in reader:
                        name = row.get("name") or row.get("institution_name") or ""
                        state = row.get("state") or ""
                        url = row.get("official_website") or row.get("source_url") or ""
                        if name:
                            kvk_contacts.append({"name": name, "state": state, "website": url})
                        if len(kvk_contacts) >= 3:
                            break
            except Exception:
                pass

    return {
        "guidance_category": key,
        "authority": entry["authority"],
        "symptoms": entry["symptoms"],
        "recommended_actions": {
            "organic": entry["organic_control"],
            "chemical": entry["chemical_control"],
        },
        "escalation_advice": entry["escalation_advice"],
        "kvk_reference_centres": kvk_contacts,
        "disclaimer": "Grounded in ICAR/KVK guidelines. Always verify dosage and Pre-Harvest Interval (PHI) on the registered product label.",
    }
