import json
import math
import os
import re
from collections import Counter
from pathlib import Path
from typing import List, Dict, Any, Tuple
from ..models.schemas import CopilotChatInput, CopilotChatResponse, Citation

BLOCKED_ACTIVES = ("streptocycline", "streptomycin", "tetracycline", "plantomycin", "captafol")

FALLBACK_CORE_DOCS = [
    {
        "title": "National Mission on Natural Farming (NMNF) Operational Guidelines",
        "source": "Ministry of Agriculture & Farmers Welfare, GoI (2025-26)",
        "section": "Preparation of Jeevamrit & Beejamrit (Section 4.2)",
        "url": "https://naturalfarming.dac.gov.in/",
        "content": (
            "Beejamrit is used for seed treatment prior to sowing to protect against seed-borne pathogens. "
            "Formulation for 100 kg seeds: 200 liters water, 5 kg desi cow dung, 5 liters desi cow urine, "
            "50 grams lime (chuna), and a handful of virgin forest soil. "
            "Jeevamrit is an organic microbial culture applied during irrigation. Formulation for 1 acre: "
            "200 liters water, 10 kg fresh cow dung, 5-10 liters cow urine, 2 kg jaggery, 2 kg pulse flour (besan), "
            "and 100 grams undisturbed soil. Ferment in shade for 48 to 72 hours with twice daily clockwise stirring."
        ),
    },
    {
        "title": "Soil Health Card (SHC) Nutrient Management Standards",
        "source": "Department of Agriculture, Cooperation & Farmers Welfare",
        "section": "Soil Acidity and Alkalinity Remediation (Section 6.1)",
        "url": "https://soilhealth.dac.gov.in/",
        "content": (
            "Soil pH below 6.0 indicates acidity, causing phosphorus fixation and aluminum/manganese toxicity. "
            "Remediation requires agricultural lime or dolomite at 2 to 4 quintals per acre applied 3-4 weeks before sowing. "
            "Soil pH above 8.5 indicates sodicity or alkalinity requiring gypsum at 1 to 2 tonnes per acre with drainage "
            "and organic green manuring with Dhaincha (Sesbania)."
        ),
    },
    {
        "title": "Integrated Pest Management (IPM) for Tomato and Solanaceous Crops",
        "source": "ICAR-Indian Institute of Horticultural Research (IIHR)",
        "section": "Management of Early Blight and Fruit Borer (Section 3.5)",
        "url": "https://www.iihr.res.in/",
        "content": (
            "Early blight (Alternaria solani) presents as concentric target-board brown spots on lower foliage. "
            "Organic management: Spray Trichoderma harzianum @ 5g/liter or neem oil (10,000 ppm) @ 2ml/liter at 10-day intervals. "
            "Cultural management: Remove infected lower foliage, avoid overhead sprinkler irrigation, and rotate with non-solanaceous crops. "
            "Fruit borer (Helicoverpa armigera) management: Install 5 pheromone traps per acre and spray Bacillus thuringiensis (Bt) @ 2g/liter."
        ),
    },
    {
        "title": "Pradhan Mantri Fasal Bima Yojana (PMFBY) Revised Guidelines",
        "source": "Ministry of Agriculture, GoI",
        "section": "Claim Intimation & Post-Harvest Losses (Section 11.3)",
        "url": "https://pmfby.gov.in/",
        "content": (
            "In case of localized perils (hailstorm, landslide, inundation, cloudburst) or post-harvest losses up to 14 days "
            "from harvest while crops are in cut and spread condition in the field, intimate the loss within 72 hours "
            "through the Crop Insurance App, National Crop Insurance Portal (pmfby.gov.in), or toll-free number 14447."
        ),
    },
    {
        "title": "Dairy & Livestock Monsoon Vaccination Protocol",
        "source": "Department of Animal Husbandry & Dairying (DAHD), GoI",
        "section": "Pre-Monsoon Preventive Immunization Schedule",
        "url": "https://dahd.nic.in/",
        "content": (
            "Vaccinate dairy cattle and buffaloes prior to monsoon onset against Foot and Mouth Disease (FMD) every 6 months, "
            "Haemorrhagic Septicaemia (HS) annually in May-June, and Black Quarter (BQ) in endemic areas. "
            "Administer broad-spectrum deworming 15 days before vaccination for optimal immune response."
        ),
    },
]

STOPWORDS = {
    "the", "is", "at", "which", "on", "and", "a", "an", "in", "to", "for", "of",
    "with", "as", "by", "from", "or", "it", "be", "are", "that", "this", "can",
    "how", "what", "where", "when", "do", "does", "i", "my", "we", "your", "should",
    "tell", "about", "me", "please", "give", "some", "have", "has", "need", "best",
}

_RAG_INDEX_CACHE: Dict[str, Any] = {"mtime": None, "docs": None, "idf": None, "doc_tokens": None}


def tokenize(text: str) -> List[str]:
    words = re.findall(r"\b[a-zA-Z0-9]{3,}\b", (text or "").lower())
    return [w for w in words if w not in STOPWORDS]


def _has_blocked(text: str) -> bool:
    low = (text or "").lower()
    return any(b in low for b in BLOCKED_ACTIVES)


def _get_rag_dataset_path() -> Path:
    ai_service_root = Path(__file__).resolve().parents[2]
    env_override = os.getenv("RAG_DATASET_PATH")
    if env_override:
        return Path(env_override)
    return ai_service_root / "data" / "datasets" / "rag" / "farmer_rag_knowledge.json"


def _load_rag_index() -> Tuple[List[Dict[str, Any]], List[Counter], Dict[str, float]]:
    rag_path = _get_rag_dataset_path()
    mtime = rag_path.stat().st_mtime if rag_path.exists() else -1.0

    if _RAG_INDEX_CACHE["mtime"] == mtime and _RAG_INDEX_CACHE["docs"] is not None:
        return _RAG_INDEX_CACHE["docs"], _RAG_INDEX_CACHE["doc_tokens"], _RAG_INDEX_CACHE["idf"]

    docs: List[Dict[str, Any]] = []
    if rag_path.exists():
        try:
            raw = json.loads(rag_path.read_text(encoding="utf-8"))
            for item in raw:
                combined = f"{item.get('title', '')} {item.get('content', '')}"
                if _has_blocked(combined):
                    continue
                docs.append({
                    "title": item.get("title", "Verified Agricultural Guide"),
                    "source": item.get("authoritativeSource", "ICAR / KVK"),
                    "section": item.get("category") or item.get("cropOrSubject"),
                    "url": item.get("sourceUrl", "https://icar.org.in/"),
                    "keywords": " ".join(item.get("keywords") or []),
                    "content": item.get("content", ""),
                })
        except Exception:
            docs = []

    if not docs:
        docs = list(FALLBACK_CORE_DOCS)

    doc_tokens: List[Counter] = []
    df: Counter = Counter()
    for d in docs:
        text = f"{d['title']} {d.get('section', '')} {d.get('keywords', '')} {d['content']}"
        tokens = tokenize(text)
        counts = Counter(tokens)
        doc_tokens.append(counts)
        for tok in counts.keys():
            df[tok] += 1

    n_docs = max(1, len(docs))
    idf = {tok: math.log((n_docs + 1) / (freq + 1)) + 1.0 for tok, freq in df.items()}

    _RAG_INDEX_CACHE["mtime"] = mtime
    _RAG_INDEX_CACHE["docs"] = docs
    _RAG_INDEX_CACHE["doc_tokens"] = doc_tokens
    _RAG_INDEX_CACHE["idf"] = idf
    return docs, doc_tokens, idf


def execute_grounded_copilot_chat(chat_input: CopilotChatInput) -> CopilotChatResponse:
    """Grounds user agricultural questions strictly in verified RAG documents using BM25-style IDF scoring."""
    query = chat_input.query.strip()
    query_tokens = tokenize(query)

    if not query_tokens:
        return CopilotChatResponse(
            success=False,
            status="INSUFFICIENT_EVIDENCE",
            answer="Your query did not contain sufficient specific agricultural keywords for search.",
            citations=[],
            escalation_advised=True,
        )

    docs, doc_tokens, idf = _load_rag_index()
    max_possible = sum(idf.get(t, 1.0) for t in set(query_tokens)) or 1.0
    q_unique = set(query_tokens)

    matched_results: List[Tuple[Dict[str, Any], float]] = []

    for doc, counts in zip(docs, doc_tokens):
        overlap_score = 0.0
        matched_count = 0
        title_low = doc["title"].lower()
        title_matched = 0
        for t in q_unique:
            tf = counts.get(t, 0)
            if tf > 0:
                matched_count += 1
                w_idf = idf.get(t, 1.0)
                tf_weight = 1.0 + math.log(tf)
                in_title = t in title_low
                if in_title:
                    title_matched += 1
                title_boost = 1.6 if in_title else 1.0
                overlap_score += w_idf * tf_weight * title_boost

        if matched_count == 0:
            continue

        norm_score = overlap_score / (max_possible * 1.45)
        coverage = matched_count / len(q_unique)
        title_cov = title_matched / len(q_unique)
        raw_score = 0.55 * norm_score + 0.25 * coverage + 0.20 * title_cov
        combined_score = min(0.99, round(raw_score, 2))

        if combined_score >= 0.35 and (coverage >= 0.34 or matched_count >= 2):
            matched_results.append((doc, combined_score, raw_score))

    matched_results.sort(key=lambda x: (x[2], x[1]), reverse=True)

    # STRICT RULE: NO FABRICATED RAG. Abstain if no verified document passes threshold.
    if not matched_results:
        return CopilotChatResponse(
            success=False,
            status="INSUFFICIENT_EVIDENCE",
            answer=(
                "I could not locate verified evidence matching your specific query in the current agricultural knowledge documents. "
                "To protect crop health, Farm Fusion does not fabricate agricultural advice. "
                "Please consult one of our verified ICAR-KVK Advisory Desks or book an Agricultural Expert consultation."
            ),
            citations=[],
            escalation_advised=True,
        )

    top_doc, top_score, _ = matched_results[0]
    citations = [
        Citation(
            title=doc["title"],
            source=doc["source"],
            section=doc.get("section"),
            relevance_score=score,
        )
        for doc, score, _ in matched_results[:3]
    ]

    context_prefix = ""
    if chat_input.farmer_context and chat_input.farmer_context.active_crop:
        context_prefix = f"For your active crop ({chat_input.farmer_context.active_crop}):\n\n"

    answer = (
        f"{context_prefix}"
        f"According to {top_doc['title']} ({top_doc.get('section') or top_doc['source']}):\n\n"
        f"{top_doc['content']}"
    )

    return CopilotChatResponse(
        success=True,
        status="GROUNDED_ANSWER",
        answer=answer,
        citations=citations,
        escalation_advised=top_score < 0.55,
    )
