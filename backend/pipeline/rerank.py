"""Cross-encoder reranker (Xenova/ms-marco-MiniLM-L-6-v2) with deterministic fallback (FR-7)."""

from __future__ import annotations

import logging
import math
from typing import Protocol

from pipeline.sparse import tokenize

logger = logging.getLogger(__name__)


class RerankerProtocol(Protocol):
    """Protocol implemented by cross-encoder rerankers."""

    model_name: str

    def score_pairs(self, query: str, passages: list[str]) -> list[float]: ...


def _sigmoid(x: float) -> float:
    if x >= 0:
        z = math.exp(-min(x, 40.0))
        return 1.0 / (1.0 + z)
    z = math.exp(max(x, -40.0))
    return z / (1.0 + z)


class LexicalFallbackReranker:
    """Deterministic lexical-coverage reranker used only when cross-encoder is disabled."""

    def __init__(self, model_name: str = "lexical-fallback-reranker") -> None:
        self.model_name = model_name

    def score_pairs(self, query: str, passages: list[str]) -> list[float]:
        q_toks = tokenize(query, remove_stopwords=True)
        q_set = set(q_toks)
        if not q_set:
            return [0.0 for _ in passages]
        q_bigrams = {f"{q_toks[i]} {q_toks[i + 1]}" for i in range(len(q_toks) - 1)}
        scores: list[float] = []
        for text in passages:
            p_toks = tokenize(text, remove_stopwords=True)
            p_set = set(p_toks)
            overlap = len(q_set & p_set) / len(q_set)
            p_bigrams = {f"{p_toks[i]} {p_toks[i + 1]}" for i in range(len(p_toks) - 1)}
            bi_overlap = (len(q_bigrams & p_bigrams) / len(q_bigrams)) if q_bigrams else 0.0
            q_lower = query.lower().strip()
            phrase_bonus = 0.2 if q_lower and q_lower in text.lower() else 0.0
            score = min(1.0, 0.65 * overlap + 0.25 * bi_overlap + phrase_bonus)
            scores.append(round(score, 6))
        return scores


class FastEmbedReranker:
    """ONNX cross-encoder reranker (ms-marco-MiniLM-L-6-v2) running fast on CPU."""

    def __init__(self, model_name: str = "Xenova/ms-marco-MiniLM-L-6-v2") -> None:
        from fastembed.rerank.cross_encoder import TextCrossEncoder

        self.model_name = model_name
        self._model = TextCrossEncoder(model_name=model_name)
        logger.info("Loaded cross-encoder reranker %s", model_name)

    def score_pairs(self, query: str, passages: list[str]) -> list[float]:
        if not passages:
            return []
        raw_scores = list(self._model.rerank(query, passages))
        return [round(_sigmoid(float(s)), 6) for s in raw_scores]


def create_reranker(
    model_name: str = "Xenova/ms-marco-MiniLM-L-6-v2",
    use_fallback: bool = False,
) -> RerankerProtocol:
    """Build the configured cross-encoder reranker."""
    if use_fallback:
        return LexicalFallbackReranker()
    try:
        return FastEmbedReranker(model_name=model_name)
    except Exception as exc:
        logger.warning("Cross-encoder load failed (%s); falling back to lexical reranker.", exc)
        return LexicalFallbackReranker()
