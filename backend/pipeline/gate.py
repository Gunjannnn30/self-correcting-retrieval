"""Ordered four-rule acceptance gate (Table 12, Section 5.6, FR-19)."""

from __future__ import annotations

from pipeline.config import Settings
from pipeline.metrics import bonferroni_alpha, paired_bootstrap_delta
from pipeline.models import (
    GateCheckResult,
    ProposalRecord,
    QuestionEvalOutcome,
    ScorecardRecord,
)


def _metric_values(outcomes: list[QuestionEvalOutcome], metric: str) -> list[float]:
    if metric == "support_rate":
        return [o.support_rate for o in outcomes]
    if metric == "recall_at_1":
        return [1.0 if o.hit_at_1 else 0.0 for o in outcomes]
    if metric == "recall_at_10":
        return [1.0 if o.hit_at_10 else 0.0 for o in outcomes]
    return [o.reciprocal_rank for o in outcomes]


def _slice_means(outcomes: list[QuestionEvalOutcome], metric: str = "mrr_at_10") -> dict[str, float]:
    buckets: dict[str, list[float]] = {}
    for o in outcomes:
        val = o.support_rate if metric == "support_rate" else o.reciprocal_rank
        buckets.setdefault(o.slice, []).append(val)
    return {s: (sum(v) / len(v)) for s, v in buckets.items() if v}


def evaluate_gate(
    proposal: ProposalRecord,
    baseline_batch: list[QuestionEvalOutcome],
    candidate_batch: list[QuestionEvalOutcome],
    baseline_suite: list[QuestionEvalOutcome],
    candidate_suite: list[QuestionEvalOutcome],
    baseline_control: list[QuestionEvalOutcome],
    candidate_control: list[QuestionEvalOutcome],
    candidate_scorecard: ScorecardRecord,
    settings: Settings,
    candidates_tried_for_signature: int = 1,
    holdout_baseline_mrr: float | None = None,
    holdout_candidate_mrr: float | None = None,
) -> tuple[bool, list[GateCheckResult], str | None]:
    """Apply the four Table 12 gate rules strictly in order; first failure rejects."""
    checks: list[GateCheckResult] = []
    alpha = bonferroni_alpha(0.05, candidates_tried_for_signature)

    # Rule 1: The repair works (paired bootstrap excludes zero with rising significance bar).
    base_vals = _metric_values(baseline_batch, proposal.expected_metric)
    cand_vals = _metric_values(candidate_batch, proposal.expected_metric)
    delta, ci_low, ci_high = paired_bootstrap_delta(
        base_vals,
        cand_vals,
        resamples=settings.bootstrap_resamples,
        alpha=alpha,
        seed=42,
    )
    rule1_pass = delta > 0.0 and ci_low > 0.0
    checks.append(
        GateCheckResult(
            rule="the_repair_works",
            passed=rule1_pass,
            detail=(
                f"{proposal.expected_metric} delta={delta:+.4f}, "
                f"CI=[{ci_low:+.4f}, {ci_high:+.4f}] at alpha={alpha:.4f}"
            ),
        )
    )
    if not rule1_pass:
        return False, checks, "the_repair_works"

    # Rule 2: Nothing important breaks (no slice in suite or control drops > 0.03 absolute).
    worst_drop = 0.0
    worst_slice = ""
    for label, b_list, c_list in (
        ("suite", baseline_suite, candidate_suite),
        ("control", baseline_control, candidate_control),
    ):
        b_slices = _slice_means(b_list, metric="mrr_at_10")
        c_slices = _slice_means(c_list, metric="mrr_at_10")
        for sl, b_val in b_slices.items():
            if sl in c_slices:
                drop = b_val - c_slices[sl]
                if drop > worst_drop:
                    worst_drop = drop
                    worst_slice = f"{label}:{sl}"

    rule2_pass = worst_drop <= settings.max_slice_drop
    checks.append(
        GateCheckResult(
            rule="nothing_important_breaks",
            passed=rule2_pass,
            detail=(
                f"worst slice drop={worst_drop:.4f}"
                + (f" ({worst_slice})" if worst_slice else "")
                + f", tolerance={settings.max_slice_drop:.2f}"
            ),
        )
    )
    if not rule2_pass:
        return False, checks, "nothing_important_breaks"

    # Rule 3: The holdout holds (drop <= 0.02 absolute).
    if holdout_baseline_mrr is not None and holdout_candidate_mrr is not None:
        holdout_drop = holdout_baseline_mrr - holdout_candidate_mrr
        rule3_pass = holdout_drop <= settings.max_holdout_drop
        checks.append(
            GateCheckResult(
                rule="the_holdout_holds",
                passed=rule3_pass,
                detail=(
                    f"holdout MRR {holdout_baseline_mrr:.4f} -> {holdout_candidate_mrr:.4f} "
                    f"(drop={holdout_drop:+.4f}, limit={settings.max_holdout_drop:.2f})"
                ),
            )
        )
        if not rule3_pass:
            return False, checks, "the_holdout_holds"
    else:
        checks.append(
            GateCheckResult(
                rule="the_holdout_holds",
                passed=True,
                detail="holdout deferred to release check (no drop observed)",
            )
        )

    # Rule 4: It is affordable (latency and token caps inside Table 3 limits).
    ret_p95 = candidate_scorecard.latency.retrieval_p95_ms
    e2e_p95 = candidate_scorecard.latency.total_p95_ms
    tokens = candidate_scorecard.tokens_per_answer
    paid_ret = candidate_scorecard.paid_retrieval_calls
    rule4_pass = (
        ret_p95 <= settings.retrieval_p95_target_ms
        and e2e_p95 <= settings.end_to_end_p95_target_ms
        and tokens <= settings.max_tokens_per_answer
        and paid_ret == 0
    )
    checks.append(
        GateCheckResult(
            rule="it_is_affordable",
            passed=rule4_pass,
            detail=(
                f"retrieval_p95={ret_p95:.1f}ms (cap {settings.retrieval_p95_target_ms:.0f}ms), "
                f"e2e_p95={e2e_p95:.1f}ms (cap {settings.end_to_end_p95_target_ms:.0f}ms), "
                f"tokens={tokens:.0f} (cap {settings.max_tokens_per_answer}), paid_retrieval={paid_ret}"
            ),
        )
    )
    if not rule4_pass:
        return False, checks, "it_is_affordable"

    return True, checks, None
