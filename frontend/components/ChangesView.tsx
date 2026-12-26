"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  formatDate,
  formatGateRule,
  formatSignature,
  verdictToneClass,
} from "@/lib/format";
import type { DecisionRecord } from "@/lib/types";
import { Nav } from "./Nav";
import { StateCard } from "./StateCard";
import { SuiteHoldoutChart } from "./SuiteHoldoutChart";

const SIGNATURES = [
  { key: "", label: "All" },
  { key: "retrieval_miss", label: "Could not find it" },
  { key: "ranking_miss", label: "Found it, ranked it low" },
  { key: "chunk_boundary", label: "Cut in the wrong place" },
  { key: "generation_failure", label: "Wrote it wrong" },
];

const OUTCOMES = [
  { key: "", label: "All" },
  { key: "accepted", label: "Accepted" },
  { key: "rejected", label: "Rejected" },
];

export function ChangesView() {
  const [decisions, setDecisions] = useState<DecisionRecord[]>([]);
  const [suiteSize, setSuiteSize] = useState(0);
  const [sigFilter, setSigFilter] = useState("");
  const [verdictFilter, setVerdictFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .decisions(sigFilter || undefined, verdictFilter || undefined)
      .then((d) => {
        setDecisions(d.decisions);
        setSuiteSize(d.suite_size);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load decisions."))
      .finally(() => setLoading(false));
  }, [sigFilter, verdictFilter]);

  const pillClass = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-xs font-medium ${
      active
        ? "border-accent bg-accent text-surface"
        : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink"
    }`;

  return (
    <div className="space-y-8">
      <Nav title="Ask the notes" />

      <section className="max-w-[680px]">
        <h1 className="font-serif-display text-[32px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px]">
          What changed
        </h1>
        <p className="mt-3 text-base text-muted">
          Every change it tried, the numbers before and after, and whether it was allowed to keep it.
        </p>
      </section>

      <section className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
            Kind of mistake
          </p>
          <div className="flex flex-wrap gap-2">
            {SIGNATURES.map((s) => (
              <button
                key={s.key}
                type="button"
                aria-pressed={sigFilter === s.key}
                onClick={() => setSigFilter(s.key)}
                className={pillClass(sigFilter === s.key)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
            Outcome
          </p>
          <div className="flex flex-wrap gap-2">
            {OUTCOMES.map((o) => (
              <button
                key={o.key}
                type="button"
                aria-pressed={verdictFilter === o.key}
                onClick={() => setVerdictFilter(o.key)}
                className={pillClass(verdictFilter === o.key)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error ? (
        <StateCard
          tone="error"
          label="Error"
          heading="Could not load the change log."
          body="Something went wrong while loading the saved attempts. Try again in a moment."
          actionLabel="Try again"
          onAction={() => window.location.reload()}
        >
          <details className="text-xs text-faint">
            <summary className="cursor-pointer hover:text-muted">What went wrong</summary>
            <p className="mt-2 font-mono text-muted">{error}</p>
          </details>
        </StateCard>
      ) : loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading changes">
          <div className="h-20 animate-pulse rounded-[12px] bg-surface-2" />
          <div className="h-20 animate-pulse rounded-[12px] bg-surface-2" />
          <div className="h-20 animate-pulse rounded-[12px] bg-surface-2" />
        </div>
      ) : decisions.length === 0 ? (
        <StateCard
          heading="No changes recorded yet."
          body={
            sigFilter || verdictFilter
              ? `No attempt matches those filters. ${suiteSize} questions sit in the test set right now.`
              : `When the loop tries a change, the before and after numbers appear here. ${suiteSize} questions sit in the test set right now.`
          }
          actionLabel={sigFilter || verdictFilter ? "Clear filters" : undefined}
          actionVariant="ghost"
          onAction={
            sigFilter || verdictFilter
              ? () => {
                  setSigFilter("");
                  setVerdictFilter("");
                }
              : undefined
          }
        />
      ) : (
        <>
          {/* Mobile card layout (< 768px) */}
          <div className="space-y-3 md:hidden">
            {decisions.map((d) => (
              <article key={d.decision_id} className="ui-card space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-faint">
                      {formatDate(d.created_at)} &middot; {formatSignature(d.signature)}
                    </p>
                    <h2 className="mt-1 text-[15px] font-medium text-ink">{d.change_summary}</h2>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${verdictToneClass(d.verdict)}`}
                  >
                    {d.verdict}
                  </span>
                </div>

                {d.rejected_rule ? (
                  <p className="text-[11px] font-medium text-bad">
                    {formatGateRule(d.rejected_rule)}
                  </p>
                ) : null}

                <p className="text-[13px] text-muted">{d.reason}</p>

                <dl className="grid grid-cols-2 gap-3 border-t border-line pt-3 text-xs">
                  <div>
                    <dt className="text-faint">Before</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-ink">
                      {(d.before_metrics.batch_mrr ?? 0).toFixed(2)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-faint">After</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-ink">
                      {(d.after_metrics.batch_mrr ?? 0).toFixed(2)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-faint">Questions checked</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-ink">{d.suite_size}</dd>
                  </div>
                  <div>
                    <dt className="text-faint">Fresh questions</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-ink">
                      {d.holdout_mrr !== null ? d.holdout_mrr.toFixed(2) : "–"}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>

          {/* Desktop table layout (>= 768px) */}
          <section aria-label="Decision log" className="ui-card hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-surface-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
                <tr>
                  <th className="px-4 py-3">When</th>
                  <th className="px-3 py-3">Kind of mistake</th>
                  <th className="px-3 py-3">What changed</th>
                  <th className="px-3 py-3 text-right">Questions it fixed</th>
                  <th className="px-3 py-3 text-right">Questions checked</th>
                  <th className="px-3 py-3 text-right">Fresh questions</th>
                  <th className="px-4 py-3 text-right">Kept or not</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {decisions.map((d) => (
                  <tr key={d.decision_id} className="align-top hover:bg-surface-2/40">
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs tabular-nums text-faint">
                      {formatDate(d.created_at)}
                    </td>
                    <td className="px-3 py-3.5 text-xs text-muted">
                      {formatSignature(d.signature)}
                    </td>
                    <td className="px-3 py-3.5">
                      <p className="text-[13px] font-medium text-ink">{d.change_summary}</p>
                      {d.rejected_rule ? (
                        <p className="mt-1 text-[11px] font-medium text-bad">
                          {formatGateRule(d.rejected_rule)}
                        </p>
                      ) : null}
                      <p className="mt-1 max-w-[42ch] text-[12px] text-muted">{d.reason}</p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-right tabular-nums text-ink">
                      {(d.before_metrics.batch_mrr ?? 0).toFixed(2)} to{" "}
                      {(d.after_metrics.batch_mrr ?? 0).toFixed(2)}
                    </td>
                    <td className="px-3 py-3.5 text-right tabular-nums text-muted">
                      {d.suite_size}
                    </td>
                    <td className="px-3 py-3.5 text-right tabular-nums text-muted">
                      {d.holdout_mrr !== null ? d.holdout_mrr.toFixed(2) : "–"}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${verdictToneClass(d.verdict)}`}
                      >
                        {d.verdict}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <p className="text-[13px] text-muted">
            Every attempt keeps its numbers and its reason. Nothing gets tried twice without new
            evidence.
          </p>

          <SuiteHoldoutChart decisions={decisions} />
        </>
      )}
    </div>
  );
}
