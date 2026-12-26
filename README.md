# Self-Correcting Retrieval

> *A retrieval system that notices when it is wrong, checks every sentence against its cited passage, measures itself with paired bootstrap scorecards, and repairs itself through a bounded, gated self-correction loop.*

Built from the 38-page **Self-Correcting Retrieval: Software Development Life Cycle Document (v1.0, December 2026)** by **Gunjan Jain** (B.Tech, Computer Science and Engineering, Graphic Era — GEU).

<!-- LIVE_LINKS_START -->
- **Live Web App:** https://web-production-689a1fd7.up.railway.app
- **Live API & Docs:** https://api-production-6f89ed9e.up.railway.app/docs
- **API Health:** https://api-production-6f89ed9e.up.railway.app/health
- **Repository:** https://github.com/Gunjannnn30/self-correcting-retrieval
<!-- LIVE_LINKS_END -->

---

## First 10 Minutes: Reviewer Walkthrough (5 Steps)

1. **Start the stack with one command**
   ```bash
   docker compose up --build
   ```
   Or locally without Docker:
   ```bash
   # Terminal 1 (API)
   cd backend && uv venv --python 3.13 .venv && uv pip install --python .venv/bin/python -e ".[dev]"
   PYTHONPATH=. .venv/bin/uvicorn pipeline.api:app --port 8000

   # Terminal 2 (UI)
   cd frontend && npm install && npm run dev
   ```
2. **Ask the example question** on `/` (*"What did the RAND Corporation report find about AI project failure rates?"*) and inspect the answer sentences with clickable passage numbers and the verdict badge (`Accepted: N of N sentences supported`).
3. **Open `Why this answer`** (`/explain/[traceId]`) to inspect each sentence's cited passage, support verdict, exact quoted span, and the stage-by-stage score chain (`dense rank`, `sparse rank`, `fused rank`, `rerank score`, `support verdict`) alongside the runner-up passage.
4. **Open `Scorecard`** (`/scorecard`) to inspect the four headline numbers (`MRR at 10`, `Recall at 1`, `Support rate`, `Retrieval p95`) with deltas against the `dense_only` baseline, one row per strategy, and the expandable **Slices** panel (*"Read the slices before the headline"*).
5. **Open `What changed`** (`/changes`) to see both **accepted** repairs and **rejected** candidates (with the exact gate rule that rejected them), plus the **suite size vs. holdout MRR** overfitting alarm chart.

---

## Measured Results (Real Corpus & Real Models)

- **Index ID:** `idx-4edc8d44cc55`
- **Corpus:** 6 published essays by Gunjan Jain (`data/corpus/`), **269 deterministic chunks**
- **Dense model:** `BAAI/bge-small-en-v1.5` (384-dim, ONNX CPU via `fastembed`)
- **Sparse model:** BM25 stored as Qdrant sparse vectors
- **Reranker:** `Xenova/ms-marco-MiniLM-L-6-v2` cross-encoder (ONNX CPU via `fastembed`)
- **Evaluation sets:** 300 loop questions (`data/eval/questions_300.json`), 100 frozen control sample (`data/eval/control_100.json`), 60 disjoint holdout questions (`data/eval/holdout_60.json`), 100 human-labelled judge audit claims (`data/eval/judge_audit_100.json`)

### Strategy Comparison (300 Loop Questions)

| Strategy | Recall@1 | Recall@5 | Recall@10 | MRR@10 | Support rate | Ret p95 | Failures |
|---|---:|---:|---:|---:|---:|---:|---:|
| **`sparse_only` (served)** | **0.877** | **0.990** | **0.990** | **0.929** | **1.000** | **8.6 ms** | **5** |
| `hybrid_rerank` | 0.890 | 0.977 | 0.980 | 0.932 | 1.000 | 1,047.1 ms | 7 |
| `hybrid_rrf` | 0.700 | 0.933 | 0.973 | 0.802 | 1.000 | 45.5 ms | 33 |
| `dense_only` (baseline) | 0.577 | 0.840 | 0.890 | 0.686 | 1.000 | 56.9 ms | 68 |

> **Key engineering finding:** `hybrid_rerank` achieved the highest raw accuracy (`MRR 0.932`, `R@1 0.890`), but its CPU cross-encoder p95 latency was **`1,047.1 ms`** — exceeding the `400 ms` budget. The gate's `it_is_affordable` rule automatically rejected it twice, while accepting `hybrid_rrf` and then `sparse_only` (`MRR 0.929`, `R@10 0.990`, `ret p95 8.6 ms`). On the **disjoint 60-question holdout set**, `sparse_only` scored **`R@1 = 0.900`, `R@10 = 1.000`, `MRR = 0.947`, `support = 1.000`**.

### Success Measures: Targets vs. Measured (`Table 3`)

| Measure | SDLC Target | Measured (`idx-4edc8d44cc55`) | Status |
|---|---|---|---|
| Recall at 10 | >= 0.95 | **0.990** (holdout **1.000**) | Pass |
| Recall at 1 | >= 0.75 | **0.877** (holdout **0.900**) | Pass |
| MRR at 10 | >= 0.80 | **0.929** (holdout **0.947**) | Pass |
| Support rate | >= 0.90 | **1.000** | Pass |
| Judge agreement (100 claims) | >= 0.85 | **0.930** (`sup 1.00`, `part 0.88`, `unsup 0.91`) | Pass |
| Loop gain (baseline -> served) | >= +0.10 | **+0.243 MRR** (`0.686 -> 0.929`, CI `[+0.201, +0.286]`) | Pass |
| Regression suite size | >= 60 | **68 items** (deduplicated, capped at 200) | Pass |
| Retrieval p95 latency | <= 400 ms | **8.6 ms** (`hybrid_rerank` rejected at 1,047.1 ms) | Pass |
| Cost (retrieval paid calls) | 0 calls | **0 paid retrieval calls**, local-grounded default \$0 | Pass |
| Backend coverage (`pipeline`) | >= 80% | **82.55%** (30/30 pytest, 0 ruff, 0 mypy strict) | Pass |

### Bounded Self-Correction Loop Decisions (`results/decisions.json`)

Starting from `dense_only`, the loop ran Detect -> Diagnose -> Propose -> Shadow Run (failing batch + suite + frozen control + holdout) -> 4-Rule Gate:

| Signature | Change | Batch MRR | Holdout MRR | Outcome | Reason / Gate Rule |
|---|---|---|---|---|---|
| `retrieval_miss` | `dense_only -> hybrid_rrf` | `0.00 -> 0.13` | `0.8157` | **accepted** | Passed all 4 rules |
| `ranking_miss` | `hybrid_rrf -> hybrid_rerank` | `0.62 -> 0.88` | `0.9750` | **rejected** | `it_is_affordable` (> 400 ms CPU p95) |
| `ranking_miss` | `hybrid_rrf -> hybrid_rerank` | `0.49 -> 0.87` | `0.9750` | **rejected** | `it_is_affordable` (> 400 ms CPU p95) |
| `retrieval_miss` | `hybrid_rrf -> sparse_only` | `0.26 -> 1.00` | `0.9472` | **accepted** | Passed all 4 rules |

Loop halted cleanly at **`weekly_acceptance_cap_reached (2)`** (`FR-21`).

---

## Architecture

Three strictly separated paths share the same immutable stores (see [`docs/architecture.md`](docs/architecture.md)):

1. **Serving path:** `POST /query` -> Retrieve -> Answer with strict citations -> Support check (drop unsupported / abstain) -> Append-only SQLite trace.
2. **Measurement path:** `POST /eval/run` / `scripts/run_full_eval.py` -> Replay 300 loop / 100 control / 60 holdout questions -> Appendix A scorecard JSON.
3. **Correction path:** `POST /loop/run` -> Detect Table 10 signals -> Classify 5 Table 11 signatures -> Single-change catalogue proposal -> Shadow run -> Ordered 4-rule gate (paired bootstrap + Bonferroni, slice drop <= 0.03, holdout drop <= 0.02, latency/cost caps).

---

## API Surface (`Table 8`)

| Method & Path | Purpose | Mutates State |
|---|---|---|
| `POST /query` | Answer one question with citations, per-stage scores, and verdict | Writes trace only |
| `GET /trace/{id}` | Return full stored trace record | No |
| `GET /strategies` | List strategy configs and mark the served one | No |
| `POST /eval/run` | Run named strategies over a split and persist scorecard | Writes scorecard |
| `GET /eval/runs` | List scorecards with headline numbers and slices | No |
| `GET /eval/compare` | Paired comparison with bootstrap confidence intervals | No |
| `POST /loop/run` | Run one bounded correction pass with caps | Writes decisions / strategy |
| `GET /loop/decisions` | List decisions filtered by signature or outcome | No |
| `POST /loop/decisions/{id}/approve` | Human approval for prompt/threshold changes | Serves approved change |
| `POST /strategies/{name}/revert` | Restore previous strategy version in one command | Serves previous version |
| `POST /failures` | Reader-reported failure button from Search screen | Promotes to suite |
| `GET /health` | Versions of index, served strategy, models, and judge status | No |
| `GET /metrics` | Request counts, errors, traces, decisions, suite size | No |

---

## File-by-File Walkthrough (`Table 21`)

| Module | What it does | Why this approach | Cost | Where it fails |
|---|---|---|---|---|
| `pipeline/corpus.py` | Loads `.md`, `.txt`, and text-layered `.pdf` with safe path checks | Preserves exact wording; refuses path traversal and scanned PDFs | Local I/O only | Scanned image PDFs without text layer |
| `pipeline/chunker.py` | Deterministic paragraph/sentence chunker + SHA-256 `index_id` | Byte-identical rebuilds; prevents cross-corpus metric drift | O(n) CPU | Extremely long run-on tables without punctuation |
| `pipeline/sparse.py` | BM25 IDF/TF encoder producing Qdrant sparse vectors | Deterministic, zero-cost exact-term recall | Sub-10 ms | Blind to synonyms without fusion/expansion |
| `pipeline/embed.py` | `BAAI/bge-small-en-v1.5` (384-dim) via ONNX `fastembed` | Compact CPU runtime; no GPU required | ~40 ms/query CPU | Domain jargon absent from pretraining |
| `pipeline/rerank.py` | `Xenova/ms-marco-MiniLM-L-6-v2` cross-encoder via ONNX | High precision on top candidates | ~1 s/query on CPU | Exceeds 400 ms p95 budget without GPU |
| `pipeline/store.py` | Immutable Qdrant 1.x collections holding dense + sparse vectors | Server or embedded local path; never overwrites builds | RAM/disk proportional to chunks | Single-node embedded lock on multi-worker |
| `pipeline/strategies.py` | File-driven strategy registry + `PERMITTED_REPAIRS` catalogue | Zero-code strategy additions (`FR-8`), schema-validated | Microseconds | Cannot invent parameters outside schema |
| `pipeline/retrieval.py` | Executes dense, sparse, RRF, rerank, expansion, decomposition, filter | Single typed path; zero paid calls | CPU only | Expansion can drift narrow queries |
| `pipeline/llm.py` | Unified hosted LLM interface (`openai`/`gemini`/`anthropic`) + local default | Pre-flight token/dollar budget enforcement (`NFR-4`) | \$0 local / capped hosted | Hosted mode requires external API key |
| `pipeline/answer.py` | Citation-bound answer composer + prompt-injection sanitizer | Rejects uncited or unknown passage IDs (`FR-9`) | Minimal CPU | Extractive mode cannot synthesize across paragraphs |
| `pipeline/judge.py` | Claim splitter, support verdict with quoted span, 100-claim audit | Numeric contradiction guard + calibration pause `< 0.80` | Sub-5 ms | Subtle semantic entailment vs lexical overlap |
| `pipeline/db.py` | Single-file SQLite 3 audit store (`WAL`, zero identity fields) | Portable, inspectable, consistent `sqlite3.backup` | Single disk file | High concurrent write throughput |
| `pipeline/metrics.py` | R@1/5/10, MRR@10, support rate, percentiles, paired bootstrap, Bonferroni | Deterministic seeded resampling | Fast Python | Very small batches (< 10) yield wide CIs |
| `pipeline/harness.py` | Runs splits, writes Appendix A scorecards, compares runs | Always records failures & index ID | Seconds to minutes | CPU reranker evaluation takes several minutes |
| `pipeline/diagnose.py` | Reads Table 10 signals & classifies 5 Table 11 signatures | Evidence-driven, never model opinion alone | Microseconds | Multi-cause failures pick highest-priority rule |
| `pipeline/proposer.py` | Single-change catalogue proposer with evidence dedup | Guarantees attributable experiments | Microseconds | Limited to declared `data/strategies/` entries |
| `pipeline/gate.py` | Ordered 4-rule gate (bootstrap, slice, holdout, latency/cost) | Stops at first failure; records exact rule name | Microseconds | Strict Bonferroni bar can miss tiny gains |
| `pipeline/loop.py` | Shadow runs, caps, cooldowns, approval, revert, suite promotion | Prevents overfitting and runaway changes | Shadow run time | Requires human review on holdout drop |
| `pipeline/api.py` | FastAPI service with structured JSON logs & security headers | Separates read/write endpoints cleanly | Minimal overhead | Single-instance state counters |

---

## Documentation & Artefacts

- **Scorecards:** [`results/baseline_scorecard.json`](results/baseline_scorecard.json), [`results/final_scorecard.json`](results/final_scorecard.json), [`results/holdout_scorecard.json`](results/holdout_scorecard.json), [`results/scorecard_comparison.json`](results/scorecard_comparison.json)
- **Judge Audit:** [`results/judge_audit.json`](results/judge_audit.json) (0.930 agreement, 100 claims)
- **Decision Log:** [`results/decisions.json`](results/decisions.json)
- **15 Interview Q&As:** [`docs/explain-it-back.md`](docs/explain-it-back.md)
- **Architecture Notes:** [`docs/architecture.md`](docs/architecture.md)
- **About Summary:** [`ABOUT.md`](ABOUT.md)

## Known Limits

- Fixed corpus of 6 English essays (269 chunks); do not extrapolate scores to arbitrary web-scale corpora without rebuilding and re-measuring.
- Default answer/judge mode is deterministic local-grounded (`$0`, zero paid calls); plug in `LLM_PROVIDER` + `LLM_API_KEY` to enable hosted generative answers and LLM judging.
- CPU-only cross-encoder reranking exceeds the 400 ms p95 target, which is transparently reported and rejected by the gate.
