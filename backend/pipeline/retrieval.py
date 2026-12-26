"""Retrieval service executing any registered strategy with zero paid calls (FR-4..FR-7)."""

from __future__ import annotations

import re
import time
from typing import Any

from pipeline.embed import EmbedderProtocol
from pipeline.models import RetrievalResult, StageScore, StrategyConfig
from pipeline.rerank import RerankerProtocol
from pipeline.sparse import BM25Model, tokenize
from pipeline.store import QdrantStore

# Domain-aligned synonym expansion dictionary (zero paid calls, deterministic).
_SYNONYMS: dict[str, list[str]] = {
    "rotate": ["renew", "replace", "swap", "roll"],
    "key": ["credential", "secret", "token"],
    "keys": ["credentials", "secrets", "tokens"],
    "bug": ["vulnerability", "flaw", "defect", "issue"],
    "bugs": ["vulnerabilities", "flaws", "defects", "issues"],
    "preprocess": ["clean", "prepare", "sanitize", "transform"],
    "preprocessing": ["data cleaning", "preparation", "feature engineering"],
    "outlier": ["anomaly", "extreme value", "noise"],
    "outliers": ["anomalies", "extreme values", "noise"],
    "missing": ["null", "absent", "incomplete", "imputation"],
    "recommend": ["suggest", "rank", "personalize"],
    "recommendation": ["collaborative filtering", "content-based", "personalization"],
    "agent": ["autonomous", "act", "tool", "workflow"],
    "agi": ["general intelligence", "narrow", "human-level"],
    "fuzzer": ["fuzzing", "static analysis", "automated testing"],
    "overflow": ["buffer", "memory", "bounds"],
    "song": ["track", "music", "audio"],
    "songs": ["tracks", "music", "audio"],
    "movie": ["film", "show", "series", "netflix"],
    "movies": ["films", "shows", "series", "netflix"],
    "fail": ["failure", "break", "abandon", "drop"],
    "cost": ["price", "budget", "financial", "loss"],
    "split": ["train", "test", "validation", "leakage"],
    "leakage": ["contamination", "data leak", "overfitting"],
}

_SPLIT_PART_RE = re.compile(r"\b(?:and how|and why|and what|versus|vs\.?)\b|,", re.IGNORECASE)


def expand_query(query: str) -> list[str]:
    """Deterministically expand a query with domain synonyms (zero paid calls)."""
    toks = tokenize(query, remove_stopwords=True)
    added: list[str] = []
    for tok in toks:
        for syn in _SYNONYMS.get(tok, []):
            if syn not in added and syn not in query.lower():
                added.append(syn)
    if not added:
        return [query]
    expanded = f"{query} {' '.join(added[:6])}".strip()
    return [query, expanded]


def decompose_query(query: str) -> list[str]:
    """Split multi-part questions deterministically into focused sub-questions."""
    cleaned = query.strip().rstrip("?")
    parts = [p.strip() for p in _SPLIT_PART_RE.split(cleaned) if len(p.strip()) >= 8]
    if len(parts) <= 1:
        return [query]
    return [query, *parts[:3]]


def reciprocal_rank_fusion(
    dense_list: list[tuple[str, float]],
    sparse_list: list[tuple[str, float]],
    rrf_k: int = 60,
    dense_weight: float = 0.5,
    sparse_weight: float = 0.5,
) -> list[tuple[str, float, int | None, float | None, int | None, float | None]]:
    """Fuse dense and sparse rankings with weighted Reciprocal Rank Fusion (FR-6)."""
    dense_map: dict[str, tuple[int, float]] = {
        cid: (rank, score) for rank, (cid, score) in enumerate(dense_list, start=1)
    }
    sparse_map: dict[str, tuple[int, float]] = {
        cid: (rank, score) for rank, (cid, score) in enumerate(sparse_list, start=1)
    }
    all_ids = sorted(set(dense_map) | set(sparse_map))
    fused: list[tuple[str, float, int | None, float | None, int | None, float | None]] = []
    for cid in all_ids:
        d_info = dense_map.get(cid)
        s_info = sparse_map.get(cid)
        score = 0.0
        if d_info is not None:
            score += dense_weight * (1.0 / (rrf_k + d_info[0]))
        if s_info is not None:
            score += sparse_weight * (1.0 / (rrf_k + s_info[0]))
        fused.append(
            (
                cid,
                round(score, 8),
                d_info[0] if d_info else None,
                round(d_info[1], 6) if d_info else None,
                s_info[0] if s_info else None,
                round(s_info[1], 6) if s_info else None,
            )
        )
    fused.sort(key=lambda row: (-row[1], row[0]))
    return fused


class RetrievalService:
    """Executes dense, sparse, RRF hybrid, reranked, expanded, and decomposed retrieval."""

    def __init__(
        self,
        store: QdrantStore,
        embedder: EmbedderProtocol,
        reranker: RerankerProtocol,
        bm25: BM25Model,
    ) -> None:
        self.store = store
        self.embedder = embedder
        self.reranker = reranker
        self.bm25 = bm25

    def _run_single_query(
        self,
        index_id: str,
        query: str,
        strategy: StrategyConfig,
        fetch_k: int,
        source_filter: str | None,
    ) -> tuple[
        dict[str, dict[str, Any]],
        list[tuple[str, float]],
        list[tuple[str, float]],
    ]:
        payloads: dict[str, dict[str, Any]] = {}
        dense_ranked: list[tuple[str, float]] = []
        sparse_ranked: list[tuple[str, float]] = []

        if strategy.mode in {"dense", "hybrid"}:
            q_vec = self.embedder.embed_query(query)
            for payload, score in self.store.search_dense(
                index_id=index_id,
                query_vector=q_vec,
                limit=fetch_k,
                source_filter=source_filter,
            ):
                cid = str(payload["chunk_id"])
                payloads[cid] = payload
                dense_ranked.append((cid, score))

        if strategy.mode in {"sparse", "hybrid"}:
            sp_idx, sp_val = self.bm25.encode_query(query)
            for payload, score in self.store.search_sparse(
                index_id=index_id,
                indices=sp_idx,
                values=sp_val,
                limit=fetch_k,
                source_filter=source_filter,
            ):
                cid = str(payload["chunk_id"])
                payloads[cid] = payload
                sparse_ranked.append((cid, score))

        return payloads, dense_ranked, sparse_ranked

    def retrieve(
        self,
        index_id: str,
        query: str,
        strategy: StrategyConfig,
        top_k_override: int | None = None,
        source_filter_override: str | None = None,
    ) -> RetrievalResult:
        """Run retrieval strictly according to strategy config; never calls paid models."""
        start = time.perf_counter()
        cleaned = query.strip()
        top_k = top_k_override if top_k_override is not None else strategy.top_k
        source_filter = source_filter_override or strategy.metadata_filter_source
        fetch_k = max(top_k, strategy.rerank_top_n if strategy.rerank_enabled else top_k, 30)

        queries = [cleaned]
        if strategy.question_decomposition:
            queries = decompose_query(cleaned)
        elif strategy.query_expansion:
            queries = expand_query(cleaned)

        all_payloads: dict[str, dict[str, Any]] = {}
        dense_best: dict[str, float] = {}
        sparse_best: dict[str, float] = {}

        for sub_q in queries:
            p_map, d_list, s_list = self._run_single_query(
                index_id=index_id,
                query=sub_q,
                strategy=strategy,
                fetch_k=fetch_k,
                source_filter=source_filter,
            )
            all_payloads.update(p_map)
            for cid, score in d_list:
                if cid not in dense_best or score > dense_best[cid]:
                    dense_best[cid] = score
            for cid, score in s_list:
                if cid not in sparse_best or score > sparse_best[cid]:
                    sparse_best[cid] = score

        dense_sorted = sorted(dense_best.items(), key=lambda x: (-round(x[1], 7), x[0]))
        sparse_sorted = sorted(sparse_best.items(), key=lambda x: (-round(x[1], 7), x[0]))

        fused_rows: list[tuple[str, float, int | None, float | None, int | None, float | None]]
        if strategy.mode == "dense":
            fused_rows = [
                (cid, round(score, 6), rank, round(score, 6), None, None)
                for rank, (cid, score) in enumerate(dense_sorted, start=1)
            ]
        elif strategy.mode == "sparse":
            fused_rows = [
                (cid, round(score, 6), None, None, rank, round(score, 6))
                for rank, (cid, score) in enumerate(sparse_sorted, start=1)
            ]
        else:
            fused_rows = reciprocal_rank_fusion(
                dense_list=dense_sorted,
                sparse_list=sparse_sorted,
                rrf_k=strategy.rrf_k,
                dense_weight=strategy.dense_weight,
                sparse_weight=strategy.sparse_weight,
            )

        candidate_count = len(fused_rows)
        rerank_pool = fused_rows[: max(top_k, strategy.rerank_top_n)] if strategy.rerank_enabled else fused_rows[:top_k]

        rerank_scores: dict[str, float] = {}
        rerank_ranks: dict[str, int] = {}
        if strategy.rerank_enabled and rerank_pool:
            texts = [
                f"{all_payloads[row[0]].get('heading', '')}\n\n{all_payloads[row[0]].get('text', '')}"
                for row in rerank_pool
            ]
            scores = self.reranker.score_pairs(cleaned, texts)
            scored_pairs = sorted(
                zip([r[0] for r in rerank_pool], scores, strict=True),
                key=lambda x: (-round(x[1], 7), x[0]),
            )
            for r_rank, (cid, r_score) in enumerate(scored_pairs, start=1):
                rerank_ranks[cid] = r_rank
                rerank_scores[cid] = r_score
            row_by_id = {r[0]: r for r in rerank_pool}
            final_rows = [row_by_id[cid] for cid, _ in scored_pairs[:top_k]]
        else:
            final_rows = rerank_pool[:top_k]

        stages: list[StageScore] = []
        fused_rank_lookup = {row[0]: idx for idx, row in enumerate(fused_rows, start=1)}
        for final_rank, row in enumerate(final_rows, start=1):
            cid, fused_score, d_rank, d_score, s_rank, s_score = row
            payload = all_payloads[cid]
            text = str(payload.get("text", ""))
            expanded_from: str | None = None
            if strategy.neighbour_expansion:
                parts = [text]
                prev_id = payload.get("neighbour_prev_id")
                next_id = payload.get("neighbour_next_id")
                if prev_id:
                    prev_p = self.store.get_chunk_by_id(index_id, str(prev_id))
                    if prev_p:
                        parts.insert(0, str(prev_p.get("text", "")))
                if next_id:
                    next_p = self.store.get_chunk_by_id(index_id, str(next_id))
                    if next_p:
                        parts.append(str(next_p.get("text", "")))
                if len(parts) > 1:
                    text = "\n\n".join(parts)
                    expanded_from = f"{prev_id or 'start'}..{next_id or 'end'}"

            pass_rerank_score = rerank_scores.get(cid)
            pass_rerank_rank = rerank_ranks.get(cid)
            final_score = pass_rerank_score if pass_rerank_score is not None else fused_score
            stages.append(
                StageScore(
                    passage_number=final_rank,
                    chunk_id=cid,
                    source=str(payload.get("source", "")),
                    title=str(payload.get("title", "")),
                    heading=str(payload.get("heading", "")),
                    page=int(payload.get("page", 1)),
                    text=text,
                    dense_rank=d_rank,
                    dense_score=d_score,
                    sparse_rank=s_rank,
                    sparse_score=s_score,
                    fused_rank=fused_rank_lookup.get(cid),
                    fused_score=fused_score,
                    rerank_rank=pass_rerank_rank,
                    rerank_score=pass_rerank_score,
                    final_rank=final_rank,
                    final_score=round(final_score, 6),
                    expanded_from=expanded_from,
                )
            )

        elapsed_ms = (time.perf_counter() - start) * 1000.0
        return RetrievalResult(
            strategy_name=strategy.name,
            strategy_version=strategy.version,
            index_id=index_id,
            query=cleaned,
            expanded_queries=queries[1:] if len(queries) > 1 else [],
            passages=stages,
            candidate_count=candidate_count,
            latency_ms=round(elapsed_ms, 2),
            paid_calls=0,
        )
