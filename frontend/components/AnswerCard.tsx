import Link from "next/link";
import type { QueryResponse } from "@/lib/types";
import { formatLatency } from "@/lib/format";

interface AnswerCardProps {
  result: QueryResponse;
  highlightedPassage: number | null;
  onHighlightPassage: (num: number | null) => void;
  onRecordFailure: () => void;
  failureRecorded: boolean;
}

export function AnswerCard({
  result,
  highlightedPassage,
  onHighlightPassage,
  onRecordFailure,
  failureRecorded,
}: AnswerCardProps) {
  const winningPassage = result.passages[0];

  return (
    <section aria-label="Answer" className="border border-[#111111] bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#d4d4ce] pb-3">
        <h2 className="text-base font-semibold text-[#111111]">Answer</h2>
        <span className="border border-[#111111] bg-[#f7f7f5] px-2.5 py-0.5 text-xs font-medium text-[#111111]">
          {result.verdict_summary}
        </span>
      </div>

      {result.message ? (
        <p className="mb-4 border-l-2 border-[#111111] bg-[#f7f7f5] px-3 py-2 text-sm text-[#111111]">
          {result.message}
        </p>
      ) : null}

      {result.answer_sentences.length > 0 ? (
        <ol className="space-y-3">
          {result.answer_sentences.map((claim, idx) => (
            <li
              key={`${idx}-${claim.sentence.slice(0, 12)}`}
              className="flex flex-col gap-2 border-b border-[#e5e5e0] pb-3 last:border-b-0 sm:flex-row sm:items-start sm:justify-between"
            >
              <p className="text-sm text-[#111111] sm:pr-4">{claim.sentence}</p>
              <div className="flex shrink-0 items-center gap-2 text-xs">
                {claim.cited_passage_numbers.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() =>
                      onHighlightPassage(highlightedPassage === num ? null : num)
                    }
                    aria-label={`Highlight passage ${num}`}
                    className={`border px-2 py-0.5 font-semibold ${
                      highlightedPassage === num
                        ? "border-[#111111] bg-[#111111] text-white"
                        : "border-[#111111] bg-white text-[#111111] hover:bg-[#f7f7f5]"
                    }`}
                  >
                    {num}
                  </button>
                ))}
                <span className="text-[#525250]">{claim.verdict.replace("_", " ")}</span>
              </div>
            </li>
          ))}
        </ol>
      ) : null}

      {result.dropped_sentences.length > 0 ? (
        <div className="mt-4 border-t border-[#d4d4ce] pt-3">
          <p className="text-xs font-semibold text-[#525250]">
            {result.dropped_sentences.length} unsupported sentence(s) hidden before display.
          </p>
        </div>
      ) : null}

      {winningPassage ? (
        <p className="mt-4 text-xs italic text-[#525250]">
          Passage {winningPassage.passage_number} wins: ranked first from &ldquo;
          {winningPassage.heading}&rdquo; ({formatLatency(result.retrieval_latency_ms)} retrieval,{" "}
          {formatLatency(result.total_latency_ms)} total).
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#d4d4ce] pt-4 text-sm">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href={`/explain/${encodeURIComponent(result.trace_id)}`}
            className="font-semibold text-[#111111] underline underline-offset-4"
          >
            Why this answer
          </Link>
          <Link
            href={`/trace/${encodeURIComponent(result.trace_id)}`}
            className="text-[#525250] underline underline-offset-4 hover:text-[#111111]"
          >
            Trace {result.trace_id}
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onRecordFailure}
            disabled={failureRecorded}
            className="border border-[#111111] bg-white px-3 py-1.5 text-xs font-medium text-[#111111] hover:bg-[#f7f7f5] disabled:opacity-60"
          >
            {failureRecorded ? "Recorded in suite" : "Record this as a failure"}
          </button>
          <span className="text-xs text-[#525250]">
            strategy: {result.strategy_name} v{result.strategy_version}
          </span>
        </div>
      </div>
    </section>
  );
}
