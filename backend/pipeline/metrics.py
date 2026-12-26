"""Retrieval and grounding metrics with paired bootstrap confidence intervals (FR-13, FR-14, Section 8.2)."""

from __future__ import annotations

import math
import random

from pipeline.models import (
    LatencySummary,
    MetricDelta,
    MetricInterval,
    MetricsBundle,
    QuestionEvalOutcome,
)


def percentile(values: list[float], pct: float) -> float:
    """Compute a linear-interpolated percentile (0..100)."""
    if not values:
        return 0.0
    ordered = sorted(values)
    if len(ordered) == 1:
        return round(ordered[0], 2)
    k = (len(ordered) - 1) * (pct / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return round(ordered[int(k)], 2)
    d = ordered[f] * (c - k) + ordered[c] * (k - f)
    return round(d, 2)


def bootstrap_mean_ci(
    values: list[float],
    resamples: int = 1000,
    alpha: float = 0.05,
    seed: int = 42,
) -> MetricInterval:
    """Compute mean and deterministic bootstrap confidence interval."""
    if not values:
        return MetricInterval(value=0.0, ci_low=0.0, ci_high=0.0)
    n = len(values)
    mean_val = sum(values) / n
    if n == 1:
        r = round(mean_val, 4)
        return MetricInterval(value=r, ci_low=r, ci_high=r)

    rng = random.Random(seed)
    means: list[float] = []
    for _ in range(resamples):
        sample_sum = 0.0
        for _ in range(n):
            sample_sum += values[rng.randrange(n)]
        means.append(sample_sum / n)
    means.sort()
    lo_idx = max(0, int(math.floor((alpha / 2.0) * resamples)))
    hi_idx = min(resamples - 1, int(math.ceil((1.0 - alpha / 2.0) * resamples)) - 1)
    return MetricInterval(
        value=round(mean_val, 4),
        ci_low=round(means[lo_idx], 4),
        ci_high=round(means[hi_idx], 4),
    )


def paired_bootstrap_delta(
    baseline_vals: list[float],
    candidate_vals: list[float],
    resamples: int = 1000,
    alpha: float = 0.05,
    seed: int = 42,
) -> tuple[float, float, float]:
    """Compute paired mean difference (candidate - baseline) and (1-alpha) bootstrap CI."""
    if not baseline_vals or not candidate_vals or len(baseline_vals) != len(candidate_vals):
        return 0.0, 0.0, 0.0
    diffs = [c - b for b, c in zip(baseline_vals, candidate_vals, strict=True)]
    interval = bootstrap_mean_ci(diffs, resamples=resamples, alpha=alpha, seed=seed)
    return interval.value, interval.ci_low, interval.ci_high


def compute_metrics_bundle(
    outcomes: list[QuestionEvalOutcome],
    resamples: int = 1000,
    seed: int = 42,
) -> MetricsBundle:
    """Aggregate per-question outcomes into Table 3 metrics with bootstrap intervals."""
    answerable = [o for o in outcomes if o.gold_chunk_ids]
    r1 = [1.0 if o.hit_at_1 else 0.0 for o in answerable]
    r5 = [1.0 if o.hit_at_5 else 0.0 for o in answerable]
    r10 = [1.0 if o.hit_at_10 else 0.0 for o in answerable]
    mrr = [o.reciprocal_rank for o in answerable]
    support = [o.support_rate for o in answerable if not o.abstained]
    abst_checks = [
        1.0 if o.abstention_correct else 0.0
        for o in outcomes
        if o.abstained and o.abstention_correct is not None
    ]
    return MetricsBundle(
        recall_at_1=bootstrap_mean_ci(r1, resamples=resamples, seed=seed),
        recall_at_5=bootstrap_mean_ci(r5, resamples=resamples, seed=seed + 1),
        recall_at_10=bootstrap_mean_ci(r10, resamples=resamples, seed=seed + 2),
        mrr_at_10=bootstrap_mean_ci(mrr, resamples=resamples, seed=seed + 3),
        support_rate=bootstrap_mean_ci(support, resamples=resamples, seed=seed + 4),
        abstention_precision=(
            bootstrap_mean_ci(abst_checks, resamples=resamples, seed=seed + 5)
            if abst_checks
            else MetricInterval(value=1.0, ci_low=1.0, ci_high=1.0)
        ),
    )


def compute_latency_summary(outcomes: list[QuestionEvalOutcome]) -> LatencySummary:
    """Compute p50, p95, and p99 percentiles for retrieval and total latency."""
    ret = [o.retrieval_latency_ms for o in outcomes]
    tot = [o.total_latency_ms for o in outcomes]
    return LatencySummary(
        retrieval_p50_ms=percentile(ret, 50),
        retrieval_p95_ms=percentile(ret, 95),
        retrieval_p99_ms=percentile(ret, 99),
        total_p50_ms=percentile(tot, 50),
        total_p95_ms=percentile(tot, 95),
        total_p99_ms=percentile(tot, 99),
    )


def bonferroni_alpha(base_alpha: float, num_candidates_tried: int) -> float:
    """Rising significance bar (Section 5.6): divide alpha by candidates tried for the signature."""
    return base_alpha / max(1, num_candidates_tried)


def compare_paired_metric(
    metric_name: str,
    base_vals: list[float],
    cand_vals: list[float],
    alpha: float = 0.05,
    resamples: int = 1000,
    seed: int = 42,
) -> MetricDelta:
    """Build a MetricDelta comparing candidate against baseline with CI and plain label."""
    b_mean = round(sum(base_vals) / len(base_vals), 4) if base_vals else 0.0
    c_mean = round(sum(cand_vals) / len(cand_vals), 4) if cand_vals else 0.0
    delta, ci_low, ci_high = paired_bootstrap_delta(
        base_vals, cand_vals, resamples=resamples, alpha=alpha, seed=seed
    )
    significant = (ci_low > 0.0) or (ci_high < 0.0)
    if delta > 0.0 and significant:
        label = "better"
    elif (delta < 0.0 and significant) or delta < -0.0001:
        label = "worse"
    elif delta > 0.0001:
        label = "better"
    else:
        label = "same"
    return MetricDelta(
        metric=metric_name,
        baseline=b_mean,
        candidate=c_mean,
        delta=round(delta, 4),
        ci_low=round(ci_low, 4),
        ci_high=round(ci_high, 4),
        significant=significant,
        label=label,
    )
