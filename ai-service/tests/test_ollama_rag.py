import os
import sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from src.models.schemas import CopilotChatInput
from src.services import copilot_engine, ollama_rag


def test_offline_ollama_falls_back_honestly(monkeypatch):
    """When Ollama is unavailable, copilot still returns grounded extractive RAG honestly tagged."""
    monkeypatch.setattr(copilot_engine, "generate_grounded_answer_with_ollama", lambda **kwargs: None)

    res = copilot_engine.execute_grounded_copilot_chat(
        CopilotChatInput(query="How to prepare Jeevamrit and Beejamrit for seed treatment?")
    )
    assert res.success is True
    assert res.status == "GROUNDED_ANSWER"
    assert res.ollama_available is False
    assert res.engine == "EXTRACTIVE_RAG_FALLBACK"
    assert res.llm_model is None
    assert "Jeevamrit" in res.answer
    assert len(res.citations) > 0


def test_ollama_grounded_synthesis_path(monkeypatch):
    """When Ollama returns safe grounded output, engine reports OLLAMA_LEXICAL_RAG & model name."""
    monkeypatch.setenv("OLLAMA_MODEL", "qwen2.5:3b")
    monkeypatch.setattr(
        copilot_engine,
        "generate_grounded_answer_with_ollama",
        lambda **kwargs: "To prepare Beejamrit for 100 kg seeds, mix cow dung, urine, lime, and virgin soil [1].",
    )

    res = copilot_engine.execute_grounded_copilot_chat(
        CopilotChatInput(query="How to prepare Beejamrit for seed treatment?")
    )
    assert res.success is True
    assert res.status == "GROUNDED_ANSWER"
    assert res.ollama_available is True
    assert res.engine in ("OLLAMA_LEXICAL_RAG", "OLLAMA_HYBRID_RAG")
    assert res.llm_model == "qwen2.5:3b"
    assert "[1]" in res.answer


def test_blocked_active_safety_filter():
    """Verify prohibited actives are detected cleanly."""
    assert ollama_rag.contains_blocked_active("Spray Streptocycline 0.1g/L") == "streptocycline"
    assert ollama_rag.contains_blocked_active("Apply Captafol 80% WP") == "captafol"
    assert ollama_rag.contains_blocked_active("Apply Trichoderma harzianum @ 5g/L") is None


def test_abstention_never_calls_ollama(monkeypatch):
    """Unverified off-domain query must abstain BEFORE invoking Ollama LLM."""
    called = {"count": 0}

    def _boom(**kwargs):
        called["count"] += 1
        return "SHOULD NOT HAPPEN"

    monkeypatch.setattr(copilot_engine, "generate_grounded_answer_with_ollama", _boom)

    res = copilot_engine.execute_grounded_copilot_chat(
        CopilotChatInput(query="How to cultivate synthetic cryptocurrency pineapples on Mars?")
    )
    assert res.success is False
    assert res.status == "INSUFFICIENT_EVIDENCE"
    assert res.citations == []
    assert res.escalation_advised is True
    assert called["count"] == 0


def test_vector_index_persistence_roundtrip(tmp_path, monkeypatch):
    """Persisted numpy vector store saves/loads cleanly only when fingerprint matches."""
    monkeypatch.setenv("VECTOR_STORE_PATH", str(tmp_path))
    monkeypatch.setenv("OLLAMA_EMBED_MODEL", "nomic-embed-text")
    docs = [
        {"title": "Tomato Early Blight", "section": "Disease", "keywords": "tomato blight", "content": "Alternaria solani"},
        {"title": "PMFBY Insurance", "section": "Scheme", "keywords": "insurance claim", "content": "72 hours"},
    ]

    monkeypatch.setattr(
        ollama_rag,
        "get_ollama_status",
        lambda timeout_sec=3.0: {"available": True, "embed_model_installed": True},
    )
    fake_vecs = np.array([[1.0, 0.0, 0.0, 0.0], [0.0, 1.0, 0.0, 0.0]], dtype=np.float32)
    monkeypatch.setattr(ollama_rag, "embed_texts_with_ollama", lambda texts, **kw: fake_vecs)

    built = ollama_rag.build_and_save_vector_index(docs)
    assert built["success"] is True
    assert built["doc_count"] == 2
    assert built["dim"] == 4

    loaded = ollama_rag.load_vector_index(docs)
    assert loaded is not None
    assert loaded.shape == (2, 4)

    # Mutating corpus invalidates fingerprint safely
    assert ollama_rag.load_vector_index(docs[:1]) is None


def test_single_token_ood_traps_abstain(monkeypatch):
    """Whole-word title matching + multi-token gate must reject single-word collisions like 'Bell' or 'dosage'."""
    monkeypatch.setattr(copilot_engine, "generate_grounded_answer_with_ollama", lambda **kwargs: None)
    # Force lexical-only path to verify BM25 gate independent of live Ollama
    monkeypatch.setattr(copilot_engine, "embed_texts_with_ollama", lambda *args, **kwargs: None)

    traps = [
        "Explain quantum entanglement and Bell inequality theorem simply",
        "Give me a wood fired Neapolitan margherita pizza dough recipe",
        "What dosage of ibuprofen treats a migraine headache in adults?",
    ]
    for q in traps:
        res = copilot_engine.execute_grounded_copilot_chat(CopilotChatInput(query=q))
        assert res.success is False, f"Expected abstention for OOD query: {q}"
        assert res.status == "INSUFFICIENT_EVIDENCE"
        assert res.citations == []

