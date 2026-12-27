"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatLatency } from "@/lib/format";
import type { TraceRecord } from "@/lib/types";
import { Nav } from "./Nav";
import { StateCard } from "./StateCard";

const COLUMNS: { key: string; label: string; technical: string; hideOnPhone?: boolean }[] = [
  { key: "passage_number", label: "#", technical: "passage number" },
  { key: "chunk_id", label: "id", technical: "chunk id", hideOnPhone: true },
  { key: "heading", label: "Heading", technical: "passage heading" },
  { key: "dense_rank", label: "meaning", technical: "dense rank" },
  { key: "sparse_rank", label: "words", technical: "sparse rank" },
  { key: "fused_rank", label: "combined", technical: "fused rank" },
  { key: "rerank_score", label: "re-check", technical: "rerank score" },
  { key: "final_score", label: "final score", technical: "final score" },
];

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
    <div className="space-y-6">
      <Nav title="Trace" />

      <div className="max-w-[720px]">
        <h1 className="font-serif text-[32px] leading-tight tracking-[-0.02em] text-ink sm:text-[40px]">Trace</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          One question, followed all the way through. Every passage it looked at and how each one scored.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-[13px]">
          <Link href="/" className="text-muted transition-colors hover:text-ink">
            Back to asking
          </Link>
          <Link
            href={`/explain/${encodeURIComponent(traceId)}`}
            className="text-accent underline decoration-accent/40 underline-offset-4 transition-colors hover:decoration-accent"
          >
            Why this answer
          </Link>
        </div>
        {trace ? (
          <button
            type="button"
            onClick={copyId}
            className="rounded-ctl border border-line bg-panel px-3 py-1.5 text-[12px] font-medium text-muted transition-colors hover:border-line2 hover:text-ink"
          >
            {copied ? "Copied" : "Copy trace id"}
          </button>
        ) : null}
      </div>

      {error ? (
        <StateCard
          label="Could not load"
          tone="error"
          heading="This trace did not load."
          body="The trace is read from the API by its id. It may have expired, or the API did not answer. Ask the question again to make a new one."
        />
      ) : !trace ? (
        <div className="space-y-3" aria-hidden="true">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-[74px] rounded-card" />
            ))}
          </div>
          <div className="skeleton h-[260px] rounded-card" />
        </div>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-card border border-line bg-panel p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">Reference</p>
              <p className="num mt-1.5 font-mono text-[12px] text-ink">{trace.trace_id}</p>
            </div>
            <div className="rounded-card border border-line bg-panel p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">How it searched</p>
              <p className="mt-1.5 text-[13px] text-ink">
                {trace.strategy_name} v{trace.strategy_version}
              </p>
            </div>
            <div className="rounded-card border border-line bg-panel p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">Speed</p>
              <p className="num mt-1.5 text-[13px] text-ink">
                {formatLatency(trace.retrieval_latency_ms)} search, {formatLatency(trace.total_latency_ms)} total
              </p>
            </div>
            <div className="rounded-card border border-line bg-panel p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">Cost</p>
              <p className="num mt-1.5 text-[13px] text-ink">
                {trace.token_cost} tokens, ${trace.cost_usd.toFixed(4)}
              </p>
            </div>
          </section>

          <p className="text-[13px] text-muted">
            Each row is one passage. The columns are the four ways it was ranked, in the order they ran.
          </p>

          <section className="overflow-x-auto rounded-card border border-line">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-line bg-panel2 text-[10px] uppercase tracking-[0.1em] text-faint">
                <tr>
                  {COLUMNS.map((c) => (
                    <th
                      key={c.key}
                      title={c.technical}
                      className={`px-3 py-2.5 font-semibold ${c.hideOnPhone ? "hidden sm:table-cell" : ""}`}
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {trace.stages.map((s) => (
                  <tr key={s.chunk_id} className="transition-colors hover:bg-panel/60">
                    <td className="num px-3 py-2.5 text-faint">{s.passage_number}</td>
                    <td className="hidden px-3 py-2.5 font-mono text-[11px] text-faint sm:table-cell">{s.chunk_id}</td>
                    <td className="px-3 py-2.5 text-muted">{s.heading}</td>
                    <td className="num px-3 py-2.5 text-muted">{s.dense_rank ?? "—"}</td>
                    <td className="num px-3 py-2.5 text-muted">{s.sparse_rank ?? "—"}</td>
                    <td className="num px-3 py-2.5 text-muted">{s.fused_rank ?? "—"}</td>
                    <td className="num px-3 py-2.5 text-muted">
                      {s.rerank_score !== null ? s.rerank_score.toFixed(3) : "—"}
                    </td>
                    <td className="num px-3 py-2.5 font-semibold text-ink">{s.final_score.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <details className="rounded-card border border-line bg-panel/60 px-4 py-3">
            <summary className="cursor-pointer text-[12px] text-faint transition-colors hover:text-muted">
              Technical details
            </summary>
            <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-[12px] sm:grid-cols-2">
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-faint">Index</dt>
                <dd className="num font-mono text-[11px] text-muted">{trace.index_id}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-faint">Status</dt>
                <dd className="text-muted">{trace.status}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-faint">Paid retrieval calls</dt>
                <dd className="num text-muted">{trace.paid_retrieval_calls}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-faint">Backed by passages</dt>
                <dd className="num text-muted">{Math.round(trace.trust_score * 100)} percent</dd>
              </div>
              {trace.error_message ? (
                <div className="sm:col-span-2">
                  <dt className="text-faint">Error</dt>
                  <dd className="mt-0.5 break-words text-bad">{trace.error_message}</dd>
                </div>
              ) : null}
            </dl>
          </details>
        </>
      )}
    </div>
  );
}
