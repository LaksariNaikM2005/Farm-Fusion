import json
import math
import os
import re
import time
from collections import Counter
from pathlib import Path
from typing import List, Dict, Any, Tuple, Optional

import numpy as np

from ..models.schemas import CopilotChatInput, CopilotChatResponse, Citation
from .ollama_rag import (
    BLOCKED_ACTIVES,
    contains_blocked_active,
    embed_texts_with_ollama,
    generate_grounded_answer_with_ollama,
    get_ollama_config,
    load_vector_index,
)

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

# Validated on stratified 70:30 benchmark (`scripts/evaluate_copilot_rag.py`)
HYBRID_ALPHA = float(os.getenv("RAG_HYBRID_ALPHA", "0.60"))
HYBRID_COS_MIN = float(os.getenv("RAG_HYBRID_COS_MIN", "0.60"))
HYBRID_LEX_MIN = float(os.getenv("RAG_HYBRID_LEX_MIN", "0.08"))
LEX_ONLY_MIN = float(os.getenv("RAG_LEX_ONLY_MIN", "0.35"))
LEX_MIN_COVERAGE = float(os.getenv("RAG_LEX_MIN_COVERAGE", "0.28"))
LEX_MIN_MATCHED_TOKENS = int(os.getenv("RAG_LEX_MIN_MATCHED_TOKENS", "2"))

_RAG_INDEX_CACHE: Dict[str, Any] = {
    "mtime": None,
    "docs": None,
    "idf": None,
    "doc_tokens": None,
    "doc_title_tokens": None,
    "embeddings": None,
}


def tokenize(text: str) -> List[str]:
    words = re.findall(r"\b[a-zA-Z0-9]{3,}\b", (text or "").lower())
    return [w for w in words if w not in STOPWORDS]


def _get_rag_dataset_path() -> Path:
    ai_service_root = Path(__file__).resolve().parents[2]
    env_override = os.getenv("RAG_DATASET_PATH")
    if env_override:
        return Path(env_override)
    return ai_service_root / "data" / "datasets" / "rag" / "farmer_rag_knowledge.json"


def _load_rag_index(force_reload: bool = False) -> Tuple[List[Dict[str, Any]], List[Counter], Dict[str, float], Optional[np.ndarray]]:
    rag_path = _get_rag_dataset_path()
    mtime = rag_path.stat().st_mtime if rag_path.exists() else -1.0

    if not force_reload and _RAG_INDEX_CACHE["mtime"] == mtime and _RAG_INDEX_CACHE["docs"] is not None:
        # Refresh embeddings pointer lazily if index file was just built
        if _RAG_INDEX_CACHE["embeddings"] is None:
            _RAG_INDEX_CACHE["embeddings"] = load_vector_index(_RAG_INDEX_CACHE["docs"])
        return (
            _RAG_INDEX_CACHE["docs"],
            _RAG_INDEX_CACHE["doc_tokens"],
            _RAG_INDEX_CACHE["idf"],
            _RAG_INDEX_CACHE["embeddings"],
        )

    docs: List[Dict[str, Any]] = []
    if rag_path.exists():
        try:
            raw = json.loads(rag_path.read_text(encoding="utf-8"))
            for item in raw:
                combined = f"{item.get('title', '')} {item.get('content', '')}"
                if contains_blocked_active(combined):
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
    doc_title_tokens: List[set] = []
    df: Counter = Counter()
    for d in docs:
        text = f"{d['title']} {d.get('section', '')} {d.get('keywords', '')} {d['content']}"
        tokens = tokenize(text)
        counts = Counter(tokens)
        doc_tokens.append(counts)
        doc_title_tokens.append(set(tokenize(d["title"])))
        for tok in counts.keys():
            df[tok] += 1

    n_docs = max(1, len(docs))
    idf = {tok: math.log((n_docs + 1) / (freq + 1)) + 1.0 for tok, freq in df.items()}
    embeddings = load_vector_index(docs)

    _RAG_INDEX_CACHE["mtime"] = mtime
    _RAG_INDEX_CACHE["docs"] = docs
    _RAG_INDEX_CACHE["doc_tokens"] = doc_tokens
    _RAG_INDEX_CACHE["doc_title_tokens"] = doc_title_tokens
    _RAG_INDEX_CACHE["idf"] = idf
    _RAG_INDEX_CACHE["embeddings"] = embeddings
    return docs, doc_tokens, idf, embeddings


def get_loaded_rag_docs() -> List[Dict[str, Any]]:
    docs, _, _, _ = _load_rag_index()
    return docs


def clear_rag_cache() -> None:
    _RAG_INDEX_CACHE["mtime"] = None
    _RAG_INDEX_CACHE["docs"] = None
    _RAG_INDEX_CACHE["embeddings"] = None


def retrieve_hybrid_documents(
    query: str,
    top_k: int = 3,
) -> Tuple[List[Tuple[Dict[str, Any], float]], str]:
    """
    Hybrid retriever:
    - Uses BM25-IDF lexical score on all queries.
    - When persisted Ollama embeddings (`vector_store/farmer_rag_index.npz`) exist and
      Ollama `/api/embed` responds, fuses dense cosine similarity with lexical score.
    """
    query_tokens = tokenize(query)
    if not query_tokens:
        return [], "none"

    docs, doc_tokens, idf, embeddings = _load_rag_index()
    doc_title_tokens = _RAG_INDEX_CACHE["doc_title_tokens"] or [set(tokenize(d["title"])) for d in docs]
    q_unique = set(query_tokens)
    max_possible = sum(idf.get(t, 1.0) for t in q_unique) or 1.0
    required_matches = 1 if len(q_unique) <= 1 else LEX_MIN_MATCHED_TOKENS

    lexical_scores: List[float] = []
    lexical_matched: List[int] = []
    lexical_coverage: List[float] = []

    for counts, title_toks in zip(doc_tokens, doc_title_tokens):
        overlap_score = 0.0
        matched_count = 0
        title_matched = 0
        for t in q_unique:
            tf = counts.get(t, 0)
            if tf > 0:
                matched_count += 1
                w_idf = idf.get(t, 1.0)
                tf_weight = 1.0 + math.log(tf)
                # Whole-word title token matching prevents false substring hits (e.g. "wood" in "sandalwood")
                in_title = t in title_toks
                if in_title:
                    title_matched += 1
                title_boost = 1.6 if in_title else 1.0
                overlap_score += w_idf * tf_weight * title_boost

        if matched_count == 0:
            lexical_scores.append(0.0)
            lexical_matched.append(0)
            lexical_coverage.append(0.0)
            continue

        norm_score = overlap_score / (max_possible * 1.45)
        coverage = matched_count / len(q_unique)
        title_cov = title_matched / len(q_unique)
        raw_lex = 0.55 * norm_score + 0.25 * coverage + 0.20 * title_cov
        lexical_scores.append(raw_lex)
        lexical_matched.append(matched_count)
        lexical_coverage.append(coverage)

    # Optional dense vector retrieval via Ollama `nomic-embed-text`
    retrieval_mode = "bm25_idf"
    dense_scores: Optional[np.ndarray] = None
    if embeddings is not None:
        q_emb = embed_texts_with_ollama([query], batch_size=1, timeout_sec=6.0)
        if q_emb is not None and q_emb.shape[1] == embeddings.shape[1]:
            dense_scores = np.dot(embeddings, q_emb[0])
            retrieval_mode = "hybrid_vector_bm25"

    scored_candidates: List[Tuple[Dict[str, Any], float, float]] = []
    for idx, doc in enumerate(docs):
        lex = lexical_scores[idx]
        mc = lexical_matched[idx]
        cov = lexical_coverage[idx]
        has_strong_lex = mc >= required_matches and cov >= LEX_MIN_COVERAGE and lex >= LEX_ONLY_MIN

        if dense_scores is not None:
            cos = max(0.0, float(dense_scores[idx]))
            raw_fused = HYBRID_ALPHA * cos + (1.0 - HYBRID_ALPHA) * min(1.0, lex)
            # Require genuine semantic agreement OR multi-token lexical evidence to block OOD false positives
            if (cos >= HYBRID_COS_MIN and lex >= HYBRID_LEX_MIN) or has_strong_lex:
                scored_candidates.append((doc, min(0.99, round(raw_fused, 2)), raw_fused))
        else:
            if has_strong_lex:
                scored_candidates.append((doc, min(0.99, round(lex, 2)), lex))

    scored_candidates.sort(key=lambda x: (x[2], x[1]), reverse=True)
    return [(d, s) for d, s, _ in scored_candidates[:top_k]], retrieval_mode


# Domain guardrails: Allow Agriculture, Farming, Crops, Livestock, Horticulture,
# Agricultural Education/Careers, Government Schemes, Markets & Agri-Tech.
AGRI_DOMAIN_KEYWORDS = {
    "agri", "agricult", "farm", "farmer", "farming", "crop", "crops", "soil", "seed", "seeds",
    "harvest", "sow", "sowing", "plough", "plow", "irrigat", "drip", "sprinkler", "canal",
    "fertiliz", "urea", "npk", "dap", "potash", "manure", "compost", "vermicompost", "mulch",
    "pesticid", "fungicid", "herbicid", "insecticid", "nematicid", "weed", "pest", "aphid",
    "borer", "armyworm", "blight", "rust", "mildew", "wilt", "rot", "spot", "scab", "mosaic",
    "virus", "leaf", "leaves", "stem", "root", "yield", "disease", "patholog", "entomolog",
    "agronom", "horticult", "floricult", "sericult", "apicult", "silvicult", "hydropon",
    "aquapon", "greenhouse", "polyhouse", "organic", "natural", "jeevamrit", "beejamrit",
    "neem", "trichoderma", "pseudomonas", "biofertiliz", "kharif", "rabi", "zaid", "monsoon",
    "weather", "rain", "humidity", "temperature", "climate", "drought", "flood", "frost",
    "mandi", "apmc", "msp", "price", "market", "agmarknet", "enam", "export", "storage",
    "warehouse", "cold chain", "tractor", "harvester", "rotavator", "sprayer", "drone",
    "equipment", "machin", "livestock", "cattle", "cow", "buffalo", "goat", "sheep", "dairy",
    "milk", "poultry", "chicken", "egg", "fish", "fisheri", "aquacult", "prawn", "shrimp",
    "vet", "veterinar", "vaccin", "fmd", "fodder", "silage", "honey", "bee",
    "scheme", "subsidy", "insurance", "loan", "credit", "kcc", "pmkisan", "kisan", "pmfby",
    "kusum", "pm-kisan", "pm-kusum", "nabard", "icar", "kvk", "iihr", "iari", "sau", "atari",
    "shc", "nmnf", "rkvy", "nfsm", "midh", "fpo", "govt", "government", "yojana", "grant",
    "educat", "college", "universit", "degree", "course", "bsc", "msc", "phd", "diploma",
    "admission", "syllabus", "exam", "career", "job", "research", "extension", "training",
    "scholarship", "student", "institute", "campus", "krishi", "fasal", "khet", "kheti",
    "tomato", "potato", "onion", "rice", "paddy", "wheat", "maize", "corn", "soybean",
    "soyabean", "cotton", "sugarcane", "chili", "chilli", "pepper", "brinjal", "cabbage",
    "cauliflower", "grape", "apple", "mango", "banana", "citrus", "orange", "peach",
    "cherry", "strawberry", "coconut", "arecanut", "coffee", "tea", "spice", "turmeric",
    "ginger", "garlic", "pulses", "lentil", "chickpea", "gram", "millet", "ragi", "jowar",
    "bajra", "groundnut", "peanut", "sunflower", "mustard", "sesame", "sugarcane", "papaya",
}

GREETING_PATTERNS = re.compile(
    r"^\s*(hi|hello|hey|namaste|namaskara|good\s+(morning|afternoon|evening)|help|who\s+are\s+you|what\s+can\s+you\s+do|start)\b[!.,?]*\s*$",
    re.IGNORECASE,
)

OFF_TOPIC_PATTERNS = re.compile(
    r"\b(cricket|ipl|football|soccer|movie|film|actor|actress|song|music|netflix|anime|"
    r"bitcoin|crypto|cryptocurrency|ethereum|stock\s+market|forex|casino|betting|"
    r"python\s+code|javascript|java\s+code|c\+\+|html|css|sql\s+query|programming|debug\s+code|"
    r"write\s+a\s+poem|tell\s+me\s+a\s+joke|joke|riddle|horoscope|astrology|mars|alien|"
    r"recipe\s+for\s+cake|pizza|burger|video\s+game|fortnite|pubg|minecraft|gta|"
    r"celebrity|gossip|election\s+poll|trump|biden|iphone|laptop|ps5|xbox|car\s+engine)\b",
    re.IGNORECASE,
)

POLITE_REJECTION_TEXT = {
    "en": (
        "I appreciate your question, but I am **Farm Fusion AI Copilot**, dedicated exclusively to the "
        "**Agriculture Sector**. I can only assist with topics such as:\n"
        "- Crops, soil health, irrigation, weather, pests & plant diseases\n"
        "- Organic & natural farming, horticulture, livestock, dairy, poultry & fisheries\n"
        "- **Agricultural Education** (ICAR, SAUs, KVKs, B.Sc./M.Sc. Agriculture, courses & careers)\n"
        "- **Government Agricultural Schemes & Subsidies** (PM-Kisan, PMFBY, PM-KUSUM, KCC, SHC, etc.)\n"
        "- Farm equipment, APMC mandi prices & agri-business\n\n"
        "Please feel free to ask me any question related to agriculture!"
    ),
    "hi": (
        "आपका प्रश्न पूछने के लिए धन्यवाद, लेकिन मैं **Farm Fusion AI Copilot** हूँ और केवल **कृषि क्षेत्र** से जुड़े प्रश्नों में सहायता कर सकता हूँ "
        "(जैसे फसल, मिट्टी, रोग नियंत्रण, पशुपालन, मंडी भाव, **कृषि शिक्षा**, और **सरकारी कृषि योजनाएँ** जैसे PM-Kisan, PMFBY, PM-KUSUM)।\n\n"
        "कृपया कृषि से संबंधित कोई प्रश्न पूछें!"
    ),
    "kn": (
        "ನಿಮ್ಮ ಪ್ರಶ್ನೆಗೆ ಧನ್ಯವಾದಗಳು, ಆದರೆ ನಾನು **Farm Fusion AI Copilot** ಆಗಿದ್ದು, ಕೇವಲ **ಕೃಷಿ ಕ್ಷೇತ್ರಕ್ಕೆ** ಸಂಬಂಧಿಸಿದ ಪ್ರಶ್ನೆಗಳಿಗೆ ಮಾತ್ರ ಉತ್ತರಿಸಬಲ್ಲೆ "
        "(ಬೆಳೆಗಳು, ಮಣ್ಣಿನ ಆರೋಗ್ಯ, ರೋಗ ನಿಯಂತ್ರಣ, ಪಶುಸಂಗೋಪನೆ, ಮಾರುಕಟ್ಟೆ ಬೆಲೆಗಳು, **ಕೃಷಿ ಶಿಕ್ಷಣ**, ಮತ್ತು **ಸರ್ಕಾರಿ ಕೃಷಿ ಯೋಜನೆಗಳು**).\n\n"
        "ದಯವಿಟ್ಟು ಕೃಷಿಗೆ ಸಂಬಂಧಿಸಿದ ಪ್ರಶ್ನೆಯನ್ನು ಕೇಳಿ!"
    ),
}


def is_greeting_query(query: str) -> bool:
    return bool(GREETING_PATTERNS.match((query or "").strip()))


def is_agriculture_related_query(query: str) -> bool:
    q = (query or "").lower()
    if OFF_TOPIC_PATTERNS.search(q):
        return False
    words = re.findall(r"[a-zA-Z0-9_-]{2,}", q)
    has_agri = any(
        any((w == kw if len(kw) <= 3 else w.startswith(kw)) for kw in AGRI_DOMAIN_KEYWORDS)
        for w in words
    )
    if has_agri:
        return True
    # Check non-ASCII Indic script agricultural queries (Kannada / Hindi)
    if re.search(r"[\u0900-\u097F\u0C80-\u0CFF]", q):
        return True
    return False


def execute_grounded_copilot_chat(chat_input: CopilotChatInput) -> CopilotChatResponse:
    """Conversational, ChatGPT-like agricultural assistant strictly scoped to Agriculture, Education & Schemes."""
    t0 = time.perf_counter()
    query = chat_input.query.strip()
    language = (chat_input.language or "en").strip().lower()
    cfg = get_ollama_config()

    # 1. Friendly greeting / capability response
    if is_greeting_query(query):
        greeting_answer = (
            "Hello! I am **Farm Fusion AI Copilot** 🌾 — your agricultural assistant.\n\n"
            "Ask me anything about:\n"
            "- **Crops & Soil:** cultivation, fertilizers, irrigation, weather & pest/disease control\n"
            "- **Government Schemes:** PM-Kisan, PMFBY, PM-KUSUM, KCC, Soil Health Card & subsidies\n"
            "- **Agricultural Education:** ICAR institutes, SAUs, KVKs, B.Sc./M.Sc. Agriculture & careers\n"
            "- **Livestock & Allied Sectors:** dairy, poultry, fisheries & organic farming\n"
            "- **Markets & Equipment:** APMC mandi prices & rental machinery\n\n"
            "How can I help with your farm or agricultural studies today?"
        )
        return CopilotChatResponse(
            success=True,
            status="GROUNDED_ANSWER",
            answer=greeting_answer,
            citations=[],
            escalation_advised=False,
            domain_allowed=True,
            engine="GREETING",
            retrieval_mode="none",
            ollama_available=False,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    # 2. Strict domain guardrail — politely reject non-agriculture queries
    matched_results, retrieval_mode = retrieve_hybrid_documents(query, top_k=3)
    in_domain = is_agriculture_related_query(query) or bool(matched_results)

    if not in_domain:
        return CopilotChatResponse(
            success=False,
            status="OUT_OF_SCOPE",
            answer=POLITE_REJECTION_TEXT.get(language, POLITE_REJECTION_TEXT["en"]),
            citations=[],
            escalation_advised=False,
            domain_allowed=False,
            engine="DOMAIN_GUARD",
            retrieval_mode=retrieval_mode,
            ollama_available=False,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    citations = [
        Citation(
            title=doc["title"],
            source=doc["source"],
            section=doc.get("section"),
            relevance_score=score,
        )
        for doc, score in matched_results
    ]

    farmer_ctx_dict = None
    if chat_input.farmer_context:
        farmer_ctx_dict = chat_input.farmer_context.model_dump(exclude_none=True)

    history_list = (
        [m.model_dump() for m in chat_input.history]
        if chat_input.history
        else None
    )

    # 3. Try ChatGPT-style conversational generation via Ollama (with RAG context + multi-turn history)
    ollama_answer = generate_grounded_answer_with_ollama(
        query=query,
        retrieved_docs=matched_results,
        language=language,
        farmer_context=farmer_ctx_dict,
        history=history_list,
    )

    if ollama_answer:
        engine = "OLLAMA_HYBRID_RAG" if retrieval_mode == "hybrid_vector_bm25" else "OLLAMA_LEXICAL_RAG"
        top_score = matched_results[0][1] if matched_results else 0.7
        return CopilotChatResponse(
            success=True,
            status="GROUNDED_ANSWER",
            answer=ollama_answer,
            citations=citations,
            escalation_advised=bool(matched_results and top_score < 0.55),
            domain_allowed=True,
            engine=engine,
            llm_model=cfg["model"],
            retrieval_mode=retrieval_mode,
            ollama_available=True,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    # 4. If Ollama is offline and no RAG document matched, give honest INSUFFICIENT_EVIDENCE response
    if not matched_results:
        return CopilotChatResponse(
            success=False,
            status="INSUFFICIENT_EVIDENCE",
            answer=(
                "I understand your question is related to agriculture, but I could not locate a specific verified entry "
                "in my offline knowledge base right now (and the local Ollama LLM is currently offline). "
                "Please rephrase with more specific crop, scheme, or institution keywords, or consult a verified "
                "ICAR-KVK Advisory Desk / Agricultural Expert on Farm Fusion."
            ),
            citations=[],
            escalation_advised=True,
            domain_allowed=True,
            engine="EXTRACTIVE_RAG",
            retrieval_mode=retrieval_mode,
            ollama_available=False,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    # 5. Honest extractive fallback when Ollama server is offline or model not yet pulled
    top_doc, top_score = matched_results[0]
    context_prefix = ""
    if farmer_ctx_dict and farmer_ctx_dict.get("active_crop"):
        context_prefix = f"For your active crop ({farmer_ctx_dict['active_crop']}):\n\n"

    extractive_answer = (
        f"{context_prefix}"
        f"According to {top_doc['title']} ({top_doc.get('section') or top_doc['source']}):\n\n"
        f"{top_doc['content']}"
    )

    return CopilotChatResponse(
        success=True,
        status="GROUNDED_ANSWER",
        answer=extractive_answer,
        citations=citations,
        escalation_advised=top_score < 0.55,
        domain_allowed=True,
        engine="EXTRACTIVE_RAG_FALLBACK",
        llm_model=None,
        retrieval_mode=retrieval_mode,
        ollama_available=False,
        latency_ms=int((time.perf_counter() - t0) * 1000),
    )
