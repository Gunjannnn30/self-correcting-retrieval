export function formatSignedDelta(delta: number, digits = 2): string {
  if (Math.abs(delta) < 0.0005) return "same";
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta.toFixed(digits)}`;
}

export function formatLatency(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

export function formatSignature(sig: string): string {
  const labels: Record<string, string> = {
    retrieval_miss: "Could not find it",
    ranking_miss: "Found it, ranked it low",
    chunk_boundary: "Cut in the wrong place",
    generation_failure: "Wrote it wrong",
    label_fault: "Question label issue",
  };
  return labels[sig] ?? sig.replace(/_/g, " ");
}

export function formatGateRule(rule: string): string {
  const labels: Record<string, string> = {
    the_repair_works: "Blocked because the gain was too small to trust.",
    nothing_important_breaks: "Blocked because another question group got worse.",
    the_holdout_holds: "Blocked because the score fell on fresh questions.",
    it_is_affordable: "Blocked by the speed rule.",
  };
  return labels[rule] ?? `Blocked by rule: ${rule.replace(/_/g, " ")}.`;
}

export function formatSliceName(sl: string): string {
  const clean = sl.replace(/_/g, " ");
  return clean.charAt(0).toUpperCase() + clean.slice(1) + " questions";
}

export function formatOrdinalRank(rank: number): string {
  const mod100 = rank % 100;
  let suffix = "th";
  if (mod100 < 11 || mod100 > 13) {
    if (rank % 10 === 1) suffix = "st";
    else if (rank % 10 === 2) suffix = "nd";
    else if (rank % 10 === 3) suffix = "rd";
  }
  return `came ${rank}${suffix}`;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

export function formatLongDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
}

export function shortVerdict(summary: string): string {
  const colonIdx = summary.indexOf(":");
  if (colonIdx <= 0) return summary;
  const head = summary.slice(0, colonIdx).trim();
  return head || summary;
}

export function verdictToneClass(verdict: string): string {
  if (verdict === "supported" || verdict === "accepted") {
    return "text-good bg-good/12 border-good/25";
  }
  if (verdict === "partly_supported" || verdict === "partial" || verdict === "pending_approval") {
    return "text-warn bg-warn/12 border-warn/25";
  }
  if (verdict === "unsupported" || verdict === "rejected" || verdict === "refused" || verdict === "error") {
    return "text-bad bg-bad/12 border-bad/25";
  }
  return "text-muted bg-surface-2 border-line";
}

export function verdictTextClass(verdict: string): string {
  if (verdict === "supported" || verdict === "accepted") return "text-good";
  if (verdict === "partly_supported" || verdict === "partial" || verdict === "pending_approval") {
    return "text-warn";
  }
  if (verdict === "unsupported" || verdict === "rejected" || verdict === "refused" || verdict === "error") {
    return "text-bad";
  }
  return "text-muted";
}
