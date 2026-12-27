"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { formatLatency, formatRank } from "@/lib/format";
import { postFor } from "@/lib/posts";
import type { HealthInfo, QueryResponse } from "@/lib/types";
import { AnswerCard } from "./AnswerCard";
import { Nav } from "./Nav";
import { PostsPanel } from "./PostsPanel";
import { StateCard } from "./StateCard";

const DEFAULT_EXAMPLES = [
  "What did the RAND Corporation report find about AI project failure rates?",
  "What is the difference between narrow AI and AGI?",
  "Why do fuzzers and static analysis tools miss logical bugs?",
];

export function SearchView() {
  const [question, setQuestion] = useState("");
  const [examples, setExamples] = useState<string[]>(DEFAULT_EXAMPLES);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<QueryResponse | null>(null);
  const [lastGood, setLastGood] = useState<QueryResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorTraceId, setErrorTraceId] = useState<string | undefined>(undefined);
  const [highlightedPassage, setHighlightedPassage] = useState<number | null>(null);
  const [failureRecorded, setFailureRecorded] = useState(false);
  const [showClosest, setShowClosest] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(null));
    api
      .examples()
      .then((d) => {
        if (d.examples?.length) setExamples(d.examples);
      })
      .catch(() => undefined);
  }, []);

  async function runQuery(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setQuestion(trimmed);
    setLoading(true);
    setErrorMsg(null);
    setErrorTraceId(undefined);
    setFailureRecorded(false);
    setHighlightedPassage(null);
    setShowClosest(false);
    abortRef.current = new AbortController();

    try {
      const resp = await api.query(trimmed);
      setResult(resp);
      if (resp.status === "accepted" || resp.status === "partial") {
        setLastGood(resp);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "The search step failed.";
      const match = /Trace\s+(tr-[a-z0-9]+)/i.exec(msg);
      setErrorTraceId(match?.[1]);
      setErrorMsg(msg);
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  }

  async function handleRecordFailure() {
    if (!result) return;
    try {
      await api.reportFailure(result.trace_id);
      setFailureRecorded(true);
    } catch {
      setFailureRecorded(false);
    }
  }

  const chunkCountLabel = health?.chunk_count ? health.chunk_count.toLocaleString("en-US") : "269";
  const documentCountLabel = health?.document_count ? String(health.document_count) : "6";
  const passages = result?.passages ?? [];
  const visiblePassages = showClosest ? passages : passages.slice(0, 5);

  return (
    <div>
      <Nav title="Ask my notes" />

      <div className="mb-8 max-w-[680px]">
        <h1 className="font-serif text-[32px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px]">Ask my notes</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          {documentCountLabel} posts I have written, cut into {chunkCountLabel} passages. Ask a question and I will
          answer only from them, and show you the lines I used.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runQuery(question);
        }}
        className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:rounded-ctl sm:border sm:border-line sm:bg-panel sm:p-1.5 sm:transition-colors sm:focus-within:border-accent"
      >
        <label htmlFor="question-input" className="sr-only">
          Ask a question about the posts
        </label>
        <input
          id="question-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="What do you want to know?"
          className="w-full rounded-ctl border border-line bg-panel px-4 py-3 text-[15px] text-ink placeholder:text-faint focus:border-accent focus:outline-none sm:flex-1 sm:border-0 sm:bg-transparent sm:px-3 sm:py-2.5 sm:focus:border-0"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="w-full rounded-ctl bg-accent px-6 py-3 text-[14px] font-semibold text-night transition-colors hover:bg-[#e7b073] disabled:cursor-not-allowed disabled:bg-panel2 disabled:text-faint sm:w-auto sm:py-2.5"
        >
          Ask
        </button>
      </form>

      <div className="mb-10 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[12px] text-faint">Try one</span>
        {examples.slice(0, 3).map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => void runQuery(ex)}
            className="rounded-full border border-line bg-panel px-3.5 py-1.5 text-left text-[13px] text-muted transition-colors hover:border-line2 hover:text-ink"
          >
            {ex}
          </button>
        ))}
      </div>

      {loading ? (
        <StateCard
          heading="Looking through the posts."
          body="This usually takes a second or two. Every line of the answer gets checked against the passage it came from."
          actionLabel="Cancel"
          onAction={() => {
            abortRef.current?.abort();
            setLoading(false);
          }}
        >
          <div className="mt-5 space-y-3" aria-hidden="true">
            <div className="skeleton h-3.5 w-[92%]" />
            <div className="skeleton h-3.5 w-[78%]" />
            <div className="skeleton h-3.5 w-[64%]" />
          </div>
        </StateCard>
      ) : null}

      {!loading && errorMsg ? (
        <div className="space-y-4">
          <StateCard
            label="Something broke"
            tone="error"
            heading="That did not go through."
            body={`Something broke on my side, so there is no answer for this one. Try again in a moment.${
              lastGood ? " Your earlier answer is still below." : ""
            }`}
            actionLabel="Try again"
            onAction={() => void runQuery(question)}
          />
          {errorTraceId ? (
            <p className="text-[12px] text-faint">
              If you want to report it, the reference is <span className="num text-muted">{errorTraceId}</span>.
            </p>
          ) : null}
          <details className="rounded-ctl border border-line bg-panel px-4 py-3 text-[12px] text-faint">
            <summary className="cursor-pointer select-none transition-colors hover:text-muted">What went wrong</summary>
            <p className="mt-2 break-words text-muted">{errorMsg}</p>
          </details>
          {lastGood ? (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Your earlier answer, kept for now</p>
              <div className="opacity-80">
                <AnswerCard
                  result={lastGood}
                  highlightedPassage={highlightedPassage}
                  onHighlightPassage={setHighlightedPassage}
                  onRecordFailure={handleRecordFailure}
                  failureRecorded={failureRecorded}
                />
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {!loading && !errorMsg && !result ? (
        <div className="grid gap-6 md:grid-cols-5">
          <div className="md:col-span-3">
            <h2 className="font-serif text-[24px] leading-snug text-ink">Nothing asked yet.</h2>
            <p className="mt-2 max-w-[52ch] text-sm leading-relaxed text-muted">
              Ask anything about the posts. If the posts do not answer it, you will be told that instead of being given
              a guess.
            </p>
            <div className="mt-6 space-y-3 text-sm text-muted">
              <p className="flex gap-3">
                <span className="num text-faint">01</span>
                <span>It finds the passages that look closest to your question.</span>
              </p>
              <p className="flex gap-3">
                <span className="num text-faint">02</span>
                <span>It writes an answer, and ties every line to the passage it came from.</span>
              </p>
              <p className="flex gap-3">
                <span className="num text-faint">03</span>
                <span>If a line is not backed by its passage, it gets removed before you see it.</span>
              </p>
            </div>
          </div>
          <div className="md:col-span-2">
            <PostsPanel />
          </div>
        </div>
      ) : null}

      {!loading && !errorMsg && result && result.status === "no_result" ? (
        <div className="space-y-4">
          <StateCard
            heading="Nothing in the posts covers this."
            body={`I could not find a passage about this in the ${documentCountLabel} posts. Try different words, or look at the closest passages I did find.`}
            actionLabel="Show the closest passages"
            onAction={() => setShowClosest(true)}
            traceId={result.trace_id}
          />
          {showClosest ? <EvidenceRail passages={passages} highlightedPassage={highlightedPassage} onHighlight={setHighlightedPassage} /> : null}
        </div>
      ) : null}

      {!loading && !errorMsg && result && result.status !== "no_result" ? (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          <div className="space-y-4 md:col-span-2">
            {result.status === "refused" ? (
              <div className="space-y-4">
                <StateCard
                  heading="I found passages, but none of them fully answer this."
                  body="These are the closest I have. Here is what they actually say."
                  actionLabel={failureRecorded ? "Saved. It goes into the test set." : "Save this as a bad answer"}
                  onAction={() => void handleRecordFailure()}
                  traceId={result.trace_id}
                />
                {result.dropped_sentences.length > 0 ? (
                  <div className="rounded-card border border-line bg-panel p-4">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Lines I removed, and why</p>
                    <ul className="space-y-2 text-[13px]">
                      {result.dropped_sentences.map((d, i) => (
                        <li key={i} className="text-muted">
                          <span className="text-ink">{d.sentence}</span>
                          <span className="text-faint"> {d.reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <AnswerCard
                result={result}
                highlightedPassage={highlightedPassage}
                onHighlightPassage={setHighlightedPassage}
                onRecordFailure={() => void handleRecordFailure()}
                failureRecorded={failureRecorded}
              />
            )}
            <TechnicalDetails result={result} />
          </div>

          <aside className="md:col-span-1">
            <div className="md:sticky md:top-[84px]">
              <EvidenceRail passages={visiblePassages} highlightedPassage={highlightedPassage} onHighlight={setHighlightedPassage} />
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}

function EvidenceRail({
  passages,
  highlightedPassage,
  onHighlight,
}: {
  passages: QueryResponse["passages"];
  highlightedPassage: number | null;
  onHighlight: (n: number | null) => void;
}) {
  return (
    <section aria-label="Where this came from" className="space-y-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Where this came from</h2>
      {passages.length === 0 ? (
        <p className="text-[13px] text-faint">No passages came back for this question.</p>
      ) : null}
      {passages.map((p) => {
        const on = highlightedPassage === p.passage_number;
        const post = postFor(p.source, p.title);
        return (
          <article
            key={p.chunk_id}
            onClick={() => onHighlight(on ? null : p.passage_number)}
            className={`cursor-pointer rounded-[10px] border p-3.5 transition-colors ${
              on
                ? "border-line2 border-l-2 border-l-accent bg-panel2"
                : "border-line bg-panel hover:border-line2"
            }`}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="num text-[12px] text-faint">Passage {p.passage_number}</span>
              <span className="num text-[11px] text-faint">{formatRank(p.final_rank)}</span>
            </div>
            <p className="text-[14px] font-medium leading-snug text-ink">{p.heading}</p>
            <p className="mt-1.5 line-clamp-4 text-[13px] leading-relaxed text-muted">{p.text}</p>
            <p className="mt-2.5 text-[11px] text-faint">
              {post ? (
                <a
                  href={post.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-muted underline decoration-line2 underline-offset-4 transition-colors hover:text-accent hover:decoration-accent"
                >
                  {p.title}
                </a>
              ) : (
                <span className="text-muted">{p.title}</span>
              )}
              <span className="px-1.5">·</span>p.{p.page}
            </p>
          </article>
        );
      })}
    </section>
  );
}

function TechnicalDetails({ result }: { result: QueryResponse }) {
  return (
    <details className="group rounded-card border border-line bg-panel/60 px-4 py-3">
      <summary className="flex cursor-pointer list-none items-center justify-between text-[12px] text-faint transition-colors hover:text-muted">
        <span>Technical details</span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className="transition-transform group-open:rotate-180"
        >
          <path d="M2.5 4.5L6 8L9.5 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-[12px] sm:grid-cols-2">
        <Row label="How it searched" value={`${result.strategy_name} v${result.strategy_version}`} />
        <Row label="Index" value={result.index_id} mono />
        <Row label="Backed by passages" value={`${Math.round(result.trust_score * 100)} percent`} />
        <Row label="Trace" value={result.trace_id} mono />
        <Row label="Search time" value={formatLatency(result.retrieval_latency_ms)} />
        <Row label="Whole answer" value={formatLatency(result.total_latency_ms)} />
        <Row label="Tokens" value={String(result.token_cost)} />
        <Row label="Cost" value={`$${result.cost_usd.toFixed(4)}`} />
        {result.expanded_queries.length > 0 ? (
          <div className="sm:col-span-2">
            <dt className="text-faint">Extra searches</dt>
            <dd className="mt-0.5 text-muted">{result.expanded_queries.join(", ")}</dd>
          </div>
        ) : null}
      </dl>
    </details>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line/60 pb-1.5">
      <dt className="text-faint">{label}</dt>
      <dd className={`num text-right text-muted ${mono ? "font-mono text-[11px]" : ""}`}>{value}</dd>
    </div>
  );
}
