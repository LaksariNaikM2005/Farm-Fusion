"""
Local Ollama client & persistent NumPy semantic vector index for Farm Fusion AI Copilot.

- Uses Ollama REST API (`http://localhost:11434`) via `httpx` — zero extra heavy dependencies.
- Supports dense semantic embeddings (`nomic-embed-text`) stored in `vector_store/farmer_rag_index.npz`.
- Generates strictly grounded, concise, cited answers via local LLM (`qwen2.5:3b` by default)
  with anti-hallucination and blocked-pesticide safety guardrails.
- Degrades cleanly when Ollama is offline or models are not pulled yet (never fabricates LLM output).
"""

import hashlib
import json
import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx
import numpy as np

logger = logging.getLogger("farm_fusion.ollama")

BLOCKED_ACTIVES = ("streptocycline", "streptomycin", "tetracycline", "plantomycin", "captafol")

LANGUAGE_NAMES = {
    "en": "English",
    "kn": "Kannada (ಕನ್ನಡ)",
    "hi": "Hindi (हिंदी)",
}


def get_ollama_config() -> Dict[str, Any]:
    enabled_raw = os.getenv("OLLAMA_ENABLED", "true").strip().lower()
    return {
        "enabled": enabled_raw not in ("0", "false", "no", "off"),
        "base_url": os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/"),
        "api_key": os.getenv("OLLAMA_API_KEY", "").strip(),
        "model": os.getenv("OLLAMA_MODEL", "qwen2.5:3b").strip(),
        "embed_model": os.getenv("OLLAMA_EMBED_MODEL", "nomic-embed-text").strip(),
        "timeout_sec": float(os.getenv("OLLAMA_TIMEOUT_SEC", "25")),
        "temperature": float(os.getenv("OLLAMA_TEMPERATURE", "0.1")),
    }


def _ollama_headers(cfg: Dict[str, Any]) -> Dict[str, str]:
    api_key = cfg.get("api_key", "")
    if api_key:
        return {"Authorization": f"Bearer {api_key}"}
    return {}


def get_vector_store_dir() -> Path:
    ai_service_root = Path(__file__).resolve().parents[2]
    env_dir = os.getenv("VECTOR_STORE_PATH", "").strip()
    if env_dir:
        p = Path(env_dir)
        return p if p.is_absolute() else (ai_service_root / p)
    return ai_service_root / "vector_store"


def contains_blocked_active(text: str) -> Optional[str]:
    low = (text or "").lower()
    for term in BLOCKED_ACTIVES:
        if term in low:
            return term
    return None


def _corpus_fingerprint(docs: List[Dict[str, Any]], embed_model: str) -> str:
    h = hashlib.sha256()
    h.update(embed_model.encode("utf-8"))
    for d in docs:
        h.update(d.get("title", "").encode("utf-8"))
        h.update(d.get("content", "").encode("utf-8"))
    return h.hexdigest()[:16]


def _model_matches(installed_name: str, requested_name: str) -> bool:
    inst = installed_name.strip().lower()
    req = requested_name.strip().lower()
    if inst == req:
        return True
    if ":" not in req and inst == f"{req}:latest":
        return True
    if inst.split(":")[0] == req.split(":")[0] and req.endswith(":latest"):
        return True
    return False


def get_ollama_status(timeout_sec: float = 2.0) -> Dict[str, Any]:
    cfg = get_ollama_config()
    vs_dir = get_vector_store_dir()
    index_file = vs_dir / "farmer_rag_index.npz"
    meta_file = vs_dir / "farmer_rag_meta.json"
    vector_index_ready = index_file.is_file() and meta_file.is_file()

    status: Dict[str, Any] = {
        "enabled": cfg["enabled"],
        "available": False,
        "base_url": cfg["base_url"],
        "model": cfg["model"],
        "embed_model": cfg["embed_model"],
        "model_installed": False,
        "embed_model_installed": False,
        "installed_models": [],
        "vector_index_ready": vector_index_ready,
    }

    if not cfg["enabled"]:
        return status

    try:
        with httpx.Client(timeout=timeout_sec, headers=_ollama_headers(cfg)) as client:
            resp = client.get(f"{cfg['base_url']}/api/tags")
            if resp.status_code == 200:
                payload = resp.json()
                models = [m.get("name", "") for m in payload.get("models", []) if m.get("name")]
                status["available"] = True
                status["installed_models"] = models
                status["model_installed"] = any(_model_matches(m, cfg["model"]) for m in models)
                status["embed_model_installed"] = any(_model_matches(m, cfg["embed_model"]) for m in models)
    except Exception as exc:
        logger.debug("Ollama status check unreachable (%s): %s", cfg["base_url"], exc)

    return status


def embed_texts_with_ollama(texts: List[str], batch_size: int = 32, timeout_sec: float = 60.0) -> Optional[np.ndarray]:
    """Computes L2-normalized dense embeddings via Ollama `/api/embed` (with `/api/embeddings` fallback)."""
    cfg = get_ollama_config()
    if not cfg["enabled"] or not texts:
        return None

    vectors: List[List[float]] = []
    try:
        with httpx.Client(timeout=timeout_sec, headers=_ollama_headers(cfg)) as client:
            for i in range(0, len(texts), batch_size):
                chunk = texts[i : i + batch_size]
                resp = client.post(
                    f"{cfg['base_url']}/api/embed",
                    json={"model": cfg["embed_model"], "input": chunk},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    batch_embs = data.get("embeddings")
                    if isinstance(batch_embs, list) and len(batch_embs) == len(chunk):
                        vectors.extend(batch_embs)
                        continue
                # Fallback for older Ollama endpoints accepting single prompt
                for text in chunk:
                    single = client.post(
                        f"{cfg['base_url']}/api/embeddings",
                        json={"model": cfg["embed_model"], "prompt": text},
                    )
                    if single.status_code != 200:
                        logger.warning("Ollama embedding failed (HTTP %s): %s", single.status_code, single.text[:200])
                        return None
                    emb = single.json().get("embedding")
                    if not emb:
                        return None
                    vectors.append(emb)
    except Exception as exc:
        logger.debug("Ollama embedding request failed: %s", exc)
        return None

    arr = np.asarray(vectors, dtype=np.float32)
    norms = np.linalg.norm(arr, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return arr / norms


def build_and_save_vector_index(docs: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Embeds all RAG documents via Ollama and persists `farmer_rag_index.npz`."""
    cfg = get_ollama_config()
    if not docs:
        return {"success": False, "error": "No RAG documents available to index."}

    status = get_ollama_status(timeout_sec=3.0)
    if not status["available"]:
        return {
            "success": False,
            "error": f"Ollama server not reachable at {cfg['base_url']}. Start Ollama first (`ollama serve`).",
        }
    if not status["embed_model_installed"]:
        return {
            "success": False,
            "error": f"Embedding model '{cfg['embed_model']}' not pulled. Run: ollama pull {cfg['embed_model']}",
        }

    texts = [
        f"{d.get('title', '')}. Category: {d.get('section', '')}. Keywords: {d.get('keywords', '')}. {d.get('content', '')}"
        for d in docs
    ]
    matrix = embed_texts_with_ollama(texts, batch_size=16, timeout_sec=120.0)
    if matrix is None:
        return {"success": False, "error": "Failed to generate embeddings from Ollama."}

    vs_dir = get_vector_store_dir()
    vs_dir.mkdir(parents=True, exist_ok=True)
    index_file = vs_dir / "farmer_rag_index.npz"
    meta_file = vs_dir / "farmer_rag_meta.json"

    np.savez_compressed(index_file, embeddings=matrix)
    fp = _corpus_fingerprint(docs, cfg["embed_model"])
    meta = {
        "embed_model": cfg["embed_model"],
        "doc_count": len(docs),
        "dim": int(matrix.shape[1]),
        "fingerprint": fp,
    }
    meta_file.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return {"success": True, "index_path": str(index_file), **meta}


def load_vector_index(docs: List[Dict[str, Any]]) -> Optional[np.ndarray]:
    """Loads persisted vector index only if model, doc count, and fingerprint match current corpus."""
    cfg = get_ollama_config()
    vs_dir = get_vector_store_dir()
    index_file = vs_dir / "farmer_rag_index.npz"
    meta_file = vs_dir / "farmer_rag_meta.json"
    if not (index_file.is_file() and meta_file.is_file()):
        return None
    try:
        meta = json.loads(meta_file.read_text(encoding="utf-8"))
        if meta.get("embed_model") != cfg["embed_model"]:
            return None
        if int(meta.get("doc_count", -1)) != len(docs):
            return None
        if meta.get("fingerprint") != _corpus_fingerprint(docs, cfg["embed_model"]):
            return None
        data = np.load(index_file)
        embs = data["embeddings"].astype(np.float32)
        if embs.shape[0] != len(docs):
            return None
        return embs
    except Exception as exc:
        logger.debug("Vector index load failed: %s", exc)
        return None


def generate_grounded_answer_with_ollama(
    query: str,
    retrieved_docs: List[Tuple[Dict[str, Any], float]],
    language: str = "en",
    farmer_context: Optional[Dict[str, Any]] = None,
    history: Optional[List[Dict[str, str]]] = None,
) -> Optional[str]:
    """
    Calls local Ollama `/api/chat` in a conversational ChatGPT-style flow strictly scoped to:
    Agriculture, Farming, Crops, Soil, Irrigation, Pests/Diseases, Livestock/Dairy/Fisheries,
    Horticulture, Organic Farming, Agri-Tech/Equipment, Markets/Mandi, Agricultural Education
    (ICAR, SAUs, KVKs, courses/degrees), and Government Agricultural Schemes/Subsidies.
    Politely declines any question outside this scope.
    """
    cfg = get_ollama_config()
    if not cfg["enabled"]:
        return None

    target_lang = LANGUAGE_NAMES.get((language or "en").lower(), "English")

    context_blocks = []
    for idx, (doc, score) in enumerate((retrieved_docs or [])[:3], start=1):
        context_blocks.append(
            f"[{idx}] Title: {doc.get('title', 'Guide')}\n"
            f"Source: {doc.get('source', 'ICAR / KVK')} | Category: {doc.get('section', '')} | Relevance: {score}\n"
            f"Content: {doc.get('content', '')}"
        )
    context_text = "\n\n".join(context_blocks) if context_blocks else "No specific manual excerpt matched; answer using verified Indian agricultural knowledge only if the question is clearly within scope."

    ctx_lines = []
    if farmer_context:
        if farmer_context.get("active_crop"):
            ctx_lines.append(f"Active crop: {farmer_context['active_crop']}")
        if farmer_context.get("district"):
            ctx_lines.append(f"District: {farmer_context['district']}")
        if farmer_context.get("state"):
            ctx_lines.append(f"State: {farmer_context['state']}")
    farmer_summary = " | ".join(ctx_lines) if ctx_lines else "Not provided"

    system_prompt = (
        "You are Farm Fusion AI Copilot — a helpful, conversational, ChatGPT-like Indian agricultural assistant.\n"
        "ALLOWED TOPICS ONLY:\n"
        "- Agriculture, farming practices, crops, seeds, soil health, fertilizers, irrigation, weather\n"
        "- Plant diseases, pests, IPM, organic & natural farming (e.g. Jeevamrit, Beejamrit)\n"
        "- Horticulture, floriculture, sericulture, livestock, dairy, poultry, fisheries, apiculture\n"
        "- Farm equipment, machinery, agri-tech, APMC mandi prices, agribusiness, post-harvest\n"
        "- Agricultural education, careers, universities, colleges, ICAR, SAUs, KVKs, courses & research\n"
        "- Government agricultural schemes, subsidies, insurance & loans (PM-Kisan, PMFBY, PM-KUSUM, KCC, SHC, etc.)\n"
        "RULES:\n"
        "1. If the user's question is NOT related to the allowed topics above, politely refuse and say you can only assist with agriculture, agricultural education, livestock, and government farming schemes.\n"
        "2. When VERIFIED CONTEXT is provided, prioritize facts from it and cite sources inline as [1], [2], [3].\n"
        "3. Do NOT fabricate specific phone numbers, fake URLs, or unverified chemical dosages.\n"
        "4. NEVER recommend prohibited/restricted actives: Streptocycline, Streptomycin, Tetracycline, Plantomycin, or Captafol.\n"
        "5. Respond clearly, conversationally, and practically using concise bullet points where helpful.\n"
        "6. Advise consulting a local KVK or agricultural officer before applying chemical sprays.\n"
        f"7. Respond strictly in {target_lang}."
    )

    user_prompt = (
        f"FARMER CONTEXT: {farmer_summary}\n\n"
        f"VERIFIED CONTEXT:\n{context_text}\n\n"
        f"QUESTION: {query}"
    )

    messages: List[Dict[str, str]] = [{"role": "system", "content": system_prompt}]
    if history:
        for msg in history[-6:]:
            role = (msg.get("role") or "").strip().lower()
            content = (msg.get("content") or "").strip()
            if role in ("user", "assistant") and content:
                messages.append({"role": role, "content": content[:1500]})
    messages.append({"role": "user", "content": user_prompt})

    try:
        with httpx.Client(timeout=cfg["timeout_sec"], headers=_ollama_headers(cfg)) as client:
            resp = client.post(
                f"{cfg['base_url']}/api/chat",
                json={
                    "model": cfg["model"],
                    "stream": False,
                    "messages": messages,
                    "options": {
                        "temperature": max(cfg["temperature"], 0.2),
                        "top_p": 0.9,
                        "num_predict": 500,
                    },
                },
            )
            if resp.status_code != 200:
                logger.warning("Ollama /api/chat failed (HTTP %s): %s", resp.status_code, resp.text[:200])
                return None
            data = resp.json()
            answer = (data.get("message") or {}).get("content", "").strip()
            if not answer:
                return None
            blocked = contains_blocked_active(answer)
            if blocked:
                logger.warning("Blocked active '%s' detected in Ollama response — falling back to extractive answer.", blocked)
                return None
            return answer
    except Exception as exc:
        logger.debug("Ollama chat generation unavailable: %s", exc)
        return None

