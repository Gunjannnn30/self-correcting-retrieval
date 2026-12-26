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
