"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { formatLatency, formatOrdinalRank } from "@/lib/format";
import { postFor } from "@/lib/posts";
import type { HealthInfo, QueryResponse } from "@/lib/types";
import { AnswerCard } from "./AnswerCard";
import { Nav } from "./Nav";
import { PostsPanel } from "./PostsPanel";
import { StateCard } from "./StateCard";

export function SearchView() {
  const [question, setQuestion] = useState("");
  const [examples, setExamples] = useState<string[]>([
    "What did the RAND Corporation report find about AI project failure rates?",
    "What is the difference between narrow AI and AGI?",
    "Why do fuzzers and static analysis tools miss logical bugs?",
  ]);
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
      const msg = err instanceof Error ? err.message : "Something broke on my side.";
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

  const docCount = health?.document_count || 6;
  const chunkCountLabel = health?.chunk_count
    ? health.chunk_count.toLocaleString("en-US")
    : "269";

  return (
    <div>
      <Nav title="Ask the notes" />

      <section className="mb-6 max-w-[680px]">
        <h1 className="font-serif-display text-[32px] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[44px]">
          Ask my notes
        </h1>
        <p className="mt-3 text-base leading-relaxed text-muted">
          {docCount === 6 ? "Six" : docCount} posts I have written, cut into {chunkCountLabel}{" "}
          passages. Ask a question and I will answer only from them, and show you the lines I used.
        </p>
      </section>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runQuery(question);
        }}
        className="mb-4"
      >
        <label htmlFor="question-input" className="sr-only">
          Ask a question about the essays
        </label>
        <div className="search-bar-shell flex flex-col gap-2 p-1.5 sm:h-14 sm:flex-row sm:items-center sm:gap-0 sm:p-1.5">
          <input
            id="question-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="What do you want to know?"
            className="h-11 flex-1 bg-transparent px-3.5 text-base text-ink placeholder:text-faint focus:outline-none sm:h-full"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="h-11 shrink-0 rounded-lg bg-accent px-[22px] text-sm font-semibold text-surface hover:brightness-110 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-faint sm:h-[42px]"
          >
            Ask
          </button>
        </div>
      </form>

      <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <span className="text-xs text-faint">Try one</span>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {examples.slice(0, 3).map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => void runQuery(ex)}
              className="rounded-full border border-line bg-surface px-3.5 py-2 text-left text-[13px] text-muted hover:border-line-strong hover:text-ink"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <StateCard
          heading={`Looking through ${chunkCountLabel} passages.`}
          body="This usually takes a second or two. Every line of the answer gets checked against the passage it came from."
          actionLabel="Cancel"
          actionVariant="ghost"
          onAction={() => {
            abortRef.current?.abort();
            setLoading(false);
          }}
        >
          <div className="max-w-lg space-y-3" aria-hidden="true">
            <div className="h-3.5 w-11/12 animate-pulse rounded bg-surface-2" />
            <div className="h-3.5 w-full animate-pulse rounded bg-surface-2" />
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-surface-2" />
          </div>
        </StateCard>
      ) : null}

      {!loading && errorMsg ? (
        <div className="space-y-6">
          <StateCard
            tone="error"
            label="Error"
            heading="That did not go through."
            body={`Something broke on my side, so there is no answer for this one. Try again in a moment.${
              errorTraceId ? ` If you want to report it, the reference is ${errorTraceId}.` : ""
            }`}
            actionLabel="Try again"
            onAction={() => void runQuery(question)}
            traceId={errorTraceId}
          >
            <details className="text-xs text-faint">
              <summary className="cursor-pointer hover:text-muted">What went wrong</summary>
              <p className="mt-2 font-mono text-muted">{errorMsg}</p>
            </details>
          </StateCard>

          {lastGood ? (
            <div className="space-y-2 opacity-80">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
                Your earlier answer, kept for now
              </p>
              <AnswerCard
                result={lastGood}
                highlightedPassage={highlightedPassage}
                onHighlightPassage={setHighlightedPassage}
                onRecordFailure={() => void handleRecordFailure()}
                failureRecorded={failureRecorded}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {!loading && !errorMsg && !result ? (
        <div>
          <section className="py-4">
            <h2 className="font-serif-display text-2xl text-ink">Nothing asked yet.</h2>
            <p className="mt-2 max-w-[60ch] text-[15px] text-muted">
              Ask anything about the posts. If the posts do not answer it, you will be told that
              instead of being given a guess.
            </p>
          </section>
          <PostsPanel defaultOpen={true} />
        </div>
      ) : null}

      {!loading && !errorMsg && result && result.status === "no_result" ? (
        <div className="space-y-6">
          <StateCard
            heading="Nothing in the posts covers this."
            body="I could not find a passage about this in the six posts. Try different words, or look at the closest passages I did find."
            actionLabel="Show the closest passages"
            actionVariant="ghost"
            onAction={() => setShowClosest(true)}
            traceId={result.trace_id}
          />
          {showClosest && result.passages.length > 0 ? (
            <div className="space-y-2.5">
              {result.passages.map((p) => {
                const post = postFor(p.source, p.title);
                return (
                  <article
                    key={p.chunk_id}
                    className="rounded-[10px] border border-line bg-surface p-3.5 text-xs"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 text-faint">
                      <span>Passage {p.passage_number}</span>
                      <span className="text-[11px] tabular-nums">
                        {formatOrdinalRank(p.final_rank)}
                      </span>
                    </div>
                    <p className="mb-1 text-sm font-medium text-ink">{p.heading}</p>
                    <p className="line-clamp-4 text-[13px] text-muted">{p.text}</p>
                    <p className="mt-2 text-[11px] text-faint">
                      {post ? (
                        <a
                          href={post.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-accent hover:underline hover:underline-offset-2"
                        >
                          {post.title}
                        </a>
                      ) : (
                        <span>{p.title}</span>
                      )}{" "}
                      &middot; p.{p.page}
                    </p>
                  </article>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {!loading && !errorMsg && result && result.status !== "no_result" ? (
        <div>
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            <div className="md:col-span-2">
              {result.status === "refused" ? (
                <div className="space-y-5">
                  <StateCard
                    heading="I found passages, but none of them fully answer this."
                    body="These two passages are the closest I have. Here is what they actually say."
                    actionLabel={
                      failureRecorded
                        ? "Saved. It goes into the test set."
                        : "Save this as a bad answer"
                    }
                    actionVariant="ghost"
                    onAction={() => void handleRecordFailure()}
                    traceId={result.trace_id}
                  />
                  {result.dropped_sentences.length > 0 ? (
                    <div className="ui-card p-5 text-xs text-muted">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
                        Lines I removed, and why:
                      </p>
                      <ul className="space-y-2">
                        {result.dropped_sentences.map((d, i) => (
                          <li key={i} className="border-l-2 border-line-strong pl-3">
                            <p className="text-ink">{d.sentence}</p>
                            <p className="mt-0.5 text-faint">{d.reason}</p>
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
            </div>

            <aside aria-label="Where this came from" className="md:sticky md:top-[88px] md:self-start">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
                Where this came from
              </p>

              {result.passages.length === 0 ? (
                <p className="text-sm text-faint">No passages came back for this question.</p>
              ) : (
                <div className="space-y-2.5">
                  {(showClosest ? result.passages : result.passages.slice(0, 5)).map((p) => {
                    const isHighlighted = highlightedPassage === p.passage_number;
                    const post = postFor(p.source, p.title);
                    return (
                      <article
                        key={p.chunk_id}
                        className={`rounded-[10px] border p-3.5 text-xs ${
                          isHighlighted
                            ? "border-line border-l-2 border-l-accent bg-surface-2"
                            : "border-line bg-surface"
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-2 text-faint">
                          <span className="text-xs">Passage {p.passage_number}</span>
                          <span className="text-[11px] tabular-nums">
                            {formatOrdinalRank(p.final_rank)}
                          </span>
                        </div>
                        <p className="mb-1 text-sm font-medium text-ink">{p.heading}</p>
                        <p className="line-clamp-4 text-[13px] leading-relaxed text-muted">
                          {p.text}
                        </p>
                        <p className="mt-2.5 text-[11px] text-faint">
                          {post ? (
                            <a
                              href={post.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-muted hover:text-accent hover:underline hover:underline-offset-2"
                            >
                              {post.title}
                            </a>
                          ) : (
                            <span className="text-muted">{p.title}</span>
                          )}{" "}
                          &middot; p.{p.page}
                        </p>
                      </article>
                    );
                  })}
                </div>
              )}

              <details className="mt-5 rounded-[10px] border border-line bg-surface px-3.5 py-2.5">
                <summary className="flex cursor-pointer items-center justify-between gap-2 text-xs text-faint hover:text-muted">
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
                <dl className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-faint">How it searched</dt>
                    <dd className="text-right font-mono text-muted">
                      {result.strategy_name} v{result.strategy_version}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-faint">Index id</dt>
                    <dd className="text-right font-mono text-muted">{result.index_id}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-faint">Trust score</dt>
                    <dd className="text-right tabular-nums text-muted">
                      {Math.round(result.trust_score * 100)}%
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-faint">Search speed</dt>
                    <dd className="text-right tabular-nums text-muted">
                      {formatLatency(result.retrieval_latency_ms)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-faint">Total speed</dt>
                    <dd className="text-right tabular-nums text-muted">
                      {formatLatency(result.total_latency_ms)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-faint">Token cost</dt>
                    <dd className="text-right tabular-nums text-muted">{result.token_cost}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-faint">Cost (USD)</dt>
                    <dd className="text-right tabular-nums text-muted">
                      ${result.cost_usd.toFixed(4)}
                    </dd>
                  </div>
                  {result.expanded_queries.length > 0 ? (
                    <div className="flex justify-between gap-3">
                      <dt className="text-faint">Expanded queries</dt>
                      <dd className="text-right text-muted">
                        {result.expanded_queries.join(", ")}
                      </dd>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-3">
                    <dt className="text-faint">Reference</dt>
                    <dd className="text-right font-mono text-muted">{result.trace_id}</dd>
                  </div>
                </dl>
              </details>
            </aside>
          </div>

          <PostsPanel defaultOpen={false} />
        </div>
      ) : null}
    </div>
  );
}
