"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatDate, formatRule, formatSignatureLabel } from "@/lib/format";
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
  { key: "", label: "All outcomes" },
  { key: "accepted", label: "Kept" },
  { key: "rejected", label: "Rejected" },
];

function verdictPill(verdict: DecisionRecord["verdict"]) {
  if (verdict === "accepted") return "border-good/40 bg-good/10 text-good";
  if (verdict === "rejected") return "border-bad/40 bg-bad/10 text-bad";
  if (verdict === "reverted") return "border-warn/40 bg-warn/10 text-warn";
  return "border-line2 bg-panel2 text-muted";
}

export function ChangesView() {
  const [decisions, setDecisions] = useState<DecisionRecord[]>([]);
  const [suiteSize, setSuiteSize] = useState(0);
  const [sigFilter, setSigFilter] = useState("");
  const [verdictFilter, setVerdictFilter] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .decisions(sigFilter || undefined, verdictFilter || undefined)
      .then((d) => {
        setDecisions(d.decisions);
        setSuiteSize(d.suite_size);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load decisions."));
  }, [sigFilter, verdictFilter]);

  const pillClass = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${
      active
        ? "border-accent bg-accent text-night"
        : "border-line bg-panel text-muted hover:border-line2 hover:text-ink"
    }`;

  return (
    <div className="space-y-8">
      <Nav title="What changed" />

      <div className="max-w-[720px]">
        <h1 className="font-serif text-[32px] leading-tight tracking-[-0.02em] text-ink sm:text-[40px]">What changed</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          Every change it tried, the numbers before and after, and whether it was allowed to keep it.
        </p>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 w-[112px] shrink-0 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
            Kind of mistake
          </span>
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
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 w-[112px] shrink-0 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
            Outcome
          </span>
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

      {error ? (
        <StateCard
          label="Could not load"
          tone="error"
          heading="The decision log did not load."
          body="This page reads the log from the API when it opens, and the API did not answer. Reload in a moment."
        />
      ) : (
        <>
          <section aria-label="Decision log" className="hidden overflow-x-auto rounded-card border border-line md:block">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-line bg-panel2 text-[10px] uppercase tracking-[0.1em] text-faint">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">When</th>
                  <th className="px-3 py-2.5 font-semibold">Kind of mistake</th>
                  <th className="px-3 py-2.5 font-semibold">What changed</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Questions it fixed</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Questions checked</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Fresh questions</th>
                  <th className="px-3 py-2.5 font-semibold">Kept or not</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {decisions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted">
                      No changes match this filter ({suiteSize} questions in the test set).
                    </td>
                  </tr>
                ) : (
                  decisions.map((d) => (
                    <tr key={d.decision_id} className="align-top transition-colors hover:bg-panel/60">
                      <td className="num whitespace-nowrap px-3 py-3 text-faint">{formatDate(d.created_at)}</td>
                      <td className="px-3 py-3 text-muted">{formatSignatureLabel(d.signature)}</td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-ink">{d.change_summary}</p>
                        <p className="mt-1 text-[11px] leading-snug text-faint">
                          {d.rejected_rule ? (
                            <span className="text-bad">Blocked by the rule that {formatRule(d.rejected_rule)}. </span>
                          ) : null}
                          {d.reason}
                        </p>
                      </td>
                      <td className="num whitespace-nowrap px-3 py-3 text-right text-muted">
                        {(d.before_metrics.batch_mrr ?? 0).toFixed(2)} to {(d.after_metrics.batch_mrr ?? 0).toFixed(2)}
                      </td>
                      <td className="num px-3 py-3 text-right text-muted">{d.suite_size}</td>
                      <td className="num px-3 py-3 text-right text-muted">
                        {d.holdout_mrr !== null ? d.holdout_mrr.toFixed(2) : "not run"}
                      </td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${verdictPill(d.verdict)}`}>
                          {d.verdict === "accepted" ? "kept" : d.verdict === "rejected" ? "rejected" : d.verdict}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          <section aria-label="Decision log" className="space-y-3 md:hidden">
            {decisions.length === 0 ? (
              <p className="rounded-card border border-line bg-panel p-5 text-center text-sm text-muted">
                No changes match this filter ({suiteSize} questions in the test set).
              </p>
            ) : (
              decisions.map((d) => (
                <article key={d.decision_id} className="rounded-card border border-line bg-panel p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[11px] uppercase tracking-[0.1em] text-faint">
                      {formatSignatureLabel(d.signature)}
                    </p>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${verdictPill(d.verdict)}`}>
                      {d.verdict === "accepted" ? "kept" : d.verdict === "rejected" ? "rejected" : d.verdict}
                    </span>
                  </div>
                  <p className="mt-2 text-[15px] leading-snug text-ink">{d.change_summary}</p>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-faint">
                    {d.rejected_rule ? (
                      <span className="text-bad">Blocked by the rule that {formatRule(d.rejected_rule)}. </span>
                    ) : null}
                    {d.reason}
                  </p>
                  <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-[11px]">
                    <div>
                      <dt className="text-faint">Before / after</dt>
                      <dd className="num mt-0.5 text-muted">
                        {(d.before_metrics.batch_mrr ?? 0).toFixed(2)} to {(d.after_metrics.batch_mrr ?? 0).toFixed(2)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-faint">Checked</dt>
                      <dd className="num mt-0.5 text-muted">{d.suite_size} questions</dd>
                    </div>
                    <div>
                      <dt className="text-faint">Fresh</dt>
                      <dd className="num mt-0.5 text-muted">
                        {d.holdout_mrr !== null ? d.holdout_mrr.toFixed(2) : "not run"}
                      </dd>
                    </div>
                  </dl>
                  <p className="num mt-2 text-[11px] text-faint">{formatDate(d.created_at)}</p>
                </article>
              ))
            )}
          </section>

          <p className="max-w-[70ch] text-[13px] text-muted">
            Every attempt keeps its numbers and its reason. Nothing gets tried twice without new evidence.
          </p>

          <SuiteHoldoutChart decisions={decisions} />
        </>
      )}
    </div>
  );
}
