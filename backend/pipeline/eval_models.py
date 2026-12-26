"""Evaluation, scorecard, loop decision, and judge audit Pydantic schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class EvalQuestion(BaseModel):
    """One labelled evaluation question (Section 8.2)."""

    question_id: str
    question: str
    gold_chunk_ids: list[str]
    ideal_facts: list[str] = Field(default_factory=list)
    slice: Literal["short_factual", "how_to", "comparison", "single_doc", "multi_hop"] = "short_factual"
    split: Literal["loop", "holdout", "control"] = "loop"
    confidence: Literal["high", "medium", "double_labelled"] = "high"
    unanswerable: bool = False


class MetricInterval(BaseModel):
    """Point estimate with paired/bootstrap 95% confidence interval."""

    value: float
    ci_low: float
    ci_high: float


class MetricsBundle(BaseModel):
    """Core retrieval and grounding metrics (Table 3, Appendix A)."""

    recall_at_1: MetricInterval
    recall_at_5: MetricInterval
    recall_at_10: MetricInterval
    mrr_at_10: MetricInterval
    support_rate: MetricInterval
    abstention_precision: MetricInterval


class LatencySummary(BaseModel):
    """Percentiles in milliseconds for retrieval and end-to-end."""

    retrieval_p50_ms: float
    retrieval_p95_ms: float
    retrieval_p99_ms: float
    total_p50_ms: float
    total_p95_ms: float
    total_p99_ms: float


class ClaimCheck(BaseModel):
    """Support verdict for one answer sentence with quoted evidence span (FR-10)."""

    sentence: str
    cited_chunk_ids: list[str]
    cited_passage_numbers: list[int]
    verdict: Literal["supported", "partly_supported", "unsupported"]
    quoted_span: str = ""
    reason: str = ""
    dropped: bool = False


class QuestionEvalOutcome(BaseModel):
    """Per-question outcome inside a scorecard record."""

    question_id: str
    question: str
    slice: Literal["short_factual", "how_to", "comparison", "single_doc", "multi_hop"]
    gold_chunk_ids: list[str]
    retrieved_chunk_ids: list[str]
    gold_rank: int | None
    hit_at_1: bool
    hit_at_5: bool
    hit_at_10: bool
    reciprocal_rank: float
    support_rate: float
    abstained: bool
    abstention_correct: bool | None = None
    retrieval_latency_ms: float
    total_latency_ms: float
    token_cost: int
    cost_usd: float
    status: Literal["accepted", "partial", "refused", "no_result", "error"]
    failure_signature: Literal[
        "retrieval_miss", "ranking_miss", "chunk_boundary", "generation_failure", "label_fault"
    ] | None = None
    dense_ranks: dict[str, int] = Field(default_factory=dict)
    sparse_ranks: dict[str, int] = Field(default_factory=dict)
    fused_ranks: dict[str, int] = Field(default_factory=dict)
    rerank_scores: dict[str, float] = Field(default_factory=dict)
    claims: list[ClaimCheck] = Field(default_factory=list)


class SliceMetrics(BaseModel):
    """Metrics for one slice with sample count."""

    slice: str
    count: int
    metrics: MetricsBundle


class ScorecardRecord(BaseModel):
    """Fixed scorecard record format matching Appendix A (Table 22)."""

    run_id: str
    index_id: str
    chunk_count: int
    embedding_model: str
    strategy_name: str
    strategy_version: str
    strategy_params: dict[str, Any]
    answer_model: str
    judge_model: str
    prompt_template_version: str
    question_count: int
    split: str
    metrics: MetricsBundle
    slices: list[SliceMetrics]
    latency: LatencySummary
    tokens_per_answer: float
    cost_usd_per_answer: float
    total_cost_usd: float
    paid_retrieval_calls: int = 0
    failures: list[QuestionEvalOutcome]
    per_question: list[QuestionEvalOutcome]
    environment: dict[str, str]
    status: Literal["completed", "failed", "provisional"] = "completed"
    error: str | None = None
    created_at: datetime


class MetricDelta(BaseModel):
    """Paired delta between candidate and baseline scorecard (FR-14)."""

    metric: str
    baseline: float
    candidate: float
    delta: float
    ci_low: float
    ci_high: float
    significant: bool
    label: str


class ScorecardComparison(BaseModel):
    """Full paired comparison output with overall and per-slice deltas."""

    baseline_run_id: str
    candidate_run_id: str
    baseline_strategy: str
    candidate_strategy: str
    index_id: str
    overall_deltas: list[MetricDelta]
    slice_deltas: dict[str, list[MetricDelta]]
    significance_level: float = 0.05


class FailureReportRequest(BaseModel):
    """Reader-initiated failure report from the Search screen (Section 6.9)."""

    trace_id: str
    note: str = ""
    gold_chunk_ids: list[str] = Field(default_factory=list)


class SuiteItem(BaseModel):
    """One regression suite entry (Table 7, Section 8.3)."""

    question_id: str
    question: str
    gold_chunk_ids: list[str]
    slice: Literal["short_factual", "how_to", "comparison", "single_doc", "multi_hop"]
    signature: Literal[
        "retrieval_miss", "ranking_miss", "chunk_boundary", "generation_failure", "label_fault"
    ]
    added_at: datetime
    times_failed_since: int = 0
    source: Literal["loop", "reader", "manual"] = "loop"
    retired: bool = False


class GateCheckResult(BaseModel):
    """Single rule evaluation inside the gate (Table 12)."""

    rule: str
    passed: bool
    detail: str


class DecisionRecord(BaseModel):
    """One auditable self-correction loop decision (Table 7, FR-17..FR-20)."""

    decision_id: str
    signature: Literal[
        "retrieval_miss", "ranking_miss", "chunk_boundary", "generation_failure", "label_fault"
    ]
    target_slice: str
    candidate_strategy_name: str
    candidate_strategy_version: str
    baseline_strategy_name: str
    baseline_strategy_version: str
    change_summary: str
    reason: str
    failing_question_ids: list[str]
    before_metrics: dict[str, float]
    after_metrics: dict[str, float]
    suite_size: int
    holdout_mrr: float | None = None
    control_mrr_before: float | None = None
    control_mrr_after: float | None = None
    gate_checks: list[GateCheckResult]
    verdict: Literal["accepted", "rejected", "pending_approval", "reverted", "skipped"]
    rejected_rule: str | None = None
    requires_human_approval: bool = False
    index_id: str
    created_at: datetime
    approved_at: datetime | None = None


class JudgeAuditCase(BaseModel):
    """Single human-labelled claim for judge calibration (Section 8.4)."""

    case_id: str
    sentence: str
    passage_text: str
    chunk_id: str
    expected_verdict: Literal["supported", "partly_supported", "unsupported"]
    predicted_verdict: Literal["supported", "partly_supported", "unsupported"] | None = None
    quoted_span: str = ""
    agreed: bool | None = None


class JudgeAuditReport(BaseModel):
    """Calibration report across 100 audited claims with per-class agreement."""

    audit_id: str
    judge_model: str
    total_cases: int
    overall_agreement: float
    per_class_agreement: dict[str, float]
    disagreements: list[JudgeAuditCase]
    passed: bool
    status: Literal["trusted", "provisional"]
    created_at: datetime


class EvalRunRequest(BaseModel):
    """POST /eval/run payload."""

    strategies: list[str] = Field(default_factory=list)
    split: Literal["loop", "holdout", "control", "suite"] = "loop"
    limit: int | None = Field(default=None, ge=1, le=500)


class LoopRunRequest(BaseModel):
    """POST /loop/run payload."""

    dry_run: bool = False
    max_signatures: int = Field(default=5, ge=1, le=10)
    run_holdout: bool = True
    scorecard_run_id: str | None = None
