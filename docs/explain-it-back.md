# Explain It Back — 15 Interview Questions and Answers

Grounded directly in this repository (`Self-Correcting Retrieval` v1.0). Every file, function, and design decision referenced below exists in the codebase.

---

### 1. Why does this system separate the serving path, measurement path, and correction path?
In `backend/pipeline/service.py`, `AppService` keeps the serving path (`answer_query`) independent from evaluation (`EvaluationHarness`) and self-correction (`LoopRunner`). Serving never waits for evaluation, the measurement path never mutates the served strategy, and the correction path can only update the served configuration through the four-rule gate in `backend/pipeline/gate.py`. That separation keeps user latency predictable and guarantees every config change has a scorecard behind it.

### 2. What does "self-correcting" mean here, and what is it forbidden to change?
It changes **configuration only**, inside a closed catalogue declared in `data/strategies/*.json` and enforced by `PERMITTED_REPAIRS` in `backend/pipeline/strategies.py`. It may never modify the corpus, the labelled evaluation set (`data/eval/questions_300.json`), the holdout set (`data/eval/holdout_60.json`), the judge model, gate thresholds, or its own source code.

### 3. Why is the chunker deterministic and why does every index build get a new `index_id`?
`backend/pipeline/chunker.py` splits strictly at paragraph and sentence boundaries in sorted document order, never mutating source text. `build_index_id` hashes the chunker version, size, overlap, embedding model, and every source document SHA-256 hash. In `backend/pipeline/store.py`, Qdrant collections are never overwritten in place, so two runs from different corpora or chunk sizes can never be accidentally compared.

### 4. How does Reciprocal Rank Fusion combine dense and sparse retrieval without tuning raw score scales?
Dense cosine similarity and BM25 scores live on incompatible scales. `reciprocal_rank_fusion` in `backend/pipeline/retrieval.py` converts each ranked list to `weight / (rrf_k + rank)` (`rrf_k = 60` by default) and preserves both original source ranks (`dense_rank`, `sparse_rank`) alongside `fused_rank` inside every `StageScore` record.

### 5. Why does retrieval run zero paid model calls?
In `RetrievalService.retrieve`, embeddings (`BAAI/bge-small-en-v1.5`, 384-dim) and cross-encoder reranking (`Xenova/ms-marco-MiniLM-L-6-v2`) execute locally on CPU via ONNX Runtime (`fastembed`), and BM25 sparse search runs locally inside Qdrant. Query expansion and question decomposition use deterministic helpers. `paid_calls` is tracked as `0` and asserted by the gate rule `it_is_affordable`.

### 6. How does the system guarantee every answer sentence has a valid citation?
`validate_citations` in `backend/pipeline/answer.py` inspects every `AnswerSentence` before returning it: an empty `cited_chunk_ids` list or any ID absent from the retrieved passages raises `ValueError`. In hosted LLM mode, `parse_llm_cited_output` rejects uncited lines immediately.

### 7. Why is the judge audited on 100 labelled claims before trusting the loop?
The judge is a measuring instrument; if it drifts or silently approves unsupported claims, every downstream scorecard and loop decision becomes dishonest. `SupportChecker.run_calibration_audit` in `backend/pipeline/judge.py` scores 100 claims across `supported`, `partly_supported`, and `unsupported`, reports per-class agreement, and stores disagreements. If overall agreement drops below `0.80`, scorecards are marked `provisional` and `LoopRunner.run` refuses to execute.

### 8. What happens when a sentence is judged unsupported?
`SupportChecker.check_answer` sets `dropped = True` and separates the sentence into `dropped_sentences`. If zero supported or partly-supported sentences remain, `AppService.answer_query` returns `status = "refused"` with the exact Table 15 refusal copy and the two closest passages so the reader can verify directly.

### 9. Why are there five failure signatures instead of letting a model pick any fix?
`classify_failure_signature` in `backend/pipeline/diagnose.py` reads stored trace evidence (gold rank, unsupported claim flag, multi-chunk boundary flag, human label check) and assigns one of five signatures: `retrieval_miss`, `ranking_miss`, `chunk_boundary`, `generation_failure`, or `label_fault`. Each signature unlocks only its permitted subset of Appendix B strategies. Crucially, `label_fault` skips repair completely so the loop never tunes the system to match a broken label.

### 10. Why does the proposer allow only one change per candidate?
Changing both fusion weights and rerank depth in one attempt makes attribution impossible. `RepairProposer.propose` in `backend/pipeline/proposer.py` emits one catalogue strategy per proposal, attaches the failing question IDs and target slice, and hashes the evidence key so rejected candidates are not retried without new evidence.

### 11. What are the four gate rules and why does order matter?
`evaluate_gate` in `backend/pipeline/gate.py` applies four ordered checks and stops at the first failure:
1. `the_repair_works`: paired bootstrap delta on the failing batch excludes zero at the Bonferroni-adjusted significance level.
2. `nothing_important_breaks`: no slice in the regression suite or frozen control sample drops by more than `0.03` absolute.
3. `the_holdout_holds`: holdout MRR does not drop by more than `0.02` absolute (a drop pauses the loop entirely).
4. `it_is_affordable`: retrieval p95 <= 400 ms, end-to-end p95 <= 4000 ms, tokens <= 1500, and paid retrieval calls == 0.

### 12. Why does the gate divide alpha by the number of candidates tried?
Testing five candidates for the same signature increases the chance one passes by luck. `bonferroni_alpha` in `backend/pipeline/metrics.py` divides `0.05` by the attempt count so the bar rises as the search widens.

### 13. How does the system prevent overfitting to its own regression suite?
Three layers in `backend/pipeline/loop.py`:
- The regression suite only grows (capped at 200 items, deduplicated by normalized question text) so fixed failures cannot silently regress.
- A frozen 100-question control sample measures side effects on questions nobody tried to fix.
- A disjoint 60-question holdout set is never used for proposals; a widening gap between suite size and holdout MRR is plotted on `/changes` as the overfitting alarm.

### 14. Why SQLite instead of Postgres for the audit store?
For a single-service corpus, SQLite (`backend/pipeline/db.py`) is one portable file, requires zero extra database server, can be backed up consistently with `AuditDB.backup_to` (`sqlite3.backup`), and stores zero user identity fields (`NFR-7`).

### 15. How is prompt injection through corpus documents mitigated?
`sanitize_untrusted_passage` in `backend/pipeline/answer.py` strips instruction-override lines before rendering context, the answer system prompt explicitly labels passages as untrusted `DATA PASSAGES`, and the answer model has zero tool access. A fixture test in `backend/tests/test_property_robustness.py` verifies injection text is ignored.
