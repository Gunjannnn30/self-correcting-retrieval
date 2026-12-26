"""Pydantic domain schemas matching SDLC Tables 4, 7, 8, 10, 11, 12, 22, and 23."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from pipeline.eval_models import (
    ClaimCheck,
    DecisionRecord,
    EvalQuestion,
    EvalRunRequest,
    FailureReportRequest,
    GateCheckResult,
    JudgeAuditCase,
    JudgeAuditReport,
    LatencySummary,
    LoopRunRequest,
    MetricDelta,
    MetricInterval,
    MetricsBundle,
    QuestionEvalOutcome,
    ScorecardComparison,
    ScorecardRecord,
    SliceMetrics,
    SuiteItem,
)

RetrievalMode = Literal["dense", "sparse", "hybrid"]
Verdict = Literal["supported", "partly_supported", "unsupported"]
FailureSignature = Literal[
    "retrieval_miss",
    "ranking_miss",
    "chunk_boundary",
    "generation_failure",
    "label_fault",
]
DecisionOutcome = Literal["accepted", "rejected", "pending_approval", "reverted", "skipped"]
AnswerStatus = Literal["accepted", "partial", "refused", "no_result", "error"]
CatalogueEntry = Literal[
    "dense_only",
    "sparse_only",
    "hybrid_fused",
    "hybrid_rerank",
    "query_expansion",
    "question_decomposition",
    "neighbour_expansion",
    "metadata_filter",
]
QuestionSlice = Literal["short_factual", "how_to", "comparison", "single_doc", "multi_hop"]
QuestionSplit = Literal["loop", "holdout", "control"]


class DocumentRecord(BaseModel):
    """Source document loaded from corpus."""

    doc_id: str
    title: str
    source: str
    date: str = ""
    url: str = ""
    text: str
    page_count: int = 1


class ChunkRecord(BaseModel):
    """Deterministic text chunk with source, heading, and page metadata (FR-1, FR-2)."""

    chunk_id: str
    doc_id: str
    title: str
    source: str
    heading: str
    page: int = 1
    position: int
    text: str
    char_count: int
    neighbour_prev_id: str | None = None
    neighbour_next_id: str | None = None


class IndexManifest(BaseModel):
    """Immutable manifest for one index build (FR-3)."""

    index_id: str
    chunker_version: str
    chunk_size_chars: int
    chunk_overlap_chars: int
    embedding_model: str
    embedding_dim: int
    document_count: int
    chunk_count: int
    doc_hashes: dict[str, str]
    built_at: datetime


class StrategyConfig(BaseModel):
    """Named, versioned retrieval strategy loaded from a config file (FR-8, Appendix B)."""

    name: str
    version: str
    catalogue_entry: CatalogueEntry
    description: str = ""
    mode: RetrievalMode = "hybrid"
    top_k: int = Field(default=10, ge=1, le=100)
    dense_weight: float = Field(default=0.5, ge=0.0, le=1.0)
    sparse_weight: float = Field(default=0.5, ge=0.0, le=1.0)
    rrf_k: int = Field(default=60, ge=1, le=500)
    rerank_enabled: bool = False
    rerank_top_n: int = Field(default=30, ge=1, le=100)
    query_expansion: bool = False
    question_decomposition: bool = False
    neighbour_expansion: bool = False
    metadata_filter_source: str | None = None
    answer_template: str = "cited-v1"
    abstention_threshold: float = Field(default=0.15, ge=0.0, le=1.0)
    requires_human_approval: bool = False
    parent_version: str | None = None


class StageScore(BaseModel):
    """Per-stage retrieval score record for one passage (FR-4..FR-7, FR-12)."""

    passage_number: int
    chunk_id: str
    source: str
    title: str
    heading: str
    page: int
    text: str
    dense_rank: int | None = None
    dense_score: float | None = None
    sparse_rank: int | None = None
    sparse_score: float | None = None
    fused_rank: int | None = None
    fused_score: float | None = None
    rerank_rank: int | None = None
    rerank_score: float | None = None
    final_rank: int
    final_score: float
    expanded_from: str | None = None


class RetrievalResult(BaseModel):
    """Complete output of executing one retrieval strategy."""

    strategy_name: str
    strategy_version: str
    index_id: str
    query: str
    expanded_queries: list[str] = Field(default_factory=list)
    passages: list[StageScore]
    candidate_count: int
    latency_ms: float
    paid_calls: int = 0


class AnswerSentence(BaseModel):
    """Single sentence bound to one or more retrieved passage IDs (FR-9)."""

    sentence: str
    cited_chunk_ids: list[str]
    cited_passage_numbers: list[int] = Field(default_factory=list)


class QueryRequest(BaseModel):
    """POST /query payload."""

    question: str = Field(..., min_length=1, max_length=5000)
    strategy: str | None = None
    top_k: int | None = Field(default=None, ge=1, le=50)
    source_filter: str | None = None


class QueryResponse(BaseModel):
    """POST /query response carrying verdict, citations, scores, and trace ID (FR-12, FR-22)."""

    trace_id: str
    question: str
    status: AnswerStatus
    verdict_summary: str
    answer_sentences: list[ClaimCheck]
    dropped_sentences: list[ClaimCheck]
    passages: list[StageScore]
    trust_score: float
    strategy_name: str
    strategy_version: str
    index_id: str
    retrieval_latency_ms: float
    total_latency_ms: float
    token_cost: int
    cost_usd: float
    expanded_queries: list[str] = Field(default_factory=list)
    message: str = ""
    created_at: datetime


class TraceRecord(BaseModel):
    """Full stored trace record returned by GET /trace/{id} (Table 7)."""

    trace_id: str
    question_id: str | None = None
    question: str
    status: AnswerStatus
    verdict_summary: str
    trust_score: float
    strategy_name: str
    strategy_version: str
    index_id: str
    retrieval_latency_ms: float
    total_latency_ms: float
    token_cost: int
    cost_usd: float
    paid_retrieval_calls: int = 0
    error_message: str | None = None
    expanded_queries: list[str] = Field(default_factory=list)
    stages: list[StageScore]
    claims: list[ClaimCheck]
    created_at: datetime


class ProposalRecord(BaseModel):
    """Single-change candidate repair proposed by the proposer (Section 5.4)."""

    signature: FailureSignature
    target_slice: str
    failing_question_ids: list[str]
    expected_metric: str
    catalogue_entry: CatalogueEntry
    candidate_strategy: StrategyConfig
    change_summary: str
    reason: str
    evidence_key: str


__all__ = [
    "AnswerSentence",
    "AnswerStatus",
    "CatalogueEntry",
    "ClaimCheck",
    "DecisionOutcome",
    "DecisionRecord",
    "DocumentRecord",
    "EvalQuestion",
    "EvalRunRequest",
    "FailureReportRequest",
    "FailureSignature",
    "GateCheckResult",
    "IndexManifest",
    "JudgeAuditCase",
    "JudgeAuditReport",
    "LatencySummary",
    "LoopRunRequest",
    "MetricDelta",
    "MetricInterval",
    "MetricsBundle",
    "ProposalRecord",
    "QueryRequest",
    "QueryResponse",
    "QuestionEvalOutcome",
    "QuestionSlice",
    "QuestionSplit",
    "RetrievalMode",
    "RetrievalResult",
    "ScorecardComparison",
    "ScorecardRecord",
    "SliceMetrics",
    "StageScore",
    "StrategyConfig",
    "SuiteItem",
    "TraceRecord",
    "Verdict",
    "ChunkRecord",
]
