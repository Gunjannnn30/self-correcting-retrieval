import type {
  DecisionRecord,
  EvalRunSummary,
  HealthInfo,
  QueryResponse,
  TraceRecord,
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) message = String(err.detail);
      if (err?.trace_id) message += ` (Trace ${err.trace_id})`;
    } catch {
      // Keep fallback message.
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => fetchJson<HealthInfo>("/health"),
  examples: () => fetchJson<{ examples: string[] }>("/examples"),
  query: (question: string) =>
    fetchJson<QueryResponse>("/query", {
      method: "POST",
      body: JSON.stringify({ question }),
    }),
  getTrace: (traceId: string) => fetchJson<TraceRecord>(`/trace/${encodeURIComponent(traceId)}`),
  reportFailure: (traceId: string) =>
    fetchJson<{ recorded: boolean }>("/failures", {
      method: "POST",
      body: JSON.stringify({ trace_id: traceId }),
    }),
  evalRuns: () => fetchJson<{ runs: EvalRunSummary[] }>("/eval/runs"),
  decisions: (signature?: string, verdict?: string) => {
    const params = new URLSearchParams();
    if (signature) params.set("signature", signature);
    if (verdict) params.set("verdict", verdict);
    const qs = params.toString();
    return fetchJson<{ decisions: DecisionRecord[]; suite_size: number }>(
      `/loop/decisions${qs ? `?${qs}` : ""}`
    );
  },
};
