"""Tests for FR-4..FR-8: dense, sparse BM25, RRF fusion, reranking, and file-driven strategies."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from pipeline.models import QueryRequest
from pipeline.retrieval import decompose_query, expand_query, reciprocal_rank_fusion
from pipeline.service import AppService
from pipeline.sparse import BM25Model
from pipeline.strategies import StrategyRegistry


def test_fr04_dense_respects_top_k(tmp_service: AppService) -> None:
    """FR-4: Dense retrieval returns at most k passages and records k in trace."""
    resp = tmp_service.answer_query(QueryRequest(question="renew credentials", strategy="dense_only", top_k=2))
    assert len(resp.passages) <= 2
    assert resp.index_id == tmp_service.manifest.index_id  # type: ignore[union-attr]
    assert resp.retrieval_latency_ms >= 0.0


def test_fr05_sparse_bm25_finds_rare_exact_term(tmp_service: AppService) -> None:
    """FR-5: Rare exact term appears in the top three under sparse BM25 search."""
    resp = tmp_service.answer_query(
        QueryRequest(question="xylophone-zebra-9918", strategy="sparse_only", top_k=3)
    )
    assert any("xylophone-zebra-9918" in p.text for p in resp.passages[:3])
    assert all(p.sparse_rank is not None for p in resp.passages)


def test_fr06_rrf_matches_hand_computed_fusion() -> None:
    """FR-6: Reciprocal rank fusion arithmetic matches hand computation and keeps source ranks."""
    dense = [("c1", 0.9), ("c2", 0.8)]
    sparse = [("c2", 5.0), ("c3", 3.0)]
    fused = reciprocal_rank_fusion(dense, sparse, rrf_k=60, dense_weight=0.5, sparse_weight=0.5)
    by_id = {row[0]: row for row in fused}
    expected_c2 = round(0.5 * (1 / 62) + 0.5 * (1 / 61), 8)
    assert by_id["c2"][1] == expected_c2
    assert by_id["c2"][2] == 2  # dense rank
    assert by_id["c2"][4] == 1  # sparse rank
    assert fused[0][0] == "c2"


def test_fr07_reranking_records_both_orders(tmp_service: AppService) -> None:
    """FR-7: Hybrid rerank populates both fused_rank and rerank_score on trace stages."""
    resp = tmp_service.answer_query(
        QueryRequest(question="poor data quality 12.9 million Gartner", strategy="hybrid_rerank", top_k=3)
    )
    assert resp.passages
    assert all(p.fused_rank is not None for p in resp.passages)
    assert all(p.rerank_score is not None for p in resp.passages)


def test_fr08_add_strategy_file_without_code_change(tmp_path: Path) -> None:
    """FR-8: Adding a valid strategy JSON makes it selectable; invalid schema is rejected."""
    strat_dir = tmp_path / "strats"
    strat_dir.mkdir()
    (strat_dir / "custom.json").write_text(
        json.dumps(
            {
                "name": "custom_hybrid",
                "version": "1.0",
                "catalogue_entry": "hybrid_fused",
                "mode": "hybrid",
                "top_k": 5,
            }
        ),
        encoding="utf-8",
    )
    reg = StrategyRegistry(strat_dir)
    assert reg.get("custom_hybrid").top_k == 5

    (strat_dir / "bad.json").write_text(json.dumps({"name": "bad", "top_k": -5}), encoding="utf-8")
    with pytest.raises(ValidationError):
        reg.reload()


def test_neighbour_and_decomposition_strategies(tmp_service: AppService) -> None:
    """Appendix B: Verify neighbour expansion, query expansion, and decomposition execute cleanly."""
    for name in ("neighbour_expansion", "query_expansion", "question_decomposition"):
        resp = tmp_service.answer_query(
            QueryRequest(question="How to rotate key and why do models fail?", strategy=name, top_k=3)
        )
        assert resp.strategy_name == name
        assert resp.passages


def test_bm25_and_query_helpers() -> None:
    """Verify BM25 direct scoring, query expansion, and decomposition helpers."""
    bm25 = BM25Model.fit(["rotate api key safely", "music recommendation engine"])
    assert bm25.score_text("rotate key", "rotate api key safely") > bm25.score_text(
        "rotate key", "music recommendation engine"
    )
    exp = expand_query("how to rotate a key")
    assert len(exp) == 2 and "renew" in exp[1]
    dec = decompose_query("how does dense work and why does sparse help")
    assert len(dec) >= 2
