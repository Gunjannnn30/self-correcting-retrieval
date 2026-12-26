"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatLatency } from "@/lib/format";
import type { TraceRecord } from "@/lib/types";
import { Nav } from "./Nav";
import { StateCard } from "./StateCard";

export function TraceView({ traceId }: { traceId: string }) {
  const [trace, setTrace] = useState<TraceRecord | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getTrace(traceId)
      .then(setTrace)
      .catch((err) => setError(err instanceof Error ? err.message : "Trace not found."));
  }, [traceId]);

  function copyId() {
    if (!trace) return;
    navigator.clipboard?.writeText(trace.trace_id).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-8">
      <Nav title="Ask the notes" />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <section className="max-w-[680px]">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-serif-display text-[32px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px]">
              Trace
            </h1>
            <span className="rounded-md border border-line bg-surface px-2.5 py-1 font-mono text-xs text-muted">
              {traceId}
            </span>
            {trace ? (
              <button
                type="button"
                onClick={copyId}
                className="rounded-lg border border-line bg-surface px-3 py-1 text-xs font-medium text-muted hover:border-line-strong hover:text-ink"
              >
                {copied ? "Copied" : "Copy"}
              </button>
            ) : null}
          </div>
          <p className="mt-3 text-base text-muted">
            One question, followed all the way through. Every passage it looked at and how each one
            scored.
          </p>
        </section>

        <div className="flex items-center gap-4 text-sm">
          <Link href="/" className="text-muted hover:text-ink">
            Back to ask
          </Link>
          <Link
            href={`/explain/${encodeURIComponent(traceId)}`}
            className="font-medium text-accent hover:underline hover:underline-offset-4"
          >
            Why this answer
          </Link>
        </div>
      </div>

      {error ? (
        <StateCard
          tone="error"
          label="Error"
          heading="Could not load this trace."
          body="That reference could not be found. Go back to Ask and run a question."
        >
          <details className="text-xs text-faint">
            <summary className="cursor-pointer hover:text-muted">What went wrong</summary>
            <p className="mt-2 font-mono text-muted">{error}</p>
          </details>
        </StateCard>
      ) : !trace ? (
        <StateCard
          heading="Loading this trace."
          body={`Fetching the saved passages and scores for ${traceId}.`}
        >
          <div className="max-w-md space-y-3" aria-hidden="true">
            <div className="h-3.5 w-10/12 animate-pulse rounded bg-surface-2" />
            <div className="h-3.5 w-full animate-pulse rounded bg-surface-2" />
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-surface-2" />
          </div>
        </StateCard>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="ui-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
                Reference
              </p>
              <p className="mt-2 font-mono text-base font-medium text-ink">{trace.trace_id}</p>
            </div>
            <div className="ui-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
                How it searched
              </p>
              <p className="mt-2 text-lg font-medium text-ink">{trace.strategy_name}</p>
              <p className="text-[11px] text-faint">v{trace.strategy_version}</p>
            </div>
            <div className="ui-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
                Speed
              </p>
              <p className="mt-2 text-lg font-medium tabular-nums text-ink">
                {formatLatency(trace.retrieval_latency_ms)}
              </p>
              <p className="text-[11px] tabular-nums text-faint">
                {formatLatency(trace.total_latency_ms)} total
              </p>
            </div>
            <div className="ui-card p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
                Cost
              </p>
              <p className="mt-2 text-lg font-medium tabular-nums text-ink">
                ${trace.cost_usd.toFixed(4)}
              </p>
              <p className="text-[11px] tabular-nums text-faint">{trace.token_cost} tokens</p>
            </div>
          </section>

          <section className="space-y-3">
            <p className="text-[13px] text-muted">
              Each row is one passage. The columns are the four ways it was ranked, in the order
              they ran.
            </p>
            <div className="ui-card overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line bg-surface-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
                  <tr>
                    <th className="px-3 py-3">#</th>
                    <th className="hidden px-3 py-3 sm:table-cell" title="chunk id">
                      id
                    </th>
                    <th className="px-3 py-3" title="heading">
                      heading
                    </th>
                    <th className="px-3 py-3 text-right" title="dense">
                      meaning
                    </th>
                    <th className="px-3 py-3 text-right" title="sparse">
                      words
                    </th>
                    <th className="px-3 py-3 text-right" title="fused">
                      combined
                    </th>
                    <th className="px-3 py-3 text-right" title="rerank">
                      re-check
                    </th>
                    <th className="px-3 py-3 text-right" title="final">
                      final score
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {trace.stages.map((s) => (
                    <tr key={s.chunk_id} className="hover:bg-surface-2/40">
                      <td className="px-3 py-3 tabular-nums text-faint">{s.passage_number}</td>
                      <td className="hidden px-3 py-3 font-mono text-[11px] text-faint sm:table-cell">
                        {s.chunk_id}
                      </td>
                      <td className="px-3 py-3 text-ink">{s.heading}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted">
                        {s.dense_rank ?? "–"}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted">
                        {s.sparse_rank ?? "–"}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted">
                        {s.fused_rank ?? "–"}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted">
                        {s.rerank_score !== null ? s.rerank_score.toFixed(3) : "–"}
                      </td>
                      <td className="px-3 py-3 text-right font-medium tabular-nums text-ink">
                        {s.final_score.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
