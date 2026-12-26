# Architecture Notes

## Three Paths Through One System

```text
Browser UI (Next.js 15, TypeScript, Tailwind 4)
  ├── /                  Search (5 exact states, citation binding, "Record this as a failure")
  ├── /explain/[traceId] Why this answer (sentence verdicts, quoted spans, score chain, runner-up)
  ├── /scorecard         Scorecard (4 headline numbers + deltas, strategy rows, slice breakdown)
  ├── /changes           What changed (filterable decision log + suite size vs holdout MRR chart)
  └── /trace/[traceId]   Trace detail (full stage scores, latency, cost, copy trace id)
            │
            ▼
FastAPI Service (backend/pipeline/api.py)
  ├── Serving path:  POST /query -> Retrieval -> Answer -> Support Judge -> SQLite Trace
  ├── Measure path:  POST /eval/run -> Harness (300 loop / 100 control / 60 holdout) -> Scorecard
  └── Learning path: POST /loop/run -> Detect -> Diagnose -> Propose -> Shadow Run -> 4-Rule Gate
            │
            ├── Qdrant (384-dim dense bge-small-en-v1.5 + BM25 sparse vectors, immutable index_id)
            ├── SQLite 3 (manifests, traces, stages, claims, strategies, decisions, suite_items, scorecards, judge_audits)
            └── Optional Hosted LLM (OpenAI / Gemini / Anthropic) behind one interface; zero-cost local-grounded default
```

## Immutable Versioning & Auditability
- **Index builds**: Never overwritten in place (`idx-<12-hex>` computed from chunker version, parameters, embedding model, and SHA-256 of every document).
- **Strategies**: Loaded strictly from `data/strategies/*.json` and validated by Pydantic (`FR-8`). Adding a strategy file requires zero pipeline code changes.
- **Traces**: Append-only records (`traces`, `stages`, `claims`) with zero user identity fields (`NFR-7`).
- **Scorecards**: Fixed Appendix A JSON schema written even if a run fails or is marked provisional by judge calibration (`FR-13`, Section 8.4).
- **Loop decisions**: Every accepted, rejected, skipped, or pending attempt is persisted with before/after metrics, gate rule results, and written reason (`FR-19`).
