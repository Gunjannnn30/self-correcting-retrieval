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
  return sig.replace(/_/g, " ");
}

export function formatSliceName(sl: string): string {
  return sl.replace(/_/g, " ");
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

export function formatDayMonthTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatRank(n: number | null | undefined): string {
  if (!n || n < 1) return "not used";
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `came ${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

const RULE_TEXT: Record<string, string> = {
  the_repair_works: "the fix did not hold up on the questions it was meant for",
  nothing_important_breaks: "it broke something else that was already working",
  the_holdout_holds: "it got worse on questions it had never seen",
  it_is_affordable: "it went over the speed budget",
};

export function formatRule(rule: string | null): string {
  if (!rule) return "";
  return RULE_TEXT[rule] ?? rule.replace(/_/g, " ");
}

const SIGNATURE_TEXT: Record<string, string> = {
  retrieval_miss: "Could not find it",
  ranking_miss: "Found it, ranked it low",
  chunk_boundary: "Cut in the wrong place",
  generation_failure: "Wrote it wrong",
  label_fault: "The label was wrong",
};

export function formatSignatureLabel(sig: string): string {
  return SIGNATURE_TEXT[sig] ?? formatSignature(sig);
}
