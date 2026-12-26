"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { HealthInfo, QueryResponse } from "@/lib/types";
import { AnswerCard } from "./AnswerCard";
import { Nav } from "./Nav";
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

  const chunkCountLabel = health?.chunk_count
    ? health.chunk_count.toLocaleString("en-US")
    : "269";

  return (
    <div>
      <Nav title="Ask the notes" />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runQuery(question);
        }}
        className="mb-3 flex flex-col gap-2 sm:flex-row"
      >
        <label htmlFor="question-input" className="sr-only">
          Ask a question about the essays
        </label>
        <input
          id="question-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask something about the notes"
          className="flex-1 border border-[#111111] bg-white px-4 py-3 text-sm text-[#111111] placeholder:text-[#525250]"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="border border-[#111111] bg-[#111111] px-8 py-3 text-sm font-semibold text-white hover:bg-[#333330] disabled:opacity-50"
        >
          Ask
        </button>
      </form>

      <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#525250]">
        <span>Try:</span>
        {examples.slice(0, 3).map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => void runQuery(ex)}
            className="italic underline decoration-[#d4d4ce] underline-offset-2 hover:text-[#111111]"
          >
            {ex}
          </button>
        ))}
      </div>

      {loading ? (
        <StateCard
          label="Loading"
          heading="Searching"
          body={`Searching ${chunkCountLabel} passages. Step 2 of 4: reranking top candidates and checking claim support. Usually under 2 seconds.`}
          actionLabel="Cancel"
          onAction={() => {
            abortRef.current?.abort();
            setLoading(false);
          }}
        />
      ) : null}

      {!loading && errorMsg ? (
        <div className="space-y-4">
          <StateCard
            label="Failure"
            heading="Retrieval failed"
            body={`The search step failed, so this answer is unavailable.${
              errorTraceId ? ` Trace ${errorTraceId}.` : ""
            }${lastGood ? " The last good answer is shown below, marked as old." : ""}`}
            actionLabel="Retry"
            onAction={() => void runQuery(question)}
            traceId={errorTraceId}
          />
          {lastGood ? (
            <div className="opacity-75">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#525250]">
                Previous answer (old)
              </p>
              <AnswerCard
                result={lastGood}
                highlightedPassage={highlightedPassage}
                onHighlightPassage={setHighlightedPassage}
                onRecordFailure={handleRecordFailure}
                failureRecorded={failureRecorded}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {!loading && !errorMsg && !result ? (
        <StateCard
          label="Empty"
          heading="Nothing asked yet"
          body={`Ask something about the ${health?.document_count || 6} published essays (${chunkCountLabel} passages). For example: ${examples[0]}`}
          actionLabel="Ask the example"
          onAction={() => void runQuery(examples[0])}
        />
      ) : null}

      {!loading && !errorMsg && result && result.status === "no_result" ? (
        <StateCard
          label="No result"
          heading="Nothing matched"
          body={`No passage matches this. The corpus covers ${health?.document_count || 6} posts. Try different words, or open the closest passages below.`}
          actionLabel="Show closest"
          onAction={() => setShowClosest(true)}
          traceId={result.trace_id}
        />
      ) : null}

      {!loading && !errorMsg && result && result.status !== "no_result" ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="md:col-span-2">
            {result.status === "refused" ? (
              <div className="space-y-4">
                <StateCard
                  label="Refused"
                  heading="No complete supported answer"
                  body="I found passages about this, but none of them supports a complete answer. Here are the two that come closest and what they do say."
                  actionLabel={failureRecorded ? "Recorded in suite" : "Record as failure"}
                  onAction={() => void handleRecordFailure()}
                  traceId={result.trace_id}
                />
                {result.dropped_sentences.length > 0 ? (
                  <div className="border border-[#d4d4ce] bg-white p-4 text-xs text-[#525250]">
                    <p className="mb-1 font-semibold text-[#111111]">
                      Dropped unsupported claims:
                    </p>
                    <ul className="list-disc space-y-1 pl-4">
                      {result.dropped_sentences.map((d, i) => (
                        <li key={i}>
                          {d.sentence} &mdash; <em>{d.reason}</em>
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

          <aside aria-label="Evidence" className="space-y-3">
            <h2 className="border-b border-[#d4d4ce] pb-2 text-base font-semibold text-[#111111]">
              Evidence
            </h2>
            {(showClosest ? result.passages : result.passages.slice(0, 5)).map((p) => {
              const isHighlighted = highlightedPassage === p.passage_number;
              return (
                <article
                  key={p.chunk_id}
                  className={`border p-3 text-xs ${
                    isHighlighted
                      ? "border-[#111111] bg-[#f7f7f5]"
                      : "border-[#d4d4ce] bg-white"
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#111111]">
                      Passage {p.passage_number}
                    </span>
                    <span className="text-[#525250]">rank {p.final_rank}</span>
                  </div>
                  <p className="mb-1 font-medium text-[#111111]">{p.heading}</p>
                  <p className="line-clamp-4 text-[#525250]">{p.text}</p>
                  <p className="mt-2 text-[11px] text-[#525250]">
                    {p.title} &middot; p.{p.page}
                  </p>
                </article>
              );
            })}
          </aside>
        </div>
      ) : null}
    </div>
  );
}
