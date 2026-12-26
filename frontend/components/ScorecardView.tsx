"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatDate, formatLatency, formatSignedDelta, formatSliceName } from "@/lib/format";
import type { EvalRunSummary, HealthInfo } from "@/lib/types";
import { Nav } from "./Nav";

export function ScorecardView() {
  const [runs, setRuns] = useState<EvalRunSummary[]>([]);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [expandSlices, setExpandSlices] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.evalRuns(), api.health()])
      .then(([r, h]) => {
        setRuns(r.runs);
        setHealth(h);
        const loopRuns = r.runs.filter((x) => x.split === "loop");
        const pick =
          loopRuns.find((x) => x.strategy_name === h.served_strategy.name) ??
          loopRuns[0] ??
          r.runs[0];
        if (pick) setSelectedRunId(pick.run_id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load scorecards."));
  }, []);

  if (error) {
    return (
      <div>
        <Nav title="Scorecard" />
        <p className="border border-[#d4d4ce] bg-[#f7f7f5] p-5 text-sm text-[#111111]">{error}</p>
      </div>
    );
  }

  const servedName = health?.served_strategy.name;
  const activeRun = runs.find((r) => r.run_id === selectedRunId) ?? runs[0];
  const baselineRun =
    runs.find((r) => r.split === activeRun?.split && r.strategy_name === "dense_only") ??
    runs.find((r) => r.split === activeRun?.split && r.run_id !== activeRun?.run_id);

  // Deduplicate strategies for table display (latest run per strategy in same split).
  const byStrat = new Map<string, EvalRunSummary>();
  for (const r of runs) {
    if (activeRun && r.split !== activeRun.split) continue;
    if (!byStrat.has(r.strategy_name)) byStrat.set(r.strategy_name, r);
  }
  const stratRows = Array.from(byStrat.values()).sort((a, b) => {
    if (a.strategy_name === servedName) return -1;
    if (b.strategy_name === servedName) return 1;
    return b.metrics.mrr_at_10.value - a.metrics.mrr_at_10.value;
  });

  const deltaFor = (getter: (r: EvalRunSummary) => number, invert = false): string => {
    if (!activeRun || !baselineRun || activeRun.run_id === baselineRun.run_id) return "same";
    const diff = getter(activeRun) - getter(baselineRun);
    if (invert) return formatSignedDelta(diff / 1000, 2) + (Math.abs(diff) >= 0.5 ? " s" : "");
    return formatSignedDelta(diff, 2);
  };

  return (
    <div>
      <Nav title="Scorecard" />

      {!activeRun ? (
        <p className="text-sm text-[#525250]">Loading scorecards...</p>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#525250]">
            <p>
              Run of {formatDate(activeRun.created_at)} &middot; index {activeRun.index_id} &middot;
              served strategy {servedName ?? activeRun.strategy_name} &middot; split:{" "}
              {activeRun.split} ({activeRun.question_count} questions)
            </p>
            <label className="flex items-center gap-2">
              <span className="font-medium text-[#111111]">Change the run:</span>
              <select
                value={selectedRunId}
                onChange={(e) => setSelectedRunId(e.target.value)}
                className="border border-[#111111] bg-white px-2 py-1 text-xs text-[#111111]"
              >
                {runs.map((r) => (
                  <option key={r.run_id} value={r.run_id}>
                    {r.strategy_name} ({r.split}, n={r.question_count})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <section aria-label="Headline metrics" className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="border border-[#111111] bg-white p-4">
              <p className="text-xs text-[#525250]">MRR at 10</p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold text-[#111111]">
                  {activeRun.metrics.mrr_at_10.value.toFixed(2)}
                </span>
                <span className="text-xs text-[#525250]">
                  {deltaFor((r) => r.metrics.mrr_at_10.value)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#525250]">vs. dense baseline</p>
            </div>
            <div className="border border-[#111111] bg-white p-4">
              <p className="text-xs text-[#525250]">Recall at 1</p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold text-[#111111]">
                  {activeRun.metrics.recall_at_1.value.toFixed(2)}
                </span>
                <span className="text-xs text-[#525250]">
                  {deltaFor((r) => r.metrics.recall_at_1.value)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#525250]">gold passage ranked first</p>
            </div>
            <div className="border border-[#111111] bg-white p-4">
              <p className="text-xs text-[#525250]">Support rate</p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold text-[#111111]">
                  {activeRun.metrics.support_rate.value.toFixed(2)}
                </span>
                <span className="text-xs text-[#525250]">
                  {deltaFor((r) => r.metrics.support_rate.value)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#525250]">sentences supported by citation</p>
            </div>
            <div className="border border-[#111111] bg-white p-4">
              <p className="text-xs text-[#525250]">Retrieval p95</p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold text-[#111111]">
                  {formatLatency(activeRun.latency.retrieval_p95_ms)}
                </span>
                <span className="text-xs text-[#525250]">
                  {deltaFor((r) => r.latency.retrieval_p95_ms, true)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#525250]">zero paid retrieval calls</p>
            </div>
          </section>

          <section aria-label="Strategy comparison" className="overflow-x-auto border border-[#d4d4ce]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#111111] bg-[#f7f7f5] text-xs font-semibold text-[#111111]">
                <tr>
                  <th className="px-4 py-2.5">strategy</th>
                  <th className="px-3 py-2.5">recall 1</th>
                  <th className="px-3 py-2.5">recall 5</th>
                  <th className="px-3 py-2.5">recall 10</th>
                  <th className="px-3 py-2.5">MRR</th>
                  <th className="px-3 py-2.5">support</th>
                  <th className="px-3 py-2.5">ret p95</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e5e0]">
                {stratRows.map((row) => (
                  <tr
                    key={row.run_id}
                    className={row.strategy_name === servedName ? "bg-[#f7f7f5] font-semibold" : ""}
                  >
                    <td className="px-4 py-2.5">
                      {row.strategy_name} v{row.strategy_version}
                      {row.strategy_name === servedName ? " (served)" : ""}
                    </td>
                    <td className="px-3 py-2.5">{row.metrics.recall_at_1.value.toFixed(2)}</td>
                    <td className="px-3 py-2.5">{row.metrics.recall_at_5.value.toFixed(2)}</td>
                    <td className="px-3 py-2.5">{row.metrics.recall_at_10.value.toFixed(2)}</td>
                    <td className="px-3 py-2.5">{row.metrics.mrr_at_10.value.toFixed(2)}</td>
                    <td className="px-3 py-2.5">{row.metrics.support_rate.value.toFixed(2)}</td>
                    <td className="px-3 py-2.5">{formatLatency(row.latency.retrieval_p95_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section aria-label="Slices" className="border border-[#111111] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#111111]">Slices</h2>
                <p className="text-xs text-[#525250]">
                  Read the slices before the headline. Drops against baseline are marked{" "}
                  <strong className="text-[#111111]">worse</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpandSlices((v) => !v)}
                className="border border-[#d4d4ce] px-3 py-1 text-xs text-[#111111] hover:bg-[#f7f7f5]"
              >
                {expandSlices ? "Collapse slices" : "Expand slices"}
              </button>
            </div>
            {expandSlices ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {activeRun.slices.map((sl) => {
                  const baseSlice = baselineRun?.slices.find((b) => b.slice === sl.slice);
                  const diff =
                    baseSlice && activeRun.run_id !== baselineRun?.run_id
                      ? sl.metrics.mrr_at_10.value - baseSlice.metrics.mrr_at_10.value
                      : 0;
                  const isWorse = diff < -0.005;
                  return (
                    <div key={sl.slice} className="border border-[#d4d4ce] bg-[#f7f7f5] p-3 text-xs">
                      <p className="text-[#525250]">
                        {formatSliceName(sl.slice)}, {sl.count}
                      </p>
                      <p className="mt-1 text-base font-bold text-[#111111]">
                        {sl.metrics.mrr_at_10.value.toFixed(2)} MRR
                      </p>
                      <p className={`mt-0.5 ${isWorse ? "font-bold text-[#111111]" : "text-[#525250]"}`}>
                        {isWorse ? `worse, ${diff.toFixed(2)}` : formatSignedDelta(diff, 2)}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
