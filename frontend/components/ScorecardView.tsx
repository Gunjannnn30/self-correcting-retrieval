"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  formatLatency,
  formatLongDate,
  formatSignedDelta,
  formatSliceName,
} from "@/lib/format";
import type { EvalRunSummary, HealthInfo } from "@/lib/types";
import { Nav } from "./Nav";
import { StateCard } from "./StateCard";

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

  const metricDelta = (
    getter: (r: EvalRunSummary) => number,
    lowerIsBetter = false,
    asSeconds = false
  ): { text: string; toneClass: string } => {
    if (!activeRun || !baselineRun || activeRun.run_id === baselineRun.run_id) {
      return { text: "same", toneClass: "text-faint" };
    }
    const diff = getter(activeRun) - getter(baselineRun);
    if (Math.abs(diff) < (asSeconds ? 0.5 : 0.0005)) {
      return { text: "same", toneClass: "text-faint" };
    }
    const improved = lowerIsBetter ? diff < 0 : diff > 0;
    const text = asSeconds
      ? `${formatSignedDelta(diff / 1000, 2)} s`
      : formatSignedDelta(diff, 2);
    return { text, toneClass: improved ? "text-good" : "text-bad" };
  };

  const renderMetricVal = (val: number | undefined | null) =>
    val === undefined || val === null ? "–" : val.toFixed(2);

  return (
    <div>
      <Nav title="Ask the notes" />

      <section className="mb-8 max-w-[680px]">
        <h1 className="font-serif-display text-[32px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px]">
          Scorecard
        </h1>
        <p className="mt-3 text-base text-muted">
          How well it finds the right passage, measured on 300 questions, next to the versions it
          was compared with.
        </p>
      </section>

      {error ? (
        <StateCard
          tone="error"
          label="Error"
          heading="Could not load the scorecard."
          body="Something went wrong while loading the saved runs. Try refreshing the page in a moment."
          actionLabel="Try again"
          onAction={() => window.location.reload()}
        >
          <details className="text-xs text-faint">
            <summary className="cursor-pointer hover:text-muted">What went wrong</summary>
            <p className="mt-2 font-mono text-muted">{error}</p>
          </details>
        </StateCard>
      ) : !activeRun ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-busy="true" aria-label="Loading scorecard">
          <div className="h-32 animate-pulse rounded-[20px] bg-surface-2" />
          <div className="h-32 animate-pulse rounded-[20px] bg-surface-2" />
          <div className="h-32 animate-pulse rounded-[20px] bg-surface-2" />
        </div>
      ) : (
        <div className="space-y-8">
          <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted">
              {formatLongDate(activeRun.created_at)} &middot; {activeRun.question_count} questions
              &middot; the version you are using is{" "}
              <span className="font-medium text-ink">{servedName ?? activeRun.strategy_name}</span>
            </p>
            <label className="flex items-center gap-2 text-xs">
              <span className="text-faint">Showing</span>
              <select
                value={selectedRunId}
                onChange={(e) => setSelectedRunId(e.target.value)}
                className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink"
              >
                {runs.map((r) => (
                  <option key={r.run_id} value={r.run_id}>
                    {r.strategy_name} ({r.split}, {r.question_count} questions)
                  </option>
                ))}
              </select>
            </label>
          </div>

          <section aria-label="Headline metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: "Ranking quality",
                tech: "MRR at 10",
                value: activeRun.metrics.mrr_at_10.value.toFixed(2),
                delta: metricDelta((r) => r.metrics.mrr_at_10.value),
                note: "How high the right passage lands on average",
              },
              {
                label: "First result right",
                tech: "Recall at 1",
                value: activeRun.metrics.recall_at_1.value.toFixed(2),
                delta: metricDelta((r) => r.metrics.recall_at_1.value),
                note: "How often the right passage is result number one",
              },
              {
                label: "Lines backed up",
                tech: "Support rate",
                value: activeRun.metrics.support_rate.value.toFixed(2),
                delta: metricDelta((r) => r.metrics.support_rate.value),
                note: "How often a sentence is backed by the passage it cites",
              },
              {
                label: "Search speed",
                tech: "Retrieval p95",
                value: formatLatency(activeRun.latency.retrieval_p95_ms),
                delta: metricDelta((r) => r.latency.retrieval_p95_ms, true, true),
                note: "The slowest five searches out of a hundred",
              },
            ].map((card) => (
              <div key={card.label} className="ui-card p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
                  {card.label}
                </p>
                <p className="mt-2 font-serif-display text-[34px] leading-none tabular-nums text-ink">
                  {card.value}
                </p>
                <p className={`mt-2 text-xs font-medium tabular-nums ${card.delta.toneClass}`}>
                  {card.delta.text}
                </p>
                <p className="mt-2 text-xs text-muted">{card.note}</p>
                <p className="mt-1 text-[11px] text-faint">{card.tech}</p>
              </div>
            ))}
          </section>

          <section aria-label="Strategy comparison" className="space-y-2">
            <p className="text-xs text-faint md:hidden">Scroll sideways to see all columns.</p>
            <div className="ui-card overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-line bg-surface-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
                  <tr>
                    <th className="sticky left-0 bg-surface-2 px-4 py-3">Version</th>
                    <th className="px-3 py-3 text-right">First right</th>
                    <th className="px-3 py-3 text-right">Top 5</th>
                    <th className="px-3 py-3 text-right">Top 10</th>
                    <th className="px-3 py-3 text-right">MRR</th>
                    <th className="px-3 py-3 text-right">Backed up</th>
                    <th className="px-4 py-3 text-right">Speed p95</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {stratRows.map((row) => {
                    const isServed = row.strategy_name === servedName;
                    return (
                      <tr
                        key={row.run_id}
                        className={isServed ? "bg-surface font-medium" : "hover:bg-surface-2/40"}
                      >
                        <td
                          className={`sticky left-0 px-4 py-3 ${
                            isServed
                              ? "border-l-2 border-l-accent bg-surface text-ink"
                              : "bg-surface text-muted"
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <span className={isServed ? "text-ink" : ""}>{row.strategy_name}</span>
                            {isServed ? (
                              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent">
                                in use
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-ink">
                          {renderMetricVal(row.metrics.recall_at_1.value)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-muted">
                          {renderMetricVal(row.metrics.recall_at_5.value)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-muted">
                          {renderMetricVal(row.metrics.recall_at_10.value)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-ink">
                          {renderMetricVal(row.metrics.mrr_at_10.value)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-muted">
                          {renderMetricVal(row.metrics.support_rate.value)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted">
                          {row.latency.retrieval_p95_ms
                            ? formatLatency(row.latency.retrieval_p95_ms)
                            : "–"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-label="Question types" className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-ink">Question types</h2>
                <p className="mt-1 text-[13px] text-muted">
                  Read the small groups before the big numbers. A drop against the starting version
                  is marked worse.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpandSlices((v) => !v)}
                className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-muted hover:border-line-strong hover:text-ink"
              >
                {expandSlices ? "Hide groups" : "Show groups"}
              </button>
            </div>
            {expandSlices ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {activeRun.slices.map((sl) => {
                  const baseSlice = baselineRun?.slices.find((b) => b.slice === sl.slice);
                  const diff =
                    baseSlice && activeRun.run_id !== baselineRun?.run_id
                      ? sl.metrics.mrr_at_10.value - baseSlice.metrics.mrr_at_10.value
                      : 0;
                  const isWorse = diff < -0.005;
                  const isBetter = diff > 0.005;
                  return (
                    <div key={sl.slice} className="ui-card p-4">
                      <p className="text-sm font-medium text-ink">{formatSliceName(sl.slice)}</p>
                      <p className="mt-0.5 text-xs tabular-nums text-faint">
                        {sl.count} questions
                      </p>
                      <p className="mt-3 font-serif-display text-[24px] leading-none tabular-nums text-ink">
                        {sl.metrics.mrr_at_10.value.toFixed(2)}{" "}
                        <span className="font-sans text-xs font-normal text-faint">MRR</span>
                      </p>
                      <p
                        className={`mt-1.5 text-xs font-medium tabular-nums ${
                          isWorse ? "text-bad" : isBetter ? "text-good" : "text-faint"
                        }`}
                      >
                        {isWorse
                          ? `worse by ${Math.abs(diff).toFixed(2)}`
                          : formatSignedDelta(diff, 2)}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>

          <details className="rounded-[10px] border border-line bg-surface px-4 py-3 text-xs">
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-faint hover:text-muted">
              <span>Technical details</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className="chevron-icon h-4 w-4 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </summary>
            <dl className="mt-3 grid grid-cols-1 gap-2 border-t border-line pt-3 sm:grid-cols-3">
              <div>
                <dt className="text-faint">Index id</dt>
                <dd className="font-mono text-muted">{activeRun.index_id}</dd>
              </div>
              <div>
                <dt className="text-faint">Run id</dt>
                <dd className="font-mono text-muted">{activeRun.run_id}</dd>
              </div>
              <div>
                <dt className="text-faint">Split</dt>
                <dd className="font-mono text-muted">{activeRun.split}</dd>
              </div>
            </dl>
          </details>
        </div>
      )}
    </div>
  );
}
