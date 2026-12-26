import Link from "next/link";
import {
  formatLatency,
  shortVerdict,
  verdictTextClass,
  verdictToneClass,
} from "@/lib/format";
import type { QueryResponse } from "@/lib/types";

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
  const pillText = shortVerdict(result.verdict_summary);
  const pillTone =
    result.status === "accepted"
      ? "accepted"
      : result.status === "partial"
        ? "partial"
        : result.status === "refused" || result.status === "error"
          ? "refused"
          : "neutral";

  return (
    <section aria-label="The answer" className="ui-card p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
          The answer
        </p>
        <span
          title={result.verdict_summary}
          className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${verdictToneClass(pillTone)}`}
        >
          {pillText}
        </span>
      </div>

      {result.message ? (
        <p className="mb-5 rounded-r-lg border-l-2 border-accent bg-surface-2 px-4 py-3 text-sm text-ink">
          {result.message}
        </p>
      ) : null}

      {result.answer_sentences.length > 0 ? (
        <ol className="space-y-4">
          {result.answer_sentences.map((claim, idx) => (
            <li key={`${idx}-${claim.sentence.slice(0, 12)}`} className="space-y-2">
              <p className="max-w-[68ch] font-serif-display text-[19px] leading-[1.5] text-ink sm:text-[20px]">
                {claim.sentence}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {claim.cited_passage_numbers.map((num) => {
                  const active = highlightedPassage === num;
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => onHighlightPassage(active ? null : num)}
                      aria-label={`Highlight passage ${num}`}
                      className={`inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full border px-1.5 text-[11px] font-semibold tabular-nums ${
                        active
                          ? "border-accent bg-accent text-surface"
                          : "border-line bg-surface-2 text-muted hover:border-line-strong hover:text-ink"
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
                <span className={`text-xs font-medium ${verdictTextClass(claim.verdict)}`}>
                  {claim.verdict.replace(/_/g, " ")}
                </span>
              </div>
            </li>
          ))}
        </ol>
      ) : null}

      {result.dropped_sentences.length > 0 ? (
        <p className="mt-5 text-xs text-faint">
          I removed {result.dropped_sentences.length}{" "}
          {result.dropped_sentences.length === 1 ? "line" : "lines"} that the passages did not back up.
        </p>
      ) : null}

      {winningPassage ? (
        <p className="mt-4 text-xs italic tabular-nums text-faint">
          Passage {winningPassage.passage_number} came first. It is from &ldquo;
          {winningPassage.heading}&rdquo;. Found in {formatLatency(result.retrieval_latency_ms)},
          whole answer in {formatLatency(result.total_latency_ms)}.
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm">
        <div className="flex flex-wrap items-center gap-5">
          <Link
            href={`/explain/${encodeURIComponent(result.trace_id)}`}
            className="font-medium text-accent hover:underline hover:underline-offset-4"
          >
            Why this answer
          </Link>
          <Link
            href={`/trace/${encodeURIComponent(result.trace_id)}`}
            className="text-xs text-muted hover:text-ink"
          >
            Full trace <span className="font-mono text-faint">{result.trace_id}</span>
          </Link>
        </div>

        <button
          type="button"
          onClick={onRecordFailure}
          disabled={failureRecorded}
          className="rounded-lg border border-line bg-transparent px-3 py-1.5 text-xs font-medium text-muted hover:border-bad/50 hover:text-bad disabled:cursor-not-allowed disabled:border-line disabled:text-faint"
        >
          {failureRecorded ? "Saved. It goes into the test set." : "Save this as a bad answer"}
        </button>
      </div>
    </section>
  );
}
