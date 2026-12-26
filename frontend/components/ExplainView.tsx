"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { shortVerdict, verdictTextClass, verdictToneClass } from "@/lib/format";
import type { TraceRecord } from "@/lib/types";
import { Nav } from "./Nav";
import { StateCard } from "./StateCard";

export function ExplainView({ traceId }: { traceId: string }) {
  const [trace, setTrace] = useState<TraceRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getTrace(traceId)
      .then(setTrace)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load trace."));
  }, [traceId]);

  if (error) {
    return (
      <div>
        <Nav title="Ask the notes" />
        <StateCard
          tone="error"
          label="Error"
          heading="Could not load this explanation."
          body="That reference could not be found. Go back to Ask and run a question."
        >
          <details className="text-xs text-faint">
            <summary className="cursor-pointer hover:text-muted">What went wrong</summary>
            <p className="mt-2 font-mono text-muted">{error}</p>
          </details>
        </StateCard>
      </div>
    );
  }

  if (!trace) {
    return (
      <div>
        <Nav title="Ask the notes" />
        <StateCard
          heading="Loading the explanation."
          body={`Checking every line and score saved under ${traceId}.`}
        >
          <div className="max-w-md space-y-3" aria-hidden="true">
            <div className="h-3.5 w-10/12 animate-pulse rounded bg-surface-2" />
            <div className="h-3.5 w-full animate-pulse rounded bg-surface-2" />
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-surface-2" />
          </div>
        </StateCard>
      </div>
    );
  }

  const winner = trace.stages[0];
  const runnerUp = trace.stages[1];
  const totalCandidates = trace.stages.length || 1;
  const keptClaims = trace.claims.filter((c) => !c.dropped);
  const droppedClaims = trace.claims.filter((c) => c.dropped);
  const fullyBackedCount = keptClaims.filter((c) => c.verdict === "supported").length;
  const pct = Math.round(trace.trust_score * 100);
  const trustLine =
    pct === 100 && keptClaims.length > 0
      ? "Every line of the answer is backed by a passage."
      : `${pct} percent of the lines in this answer are backed by their passages (${fullyBackedCount} of ${trace.claims.length || 0} fully backed).`;

  return (
    <div className="space-y-8">
      <Nav title="Ask the notes" />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <section className="max-w-[680px]">
          <h1 className="font-serif-display text-[32px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px]">
            Why this answer
          </h1>
          <p className="mt-2 text-lg text-muted">&ldquo;{trace.question}&rdquo;</p>
          <p className="mt-2 text-sm text-faint">
            The question, the answer, and what happened to every line of it.
          </p>
        </section>

        <div className="flex items-center gap-4 text-sm">
          <Link href="/" className="text-muted hover:text-ink">
            Back to ask
          </Link>
          <Link
            href={`/trace/${encodeURIComponent(trace.trace_id)}`}
            className="font-medium text-accent hover:underline hover:underline-offset-4"
          >
            Full trace <span className="font-mono text-xs text-faint">{trace.trace_id}</span>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 md:grid-cols-5">
        <div className="space-y-6 md:col-span-3">
          <section className="ui-card flex flex-wrap items-center justify-between gap-3 p-5">
            <p className="text-sm text-ink">{trustLine}</p>
            <span
              title={trace.verdict_summary}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${verdictToneClass(trace.status)}`}
            >
              {shortVerdict(trace.verdict_summary)}
            </span>
          </section>

          <section className="space-y-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
              Every line, checked
            </h2>
            {keptClaims.length === 0 ? (
              <p className="ui-card p-5 text-sm text-muted">
                No line passed the passage check.
              </p>
            ) : (
              keptClaims.map((claim, idx) => (
                <article key={idx} className="ui-card space-y-3 p-5">
                  <p className="max-w-[68ch] font-serif-display text-[18px] leading-[1.5] text-ink">
                    {claim.sentence}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-faint">From</span>
                    {claim.cited_passage_numbers.map((num) => (
                      <Link
                        key={num}
                        href={`/trace/${encodeURIComponent(trace.trace_id)}`}
                        className="inline-flex h-[22px] items-center rounded-full border border-line bg-surface-2 px-2 text-[11px] font-medium tabular-nums text-muted hover:border-line-strong hover:text-ink"
                      >
                        Passage {num}
                      </Link>
                    ))}
                    <span className={`font-medium ${verdictTextClass(claim.verdict)}`}>
                      {claim.verdict.replace(/_/g, " ")}
                    </span>
                  </div>
                  {claim.quoted_span ? (
                    <blockquote className="border-l-2 border-line-strong pl-4 font-serif-display text-[15px] italic leading-relaxed text-muted">
                      &ldquo;{claim.quoted_span}&rdquo;
                    </blockquote>
                  ) : null}
                </article>
              ))
            )}
          </section>

          {droppedClaims.length > 0 ? (
            <details className="ui-card px-5 py-4">
              <summary className="flex cursor-pointer items-center justify-between gap-2 text-xs text-muted hover:text-ink">
                <span className="font-semibold uppercase tracking-[0.14em] text-faint">
                  Lines I removed ({droppedClaims.length})
                </span>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  className="chevron-icon h-4 w-4 shrink-0 text-faint"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </summary>
              <div className="mt-4 space-y-3 border-t border-line pt-4">
                {droppedClaims.map((claim, idx) => (
                  <article key={idx} className="border-l-2 border-bad/50 pl-3 text-xs">
                    <p className="text-ink">{claim.sentence}</p>
                    <p className="mt-1 text-muted">{claim.reason}</p>
                  </article>
                ))}
              </div>
            </details>
          ) : null}
        </div>

        <aside className="space-y-4 md:col-span-2">
          {winner ? (
            <section className="ui-card p-5">
              <h2 className="mb-3 border-b border-line pb-3 text-sm font-semibold text-ink">
                How passage {winner.passage_number} was ranked
              </h2>
              <dl className="divide-y divide-line text-sm">
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-muted" title="dense rank">
                    Meaning match
                  </dt>
                  <dd className="tabular-nums text-ink">
                    {winner.dense_rank ? `${winner.dense_rank} of ${totalCandidates}` : "not used"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-muted" title="sparse rank">
                    Exact word match
                  </dt>
                  <dd className="tabular-nums text-ink">
                    {winner.sparse_rank ? `${winner.sparse_rank} of ${totalCandidates}` : "not found"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-muted" title="fused rank">
                    Combined order
                  </dt>
                  <dd className="tabular-nums text-ink">
                    {winner.fused_rank ? `${winner.fused_rank} of ${totalCandidates}` : "not used"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-muted" title="rerank score">
                    Re-check score
                  </dt>
                  <dd className="tabular-nums text-ink">
                    {winner.rerank_score !== null ? winner.rerank_score.toFixed(2) : "not used"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-muted" title="support verdict">
                    Line check
                  </dt>
                  <dd
                    className={`font-medium ${verdictTextClass(
                      keptClaims.length > 0 ? keptClaims[0].verdict : "unsupported"
                    )}`}
                  >
                    {keptClaims.length > 0
                      ? keptClaims[0].verdict.replace(/_/g, " ")
                      : "unsupported"}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-[11px] italic text-faint">
                A score is shown next to the step that produced it.
              </p>
            </section>
          ) : null}

          {runnerUp ? (
            <section className="rounded-[12px] bg-surface-2 p-4 text-xs">
              <h3 className="font-semibold text-ink">
                Next closest: passage {runnerUp.passage_number}
              </h3>
              <p className="mt-1 font-medium text-muted">{runnerUp.heading}</p>
              <p className="mt-1 tabular-nums text-faint">
                {runnerUp.rerank_score !== null
                  ? `re-check ${runnerUp.rerank_score.toFixed(2)}`
                  : `score ${runnerUp.final_score.toFixed(4)}`}
                , ranked #{runnerUp.final_rank} behind passage {winner?.passage_number}.
              </p>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
