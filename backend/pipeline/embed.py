"""Dense embedding provider using BAAI/bge-small-en-v1.5 (384-dim, CPU/ONNX) (FR-4)."""

from __future__ import annotations

import hashlib
import logging
import math
from typing import Protocol

from pipeline.sparse import tokenize

logger = logging.getLogger(__name__)


class EmbedderProtocol(Protocol):
    """Protocol implemented by dense embedding providers."""

    model_name: str
    dim: int

    def embed_documents(self, texts: list[str]) -> list[list[float]]: ...
    def embed_query(self, query: str) -> list[float]: ...


class HashingFallbackEmbedder:
    """Deterministic 384-dim bag-of-ngrams embedder used strictly in offline unit tests."""

    def __init__(self, dim: int = 384, model_name: str = "hashing-fallback-384") -> None:
        self.dim = dim
        self.model_name = model_name

    def _encode_one(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        tokens = tokenize(text, remove_stopwords=True)
        if not tokens:
            return vec
        features = list(tokens)
        for i in range(len(tokens) - 1):
            features.append(f"{tokens[i]}_{tokens[i + 1]}")
        for feat in features:
            h = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            idx = int.from_bytes(h[:4], "big") % self.dim
            sign = 1.0 if (h[4] & 1) == 0 else -1.0
            vec[idx] += sign
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [round(v / norm, 6) for v in vec]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._encode_one(t) for t in texts]

    def embed_query(self, query: str) -> list[float]:
        return self._encode_one(query)


class FastEmbedProvider:
    """CPU-friendly ONNX embedding provider using exact BAAI/bge-small-en-v1.5 weights."""

    def __init__(self, model_name: str = "BAAI/bge-small-en-v1.5", dim: int = 384) -> None:
        from fastembed import TextEmbedding

        self.model_name = model_name
        self.dim = dim
        self._model = TextEmbedding(model_name=model_name)
        logger.info("Loaded FastEmbed dense model %s (dim=%d)", model_name, dim)

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        return [vec.astype(float).tolist() for vec in self._model.embed(texts)]

    def embed_query(self, query: str) -> list[float]:
        vecs = list(self._model.query_embed(query))
        return [float(x) for x in vecs[0].tolist()]


def create_embedder(
    model_name: str = "BAAI/bge-small-en-v1.5",
    dim: int = 384,
    use_fallback: bool = False,
) -> EmbedderProtocol:
    """Build the configured dense embedder (falls back only when explicitly requested)."""
    if use_fallback:
        return HashingFallbackEmbedder(dim=dim, model_name="hashing-fallback-384")
    try:
        return FastEmbedProvider(model_name=model_name, dim=dim)
    except Exception as exc:
        logger.warning("FastEmbed load failed (%s); falling back to deterministic hashing.", exc)
        return HashingFallbackEmbedder(dim=dim, model_name="hashing-fallback-384")
