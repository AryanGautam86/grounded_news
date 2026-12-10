"""Local 384-dim sentence embeddings with fastembed (BAAI/bge-small-en-v1.5).

Runs on CPU via ONNX, no API key or per-call cost (FR-D1). The model (~130 MB)
is downloaded once and cached; GitHub Actions caches ~/.cache/fastembed.
"""

import os
from functools import lru_cache

import numpy as np

MODEL = "BAAI/bge-small-en-v1.5"
DIM = 384


@lru_cache(maxsize=1)
def _model():
    from fastembed import TextEmbedding  # heavy import, only when needed

    cache = os.environ.get("FASTEMBED_CACHE", os.path.expanduser("~/.cache/fastembed"))
    return TextEmbedding(MODEL, cache_dir=cache)


def article_text(title: str, body: str) -> str:
    """What we embed: the headline plus the opening of the text."""
    body = body if body and body != title else ""
    return f"{title}. {body[:400]}".strip()


def embed(texts: list[str]) -> np.ndarray:
    """Unit-length vectors, shape (len(texts), 384). Cosine = dot product."""
    if not texts:
        return np.zeros((0, DIM), dtype=np.float32)
    vecs = np.array(list(_model().embed(texts, batch_size=64)), dtype=np.float32)
    return vecs / np.linalg.norm(vecs, axis=1, keepdims=True)
