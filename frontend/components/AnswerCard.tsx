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

function shortVerdict(summary: string): string {
  const i = summary.indexOf(":");
  const tail = i > 0 ? summary.slice(i + 1).trim() : summary;
  return tail || summary;
}

function verdictTone(status: QueryResponse["status"]): string {
  if (status === "accepted") return "border-good/40 bg-good/10 text-good";
  if (status === "partial") return "border-warn/40 bg-warn/10 text-warn";
  return "border-bad/40 bg-bad/10 text-bad";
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
    <section
      aria-label="Answer"
      className="rounded-card border border-line bg-panel p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] sm:p-6"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">The answer</h2>
        <span
          title={result.verdict_summary}
          className={`rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${verdictTone(result.status)}`}
        >
          {shortVerdict(result.verdict_summary)}
        </span>
      </div>

      {result.message ? (
        <p className="mb-5 border-l-2 border-accent bg-panel2 px-3 py-2 text-sm text-ink">{result.message}</p>
      ) : null}

      {result.answer_sentences.length > 0 ? (
        <ol className="space-y-5">
          {result.answer_sentences.map((claim, idx) => (
            <li key={`${idx}-${claim.sentence.slice(0, 12)}`}>
              <p className="font-serif text-[18px] leading-[1.55] text-ink">{claim.sentence}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {claim.cited_passage_numbers.map((num) => {
                  const on = highlightedPassage === num;
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => onHighlightPassage(on ? null : num)}
                      aria-label={`Highlight passage ${num}`}
                      aria-pressed={on}
                      className={`num h-[22px] min-w-[22px] rounded-full border px-1.5 text-[11px] font-semibold transition-colors ${
                        on
                          ? "border-accent bg-accent text-night"
                          : "border-line bg-panel2 text-muted hover:border-line2 hover:text-ink"
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
                <span
                  className={`text-[12px] ${
                    claim.verdict === "supported"
                      ? "text-good"
                      : claim.verdict === "partly_supported"
                        ? "text-warn"
                        : "text-bad"
                  }`}
                >
                  {claim.verdict.replace("_", " ")}
                </span>
              </div>
            </li>
          ))}
        </ol>
      ) : null}

      {result.dropped_sentences.length > 0 ? (
        <p className="mt-5 border-t border-line pt-3 text-[12px] text-faint">
          I removed {result.dropped_sentences.length}{" "}
          {result.dropped_sentences.length === 1 ? "line" : "lines"} that the passages did not back up.
        </p>
      ) : null}

      {winningPassage ? (
        <p className="num mt-4 text-[12px] text-faint">
          Passage {winningPassage.passage_number} came first. It is from &ldquo;{winningPassage.heading}&rdquo;. Found in{" "}
          {formatLatency(result.retrieval_latency_ms)}, whole answer in {formatLatency(result.total_latency_ms)}.
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <div className="flex flex-wrap items-center gap-4 text-[13px]">
          <Link
            href={`/explain/${encodeURIComponent(result.trace_id)}`}
            className="font-semibold text-accent underline decoration-accent/40 underline-offset-4 transition-colors hover:decoration-accent"
          >
            Why this answer
          </Link>
          <Link
            href={`/trace/${encodeURIComponent(result.trace_id)}`}
            className="text-muted transition-colors hover:text-ink"
          >
            Full trace <span className="num text-faint">{result.trace_id}</span>
          </Link>
        </div>
        <button
          type="button"
          onClick={onRecordFailure}
          disabled={failureRecorded}
          className="rounded-ctl border border-line bg-transparent px-3 py-1.5 text-[12px] font-medium text-muted transition-colors hover:border-bad/50 hover:text-bad disabled:cursor-default disabled:opacity-60"
        >
          {failureRecorded ? "Saved. It goes into the test set." : "Save this as a bad answer"}
        </button>
      </div>
    </section>
  );
}
