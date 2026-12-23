"""
CLI script to build/rebuild the persistent Ollama semantic vector store
for the Farm Fusion AI Farmer Copilot RAG corpus.

Usage:
    cd ai-service
    ollama pull nomic-embed-text
    ollama pull qwen2.5:3b
    .\\.venv\\Scripts\\python.exe scripts/build_rag_index.py
"""

import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from dotenv import load_dotenv

load_dotenv(os.path.join(ROOT, ".env"))

from src.services.copilot_engine import get_loaded_rag_docs, clear_rag_cache
from src.services.ollama_rag import build_and_save_vector_index, get_ollama_status


def main():
    status = get_ollama_status(timeout_sec=3.0)
    print("Ollama status:", status)

    docs = get_loaded_rag_docs()
    print(f"Loaded {len(docs)} verified RAG documents.")

    result = build_and_save_vector_index(docs)
    clear_rag_cache()
    if not result.get("success"):
        print("ERROR:", result.get("error"))
        sys.exit(1)

    print(
        f"SUCCESS: Embedded {result['doc_count']} documents "
        f"(dim={result['dim']}, model={result['embed_model']}) -> {result['index_path']}"
    )


if __name__ == "__main__":
    main()

