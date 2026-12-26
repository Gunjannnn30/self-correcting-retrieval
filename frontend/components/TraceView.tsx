"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatLatency } from "@/lib/format";
import type { TraceRecord } from "@/lib/types";
import { Nav } from "./Nav";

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
      <Nav title="Trace detail" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-sm">
          <Link href="/" className="underline underline-offset-4">
            Back to search
          </Link>
          <Link
            href={`/explain/${encodeURIComponent(traceId)}`}
            className="text-[#525250] underline underline-offset-4"
          >
            Why this answer
          </Link>
        </div>
        <button
          type="button"
          onClick={copyId}
          className="border border-[#111111] bg-white px-3 py-1.5 text-xs font-medium hover:bg-[#f7f7f5]"
        >
          {copied ? "Copied" : "Copy trace id"}
        </button>
      </div>

      {error ? (
        <p className="border border-[#d4d4ce] bg-[#f7f7f5] p-4 text-sm">{error}</p>
      ) : !trace ? (
        <p className="text-sm text-[#525250]">Loading trace {traceId}...</p>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="border border-[#d4d4ce] p-3 text-xs">
              <p className="text-[#525250]">trace id</p>
              <p className="mt-1 font-mono font-semibold text-[#111111]">{trace.trace_id}</p>
            </div>
            <div className="border border-[#d4d4ce] p-3 text-xs">
              <p className="text-[#525250]">strategy</p>
              <p className="mt-1 font-semibold text-[#111111]">
                {trace.strategy_name} v{trace.strategy_version}
              </p>
            </div>
            <div className="border border-[#d4d4ce] p-3 text-xs">
              <p className="text-[#525250]">latency</p>
              <p className="mt-1 font-semibold text-[#111111]">
                {formatLatency(trace.retrieval_latency_ms)} ret /{" "}
                {formatLatency(trace.total_latency_ms)} total
              </p>
            </div>
            <div className="border border-[#d4d4ce] p-3 text-xs">
              <p className="text-[#525250]">cost</p>
              <p className="mt-1 font-semibold text-[#111111]">
                {trace.token_cost} tokens &middot; ${trace.cost_usd.toFixed(4)}
              </p>
            </div>
          </section>

          <section className="overflow-x-auto border border-[#d4d4ce]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#111111] bg-[#f7f7f5] font-semibold">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">chunk id</th>
                  <th className="px-3 py-2">heading</th>
                  <th className="px-3 py-2">dense</th>
                  <th className="px-3 py-2">sparse</th>
                  <th className="px-3 py-2">fused</th>
                  <th className="px-3 py-2">rerank</th>
                  <th className="px-3 py-2">final</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e5e0]">
                {trace.stages.map((s) => (
                  <tr key={s.chunk_id}>
                    <td className="px-3 py-2">{s.passage_number}</td>
                    <td className="px-3 py-2 font-mono">{s.chunk_id}</td>
                    <td className="px-3 py-2">{s.heading}</td>
                    <td className="px-3 py-2">{s.dense_rank ?? "—"}</td>
                    <td className="px-3 py-2">{s.sparse_rank ?? "—"}</td>
                    <td className="px-3 py-2">{s.fused_rank ?? "—"}</td>
                    <td className="px-3 py-2">
                      {s.rerank_score !== null ? s.rerank_score.toFixed(3) : "—"}
                    </td>
                    <td className="px-3 py-2 font-semibold">{s.final_score.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
