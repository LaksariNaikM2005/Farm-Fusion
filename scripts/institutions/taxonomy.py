"""
Controlled vocabularies, Indian state/UT normalization maps, pincode->state helpers,
and deduplication normalization utilities for the Farm Fusion Institutional Database.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Dict, List, Optional, Tuple

VERIFICATION_DATE = "2026-11-26"

CANONICAL_STATES: Dict[str, Tuple[str, str]] = {
    "andhra pradesh": ("Andhra Pradesh", "AP"),
    "arunachal pradesh": ("Arunachal Pradesh", "AR"),
    "assam": ("Assam", "AS"),
    "bihar": ("Bihar", "BR"),
    "chhattisgarh": ("Chhattisgarh", "CG"),
    "chattisgarh": ("Chhattisgarh", "CG"),
    "chhatisgarh": ("Chhattisgarh", "CG"),
    "goa": ("Goa", "GA"),
    "gujarat": ("Gujarat", "GJ"),
    "haryana": ("Haryana", "HR"),
    "himachal pradesh": ("Himachal Pradesh", "HP"),
    "jharkhand": ("Jharkhand", "JH"),
    "karnataka": ("Karnataka", "KA"),
    "kerala": ("Kerala", "KL"),
    "madhya pradesh": ("Madhya Pradesh", "MP"),
    "maharashtra": ("Maharashtra", "MH"),
    "manipur": ("Manipur", "MN"),
    "meghalaya": ("Meghalaya", "ML"),
    "mizoram": ("Mizoram", "MZ"),
    "nagaland": ("Nagaland", "NL"),
    "odisha": ("Odisha", "OD"),
    "orissa": ("Odisha", "OD"),
    "punjab": ("Punjab", "PB"),
    "rajasthan": ("Rajasthan", "RJ"),
    "sikkim": ("Sikkim", "SK"),
    "tamil nadu": ("Tamil Nadu", "TN"),
    "tamilnadu": ("Tamil Nadu", "TN"),
    "telangana": ("Telangana", "TS"),
    "tripura": ("Tripura", "TR"),
    "uttar pradesh": ("Uttar Pradesh", "UP"),
    "uttarakhand": ("Uttarakhand", "UK"),
    "uttranchal": ("Uttarakhand", "UK"),
    "uttaranchal": ("Uttarakhand", "UK"),
    "uttrakhand": ("Uttarakhand", "UK"),
    "west bengal": ("West Bengal", "WB"),
    "andaman and nicobar islands": ("Andaman and Nicobar Islands", "AN"),
    "andaman & nicobar islands": ("Andaman and Nicobar Islands", "AN"),
    "andaman & nicobar": ("Andaman and Nicobar Islands", "AN"),
    "andaman and nicobar": ("Andaman and Nicobar Islands", "AN"),
    "chandigarh": ("Chandigarh", "CH"),
    "dadra and nagar haveli and daman and diu": ("Dadra and Nagar Haveli and Daman and Diu", "DN"),
    "dadra & nagar haveli": ("Dadra and Nagar Haveli and Daman and Diu", "DN"),
    "daman & diu": ("Dadra and Nagar Haveli and Daman and Diu", "DN"),
    "delhi": ("Delhi", "DL"),
    "nct of delhi": ("Delhi", "DL"),
    "new delhi": ("Delhi", "DL"),
    "jammu and kashmir": ("Jammu and Kashmir", "JK"),
    "jammu & kashmir": ("Jammu and Kashmir", "JK"),
    "ladakh": ("Ladakh", "LA"),
    "lakshadweep": ("Lakshadweep", "LD"),
    "puducherry": ("Puducherry", "PY"),
    "pondicherry": ("Puducherry", "PY"),
}

ALL_INDIAN_STATES_UTS: List[str] = sorted({v[0] for v in CANONICAL_STATES.values()})

DISTRICT_CORRECTIONS: Dict[str, str] = {
    "bangalore": "Bengaluru Urban",
    "bengaluru": "Bengaluru Urban",
    "bangalore urban": "Bengaluru Urban",
    "bangalore rural": "Bengaluru Rural",
    "belgaum": "Belagavi",
    "bellary": "Ballari",
    "bijapur": "Vijayapura",
    "gulbarga": "Kalaburagi",
    "kalaburgi": "Kalaburagi",
    "mysore": "Mysuru",
    "shimoga": "Shivamogga",
    "chikmagalur": "Chikkamagaluru",
    "chikkamagalur": "Chikkamagaluru",
    "chikballapur": "Chikkaballapura",
    "chikkaballapur": "Chikkaballapura",
    "chamarajanagara": "Chamarajanagar",
    "chamarajnagar": "Chamarajanagar",
    "tumkur": "Tumakuru",
    "davangere": "Davanagere",
    "dakshina kannada": "Dakshina Kannada",
    "dakshin kannada": "Dakshina Kannada",
    "ramanagar": "Ramanagara",
    "koppala": "Koppal",
    "uttar kannada": "Uttara Kannada",
    "banas kantha": "Banaskantha",
    "mahesana": "Mehsana",
    "ahmadnagar": "Ahmednagar",
    "alleppey": "Alappuzha",
    "calicut": "Kozhikode",
    "cochin": "Ernakulam",
    "quilon": "Kollam",
    "trichur": "Thrissur",
    "trivandrum": "Thiruvananthapuram",
    "allahabad": "Prayagraj",
    "faizabad": "Ayodhya",
    "gurgaon": "Gurugram",
    "trichi": "Tiruchirappalli",
    "trichy": "Tiruchirappalli",
    "kasaragode": "Kasaragod",
}

HIMACHAL_DISTRICTS = {
    "bilaspur", "chamba", "hamirpur", "kangra", "kinnaur", "kullu",
    "lahaul", "lahul", "mandi", "shimla", "sirmaur", "sirmour", "solan", "una",
}

LADAKH_DISTRICTS = {"leh", "kargil"}

AN_DISTRICTS = {"port blair", "car nicobar", "nimbudera", "south andaman", "north & middle andaman", "nicobar"}


def normalize_state(raw: str) -> str:
    if not raw:
        return ""
    cleaned = re.sub(r"\s+", " ", raw).strip(" .,:;-()*").lower()
    cleaned = cleaned.replace("&", "and") if "and" not in cleaned and "&" in cleaned and cleaned.replace("&", "and") in CANONICAL_STATES else cleaned
    if cleaned in CANONICAL_STATES:
        return CANONICAL_STATES[cleaned][0]
    cleaned_no_paren = re.sub(r"\(.*?\)", "", cleaned).strip()
    if cleaned_no_paren in CANONICAL_STATES:
        return CANONICAL_STATES[cleaned_no_paren][0]
    for key, (canon, _) in sorted(CANONICAL_STATES.items(), key=lambda kv: -len(kv[0])):
        if key in cleaned_no_paren:
            return canon
    return ""


def state_code(state_name: str) -> str:
    key = state_name.strip().lower()
    if key in CANONICAL_STATES:
        return CANONICAL_STATES[key][1]
    return "IN"


def normalize_district(raw: str, state: str = "") -> str:
    if not raw:
        return ""
    d = re.sub(r"\s+", " ", raw).strip(" .,:;-()")
    low = d.lower()
    # Avoid mapping Uttar Pradesh Hamirpur or Chhattisgarh Bilaspur to KA corrections
    if low in DISTRICT_CORRECTIONS:
        if low in {"bangalore", "bengaluru", "belgaum", "bellary", "bijapur", "gulbarga", "mysore", "shimoga", "chikmagalur", "chikballapur", "chikkaballapur", "tumkur", "davangere", "ramanagar"} and state and state != "Karnataka":
            return d
        return DISTRICT_CORRECTIONS[low]
    return d


def fix_pdf_kerning(text: str) -> str:
    """Fix single-letter leading splits emitted by PDF extractors (e.g. 'C ollege', 'G oa')."""
    if not text:
        return ""
    text = re.sub(r"\b([A-Z])\s+([a-z]{2,})\b", r"\1\2", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def normalize_name_key(name: str) -> str:
    """Canonical lowercase alphanumeric key for duplicate detection without collapsing distinct universities/campuses."""
    s = unicodedata.normalize("NFKD", name or "").lower()
    s = s.replace("&", " and ")
    # Apply explicit official university/entity aliases ONLY where two names refer to the exact same legal entity
    explicit_aliases = {
        "uahs shimoga": "keladi shivappa nayaka university of agricultural and horticultural sciences",
        "university of agriculture and horticulture sciences shimoga": "keladi shivappa nayaka university of agricultural and horticultural sciences",
        "university of agriculture and horticultural sciences shimoga": "keladi shivappa nayaka university of agricultural and horticultural sciences",
        "keladi shivappa nayaka university of agriculture and horticultural sciences": "keladi shivappa nayaka university of agricultural and horticultural sciences",
        "uas dharwad": "university of agricultural sciences dharwad",
        "uas raichur": "university of agricultural sciences raichur",
        "uas bangalore": "university of agricultural sciences bangalore",
        "university of agricultural sciences banglore": "university of agricultural sciences bangalore",
        "university of horticulture science bagalkot": "university of horticultural sciences bagalkot",
        "university of horticultural sciences bagalkot": "university of horticultural sciences bagalkot",
        "karnataka veterinary university bidar": "karnataka veterinary animal and fisheries sciences university bidar",
        "karnataka veterinary animal and fisheries science university": "karnataka veterinary animal and fisheries sciences university bidar",
        "karnataka veterinary animal and fisheries sciences university": "karnataka veterinary animal and fisheries sciences university bidar",
        "acharaya n g ranga agricultural university": "acharya ng ranga agricultural university guntur",
        "acharya n g ranga agricultural university andhra pradesh": "acharya ng ranga agricultural university guntur",
        "dr ysrhu aphu venkataramannagudem": "dr ysr horticultural university venkataramannagudem",
        "dr y s r horticultural university": "dr ysr horticultural university venkataramannagudem",
        "dr y s r horticultural university andhra pradesh": "dr ysr horticultural university venkataramannagudem",
        "marathwada agricultural university": "vasantrao naik marathwada krishi vidyapeeth parbhani",
        "konkan krishi vidyapeeth": "dr balasaheb sawant konkan krishi vidyapeeth dapoli",
        "dr balaesahib sawant kokan krishividyapeeth dapoli": "dr balasaheb sawant konkan krishi vidyapeeth dapoli",
        "g b pant university of agriculture and technology pantnagar": "govind ballabh pant university of agriculture and technology pantnagar",
        "gbpuat pantnagar": "govind ballabh pant university of agriculture and technology pantnagar",
        "csauat kanpur": "chandra shekhar azad university of agriculture and technology kanpur",
        "nduat faizabad": "acharya narendra deva university of agriculture and technology ayodhya",
        "narendra deva university of agriculture and technology faizabad": "acharya narendra deva university of agriculture and technology ayodhya",
        "svpuat meerut": "sardar vallabhbhai patel university of agriculture and technology meerut",
        "sardar vallabh bhai patel university of agriculture and technology": "sardar vallabhbhai patel university of agriculture and technology meerut",
        "ubkv cooch behar": "uttar banga krishi vishwavidyalaya cooch behar",
        "bckv mohanpur": "bidhan chandra krishi vishwavidyalaya mohanpur",
        "pjtsau hyderabad": "professor jayashankar telangana state agricultural university hyderabad",
        "igkv raipur": "indira gandhi krishi vishwavidyalaya raipur",
        "ouat bhubaneswar": "orissa university of agriculture and technology bhubaneswar",
        "orissa university of agricultural and technology bhubaneswar": "orissa university of agriculture and technology bhubaneswar",
        "cskhpv palampur": "chaudhary sarwan kumar himachal pradesh krishi vishwavidyalaya palampur",
        "ch sarwan kumar himachal pradesh krishi viswavidyalaya palampur": "chaudhary sarwan kumar himachal pradesh krishi vishwavidyalaya palampur",
        "ccs hau hisar": "chaudhary charan singh haryana agricultural university hisar",
        "choudhary charan singh haryana agricultural univeersity": "chaudhary charan singh haryana agricultural university hisar",
        "pau ludhiana": "punjab agricultural university ludhiana",
        "punjab agriculture university": "punjab agricultural university ludhiana",
        "gadvasu ludhiana": "guru angad dev veterinary and animal sciences university ludhiana",
        "tanuvas chennai": "tamil nadu veterinary and animal sciences university chennai",
        "tamilnadu veterinary and animal sciences university": "tamilnadu veterinary and animal sciences university chennai",
        "tamil nadu veterinary and animal sciences university chennai": "tamilnadu veterinary and animal sciences university chennai",
        "tnau coimbatore": "tamil nadu agricultural university coimbatore",
        "tamilnadu agricultural university": "tamil nadu agricultural university coimbatore",
        "tamil nadu agricultural university coimbatore": "tamil nadu agricultural university coimbatore",
        "tamil nadu fisheries university nagapattinam": "tamil nadu dr j jayalalithaa fisheries university nagapattinam",
        "tamil nadu fisheries university": "tamil nadu dr j jayalalithaa fisheries university nagapattinam",
        "dr rp central agricultural university pusa": "dr rajendra prasad central agricultural university pusa",
        "sam higginbottom institute of agriculture technology and sciences": "sam higginbottom university of agriculture technology and sciences",
        "junagarh agricultural university junagarh": "junagadh agricultural university junagadh",
        "junagarh agricultural university": "junagadh agricultural university junagadh",
        "skn agriculture university jobner": "sri karan narendra agriculture university jobner",
        "mahatma gandhi udyanikee evam vanikee vishwavidyalaya durg chhattisgarh": "mahatma gandhi university of horticulture and forestry durg",
        "vcg uttarakhand university of horticulture and forestry bharsar": "veer chandra singh garhwali uttarakhand university of horticulture and forestry bharsar",
        "vcsg uttarakhand university of horticulture and forestry bharsar": "veer chandra singh garhwali uttarakhand university of horticulture and forestry bharsar",
        "national fisheries development board nfdb hyderabad": "national fisheries development board",
        "central institute of fisheries nautical and engineering training cifnet kochi": "central institute of fisheries nautical and engineering training",
        "the gandhiigram rural institute": "gandhigram rural institute",
    }

    replacements = [
        (r"\bicar\s*[-–]?\s*", "icar "),
        (r"\bsri\s+", ""),
        (r"\bdr\.?\s+", "dr "),
        (r"\bpt\.?\s+", "pandit "),
        (r"\buniv\.?\b|\bunviersity\b", "university"),
        (r"\bagril\.?\b", "agricultural"),
        (r"\bagri\.?\b", "agricultural"),
        (r"\bhort\.?\b", "horticulture"),
        (r"\bvety\.?\b", "veterinary"),
        (r"\binstt\.?\b", "institute"),
        (r"\bkrishi\s+vigyan\s+kendra\b|\bkrishi\s+vigyana\s+kendra\b", "kvk"),
        (r"\bdist\.?\b|\bdistt\.?\b", ""),
        (r"\bviswa\s+vidyalaya\b|\bvishwavidyalaya\b|\bvisvavidyalaya\b|\bvishwa\s+vidhyalaya\b|\bviswa\s+vidhyalaya\b|\bvishwavidhyalaya\b|\bvishwavidyalay\b", "vishwavidyalaya"),
        (r"\bkrishividyapeeth\b|\bkrishi\s+vidyapeeth\b", "krishi vidyapeeth"),
        (r"\bkrishiviswavidyalaya\b|\bkrishi\s+viswavidyalaya\b", "krishi vishwavidyalaya"),
    ]
    for pat, rep in replacements:
        s = re.sub(pat, rep, s)
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    s = re.sub(r"\s+", " ", s)
    if s in explicit_aliases:
        return explicit_aliases[s]
    for alias_k, target in explicit_aliases.items():
        if s == alias_k:
            return target
    # Also normalize 'viswavidyalaya'/'vishwavidyalaya' -> university for cross-list equivalence when safe
    s = s.replace("vishwavidyalaya", "university")
    return explicit_aliases.get(s, s)


def extract_pincode(text: str) -> str:
    m = re.search(r"\b([1-8]\d{2})\s?(\d{3})\b", text or "")
    if not m:
        return ""
    return f"{m.group(1)}{m.group(2)}"


def extract_emails(text: str) -> List[str]:
    found = re.findall(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", text or "")
    bad_ext = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".css", ".js")
    out: List[str] = []
    for e in found:
        low = e.lower().strip(".,;:")
        if any(low.endswith(x) for x in bad_ext) or "example.com" in low or "sentry" in low:
            continue
        if low not in out:
            out.append(low)
    return out


def extract_phones(text: str) -> List[str]:
    matches = re.findall(r"(?:\+91[- ]?)?(?:0\d{2,5}[- ]?\d{5,8}|\b[6-9]\d{9}\b)", text or "")
    cleaned: List[str] = []
    for m in matches:
        c = re.sub(r"\s+", " ", m.strip(" ,;:/-"))
        if len(re.sub(r"\D", "", c)) >= 8 and c not in cleaned:
            cleaned.append(c)
    return cleaned[:3]


def classify_domain_category(name: str, sub_hint: str = "") -> Tuple[str, str]:
    """Map an institution name/hint strictly to controlled (institution_category, institution_type)."""
    txt = f"{name} {sub_hint}".lower()

    if "atari" in txt or "agricultural technology application research institute" in txt:
        return "AGRICULTURAL_EXTENSION", "ATARI_CENTRE"
    if "krishi vigyan kendra" in txt or re.search(r"\bkvk\b", txt):
        return "AGRICULTURAL_EXTENSION", "KRISHI_VIGYAN_KENDRA"

    if "university" in txt or "vishwavidyalaya" in txt or "vidyapeeth" in txt or "visvavidyalaya" in txt:
        if "veterinary" in txt or "animal" in txt or "pashu chikitsa" in txt or "kamdhenu" in txt:
            return "VETERINARY_ANIMAL_SCIENCES", "VETERINARY_UNIVERSITY"
        if "fisheries" in txt or "ocean studies" in txt or "matsya" in txt:
            return "FISHERIES_AQUACULTURE", "FISHERIES_UNIVERSITY"
        if "horticult" in txt or "udyanikee" in txt:
            return "HORTICULTURE", "HORTICULTURAL_UNIVERSITY"
        if "central agricultural university" in txt:
            return "AGRICULTURAL_UNIVERSITY", "CENTRAL_AGRICULTURAL_UNIVERSITY"
        return "AGRICULTURAL_UNIVERSITY", "STATE_AGRICULTURAL_UNIVERSITY"

    if "college" in txt or "mahavidyalaya" in txt or "palli siksha" in txt or "faculty of" in txt:
        if "veterinary" in txt or "animal science" in txt or "dairy" in txt or "poultry" in txt:
            return "VETERINARY_ANIMAL_SCIENCES", "VETERINARY_COLLEGE"
        if "fisher" in txt or "aquacul" in txt:
            return "FISHERIES_AQUACULTURE", "FISHERIES_COLLEGE"
        if "horticult" in txt:
            return "HORTICULTURE", "HORTICULTURAL_COLLEGE"
        if "engineering" in txt and ("agri" in txt or "farm" in txt or "harvest" in txt or "irrigation" in txt or "horticult" in txt):
            return "AGRICULTURAL_ENGINEERING", "AGRICULTURAL_ENGINEERING_COLLEGE"
        if "forestry" in txt:
            return "ALLIED_INSTITUTION", "FORESTRY_INSTITUTE"
        if "food" in txt and ("tech" in txt or "nutrition" in txt or "proc" in txt):
            return "ALLIED_INSTITUTION", "FOOD_TECHNOLOGY_INSTITUTE"
        return "AGRICULTURAL_UNIVERSITY", "AGRICULTURAL_COLLEGE"

    if "forestry" in txt or "forest " in txt or "wood science" in txt or "arid forest" in txt or "rain forest" in txt or "tropical forest" in txt or "himalayan forest" in txt or "icfre" in txt:
        return "ALLIED_INSTITUTION", "FORESTRY_INSTITUTE"
    if "food" in txt or "niftem" in txt or "cftri" in txt or "post harvest" in txt or "post-harvest" in txt:
        if "engineering" in txt or "ciphet" in txt:
            return "AGRICULTURAL_ENGINEERING", "AGRICULTURAL_ENGINEERING_INSTITUTE"
        return "ALLIED_INSTITUTION", "FOOD_TECHNOLOGY_INSTITUTE"
    if "soil" in txt or "water" in txt or "salinity" in txt or "dryland" in txt or "land use" in txt or "nbsslup" in txt or "iiswc" in txt or "iiss" in txt or "cssri" in txt or "iiwm" in txt:
        return "ALLIED_INSTITUTION", "SOIL_WATER_INSTITUTE"
    if "fisher" in txt or "marine" in txt or "brackishwater" in txt or "coldwater" in txt or "aquacul" in txt or "nautical" in txt or "cife" in txt or "cmfri" in txt or "cifri" in txt or "cifa" in txt or "ciba" in txt or "cift" in txt or "cifnet" in txt or "cicef" in txt or "nfdb" in txt or "nbfgr" in txt:
        return "FISHERIES_AQUACULTURE", "FISHERIES_MARINE_INSTITUTE"
    if "engineering" in txt or "machinery" in txt or "mechanization" in txt or "ciae" in txt or "ginning" in txt or "circot" in txt or "ninfet" in txt:
        return "AGRICULTURAL_ENGINEERING", "AGRICULTURAL_ENGINEERING_INSTITUTE"
    if "veterinary" in txt or "dairy" in txt or "animal" in txt or "buffalo" in txt or "goat" in txt or "sheep" in txt or "avian" in txt or "pig" in txt or "equine" in txt or "camel" in txt or "mithun" in txt or "yak" in txt or "foot and mouth" in txt or "meat" in txt or "livestock" in txt or "ivri" in txt or "ndri" in txt:
        return "VETERINARY_ANIMAL_SCIENCES", "ANIMAL_DAIRY_POULTRY_INSTITUTE"
    if "horticult" in txt or "banana" in txt or "grape" in txt or "litchi" in txt or "pomegranate" in txt or "citrus" in txt or "mango" in txt or "subtropical" in txt or "temperate horticult" in txt or "arid horticult" in txt or "vegetable" in txt or "potato" in txt or "tuber" in txt or "onion" in txt or "garlic" in txt or "mushroom" in txt or "cashew" in txt or "spices" in txt or "floricult" in txt or "orchid" in txt or "plantation" in txt or "coconut" in txt or "oil palm" in txt:
        return "HORTICULTURE", "HORTICULTURAL_INSTITUTE"
    if "extension" in txt or "manage" in txt or "rural" in txt or "agribusiness" in txt or "agricultural marketing" in txt or "niam" in txt or "naarm" in txt or "economics and policy" in txt:
        if "extension" in txt or "manage" in txt:
            return "AGRICULTURAL_EXTENSION", "EXTENSION_TRAINING_CENTRE"
        return "ALLIED_INSTITUTION", "AGRIBUSINESS_MANAGEMENT_INSTITUTE"
    if "research station" in txt or "zars" in txt or "rars" in txt or "zahrs" in txt:
        return "AGRICULTURAL_RESEARCH", "REGIONAL_RESEARCH_STATION"
    if "national bureau" in txt:
        return "AGRICULTURAL_RESEARCH", "NATIONAL_BUREAU"
    if "national research centre" in txt or "national research center" in txt:
        return "AGRICULTURAL_RESEARCH", "NATIONAL_RESEARCH_CENTRE"
    if "directorate" in txt:
        return "AGRICULTURAL_RESEARCH", "RESEARCH_DIRECTORATE"
    if "icar" in txt or "institute" in txt:
        return "AGRICULTURAL_RESEARCH", "ICAR_INSTITUTE"

    return "ALLIED_INSTITUTION", "OTHER_ALLIED_INSTITUTE"


# Official abbreviations lookup strictly for deterministic code normalization
KNOWN_ABBR: Dict[str, str] = {
    "indian agricultural research institute": "IARI",
    "national dairy research institute": "NDRI",
    "indian veterinary research institute": "IVRI",
    "central institute of fisheries education": "CIFE",
    "central institute on fisheries education": "CIFE",
    "university of agricultural sciences, bangalore": "UASB",
    "university of agricultural sciences, dharwad": "UASD",
    "university of agricultural sciences, raichur": "UASR",
    "university of agricultural sciences, mandya": "UASM",
    "university of horticultural sciences, bagalkot": "UHSB",
    "karnataka veterinary, animal and fisheries sciences university": "KVAFSU",
    "keladi shivappa nayaka university of agricultural and horticultural sciences": "KSNUAHS",
    "indian institute of horticultural research": "IIHR",
    "national bureau of agricultural insect resources": "NBAIR",
    "national institute of animal nutrition and physiology": "NIANP",
    "national institute of veterinary epidemiology and disease informatics": "NIVEDI",
    "institute of wood science and technology": "IWST",
    "central food technological research institute": "CFTRI",
    "forest research institute": "FRI",
    "national institute of food technology entrepreneurship and management": "NIFTEM",
    "national institute of agricultural extension management": "MANAGE",
    "national institute of plant health management": "NIPHM",
}
