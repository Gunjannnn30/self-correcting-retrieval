"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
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
        <Nav title="Why this answer" />
        <StateCard
          label="Could not load"
          tone="error"
          heading="This explanation did not load."
          body="It is read from the API by the trace id, and the API did not answer. Go back and ask again to make a new one."
        />
      </div>
    );
  }

  if (!trace) {
    return (
      <div>
        <Nav title="Why this answer" />
        <div className="space-y-3" aria-hidden="true">
          <div className="skeleton h-8 w-[60%]" />
          <div className="skeleton h-[180px] rounded-card" />
          <div className="skeleton h-[120px] rounded-card" />
        </div>
      </div>
    );
  }

  const winner = trace.stages[0];
  const runnerUp = trace.stages[1];
  const totalCandidates = trace.stages.length || 1;
  const keptClaims = trace.claims.filter((c) => !c.dropped);
  const droppedClaims = trace.claims.filter((c) => c.dropped);
  const backed = Math.round(trace.trust_score * 100);

  return (
    <div>
      <Nav title="Why this answer" />

      <div className="mb-8 flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <Link href="/" className="text-muted transition-colors hover:text-ink">
          Back to asking
        </Link>
        <Link
          href={`/trace/${encodeURIComponent(trace.trace_id)}`}
          className="text-faint transition-colors hover:text-muted"
        >
          Full trace <span className="num">{trace.trace_id}</span>
        </Link>
      </div>

      <div className="mb-8 max-w-[720px]">
        <h1 className="font-serif text-[32px] leading-tight tracking-[-0.02em] text-ink sm:text-[40px]">
          Why this answer
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          The question, the answer, and what happened to every line of it.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 md:grid-cols-5">
        <div className="space-y-8 md:col-span-3">
          <section>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">The question</h2>
            <p className="mt-2 font-serif text-[20px] leading-snug text-ink">{trace.question}</p>
          </section>

          <section className="border-t border-line pt-5">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">The verdict</h2>
            <p className="mt-2 text-[15px] font-medium text-ink">{trace.verdict_summary}</p>
            <p className="mt-1.5 text-[13px] text-muted">
              {backed >= 100
                ? "Every line of this answer is backed by its passage."
                : `${backed} percent of the lines in this answer are backed by their passages.`}
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Every line, checked</h2>
            {keptClaims.length === 0 ? (
              <p className="rounded-card border border-line bg-panel p-4 text-sm text-muted">
                No line passed the check, so nothing was shown as an answer.
              </p>
            ) : (
              keptClaims.map((claim, idx) => (
                <article key={idx} className="rounded-card border border-line bg-panel p-4">
                  <p className="font-serif text-[17px] leading-snug text-ink">{claim.sentence}</p>
                  <p className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px] text-faint">
                    <span>from passage</span>
                    {claim.cited_passage_numbers.map((num) => (
                      <span
                        key={num}
                        className="num rounded-full border border-line bg-panel2 px-2 py-0.5 text-[11px] font-semibold text-muted"
                      >
                        {num}
                      </span>
                    ))}
                    <span className="text-line2">·</span>
                    <span
                      className={
                        claim.verdict === "supported"
                          ? "text-good"
                          : claim.verdict === "partly_supported"
                            ? "text-warn"
                            : "text-bad"
                      }
                    >
                      {claim.verdict.replace("_", " ")}
                    </span>
                  </p>
                  {claim.quoted_span ? (
                    <blockquote className="mt-3 border-l-2 border-line2 pl-3 font-serif text-[15px] italic leading-relaxed text-muted">
                      &ldquo;{claim.quoted_span}&rdquo;
                    </blockquote>
                  ) : null}
                </article>
              ))
            )}
          </section>

          {droppedClaims.length > 0 ? (
            <details className="rounded-card border border-line bg-panel/60 px-4 py-3">
              <summary className="cursor-pointer text-[13px] text-muted transition-colors hover:text-ink">
                {droppedClaims.length} {droppedClaims.length === 1 ? "line was" : "lines were"} removed before you saw
                this
              </summary>
              <div className="mt-3 space-y-3">
                {droppedClaims.map((claim, idx) => (
                  <div key={idx} className="border-t border-line pt-3 first:border-t-0 first:pt-0">
                    <p className="text-[13px] text-muted">{claim.sentence}</p>
                    <p className="mt-1 text-[12px] text-faint">Why: {claim.reason}</p>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </div>

        <aside className="space-y-5 md:col-span-2">
          {winner ? (
            <section className="rounded-card border border-line bg-panel p-4">
              <h2 className="mb-3 border-b border-line pb-2 text-[13px] font-semibold text-ink">
                How passage {winner.passage_number} was ranked
              </h2>
              <dl className="divide-y divide-line text-[13px]">
                <div className="flex items-center justify-between py-2">
                  <dt className="text-muted" title="dense rank">
                    Meaning match
                  </dt>
                  <dd className="num font-medium text-ink">
                    {winner.dense_rank ? `${winner.dense_rank} of ${totalCandidates}` : "not used"}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-muted" title="sparse rank">
                    Exact words
                  </dt>
                  <dd className="num font-medium text-ink">
                    {winner.sparse_rank ? `${winner.sparse_rank} of ${totalCandidates}` : "not found"}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-muted" title="fused rank">
                    Both lists combined
                  </dt>
                  <dd className="num font-medium text-ink">
                    {winner.fused_rank ? `${winner.fused_rank} of ${totalCandidates}` : "not used"}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-muted" title="rerank score">
                    Re-check score
                  </dt>
                  <dd className="num font-medium text-ink">
                    {winner.rerank_score !== null ? winner.rerank_score.toFixed(2) : "not used"}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-muted">Backed by this passage</dt>
                  <dd className="font-semibold text-ink">
                    {keptClaims.length > 0 ? keptClaims[0].verdict.replace("_", " ") : "no"}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-[11px] italic text-faint">Each number is shown next to the step that made it.</p>
            </section>
          ) : null}

          {runnerUp ? (
            <section className="rounded-card border border-line bg-panel2 p-4">
              <h3 className="text-[13px] font-semibold text-ink">
                Runner up: passage {runnerUp.passage_number}
              </h3>
              <p className="mt-1 text-[13px] font-medium text-muted">{runnerUp.heading}</p>
              <p className="num mt-1.5 text-[12px] text-faint">
                {runnerUp.rerank_score !== null
                  ? `re-check score ${runnerUp.rerank_score.toFixed(2)}`
                  : `final score ${runnerUp.final_score.toFixed(4)}`}
                , ranked #{runnerUp.final_rank} behind passage {winner?.passage_number}.
              </p>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
