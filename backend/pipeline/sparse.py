"""Deterministic BM25 sparse vectorization and scoring (FR-5)."""

from __future__ import annotations

import hashlib
import math
import re
from collections import Counter

from pydantic import BaseModel

_TOKEN_RE = re.compile(r"[a-z0-9]+(?:[-'][a-z0-9]+)*")
_STOPWORDS = frozenset(
    {
        "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "if",
        "in", "into", "is", "it", "no", "not", "of", "on", "or", "such", "that",
        "the", "their", "then", "there", "these", "they", "this", "to", "was",
        "will", "with", "you", "your", "from", "can", "have", "has", "had",
        "what", "which", "who", "whom", "were", "been", "being", "its", "our",
    }
)


def tokenize(text: str, remove_stopwords: bool = True) -> list[str]:
    """Lowercase alphanumeric tokenization preserving rare hyphenated terms."""
    tokens = _TOKEN_RE.findall(text.lower())
    # Also emit split sub-tokens for hyphenated words so exact matches work both ways.
    expanded: list[str] = []
    for tok in tokens:
        if remove_stopwords and tok in _STOPWORDS:
            continue
        expanded.append(tok)
        if "-" in tok:
            for part in tok.split("-"):
                if part and (not remove_stopwords or part not in _STOPWORDS):
                    expanded.append(part)
    return expanded


def term_to_index(term: str) -> int:
    """Stable 31-bit integer index for a sparse term inside Qdrant."""
    digest = hashlib.blake2b(term.encode("utf-8"), digest_size=4).digest()
    return int.from_bytes(digest, "big") & 0x7FFFFFFF


class BM25Model(BaseModel):
    """Serializable BM25 corpus statistics for deterministic sparse search."""

    k1: float = 1.5
    b: float = 0.75
    doc_count: int = 0
    avg_doc_len: float = 0.0
    idf: dict[str, float] = {}

    @classmethod
    def fit(cls, texts: list[str], k1: float = 1.5, b: float = 0.75) -> BM25Model:
        """Compute BM25 IDF statistics deterministically over all chunks."""
        n = len(texts)
        if n == 0:
            return cls(k1=k1, b=b)
        df: Counter[str] = Counter()
        total_len = 0
        for text in texts:
            toks = tokenize(text)
            total_len += len(toks)
            for term in set(toks):
                df[term] += 1
        idf = {
            term: round(math.log((n - count + 0.5) / (count + 0.5) + 1.0), 6)
            for term, count in sorted(df.items())
        }
        return cls(
            k1=k1,
            b=b,
            doc_count=n,
            avg_doc_len=(total_len / n) if n else 1.0,
            idf=idf,
        )

    def encode_document(self, text: str) -> tuple[list[int], list[float]]:
        """Encode one document chunk as a Qdrant sparse vector (indices, values)."""
        toks = tokenize(text)
        if not toks:
            return [], []
        counts = Counter(toks)
        doc_len = len(toks)
        avgdl = self.avg_doc_len or 1.0
        idx_weights: dict[int, float] = {}
        for term, tf in sorted(counts.items()):
            idf = self.idf.get(term, 0.0)
            if idf <= 0.0:
                continue
            denom = tf + self.k1 * (1.0 - self.b + self.b * (doc_len / avgdl))
            weight = idf * (tf * (self.k1 + 1.0)) / denom
            idx = term_to_index(term)
            idx_weights[idx] = round(idx_weights.get(idx, 0.0) + weight, 6)
        pairs = sorted(idx_weights.items())
        return [i for i, _ in pairs], [v for _, v in pairs]

    def encode_query(self, query: str) -> tuple[list[int], list[float]]:
        """Encode a query as a Qdrant sparse vector with duplicate term boosting."""
        toks = tokenize(query)
        if not toks:
            return [], []
        counts = Counter(toks)
        idx_weights: dict[int, float] = {}
        for term, tf in sorted(counts.items()):
            idf = self.idf.get(term)
            if idf is None or idf <= 0.0:
                # Unknown terms still get a small hash entry for exact matching parity.
                continue
            weight = idf * (1.0 + math.log(tf))
            idx = term_to_index(term)
            idx_weights[idx] = round(idx_weights.get(idx, 0.0) + weight, 6)
        pairs = sorted(idx_weights.items())
        return [i for i, _ in pairs], [v for _, v in pairs]

    def score_text(self, query: str, text: str) -> float:
        """Compute direct BM25 score between a query and one chunk."""
        q_toks = tokenize(query)
        d_toks = tokenize(text)
        if not q_toks or not d_toks:
            return 0.0
        d_counts = Counter(d_toks)
        d_len = len(d_toks)
        avgdl = self.avg_doc_len or 1.0
        score = 0.0
        for term in set(q_toks):
            tf = d_counts.get(term, 0)
            if tf == 0:
                continue
            idf = self.idf.get(term, 0.0)
            denom = tf + self.k1 * (1.0 - self.b + self.b * (d_len / avgdl))
            score += idf * (tf * (self.k1 + 1.0)) / denom
        return score
