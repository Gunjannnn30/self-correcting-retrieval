"""Failure detector (Table 10) and five-signature classifier (Table 11) (FR-16)."""

from __future__ import annotations

from collections import defaultdict

from pipeline.models import FailureSignature, QuestionEvalOutcome, TraceRecord


def detect_trace_failure(
    trace: TraceRecord,
    gold_chunk_ids: list[str] | None = None,
    trust_threshold: float = 0.90,
    repeat_count: int = 0,
) -> list[str]:
    """Read Table 10 failure signals directly from a stored trace without model opinion."""
    signals: list[str] = []
    has_unsupported = any(c.verdict == "unsupported" for c in trace.claims)
    has_weak = any(
        c.verdict == "partly_supported" and len(c.quoted_span) < 80 for c in trace.claims
    )
    if has_unsupported or trace.trust_score < trust_threshold:
        signals.append("unsupported_claim")
    if has_weak:
        signals.append("weak_support")
    if repeat_count >= 2:
        signals.append("repeat_failure")

    if gold_chunk_ids:
        top_ids = [s.chunk_id for s in trace.stages[:10]]
        gold_set = set(gold_chunk_ids)
        rank: int | None = None
        for idx, cid in enumerate(top_ids, start=1):
            if cid in gold_set:
                rank = idx
                break
        if rank is None:
            signals.append("retrieval_miss")
        elif rank > 3:
            signals.append("ranking_miss")

    return signals


def classify_failure_signature(
    gold_rank: int | None,
    has_unsupported_claim: bool,
    multi_chunk_gold: bool = False,
    answer_is_correct_by_human: bool = False,
    has_weak_support: bool = False,
    chunk_boundary_hint: bool = False,
) -> FailureSignature | None:
    """Classify a failure deterministically into one of the five Table 11 signatures."""
    if answer_is_correct_by_human and gold_rank is not None:
        return "label_fault"
    if gold_rank is None or gold_rank > 10:
        return "retrieval_miss"
    if 3 < gold_rank <= 10:
        return "ranking_miss"
    if chunk_boundary_hint or (multi_chunk_gold and (has_weak_support or has_unsupported_claim)):
        return "chunk_boundary"
    if has_unsupported_claim or has_weak_support:
        return "generation_failure"
    return None


def classify_outcome(outcome: QuestionEvalOutcome) -> FailureSignature | None:
    """Assign a failure signature to one evaluation outcome strictly from recorded evidence."""
    if not outcome.gold_chunk_ids:
        if outcome.abstained:
            return None
        return "generation_failure"

    has_unsupported = any(c.verdict == "unsupported" for c in outcome.claims) or outcome.abstained
    has_weak = any(c.verdict == "partly_supported" for c in outcome.claims)
    multi_chunk = len(outcome.gold_chunk_ids) > 1
    chunk_boundary_hint = False
    if outcome.gold_rank is not None and outcome.gold_rank <= 3 and multi_chunk and (has_weak or has_unsupported):
        # Multiple gold chunks required, only one retrieved in top 3.
        top3 = set(outcome.retrieved_chunk_ids[:3])
        if len(top3 & set(outcome.gold_chunk_ids)) < len(set(outcome.gold_chunk_ids)):
            chunk_boundary_hint = True

    return classify_failure_signature(
        gold_rank=outcome.gold_rank,
        has_unsupported_claim=has_unsupported,
        multi_chunk_gold=multi_chunk,
        has_weak_support=has_weak,
        chunk_boundary_hint=chunk_boundary_hint,
    )


def group_failures_by_signature_and_slice(
    outcomes: list[QuestionEvalOutcome],
) -> dict[tuple[FailureSignature, str], list[QuestionEvalOutcome]]:
    """Group failed outcomes by (failure_signature, slice) so one loop run attacks a batch."""
    grouped: dict[tuple[FailureSignature, str], list[QuestionEvalOutcome]] = defaultdict(list)
    for outcome in outcomes:
        sig = outcome.failure_signature or classify_outcome(outcome)
        if sig is None:
            continue
        outcome.failure_signature = sig
        grouped[(sig, outcome.slice)].append(outcome)
    return dict(grouped)
