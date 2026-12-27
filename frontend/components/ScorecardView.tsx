"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatDate, formatLatency, formatSignedDelta } from "@/lib/format";
import type { EvalRunSummary, HealthInfo } from "@/lib/types";
import { Nav } from "./Nav";
import { StateCard } from "./StateCard";

function deltaTone(delta: string, invert = false): string {
  if (delta === "same") return "text-faint";
  const better = invert ? delta.trim().startsWith("-") : delta.trim().startsWith("+");
  return better ? "text-good" : "text-bad";
}

function sliceLabel(slice: string): string {
  const words = slice.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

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
          loopRuns.find((x) => x.strategy_name === h.served_strategy.name) ?? loopRuns[0] ?? r.runs[0];
        if (pick) setSelectedRunId(pick.run_id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load scorecards."));
  }, []);

  if (error) {
    return (
      <div>
        <Nav title="Scorecard" />
        <StateCard
          label="Could not load"
          tone="error"
          heading="The scorecards did not load."
          body="The numbers are read from the API when this page opens, and the API did not answer. Reload in a moment."
        />
      </div>
    );
  }

  const servedName = health?.served_strategy.name;
  const activeRun = runs.find((r) => r.run_id === selectedRunId) ?? runs[0];
  const baselineRun =
    runs.find((r) => r.split === activeRun?.split && r.strategy_name === "dense_only") ??
    runs.find((r) => r.split === activeRun?.split && r.run_id !== activeRun?.run_id);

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

      <div className="mb-8 max-w-[720px]">
        <h1 className="font-serif text-[32px] leading-tight tracking-[-0.02em] text-ink sm:text-[40px]">Scorecard</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          How well it finds the right passage, measured on {activeRun?.question_count ?? 300} questions, next to the
          versions it was compared with.
        </p>
      </div>

      {!activeRun ? (
        <div className="space-y-3" aria-hidden="true">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-[112px] rounded-card" />
            ))}
          </div>
          <div className="skeleton h-[220px] rounded-card" />
        </div>
      ) : (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[12px] text-faint">
              <span className="num">{formatDate(activeRun.created_at)}</span>
              <span className="px-1.5 text-line2">·</span>
              <span className="num">{activeRun.question_count}</span> questions
              <span className="px-1.5 text-line2">·</span>
              the version you are using is <span className="text-muted">{servedName ?? activeRun.strategy_name}</span>
            </p>
            <label className="flex items-center gap-2 text-[12px] text-faint">
              <span>Showing</span>
              <select
                value={selectedRunId}
                onChange={(e) => setSelectedRunId(e.target.value)}
                className="rounded-ctl border border-line bg-panel px-2.5 py-1.5 text-[12px] text-ink transition-colors hover:border-line2 focus:border-accent focus:outline-none"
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
            <MetricCard
              label="Ranking quality"
              value={activeRun.metrics.mrr_at_10.value.toFixed(2)}
              delta={deltaFor((r) => r.metrics.mrr_at_10.value)}
              explanation="How high the right passage lands on average."
              technical="MRR at 10"
            />
            <MetricCard
              label="First result right"
              value={activeRun.metrics.recall_at_1.value.toFixed(2)}
              delta={deltaFor((r) => r.metrics.recall_at_1.value)}
              explanation="How often the right passage is result number one."
              technical="Recall at 1"
            />
            <MetricCard
              label="Lines backed up"
              value={activeRun.metrics.support_rate.value.toFixed(2)}
              delta={deltaFor((r) => r.metrics.support_rate.value)}
              explanation="How often a sentence is backed by the passage it cites."
              technical="Support rate"
            />
            <MetricCard
              label="Search speed"
              value={formatLatency(activeRun.latency.retrieval_p95_ms)}
              delta={deltaFor((r) => r.latency.retrieval_p95_ms, true)}
              explanation="The slowest five searches out of a hundred."
              technical="Retrieval p95"
              invert
            />
          </section>

          <section aria-label="Strategy comparison" className="overflow-x-auto rounded-card border border-line">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-line bg-panel2 text-[11px] uppercase tracking-[0.1em] text-faint">
                <tr>
                  <th className="sticky left-0 z-10 bg-panel2 px-4 py-2.5 font-semibold">Version</th>
                  <th className="px-3 py-2.5 text-right font-semibold">First right</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Top 5</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Top 10</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Ranking</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Backed</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Speed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {stratRows.map((row) => {
                  const served = row.strategy_name === servedName;
                  return (
                    <tr key={row.run_id} className={served ? "bg-panel" : ""}>
                      <td
                        className={`sticky left-0 z-10 px-4 py-3 ${
                          served ? "border-l-2 border-l-accent bg-panel" : "bg-night"
                        }`}
                      >
                        <span className="flex flex-wrap items-center gap-2">
                          <span className={served ? "font-semibold text-ink" : "text-muted"}>
                            {row.strategy_name}
                          </span>
                          {served ? (
                            <span className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                              in use
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td className="num px-3 py-3 text-right text-muted">{row.metrics.recall_at_1.value.toFixed(2)}</td>
                      <td className="num px-3 py-3 text-right text-muted">{row.metrics.recall_at_5.value.toFixed(2)}</td>
                      <td className="num px-3 py-3 text-right text-muted">{row.metrics.recall_at_10.value.toFixed(2)}</td>
                      <td className="num px-3 py-3 text-right text-muted">{row.metrics.mrr_at_10.value.toFixed(2)}</td>
                      <td className="num px-3 py-3 text-right text-muted">{row.metrics.support_rate.value.toFixed(2)}</td>
                      <td className="num px-3 py-3 text-right text-muted">{formatLatency(row.latency.retrieval_p95_ms)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section aria-label="Question types" className="rounded-card border border-line bg-panel/60 p-5">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">Question types</h2>
                <p className="mt-1 max-w-[62ch] text-[13px] text-muted">
                  Read the small groups before the big numbers. A drop against the starting version is marked worse.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpandSlices((v) => !v)}
                className="rounded-ctl border border-line px-3 py-1.5 text-[12px] text-muted transition-colors hover:border-line2 hover:text-ink"
              >
                {expandSlices ? "Hide question types" : "Show question types"}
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
                    <div key={sl.slice} className="rounded-[10px] border border-line bg-night/60 p-3.5">
                      <p className="text-[12px] text-muted">{sliceLabel(sl.slice)} questions</p>
                      <p className="num mt-0.5 text-[11px] text-faint">{sl.count} questions</p>
                      <p className="num mt-2 font-serif text-[24px] leading-none text-ink">
                        {sl.metrics.mrr_at_10.value.toFixed(2)}
                      </p>
                      <p className={`num mt-1.5 text-[12px] ${isWorse ? "text-bad" : "text-faint"}`}>
                        {isWorse ? `worse by ${Math.abs(diff).toFixed(2)}` : formatSignedDelta(diff, 2)}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>

          <details className="rounded-card border border-line bg-panel/60 px-4 py-3">
            <summary className="cursor-pointer text-[12px] text-faint transition-colors hover:text-muted">
              Technical details
            </summary>
            <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-[12px] sm:grid-cols-2">
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-faint">Run</dt>
                <dd className="num text-muted">{activeRun.run_id}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-faint">Index</dt>
                <dd className="num font-mono text-[11px] text-muted">{activeRun.index_id}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-faint">Split</dt>
                <dd className="text-muted">{activeRun.split}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-faint">Status</dt>
                <dd className="text-muted">{activeRun.status}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-faint">Tokens per answer</dt>
                <dd className="num text-muted">{activeRun.tokens_per_answer}</dd>
              </div>
              <div className="flex justify-between border-b border-line/60 pb-1.5">
                <dt className="text-faint">Cost per answer</dt>
                <dd className="num text-muted">${activeRun.cost_usd_per_answer.toFixed(4)}</dd>
              </div>
            </dl>
          </details>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  delta,
  explanation,
  technical,
  invert = false,
}: {
  label: string;
  value: string;
  delta: string;
  explanation: string;
  technical: string;
  invert?: boolean;
}) {
  return (
    <div className="rounded-card border border-line bg-panel p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">{label}</p>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="num font-serif text-[32px] leading-none text-ink">{value}</span>
        <span className={`num text-[12px] ${deltaTone(delta, invert)}`}>{delta}</span>
      </div>
      <p className="mt-2 text-[12px] leading-snug text-muted">{explanation}</p>
      <p className="mt-1 text-[11px] text-faint">{technical}</p>
    </div>
  );
}
