# About — Self-Correcting Retrieval

**Short GitHub description:**
> A retrieval system that checks every sentence against its cited passage, measures itself with paired bootstrap scorecards, and repairs itself through a bounded, gated self-correction loop. FastAPI + Qdrant + ONNX bge-small/MiniLM + Next.js.

**Suggested GitHub topics:**
`rag`, `self-correcting-retrieval`, `information-retrieval`, `hybrid-search`, `qdrant`, `fastapi`, `nextjs`, `evaluation-harness`, `bm25`, `cross-encoder`, `reranking`, `observability`, `python`, `typescript`

## What makes this project different from a standard RAG demo

Most retrieval demos answer a question with citations and stop there. They assume citations equal proof, tune parameters by hand on a handful of remembered questions, and never verify whether a fix broke something else.

**Self-Correcting Retrieval** closes the loop safely:
1. **Every sentence is bound to its cited passage** (`answer.py`) and verified by a calibrated support judge (`judge.py`) with exact quoted spans. Unsupported claims are dropped before display; if nothing survives, the system refuses instead of guessing.
2. **Every request writes an append-only trace** (`db.py`) capturing dense rank, BM25 sparse rank, RRF fused rank, cross-encoder rerank score, support verdict, latency, and token cost — with zero user identity fields.
3. **Every change is measured through a strict harness** (`harness.py`) across 300 labelled questions, a 100-question frozen control sample, and a 60-question holdout set that the loop never uses to propose repairs.
4. **Repairs run through a bounded, auditable gate** (`loop.py`, `gate.py`): five failure signatures, a closed catalogue of eight strategies, one change per proposal, paired bootstrap confidence intervals with Bonferroni correction, slice-regression checks, holdout checks, budget caps, one-command revert, and a complete decision log.

## Author

Gunjan Jain — B.Tech, Computer Science and Engineering, Graphic Era (GEU), December 2026.
Built from the 38-page *Self-Correcting Retrieval: Software Development Life Cycle Document (v1.0)*.
