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
          label="Failure"
          heading="Trace unavailable"
          body={`${error}. Return to search and ask again.`}
        />
      </div>
    );
  }

  if (!trace) {
    return (
      <div>
        <Nav title="Why this answer" />
        <p className="text-sm text-[#525250]">Loading explanation for trace {traceId}...</p>
      </div>
    );
  }

  const winner = trace.stages[0];
  const runnerUp = trace.stages[1];
  const totalCandidates = trace.stages.length || 1;
  const keptClaims = trace.claims.filter((c) => !c.dropped);
  const droppedClaims = trace.claims.filter((c) => c.dropped);

  return (
    <div>
      <Nav title="Why this answer" />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link href="/" className="font-medium text-[#111111] underline underline-offset-4">
          Back to search
        </Link>
        <Link
          href={`/trace/${encodeURIComponent(trace.trace_id)}`}
          className="text-[#525250] underline underline-offset-4 hover:text-[#111111]"
        >
          Open full trace ({trace.trace_id})
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-8 md:grid-cols-5">
        <div className="space-y-6 md:col-span-3">
          <section>
            <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#525250]">
              Question
            </h2>
            <p className="text-base font-medium text-[#111111]">{trace.question}</p>
          </section>

          <section className="border-t border-[#d4d4ce] pt-4">
            <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#525250]">
              Verdict
            </h2>
            <p className="text-sm font-semibold text-[#111111]">{trace.verdict_summary}</p>
            <p className="mt-1 text-xs text-[#525250]">
              Trust score: {(trace.trust_score * 100).toFixed(0)}% of sentences fully supported.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525250]">
              Sentences checked
            </h2>
            {keptClaims.length === 0 ? (
              <p className="border border-[#d4d4ce] bg-[#f7f7f5] p-4 text-sm text-[#111111]">
                No sentence passed the support check.
              </p>
            ) : (
              keptClaims.map((claim, idx) => (
                <article key={idx} className="border border-[#111111] bg-white p-4">
                  <p className="text-sm text-[#111111]">{claim.sentence}</p>
                  <p className="mt-2 text-xs text-[#525250]">
                    cited: passage {claim.cited_passage_numbers.join(", ")} &middot; verdict:{" "}
                    <strong className="text-[#111111]">{claim.verdict.replace("_", " ")}</strong>
                  </p>
                  {claim.quoted_span ? (
                    <blockquote className="mt-2 border-l-2 border-[#d4d4ce] pl-3 text-xs italic text-[#525250]">
                      &ldquo;{claim.quoted_span}&rdquo;
                    </blockquote>
                  ) : null}
                </article>
              ))
            )}
          </section>

          {droppedClaims.length > 0 ? (
            <section className="space-y-2 border-t border-[#d4d4ce] pt-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525250]">
                Dropped unsupported sentences
              </h2>
              {droppedClaims.map((claim, idx) => (
                <article key={idx} className="border border-[#d4d4ce] bg-[#f7f7f5] p-3 text-xs">
                  <p className="text-[#111111]">{claim.sentence}</p>
                  <p className="mt-1 text-[#525250]">Reason: {claim.reason}</p>
                </article>
              ))}
            </section>
          ) : null}
        </div>

        <aside className="space-y-5 md:col-span-2">
          {winner ? (
            <section className="border border-[#111111] bg-white p-4">
              <h2 className="mb-3 border-b border-[#d4d4ce] pb-2 text-sm font-semibold text-[#111111]">
                Score chain for passage {winner.passage_number}
              </h2>
              <dl className="divide-y divide-[#e5e5e0] text-sm">
                <div className="flex justify-between py-2">
                  <dt className="text-[#525250]">dense rank (meaning)</dt>
                  <dd className="font-medium text-[#111111]">
                    {winner.dense_rank ? `${winner.dense_rank} of ${totalCandidates}` : "not used"}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#525250]">sparse rank (exact words)</dt>
                  <dd className="font-medium text-[#111111]">
                    {winner.sparse_rank ? `${winner.sparse_rank} of ${totalCandidates}` : "not found"}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#525250]">fused rank (combined lists)</dt>
                  <dd className="font-medium text-[#111111]">
                    {winner.fused_rank ? `${winner.fused_rank} of ${totalCandidates}` : "not used"}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#525250]">rerank score (cross-encoder)</dt>
                  <dd className="font-medium text-[#111111]">
                    {winner.rerank_score !== null ? winner.rerank_score.toFixed(2) : "not used"}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#525250]">support verdict</dt>
                  <dd className="font-semibold text-[#111111]">
                    {keptClaims.length > 0 ? keptClaims[0].verdict.replace("_", " ") : "unsupported"}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-[11px] italic text-[#525250]">
                A score is shown next to the stage that produced it.
              </p>
            </section>
          ) : null}

          {runnerUp ? (
            <section className="border border-[#d4d4ce] bg-[#f7f7f5] p-4 text-xs">
              <h3 className="mb-1 font-semibold text-[#111111]">
                Runner up: passage {runnerUp.passage_number}
              </h3>
              <p className="mb-1 font-medium text-[#111111]">{runnerUp.heading}</p>
              <p className="text-[#525250]">
                {runnerUp.rerank_score !== null
                  ? `rerank ${runnerUp.rerank_score.toFixed(2)}`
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
