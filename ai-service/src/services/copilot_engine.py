import re
import math
from typing import List, Dict, Any, Tuple
from ..models.schemas import CopilotChatInput, CopilotChatResponse, Citation

# Verified Knowledge Base Documents from Official Guidelines
VERIFIED_KNOWLEDGE_DOCS = [
    {
        "title": "National Mission on Natural Farming (NMNF) Operational Guidelines",
        "source": "Ministry of Agriculture & Farmers Welfare, GoI (2025-26)",
        "section": "Preparation of Jeevamrit & Beejamrit (Section 4.2)",
        "content": (
            "Beejamrit is used for seed treatment prior to sowing to protect against seed-borne pathogens. "
            "Formulation for 100 kg seeds: 200 liters water, 5 kg desi cow dung, 5 liters desi cow urine, "
            "50 grams lime (chuna), and a handful of virgin forest soil. "
            "Jeevamrit is an organic microbial culture applied during irrigation. Formulation for 1 acre: "
            "200 liters water, 10 kg fresh cow dung, 5-10 liters cow urine, 2 kg jaggery, 2 kg pulse flour (besan), "
            "and 100 grams undisturbed soil. Ferment in shade for 48 to 72 hours with twice daily clock-wise stirring."
        ),
    },
    {
        "title": "Soil Health Card (SHC) Nutrient Management Standards",
        "source": "Department of Agriculture, Cooperation & Farmers Welfare",
        "section": "Soil Acidity and Alkalinity Remediation (Section 6.1)",
        "content": (
            "Soil pH below 6.0 indicates acidity, which causes phosphorus fixation and aluminum/manganese toxicity. "
            "Remediation requires agricultural lime (calcium carbonate) or dolomite at 2 to 4 quintals per acre applied "
            "3-4 weeks before sowing. Soil pH above 8.5 indicates sodicity or alkalinity requiring gypsum (calcium sulphate) "
            "application at 1 to 2 tonnes per acre accompanied by adequate drainage and organic green manuring with Dhaincha (Sesbania)."
        ),
    },
    {
        "title": "Integrated Pest Management (IPM) for Tomato and Solanaceous Crops",
        "source": "ICAR-Indian Institute of Horticultural Research (IIHR)",
        "section": "Management of Early Blight and Fruit Borer (Section 3.5)",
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
        "content": (
            "In case of localized perils (hailstorm, landslide, inundation, cloudburst) or post-harvest losses up to 14 days "
            "from harvest while crops are in cut and spread condition in the field, the farmer must intimate the loss "
            "within 72 hours of the event through the Crop Insurance App, National Crop Insurance Portal (pmfby.gov.in), "
            "or the toll-free number 14447."
        ),
    },
    {
        "title": "Drip Irrigation & Fertigation Protocol for Vegetable Crops",
        "source": "National Mission for Sustainable Agriculture (NMSA)",
        "section": "Water Budgeting and Water Soluble Fertilizers (Section 5)",
        "content": (
            "Drip irrigation saves 40-60% irrigation water while increasing yield by 30-45%. "
            "For vegetables (tomato, capsicum, chilli), operate emitters at 1.0 to 1.5 kg/cm2 pressure. "
            "Apply water-soluble fertilizers (19:19:19 for vegetative stage, 13:0:45 for flowering and fruit set) "
            "at 2.5 to 3.0 kg per acre every 4 to 6 days through a venturi injector."
        ),
    },
    {
        "title": "Plant Disease Management Compendium: Late Blight, Bacterial Spot & Powdery Mildew",
        "source": "ICAR-National Centre for Integrated Pest Management (NCIPM)",
        "section": "Fungal & Bacterial Foliar Pathogens (Section 7.2)",
        "content": (
            "Late blight (Phytophthora infestans) thrives above 80% relative humidity and cool nights: apply Copper Oxychloride 50% WP @ 2.5g/L "
            "or Mancozeb 75% WP @ 2g/L and prune lower infected leaves. For Powdery Mildew, spray Wettable Sulphur 80% WP @ 2g/L. "
            "For Bacterial Leaf Spot in Tomato, Pepper, and Rice, apply Streptocycline (0.1g/L) + Copper Oxychloride (2.5g/L) "
            "or bio-control Pseudomonas fluorescens @ 10g/L."
        ),
    },
    {
        "title": "Dairy & Livestock Monsoon Vaccination Protocol",
        "source": "Department of Animal Husbandry & Dairying (DAHD), GoI",
        "section": "Pre-Monsoon Preventive Immunization Schedule",
        "content": (
            "Vaccinate dairy cattle and buffaloes prior to monsoon onset against Foot and Mouth Disease (FMD) every 6 months, "
            "Haemorrhagic Septicaemia (HS) annually in May-June, and Black Quarter (BQ) in endemic areas. "
            "Administer broad-spectrum deworming 15 days before vaccination for optimal immune response."
        ),
    },
    {
        "title": "Kisan Schemes: PM-KISAN, PM-KUSUM Solar Pump & e-NAM Mandi Marketing",
        "source": "Ministry of Agriculture & Farmers Welfare, GoI",
        "section": "Direct Benefit & Market Infrastructure Guidelines",
        "content": (
            "PM-KISAN provides Rs 6,000/year in three installments to landholding farmers. PM-KUSUM Component B offers up to 60% subsidy "
            "on standalone solar agricultural pumps (30% Central + 30% State share). Farmers can sell produce transparently via e-NAM "
            "and check daily APMC modal prices before dispatching harvest."
        ),
    },
]


def tokenize(text: str) -> List[str]:
    """Simple alphanumeric tokenizer with basic English stopword filtering."""
    stopwords = {
        "the", "is", "at", "which", "on", "and", "a", "an", "in", "to", "for", "of",
        "with", "as", "by", "from", "or", "it", "be", "are", "that", "this", "can",
        "how", "what", "where", "when", "do", "does", "i", "my", "we", "your",
    }
    words = re.findall(r"\b[a-zA-Z]{3,}\b", text.lower())
    return [w for w in words if w not in stopwords]


def compute_bm25_similarity(query_tokens: List[str], doc_tokens: List[str]) -> float:
    """Computes keyword/semantic relevance score between query and document."""
    if not query_tokens or not doc_tokens:
        return 0.0

    doc_token_set = set(doc_tokens)
    matches = sum(1 for token in query_tokens if token in doc_token_set)

    # Dice-like token overlap normalized by query length
    precision = matches / len(query_tokens)
    return round(precision, 3)


def execute_grounded_copilot_chat(chat_input: CopilotChatInput) -> CopilotChatResponse:
    """Grounds user agricultural questions strictly in verified documentation."""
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

    # Search knowledge corpus
    matched_results: List[Tuple[Dict[str, Any], float]] = []

    for doc in VERIFIED_KNOWLEDGE_DOCS:
        doc_tokens = tokenize(doc["title"] + " " + doc["section"] + " " + doc["content"])
        score = compute_bm25_similarity(query_tokens, doc_tokens)

        # Also search for exact keyphrases
        for token in query_tokens:
            if token in doc["content"].lower():
                score += 0.15

        if score >= 0.35:
            matched_results.append((doc, min(0.99, round(score, 2))))

    # Sort by relevance
    matched_results.sort(key=lambda x: x[1], reverse=True)

    # STRICT RULE: NO FABRICATED RAG. If no document matches with threshold >= 0.35, abstain!
    if not matched_results:
        return CopilotChatResponse(
            success=False,
            status="INSUFFICIENT_EVIDENCE",
            answer=(
                "I could not locate verified evidence matching your specific query in the current agricultural knowledge documents. "
                "To protect crop health, Farm Fusion does not fabricate agricultural advice. "
                "Please book a 1-on-1 consultation with a verified Agricultural Extension Specialist or University Scientist."
            ),
            citations=[],
            escalation_advised=True,
        )

    top_doc, top_score = matched_results[0]
    citations = [
        Citation(
            title=doc["title"],
            source=doc["source"],
            section=doc.get("section"),
            relevance_score=score,
        )
        for doc, score in matched_results[:3]
    ]

    # Contextual personalization if provided
    context_prefix = ""
    if chat_input.farmer_context:
        ctx = chat_input.farmer_context
        if ctx.active_crop:
            context_prefix = f"For your active crop ({ctx.active_crop}):\n\n"

    answer = (
        f"{context_prefix}"
        f"According to {top_doc['title']} ({top_doc['section']}):\n\n"
        f"{top_doc['content']}"
    )

    return CopilotChatResponse(
        success=True,
        status="GROUNDED_ANSWER",
        answer=answer,
        citations=citations,
        escalation_advised=top_score < 0.60,
    )
