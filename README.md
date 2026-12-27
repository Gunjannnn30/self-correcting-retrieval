# Self-Correcting Retrieval

A search tool over my own writing that checks its own answer before showing it to you.

Ask it a question about any of my six posts. It finds the passages that look closest, writes a short answer, ties every line of that answer to the passage it came from, and deletes any line the passage does not actually support. If nothing survives, it says so instead of guessing.

Live app: **https://web-production-689a1fd7.up.railway.app**
API and docs: **https://api-production-6f89ed9e.up.railway.app/docs**
API health: **https://api-production-6f89ed9e.up.railway.app/health**

---

## What the demo is

I write on Substack about AI. Six posts, cut into 269 passages. This is a tool that answers questions about them, and then checks itself before it shows you anything.

You type a question in your own words and press Ask. It finds the passages that look closest, writes three or four short sentences, and ties every sentence to the passage it came from. A second model reads each sentence next to its passage and removes the ones the passage does not back. If every sentence fails, the answer becomes a refusal and it shows you the two closest passages instead.

Four screens:

- **Ask.** The search box, three example questions, and the list of six posts on the right, so you can see exactly what is being searched. Nothing asked yet says so, and explains the three steps in plain words.
- **The answer.** Each sentence carries a number and a supported or removed label. Beside it, "Where this came from": the passages in the order they arrived, with the post they came from, the passage number and a link to the post. Under the answer: which passage came first, how long the whole thing took, a link to the full trace, and a button to mark the answer as bad.
- **Scorecard.** The four numbers that matter, each with what it means and how it moved against the version it replaced: how high the right passage lands (MRR), how often it is first (recall at 1), how many sentences were backed by their passage (support rate), and the slowest five searches out of a hundred (p95). Below that, the four strategies side by side, and the question types broken out so a good average cannot hide a bad slice.
- **What changed.** Every change the system tried, with the numbers before and after and whether it was allowed to keep it. This is the part I am proudest of: two of the rejected rows are the more accurate reranker, blocked by the speed rule, with the reason written next to it.

![The ask screen: a search box, three example questions, and the six posts being searched](docs/screenshots/ask-home.webp)

![An answer with every sentence marked as supported, and the evidence rail showing the three passages it came from](docs/screenshots/answer-with-evidence.webp)

![The scorecard: ranking quality, first result right, lines backed up and search speed, then the four strategies side by side](docs/screenshots/scorecard.webp)

![What changed: every change tried, the numbers before and after, and whether it was kept or rejected](docs/screenshots/what-changed.webp)

---

## Why I built this


I write on Substack about AI and machine learning, and the posts have grown long. The one on data preprocessing alone is over 160,000 characters. Once your own writing gets that big, finding what you said about something is harder than writing it was. Substack search matches words, so if I ask "why do models fail after the tutorial stage" it will miss the section that says "tutorial success and real-world failure" because the words do not overlap.

So the first job was search that works on meaning, not just matching words.

The second job is the one I actually care about. Every AI tool I tried answered confidently whether or not the answer was in my posts. A confident wrong answer is worse than no answer, because you have to go and check it anyway, and now you have two jobs instead of one. I wanted a tool where the answer arrives with the exact lines that back it, where unsupported sentences get removed before I see them, and where the tool can tell me "the posts do not cover this".

The third job came from a question I could not answer about my own project. How do I know a change made it better, and not just different? So the system measures itself against fixed question sets, only accepts a change that clears four rules, and keeps a record of every change it rejected and why. That record is the part I am proudest of.

This is also my main portfolio project. I am a final year Computer Science student, and I wanted one project where the engineering decisions are visible and the numbers can be checked, instead of a demo that only works on the happy path.

---

## What it does, in five steps

1. **You ask a question.** One question, plain words.
2. **It finds passages.** Two searches run at once, one on meaning and one on exact words, and the two ranked lists are merged.
3. **It writes an answer.** Short sentences, each one required to name the passage it came from.
4. **It checks itself.** A separate checker reads every sentence next to its cited passage and decides whether that passage really supports it. Sentences that fail are removed. If every sentence fails, the answer becomes a refusal, and the two closest passages are shown so you can read them yourself.
5. **It records what happened.** Every question leaves a trace: which passages came back, how each one scored at each stage, which sentences survived, how long it took, what it cost. You can open that trace from the answer.

The second half of the project sits behind those five steps. It replays fixed question sets, scores the system, tries one change at a time, and either keeps the change or rejects it.

---

## Words I use, defined once

- **Corpus:** the collection of documents being searched. Here, my six published posts.
- **Chunk / passage:** a piece of a document small enough to search. I split the posts at paragraph and sentence boundaries, which gave 269 passages from six posts. Chunking matters because a whole 160,000 character post cannot be compared to a question in any useful way.
- **Embedding:** a list of numbers that represents the meaning of a piece of text. Two texts that mean similar things get similar numbers. The model I use turns each passage into 384 numbers.
- **Dense retrieval:** search by embedding. It finds passages that mean the same thing in different words. Its weakness is that it can miss exact names, codes and rare words.
- **Sparse retrieval:** search by word overlap, here BM25. It is very good at exact words and bad at paraphrases. Dense and sparse fail in opposite directions, which is why both are used.
- **Fusion:** combining two ranked lists into one. I use reciprocal rank fusion, which scores each passage by its position in each list rather than by its raw score, because a cosine similarity of 0.8 and a BM25 score of 12 are not comparable numbers.
- **Reranker (cross-encoder):** a slower model that reads the question and one passage together and gives a relevance score. It is more accurate than embedding comparison and much slower, which is why it runs only on the top candidates.
- **Recall at k:** out of all questions, how often the correct passage appears in the top k results.
- **MRR (mean reciprocal rank):** how high the correct passage sits, averaged over questions. First place scores 1, second scores 0.5, third 0.33, and so on. It rewards putting the right answer first, not just somewhere in the list.
- **Support rate:** the share of answer sentences that a checker decides are backed by the passage they cite.
- **Abstention:** choosing not to answer. A refusal is a correct outcome when the posts do not cover the question.
- **Holdout set:** questions the system is never tuned on. If scores rise on the tuning set while the holdout score falls, the system is memorising instead of improving.
- **Bootstrap confidence interval:** instead of one score, run the comparison many times on resampled data and see how much the score moves. If the interval includes zero, the improvement might be luck.
- **Gate:** the four rules a proposed change must pass before it is allowed to serve.
- **Shadow run:** testing a proposed change on the fixed question sets before it touches real traffic.
- **Trace:** the saved record of one question: passages, scores at each stage, sentence verdicts, timings, cost.
- **p95 latency:** the time that 95 out of 100 requests finish under. It describes the slow tail, which is what people actually notice.

---

## The numbers

Everything below comes from saved result files in `results/`, not from memory. Index `idx-4edc8d44cc55`, six posts, 269 passages, all models running on CPU.

| Strategy | Recall@1 | Recall@5 | Recall@10 | MRR@10 | Support | Search p95 |
|---|---:|---:|---:|---:|---:|---:|
| **sparse_only (served)** | **0.877** | **0.990** | **0.990** | **0.929** | **1.000** | **8.6 ms** |
| hybrid_rerank | 0.890 | 0.977 | 0.980 | 0.932 | 1.000 | 1,047.1 ms |
| hybrid_rrf | 0.700 | 0.933 | 0.973 | 0.802 | 1.000 | 45.5 ms |
| dense_only (baseline) | 0.577 | 0.840 | 0.890 | 0.686 | 1.000 | 56.9 ms |

Measured on the 300 question loop set. On the 60 question holdout set that the system was never tuned on, the served strategy scores Recall@1 0.900, Recall@10 1.000, MRR 0.947 and support 1.000.

The interesting row is the second one. `hybrid_rerank` has the best raw accuracy, and it was still rejected twice. Its cross-encoder takes 1,047 ms at p95 on CPU, and the latency rule allows 400 ms. A search box that thinks for a second is a search box people stop using, so the gate refused it and the system kept the faster strategy with slightly lower MRR. That is the trade the project is about: the best number is not always the shippable one.

### What the loop decided

Starting from `dense_only`, one change at a time, each tested before it was allowed to serve:

| Failure type | Change | Failing batch MRR | Holdout MRR | Result | Why |
|---|---|---|---|---|---|
| retrieval_miss | dense_only to hybrid_rrf | 0.00 to 0.13 | 0.816 | kept | passed all four rules |
| ranking_miss | hybrid_rrf to hybrid_rerank | 0.62 to 0.88 | 0.975 | rejected | over the 400 ms budget |
| ranking_miss | hybrid_rrf to hybrid_rerank | 0.49 to 0.87 | 0.975 | rejected | over the 400 ms budget |
| retrieval_miss | hybrid_rrf to sparse_only | 0.26 to 1.00 | 0.947 | kept | passed all four rules |

It then stopped on its own, because I capped how many changes it may accept per week. A system that keeps changing itself every night is a system nobody can trust.

---

## How a question moves through the system

1. `POST /query` receives the question.
2. **Retrieval** (`backend/pipeline/retrieval.py`) runs the searches named by the served strategy, merges them, and reranks if the strategy says to. No paid model calls happen here: embeddings, BM25 and the reranker all run locally on CPU.
3. **Answering** (`backend/pipeline/answer.py`) writes short sentences and requires a citation for each one. A sentence with no citation is rejected before it can be shown.
4. **Support checking** (`backend/pipeline/judge.py`) reads each sentence next to its cited passage and returns supported, partly supported or unsupported. Unsupported sentences are removed. If nothing survives, the response becomes a refusal with the two closest passages.
5. **Tracing** (`backend/pipeline/db.py`) writes the whole run to SQLite: passages, scores per stage, verdicts, latency, cost. `GET /trace/{id}` reads it back.

The three paths are deliberately separate:

- **Serving** answers questions and never waits for evaluation.
- **Measurement** replays fixed question sets and writes scorecards.
- **Correction** proposes changes, tests them in shadow, and can only serve a change that passes the gate.

Nothing in the correction path can edit the corpus, the evaluation sets, the judge, the thresholds, or the source code. It can only pick a different configuration from a fixed catalogue.

---

## Tech stack, layer by layer

### Backend: FastAPI on Python 3.13

**What it does:** serves the API, validates every request and response with Pydantic models, and generates the OpenAPI docs at `/docs`.

**Why FastAPI:** the whole app is a handful of typed endpoints with request and response shapes that matter. FastAPI gives me those shapes as code, validation for free, and typed async handlers. Flask would have meant writing the validation myself; Django would have brought an ORM, an admin and a template system I do not need for a JSON API.

**What changing it would cost:** the endpoints are thin, so the routes would port in a day. What would not port is the Pydantic response contract that the frontend's TypeScript types mirror by hand. That is the real cost of moving: two contracts to keep in step.

### Vector store: Qdrant

**What it does:** stores passage embeddings and BM25 sparse vectors, and runs both kinds of search.

**Why Qdrant:** it holds dense and sparse vectors in the same collection, which means one query returns both ranked lists and I can fuse them without a second system. It also lets me create a new collection per index instead of overwriting one, so two runs over different corpora can never be compared by accident.

**Alternatives:** FAISS is a library, not a store, so I would have had to build persistence and sparse search myself. pgvector would mean running Postgres for vectors only. Pinecone and Qdrant Cloud both work, and both put a network hop and a bill in the middle of a search that currently takes single digit milliseconds.

**What changing it would cost:** the store sits behind `backend/pipeline/store.py`, so a swap is one module. The index id scheme would need care, because index identity is what stops stale comparisons.

### Embeddings: BAAI/bge-small-en-v1.5, 384 dimensions, ONNX on CPU

**What it does:** turns each passage and each question into 384 numbers.

**Why this model:** it is small, it runs on CPU in milliseconds, it needs no API key and no GPU, and it is good enough at English semantic similarity for a 269 passage corpus. Anything larger buys a fraction of a point on a corpus this size and costs latency and money on every single query.

**What changing it would cost:** re-embedding the corpus and a new index id, so every previous scorecard becomes a different index and cannot be compared to the new one. That is intentional: an index id is a promise that the numbers under it were measured on the same data.

### Sparse search: BM25 as Qdrant sparse vectors

**What it does:** scores passages by word overlap, weighted by how rare each word is.

**Why BM25:** for exact terms, names and technical words, keyword search still beats embeddings. On my own corpus, keyword search scored 30 points higher on Recall@1 than embeddings alone, which told me the two should be combined rather than one chosen.

**What changing it would cost:** almost nothing to replace the scorer, but the fusion weights are tuned around it, so any replacement means rerunning the loop.

### Reranker: Xenova/ms-marco-MiniLM-L-6-v2 cross-encoder, ONNX on CPU

**What it does:** reads a question and a passage together and scores their relevance, for the top candidates only.

**Why it is not always on:** it is the most accurate stage and the slowest. On CPU it pushes p95 past a second, which broke the latency rule, so the system measured it, rejected it, and kept it available in the catalogue for machines with more headroom.

### Audit store: SQLite

**What it does:** keeps traces, scorecards and loop decisions in one file.

**Why SQLite:** single service, single writer, no extra server to run, no connection pool to tune, and a backup is a file copy. It also stores no user identity at all, which keeps the privacy story simple.

**What changing it would cost:** the queries are ordinary SQL behind `backend/pipeline/db.py`, so moving to Postgres is a driver change plus a migration. The reason to move would be concurrent writers, and there are none today.

### Frontend: Next.js 15, React 19, Tailwind v4

**What it does:** the four screens: ask, scorecard, what changed, and the two detail pages behind an answer.

**Why Next.js:** I wanted server components for the static parts, a real router for the trace and explain pages, and metadata control for link previews. Vite plus React Router would have been lighter and would have meant building the routing and metadata by hand.

**What changing it would cost:** the UI talks to the API through one file, `frontend/lib/api.ts`, and its types are mirrored in `frontend/lib/types.ts`. Any framework change is that one boundary plus the components.

### Deployment: Railway, two services, Docker

**What it does:** one container for the API, one for the web app, both built from Dockerfiles in this repo, both redeployed on push to `main`.

**Why Railway:** it builds from the repo, keeps environment variables per service, and gives a health check and restart policy without a Kubernetes manifest. The free plan covers a project this size.

**What changing it would cost:** both Dockerfiles are small and standard, so moving to Fly, Render or a plain VM is a build config change. The one thing to preserve is the health check on `/health`, because the API is useless until the index is loaded.

---

## How the code is laid out

```
backend/pipeline/
  api.py           FastAPI routes, request and response models
  service.py       the three paths wired together (serve, measure, correct)
  retrieval.py     dense, sparse, fusion, reranking
  sparse.py        BM25 scoring and sparse vector encoding
  embed.py         embedding model wrapper
  chunker.py       deterministic chunking, index id hashing
  store.py         Qdrant collections
  answer.py        answer generation with required citations
  judge.py         support checker and its calibration audit
  gate.py          the four rules
  loop.py          detect, diagnose, propose, shadow run, gate, accept
  diagnose.py      failure signature classification
  proposer.py      one change per candidate, from a fixed catalogue
  metrics.py       recall, MRR, bootstrap intervals, Bonferroni
  db.py            SQLite audit store
  models.py        shared data models
frontend/
  app/             four screens and the two detail pages
  components/      one component per screen, plus the answer and evidence cards
  lib/             API client, types, formatting, post links
data/
  corpus/          the six posts as markdown
  eval/            question sets and the judge audit
  strategies/      the catalogue of allowed configurations
results/           saved scorecards and loop decisions
scripts/           evaluation and check scripts
```

Two rules I hold in the code: the chunker never edits source text, and every number in this README comes from a file in `results/`.

---

## Running it

```bash
docker compose up --build
```

Without Docker:

```bash
# API
cd backend
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python -e ".[dev]"
PYTHONPATH=. .venv/bin/uvicorn pipeline.api:app --port 8000

# UI
cd frontend
npm install
npm run dev
```

Tests: `backend/.venv/bin/python -m pytest backend/tests` and `npm test` in `frontend`. The backend suite enforces 80 percent coverage, ruff and mypy strict.

---

## Glossary

| Term | Meaning |
|---|---|
| Abstention | Choosing not to answer because the corpus does not support one |
| BM25 | A keyword scoring formula that weights rare words more than common ones |
| Bootstrap interval | A range built by resampling the data many times, used to judge whether a difference is real |
| Chunk | One searchable piece of a document |
| Cross-encoder | A model that reads two texts together and scores their relationship |
| Dense retrieval | Search by meaning, using embeddings |
| Embedding | A vector of numbers representing meaning |
| Fusion | Merging two ranked lists into one |
| Gate | The four rules a change must pass to be served |
| Holdout | Questions never used for tuning, used to check for overfitting |
| Index id | A hash of the chunker version, model and document hashes, naming one immutable index |
| MRR | Mean reciprocal rank, how high the correct passage sits on average |
| p95 | The value 95 percent of requests finish under |
| Recall at k | How often the correct passage appears in the top k results |
| Reranker | A second, slower ranking pass over the top candidates |
| Shadow run | Testing a change on fixed question sets before serving it |
| Sparse retrieval | Search by word overlap |
| Support rate | The share of answer sentences a checker finds backed by their citation |
| Trace | The saved record of one question and everything that happened to it |

---

## FAQ

**Why not just use an LLM over the posts?**
Because I would still have to check the answer. Here the checking is part of the pipeline: a sentence with no supporting passage never reaches the screen.

**Why does it sometimes refuse to answer?**
When every sentence fails the support check. A refusal with the two closest passages is more useful than a confident answer that is wrong, and it tells me the corpus has a gap.

**Why is keyword search the winner?**
On a small, technical corpus the question usually shares words with the answer, and BM25 is very good at that. It is also 100 times faster than the reranker. The system did not pick it because I liked it: it picked it because it passed the gate and the reranker did not.

**Does it call a paid model?**
Not for retrieval. Embeddings, BM25 and the reranker all run locally, so a search costs nothing. Answer generation defaults to a local grounded writer.

**What happens when I press "save this as a bad answer"?**
The trace id goes into the regression suite. Next time the loop runs, that question is part of what a proposed change has to keep working.

**Can the system change its own code?**
No. It can only pick a different configuration from a fixed catalogue, and only if the four rules pass. It cannot touch the corpus, the evaluation sets, the judge, the thresholds or the source.

**How do I know the scorecard is honest?**
Every number is written to a file in `results/` by the run that produced it, and the README quotes those files. The holdout set is never used for tuning.

**Why 269 passages and not 270?**
Chunking is deterministic: same input, same split. The count is whatever the splitter produces for this corpus and chunk size, and it changes if either changes, which is why the index id is hashed from both.

**What would break first if the corpus grew to 10,000 posts?**
The reranker budget, then SQLite writes. Retrieval itself would hold up, because the vector store is built for far more than 269 passages.

**Why keep rejected changes in the UI?**
Because a rejected change is a fact about the system. Showing it, with the rule that rejected it, is the difference between a demo and an engineering record.

**Is the judge reliable?**
It is audited on 100 human-labelled claims and scores 0.93 agreement. Below 0.80 the scorecards get marked provisional and the loop refuses to run, because a measuring instrument that drifts makes every number after it meaningless.

**Why is the frontend not just a chat box?**
A chat box hides the part that matters. The scorecard and the change log are the project. The answer is the easy part.

---

## Skills this project shows

- Information retrieval: dense and sparse search, reciprocal rank fusion, cross-encoder reranking, chunking strategy, index versioning
- Evaluation: recall at k, MRR, support rate, paired bootstrap confidence intervals, Bonferroni correction, holdout discipline, calibration audits
- Applied ML engineering: local ONNX inference, no paid API in the hot path, latency budgeting
- Backend: FastAPI, Pydantic contracts, SQLite audit trails, Docker, health checks
- Frontend: Next.js app router, React server and client components, Tailwind, accessible states for empty, loading, error and refusal
- Process: written specification, per-requirement tests, coverage gate, lint and strict type checks in CI

---

## Limits

- One corpus, one language, six posts. The numbers describe this corpus and would move on another.
- The reranker is rejected on latency, not on quality. On a machine with more CPU headroom the outcome would change.
- The judge is a local model, audited but not perfect. Every verdict it gives is visible in the trace so a person can disagree with it.
- The loop is capped and single change. It fixes one failure type at a time, on purpose.
