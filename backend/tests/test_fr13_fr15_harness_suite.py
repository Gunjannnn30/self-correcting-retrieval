"""Tests for FR-13, FR-14, FR-15: evaluation harness, scorecard comparison, and suite promotion."""

from __future__ import annotations

from datetime import UTC, datetime

from pipeline.harness import compare_scorecards
from pipeline.models import EvalQuestion, SuiteItem
from pipeline.service import AppService


def test_fr13_eval_harness_writes_scorecard(tmp_service: AppService) -> None:
    """FR-13: One call produces an Appendix A scorecard with R@1/5/10, MRR, support, latency."""
    assert tmp_service.manifest is not None
    chunks = tmp_service.store.search_dense(
        tmp_service.manifest.index_id,
        tmp_service.embedder.embed_query("AI projects fail production"),
        limit=2,
    )
    gold_id = str(chunks[0][0]["chunk_id"])
    questions = [
        EvalQuestion(
            question_id="q1",
            question="What percentage of AI projects fail to reach production?",
            gold_chunk_ids=[gold_id],
            slice="short_factual",
        ),
        EvalQuestion(
            question_id="q2",
            question="How to renew credentials without downtime?",
            gold_chunk_ids=[gold_id],
            slice="how_to",
        ),
    ]
    sc = tmp_service.harness.evaluate_questions(
        questions,
        tmp_service.registry.get("hybrid_rrf"),
        tmp_service.manifest.index_id,
        split="loop",
    )
    assert sc.question_count == 2
    assert sc.paid_retrieval_calls == 0
    assert sc.metrics.recall_at_10.ci_low <= sc.metrics.recall_at_10.value <= sc.metrics.recall_at_10.ci_high
    assert tmp_service.db.get_scorecard(sc.run_id) is not None


def test_fr14_compare_run_with_itself_gives_zero_deltas(tmp_service: AppService) -> None:
    """FR-14: Comparing a scorecard with itself yields zero deltas and intervals containing zero."""
    assert tmp_service.manifest is not None
    questions = [
        EvalQuestion(
            question_id="q1",
            question="How does hybrid search work?",
            gold_chunk_ids=["unknown-chunk"],
            slice="how_to",
        )
    ]
    sc = tmp_service.harness.evaluate_questions(
        questions, tmp_service.registry.get("sparse_only"), tmp_service.manifest.index_id
    )
    comp = compare_scorecards(sc, sc, resamples=200)
    for d in comp.overall_deltas:
        assert d.delta == 0.0
        assert d.ci_low <= 0.0 <= d.ci_high
        assert d.label == "same"


def test_fr15_promote_failed_question_and_dedup(tmp_service: AppService) -> None:
    """FR-15: Promoted question persists in regression suite with dedup and history."""
    item = SuiteItem(
        question_id="s1",
        question="How do I rotate a key without downtime?",
        gold_chunk_ids=["post-one-001"],
        slice="how_to",
        signature="retrieval_miss",
        added_at=datetime.now(UTC),
    )
    assert tmp_service.db.upsert_suite_item(item, max_suite_size=50) is True
    assert tmp_service.db.upsert_suite_item(item, max_suite_size=50) is False  # deduplicated
    listed = tmp_service.db.list_suite_items()
    assert len(listed) == 1
    assert listed[0].times_failed_since == 1
    assert listed[0].signature == "retrieval_miss"
