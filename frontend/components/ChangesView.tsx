"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatDate, formatSignature } from "@/lib/format";
import type { DecisionRecord } from "@/lib/types";
import { Nav } from "./Nav";
import { SuiteHoldoutChart } from "./SuiteHoldoutChart";

const SIGNATURES = [
  { key: "", label: "All" },
  { key: "retrieval_miss", label: "Retrieval miss" },
  { key: "ranking_miss", label: "Ranking miss" },
  { key: "chunk_boundary", label: "Chunk boundary" },
  { key: "generation_failure", label: "Generation" },
];

const OUTCOMES = [
  { key: "", label: "All outcomes" },
  { key: "accepted", label: "Accepted" },
  { key: "rejected", label: "Rejected" },
];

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
    `border px-3 py-1 text-xs font-medium ${
      active
        ? "border-[#111111] bg-[#111111] text-white"
        : "border-[#111111] bg-white text-[#111111] hover:bg-[#f7f7f5]"
    }`;

  return (
    <div className="space-y-6">
      <Nav title="What changed" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {SIGNATURES.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSigFilter(s.key)}
              className={pillClass(sigFilter === s.key)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {OUTCOMES.map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => setVerdictFilter(o.key)}
              className={pillClass(verdictFilter === o.key)}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p className="border border-[#d4d4ce] bg-[#f7f7f5] p-4 text-sm text-[#111111]">{error}</p>
      ) : (
        <>
          <section aria-label="Decision log" className="overflow-x-auto border border-[#d4d4ce]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#111111] bg-[#f7f7f5] font-semibold text-[#111111]">
                <tr>
                  <th className="px-3 py-2.5">date</th>
                  <th className="px-3 py-2.5">signature</th>
                  <th className="px-3 py-2.5">change</th>
                  <th className="px-3 py-2.5">failing batch</th>
                  <th className="px-3 py-2.5">suite</th>
                  <th className="px-3 py-2.5">holdout</th>
                  <th className="px-3 py-2.5">decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e5e0]">
                {decisions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-[#525250]">
                      No loop decisions match the selected filter ({suiteSize} questions in suite).
                    </td>
                  </tr>
                ) : (
                  decisions.map((d) => (
                    <tr key={d.decision_id} className="align-top">
                      <td className="px-3 py-3 text-[#525250]">{formatDate(d.created_at)}</td>
                      <td className="px-3 py-3 font-medium text-[#111111]">
                        {formatSignature(d.signature)}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-[#111111]">{d.change_summary}</p>
                        <p className="mt-0.5 text-[11px] text-[#525250]">
                          {d.rejected_rule ? `Rejected by rule: ${d.rejected_rule}. ` : ""}
                          {d.reason}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[#111111]">
                        {(d.before_metrics.batch_mrr ?? 0).toFixed(2)} to{" "}
                        {(d.after_metrics.batch_mrr ?? 0).toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-[#111111]">{d.suite_size}</td>
                      <td className="px-3 py-3 text-[#111111]">
                        {d.holdout_mrr !== null ? d.holdout_mrr.toFixed(2) : "deferred"}
                      </td>
                      <td className="px-3 py-3 font-semibold text-[#111111]">{d.verdict}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          <p className="text-xs italic text-[#525250]">
            Every row keeps its numbers and its reason, so a rejected idea is never retried from memory.
          </p>

          <SuiteHoldoutChart decisions={decisions} />
        </>
      )}
    </div>
  );
}
