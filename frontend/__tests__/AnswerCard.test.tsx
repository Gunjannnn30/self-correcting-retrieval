import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AnswerCard } from "@/components/AnswerCard";
import type { QueryResponse } from "@/lib/types";

const sampleResult: QueryResponse = {
  trace_id: "tr-abcd1234",
  question: "Why do AI models fail?",
  status: "accepted",
  verdict_summary: "Accepted: 1 of 1 sentences supported",
  answer_sentences: [
    {
      sentence: "More than 80% of AI projects fail to reach production.",
      cited_chunk_ids: ["chunk-1"],
      cited_passage_numbers: [1],
      verdict: "supported",
      quoted_span: "More than 80% of AI projects fail to reach production.",
      reason: "Direct match.",
      dropped: false,
    },
  ],
  dropped_sentences: [],
  passages: [
    {
      passage_number: 1,
      chunk_id: "chunk-1",
      source: "post.md",
      title: "Data Quality",
      heading: "Chapter 1",
      page: 1,
      text: "More than 80% of AI projects fail to reach production.",
      dense_rank: 1,
      dense_score: 0.88,
      sparse_rank: 2,
      sparse_score: 4.5,
      fused_rank: 1,
      fused_score: 0.016,
      rerank_rank: 1,
      rerank_score: 0.91,
      final_rank: 1,
      final_score: 0.91,
      expanded_from: null,
    },
  ],
  trust_score: 1.0,
  strategy_name: "hybrid_rerank",
  strategy_version: "1.0",
  index_id: "idx-test",
  retrieval_latency_ms: 120,
  total_latency_ms: 210,
  token_cost: 0,
  cost_usd: 0,
  expanded_queries: [],
  message: "",
  created_at: "2026-12-27T00:00:00Z",
};

describe("AnswerCard", () => {
  it("renders verdict, cited passage number, and triggers failure report", () => {
    const onHighlight = vi.fn();
    const onFailure = vi.fn();
    render(
      <AnswerCard
        result={sampleResult}
        highlightedPassage={null}
        onHighlightPassage={onHighlight}
        onRecordFailure={onFailure}
        failureRecorded={false}
      />
    );
    expect(screen.getByText("1 of 1 sentences supported")).toBeInTheDocument();
    expect(screen.getByTitle("Accepted: 1 of 1 sentences supported")).toBeInTheDocument();
    expect(screen.getByText(/Why this answer/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Highlight passage 1" }));
    expect(onHighlight).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "Save this as a bad answer" }));
    expect(onFailure).toHaveBeenCalledTimes(1);
  });
});
