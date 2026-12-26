import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SuiteHoldoutChart } from "@/components/SuiteHoldoutChart";
import type { DecisionRecord } from "@/lib/types";

const sampleDecisions: DecisionRecord[] = [
  {
    decision_id: "dec-1",
    signature: "retrieval_miss",
    target_slice: "short_factual",
    candidate_strategy_name: "hybrid_rrf",
    candidate_strategy_version: "1.0",
    baseline_strategy_name: "dense_only",
    baseline_strategy_version: "1.0",
    change_summary: "Switch dense_only -> hybrid_rrf",
    reason: "Fixed vocabulary mismatch.",
    failing_question_ids: ["q1"],
    before_metrics: { batch_mrr: 0.41 },
    after_metrics: { batch_mrr: 0.72 },
    suite_size: 48,
    holdout_mrr: 0.85,
    control_mrr_before: 0.75,
    control_mrr_after: 0.79,
    gate_checks: [],
    verdict: "accepted",
    rejected_rule: null,
    requires_human_approval: false,
    index_id: "idx-1",
    created_at: "2026-12-27T00:00:00Z",
    approved_at: null,
  },
];

describe("SuiteHoldoutChart", () => {
  it("renders accessible SVG charts with overfitting explanation", () => {
    render(<SuiteHoldoutChart decisions={sampleDecisions} />);
    expect(screen.getAllByRole("img")).toHaveLength(2);
    expect(screen.getByText(/Suite size against holdout MRR/i)).toBeInTheDocument();
    expect(screen.getByText(/overfitting alarm/i)).toBeInTheDocument();
  });
});
