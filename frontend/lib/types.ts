export type Verdict = "supported" | "partly_supported" | "unsupported";
export type AnswerStatus = "accepted" | "partial" | "refused" | "no_result" | "error";

export interface StageScore {
  passage_number: number;
  chunk_id: string;
  source: string;
  title: string;
  heading: string;
  page: number;
  text: string;
  dense_rank: number | null;
  dense_score: number | null;
  sparse_rank: number | null;
  sparse_score: number | null;
  fused_rank: number | null;
  fused_score: number | null;
  rerank_rank: number | null;
  rerank_score: number | null;
  final_rank: number;
  final_score: number;
  expanded_from: string | null;
}

export interface ClaimCheck {
  sentence: string;
  cited_chunk_ids: string[];
  cited_passage_numbers: number[];
  verdict: Verdict;
  quoted_span: string;
  reason: string;
  dropped: boolean;
}

export interface QueryResponse {
  trace_id: string;
  question: string;
  status: AnswerStatus;
  verdict_summary: string;
  answer_sentences: ClaimCheck[];
  dropped_sentences: ClaimCheck[];
  passages: StageScore[];
  trust_score: number;
  strategy_name: string;
  strategy_version: string;
  index_id: string;
  retrieval_latency_ms: number;
  total_latency_ms: number;
  token_cost: number;
  cost_usd: number;
  expanded_queries: string[];
  message: string;
  created_at: string;
}

export interface TraceRecord {
  trace_id: string;
  question: string;
  status: AnswerStatus;
  verdict_summary: string;
  trust_score: number;
  strategy_name: string;
  strategy_version: string;
  index_id: string;
  retrieval_latency_ms: number;
  total_latency_ms: number;
  token_cost: number;
  cost_usd: number;
  paid_retrieval_calls: number;
  error_message: string | null;
  expanded_queries: string[];
  stages: StageScore[];
  claims: ClaimCheck[];
  created_at: string;
}

export interface MetricInterval {
  value: number;
  ci_low: number;
  ci_high: number;
}

export interface MetricsBundle {
  recall_at_1: MetricInterval;
  recall_at_5: MetricInterval;
  recall_at_10: MetricInterval;
  mrr_at_10: MetricInterval;
  support_rate: MetricInterval;
  abstention_precision: MetricInterval;
}

export interface SliceMetrics {
  slice: string;
  count: number;
  metrics: MetricsBundle;
}

export interface LatencySummary {
  retrieval_p50_ms: number;
  retrieval_p95_ms: number;
  retrieval_p99_ms: number;
  total_p50_ms: number;
  total_p95_ms: number;
  total_p99_ms: number;
}

export interface EvalRunSummary {
  run_id: string;
  strategy_name: string;
  strategy_version: string;
  index_id: string;
  split: string;
  status: string;
  question_count: number;
  metrics: MetricsBundle;
  slices: SliceMetrics[];
  latency: LatencySummary;
  tokens_per_answer: number;
  cost_usd_per_answer: number;
  paid_retrieval_calls: number;
  created_at: string;
}

export interface GateCheckResult {
  rule: string;
  passed: boolean;
  detail: string;
}

export interface DecisionRecord {
  decision_id: string;
  signature: string;
  target_slice: string;
  candidate_strategy_name: string;
  candidate_strategy_version: string;
  baseline_strategy_name: string;
  baseline_strategy_version: string;
  change_summary: string;
  reason: string;
  failing_question_ids: string[];
  before_metrics: Record<string, number>;
  after_metrics: Record<string, number>;
  suite_size: number;
  holdout_mrr: number | null;
  control_mrr_before: number | null;
  control_mrr_after: number | null;
  gate_checks: GateCheckResult[];
  verdict: "accepted" | "rejected" | "pending_approval" | "reverted" | "skipped";
  rejected_rule: string | null;
  requires_human_approval: boolean;
  index_id: string;
  created_at: string;
  approved_at: string | null;
}

export interface HealthInfo {
  status: string;
  index_id: string | null;
  document_count: number;
  chunk_count: number;
  served_strategy: { name: string; version: string };
  models: Record<string, string>;
  judge_status: string;
  strategy_count: number;
}
