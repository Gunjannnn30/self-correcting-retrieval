"""Tests for FR-16..FR-21: failure diagnosis, proposer, shadow run, gate, revert, and caps."""

from __future__ import annotations

from datetime import UTC, datetime

from pipeline.config import Settings
from pipeline.diagnose import classify_failure_signature
from pipeline.gate import evaluate_gate
from pipeline.models import (
    EvalQuestion,
    LatencySummary,
    MetricInterval,
    MetricsBundle,
    ProposalRecord,
    QuestionEvalOutcome,
    ScorecardRecord,
    StrategyConfig,
)
from pipeline.proposer import RepairProposer
from pipeline.service import AppService


def _mk_outcome(qid: str, rr: float, sl: str = "short_factual") -> QuestionEvalOutcome:
    return QuestionEvalOutcome(
        question_id=qid,
        question=f"q {qid}",
        slice=sl,  # type: ignore[arg-type]
        gold_chunk_ids=["g1"],
        retrieved_chunk_ids=["g1"] if rr > 0 else [],
        gold_rank=int(round(1.0 / rr)) if rr > 0 else None,
        hit_at_1=(rr == 1.0),
        hit_at_5=(rr >= 0.2),
        hit_at_10=(rr > 0.0),
        reciprocal_rank=rr,
        support_rate=1.0 if rr > 0 else 0.0,
        abstained=(rr == 0.0),
        retrieval_latency_ms=25.0,
        total_latency_ms=40.0,
        token_cost=0,
        cost_usd=0.0,
        status="accepted" if rr > 0 else "refused",
    )


def _mk_scorecard(ret_p95: float = 100.0) -> ScorecardRecord:
    z = MetricInterval(value=0.8, ci_low=0.7, ci_high=0.9)
    return ScorecardRecord(
        run_id="r1", index_id="idx-1", chunk_count=10, embedding_model="m",
        strategy_name="s", strategy_version="1.0", strategy_params={},
        answer_model="a", judge_model="j", prompt_template_version="v1",
        question_count=5, split="control",
        metrics=MetricsBundle(
            recall_at_1=z, recall_at_5=z, recall_at_10=z,
            mrr_at_10=z, support_rate=z, abstention_precision=z,
        ),
        slices=[],
        latency=LatencySummary(
            retrieval_p50_ms=20.0, retrieval_p95_ms=ret_p95, retrieval_p99_ms=ret_p95,
            total_p50_ms=30.0, total_p95_ms=ret_p95 + 50, total_p99_ms=ret_p95 + 50,
        ),
        tokens_per_answer=0.0, cost_usd_per_answer=0.0, total_cost_usd=0.0,
        failures=[], per_question=[], environment={}, created_at=datetime.now(UTC),
    )


def test_fr16_classify_twenty_known_failures() -> None:
    """FR-16: On twenty known failures, at least sixteen map to the expected signature."""
    cases = [
        (None, True, False, False, False, "retrieval_miss"),
        (12, False, False, False, False, "retrieval_miss"),
        (15, True, False, False, False, "retrieval_miss"),
        (None, False, False, False, False, "retrieval_miss"),
        (4, False, False, False, False, "ranking_miss"),
        (7, False, False, False, False, "ranking_miss"),
        (9, True, False, False, False, "ranking_miss"),
        (10, False, False, False, False, "ranking_miss"),
        (2, False, True, False, True, "chunk_boundary"),
        (1, True, True, False, False, "chunk_boundary"),
        (3, False, True, False, True, "chunk_boundary"),
        (1, True, False, False, False, "generation_failure"),
        (2, True, False, False, False, "generation_failure"),
        (1, False, False, False, True, "generation_failure"),
        (3, True, False, False, False, "generation_failure"),
        (2, False, False, True, False, "label_fault"),
        (1, True, False, True, False, "label_fault"),
        (3, False, False, True, False, "label_fault"),
        (1, False, False, False, False, None),
        (2, False, False, False, False, None),
    ]
    hits = sum(
        1 for rank, unsup, multi, human, weak, expected in cases
        if classify_failure_signature(rank, unsup, multi, human, weak) == expected
    )
    assert hits >= 16


def test_fr17_proposer_single_catalogue_change(tmp_service: AppService) -> None:
    """FR-17: Proposer returns only catalogue-permitted candidates with written reason."""
    proposer = RepairProposer(tmp_service.registry)
    current = tmp_service.registry.get("dense_only")
    batch = [_mk_outcome("q1", 0.0), _mk_outcome("q2", 0.0)]
    props = proposer.propose(
        signature="retrieval_miss",
        target_slice="short_factual",
        failing_batch=batch,
        current_strategy=current,
        index_id="idx-1",
        suite_size=10,
        rejected_keys=set(),
    )
    assert props
    assert all(p.signature == "retrieval_miss" and p.reason for p in props)
    assert proposer.propose("label_fault", "short_factual", batch, current, "idx-1", 10, set()) == []


def test_fr19_gate_rejects_holdout_drop_and_records_rule() -> None:
    """FR-19: Candidate improving batch but dropping holdout is rejected with rule name."""
    settings = Settings()
    cand = StrategyConfig(name="cand", version="1.0", catalogue_entry="hybrid_fused")
    proposal = ProposalRecord(
        signature="retrieval_miss", target_slice="short_factual",
        failing_question_ids=["q1", "q2", "q3", "q4"],
        expected_metric="mrr_at_10", catalogue_entry="hybrid_fused",
        candidate_strategy=cand, change_summary="test", reason="test", evidence_key="ev1",
    )
    base_b = [_mk_outcome(f"q{i}", 0.1) for i in range(6)]
    cand_b = [_mk_outcome(f"q{i}", 1.0) for i in range(6)]
    passed, checks, rule = evaluate_gate(
        proposal=proposal,
        baseline_batch=base_b, candidate_batch=cand_b,
        baseline_suite=base_b, candidate_suite=cand_b,
        baseline_control=base_b, candidate_control=cand_b,
        candidate_scorecard=_mk_scorecard(ret_p95=100.0),
        settings=settings,
        holdout_baseline_mrr=0.80,
        holdout_candidate_mrr=0.70,
    )
    assert passed is False
    assert rule == "the_holdout_holds"
    assert any(c.rule == "the_holdout_holds" and not c.passed for c in checks)


def test_fr18_fr20_fr21_shadow_run_revert_and_caps(tmp_service: AppService) -> None:
    """FR-18, FR-20, FR-21: Shadow run preserves served config; revert works; caps stop loop."""
    assert tmp_service.manifest is not None
    served_before = tmp_service.get_served_strategy()
    qs = [
        EvalQuestion(question_id="q1", question="xylophone-zebra-9918", gold_chunk_ids=["missing"], slice="short_factual"),
    ]
    sc = tmp_service.harness.evaluate_questions(qs, tmp_service.registry.get("dense_only"), tmp_service.manifest.index_id)
    decisions, _reason = tmp_service.loop_runner.run(
        sc, qs, qs, dry_run=True, max_signatures=2
    )
    assert tmp_service.get_served_strategy().name == served_before.name
    assert isinstance(decisions, list)

    # FR-20: Revert restores previous strategy version.
    prev = tmp_service.registry.get("dense_only")
    curr = tmp_service.registry.get("hybrid_rrf").model_copy(update={"parent_version": "dense_only@1.0"})
    tmp_service.db.save_strategy(prev, is_served=False)
    tmp_service.db.save_strategy(curr, is_served=True)
    reverted = tmp_service.loop_runner.revert_strategy("hybrid_rrf")
    assert reverted.name == "dense_only"

    # FR-21: Lowered daily cap stops loop immediately.
    tmp_service.settings.max_proposals_per_day = 0
    d2, stop_reason = tmp_service.loop_runner.run(sc, qs, qs, dry_run=True)
    assert d2 == []
    assert stop_reason is not None and "daily_proposal_cap" in stop_reason
