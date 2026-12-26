"""Application service wiring all retrieval, answer, judge, harness, and loop components."""

from __future__ import annotations

import json
import logging
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path

from pipeline.answer import AnswerService
from pipeline.chunker import build_manifest, chunk_corpus
from pipeline.config import Settings
from pipeline.corpus import load_corpus
from pipeline.db import AuditDB
from pipeline.diagnose import detect_trace_failure
from pipeline.embed import EmbedderProtocol, create_embedder
from pipeline.harness import EvaluationHarness, load_questions
from pipeline.judge import SupportChecker
from pipeline.llm import BudgetExceededError, LLMClient
from pipeline.loop import LoopRunner
from pipeline.models import (
    AnswerStatus,
    EvalQuestion,
    IndexManifest,
    QueryRequest,
    QueryResponse,
    StrategyConfig,
    SuiteItem,
    TraceRecord,
)
from pipeline.rerank import RerankerProtocol, create_reranker
from pipeline.retrieval import RetrievalService
from pipeline.sparse import BM25Model
from pipeline.store import QdrantStore
from pipeline.strategies import StrategyRegistry

logger = logging.getLogger(__name__)


class AppService:
    """Single dependency container serving the API, CLI, and integration tests."""

    def __init__(
        self,
        settings: Settings | None = None,
        embedder: EmbedderProtocol | None = None,
        reranker: RerankerProtocol | None = None,
        in_memory_qdrant: bool = False,
        auto_ingest: bool = True,
    ) -> None:
        self.settings = settings or Settings()
        self.settings.ensure_dirs()
        self.db = AuditDB(self.settings.sqlite_path)
        self.registry = StrategyRegistry(self.settings.strategies_dir)
        self.embedder = embedder or create_embedder(
            model_name=self.settings.embedding_model,
            dim=self.settings.embedding_dim,
            use_fallback=self.settings.use_model_fallback,
        )
        self.reranker = reranker or create_reranker(
            model_name=self.settings.reranker_model,
            use_fallback=self.settings.use_model_fallback,
        )
        self.store = QdrantStore(
            path=None if (in_memory_qdrant or self.settings.qdrant_url) else self.settings.qdrant_path,
            url=None if in_memory_qdrant else self.settings.qdrant_url,
            api_key=self.settings.qdrant_api_key,
            in_memory=in_memory_qdrant,
        )
        self.llm = LLMClient(self.settings)
        self.answer_service = AnswerService(self.llm)
        self.support_checker = SupportChecker()
        self.bm25 = self._load_or_fit_bm25()
        self.manifest: IndexManifest | None = self.db.get_latest_manifest()
        self._retrieval = RetrievalService(self.store, self.embedder, self.reranker, self.bm25)
        self.harness = EvaluationHarness(
            self.settings, self.db, self._retrieval, self.answer_service, self.support_checker
        )
        self.loop_runner = LoopRunner(self.settings, self.db, self.registry, self.harness)

        if auto_ingest and (self.manifest is None or not self.store.collection_exists(self.manifest.index_id)):
            self.ingest_corpus()
        self._ensure_served_strategy()
        self._seed_results_if_empty()

    def _bm25_path(self) -> Path:
        return self.settings.runtime_dir / "bm25_stats.json"

    def _load_or_fit_bm25(self) -> BM25Model:
        p = self._bm25_path()
        if p.is_file():
            return BM25Model.model_validate_json(p.read_text(encoding="utf-8"))
        return BM25Model()

    def _ensure_served_strategy(self) -> None:
        served = self.db.get_served_strategy()
        if served is not None:
            if not self.registry.has(served.name):
                self.registry.register_runtime(served)
            return
        default_name = self.settings.default_strategy
        if not self.registry.has(default_name):
            all_strats = self.registry.list_all()
            if not all_strats:
                raise RuntimeError("No strategy config files found.")
            default_name = all_strats[0].name
        cfg = self.registry.get(default_name)
        self.db.save_strategy(cfg, is_served=True)

    def _seed_results_if_empty(self) -> None:
        """Load precomputed release scorecards & decisions into SQLite if DB is fresh."""
        res_dir = self.settings.results_dir
        if not res_dir.is_dir():
            return
        from pipeline.models import DecisionRecord, JudgeAuditReport, ScorecardRecord

        if not self.db.list_scorecards():
            for name in (
                "dense_only_loop_scorecard.json",
                "sparse_only_loop_scorecard.json",
                "hybrid_rrf_loop_scorecard.json",
                "hybrid_rerank_loop_scorecard.json",
                "baseline_scorecard.json",
                "final_scorecard.json",
                "holdout_scorecard.json",
            ):
                path = res_dir / name
                if path.is_file():
                    sc = ScorecardRecord.model_validate_json(path.read_text(encoding="utf-8"))
                    self.db.save_scorecard(sc)
        if not self.db.list_decisions():
            dec_path = res_dir / "decisions.json"
            if dec_path.is_file():
                items = json.loads(dec_path.read_text(encoding="utf-8"))
                for raw in items:
                    self.db.save_decision(DecisionRecord.model_validate(raw))
                accepted = [
                    DecisionRecord.model_validate(raw)
                    for raw in items
                    if raw.get("verdict") == "accepted"
                ]
                if accepted and self.registry.has(accepted[0].candidate_strategy_name):
                    self.db.save_strategy(
                        self.registry.get(accepted[0].candidate_strategy_name), is_served=True
                    )
        if self.db.get_latest_judge_audit() is None:
            aud_path = res_dir / "judge_audit.json"
            if aud_path.is_file():
                self.db.save_judge_audit(JudgeAuditReport.model_validate_json(aud_path.read_text(encoding="utf-8")))

    def ingest_corpus(
        self,
        chunk_size_chars: int | None = None,
        chunk_overlap_chars: int | None = None,
    ) -> IndexManifest:
        """Load, deterministically chunk, fit BM25, embed, and write immutable Qdrant index."""
        docs = load_corpus(self.settings.corpus_dir)
        size = chunk_size_chars or self.settings.chunk_size_chars
        overlap = chunk_overlap_chars if chunk_overlap_chars is not None else self.settings.chunk_overlap_chars
        chunks = chunk_corpus(docs, chunk_size_chars=size, chunk_overlap_chars=overlap)
        manifest = build_manifest(
            docs=docs,
            chunks=chunks,
            chunker_version=self.settings.chunker_version,
            chunk_size_chars=size,
            chunk_overlap_chars=overlap,
            embedding_model=self.embedder.model_name,
            embedding_dim=self.embedder.dim,
        )
        bm25 = BM25Model.fit([f"{c.heading}\n\n{c.text}" for c in chunks])
        self.bm25 = bm25
        self._bm25_path().write_text(bm25.model_dump_json(), encoding="utf-8")
        self._retrieval.bm25 = bm25
        self.store.build_index(manifest, chunks, self.embedder, bm25)
        self.db.save_manifest(manifest)
        self.manifest = manifest
        # Save manifest JSON copy for reviewers.
        (self.settings.runtime_dir / "manifest.json").write_text(
            manifest.model_dump_json(indent=2), encoding="utf-8"
        )
        logger.info("Corpus indexed: index_id=%s docs=%d chunks=%d", manifest.index_id, len(docs), len(chunks))
        return manifest

    def get_served_strategy(self) -> StrategyConfig:
        return self.db.get_served_strategy() or self.registry.get(self.settings.default_strategy)

    def answer_query(self, req: QueryRequest, trace_id: str | None = None) -> QueryResponse:
        """Execute the serving path: Retrieve -> Answer -> Support check -> Append-only trace."""
        t0 = time.perf_counter()
        tid = trace_id or f"tr-{uuid.uuid4().hex[:8]}"
        if self.manifest is None:
            raise RuntimeError("No index manifest available.")
        strategy = (
            self.registry.get(req.strategy)
            if req.strategy
            else self.get_served_strategy()
        )
        try:
            ret = self._retrieval.retrieve(
                index_id=self.manifest.index_id,
                query=req.question,
                strategy=strategy,
                top_k_override=req.top_k,
                source_filter_override=req.source_filter,
            )
            ans_sents, tokens, cost_usd = self.answer_service.generate(
                question=req.question,
                passages=ret.passages,
                template_version=strategy.answer_template,
                abstention_threshold=strategy.abstention_threshold,
            )
            kept, dropped, trust_score = self.support_checker.check_answer(ans_sents, ret.passages)
            all_claims = kept + dropped
            total_ms = round((time.perf_counter() - t0) * 1000.0, 2)

            status: AnswerStatus
            if not ret.passages:
                status = "no_result"
                verdict_summary = "No passage matches this."
                message = (
                    f"No passage matches this. The corpus covers {self.manifest.document_count} posts. "
                    "Try different words, or open the closest passages below."
                )
            elif not kept:
                status = "refused"
                verdict_summary = "Refused: passages found, none supports a complete answer."
                message = (
                    "I found passages about this, but none of them supports a complete answer. "
                    "Here are the two that come closest and what they do say."
                )
            elif dropped or any(c.verdict == "partly_supported" for c in kept):
                n_sup = sum(1 for c in kept if c.verdict == "supported")
                status = "partial"
                verdict_summary = f"Partial: {n_sup} of {len(all_claims)} sentences fully supported"
                message = "Unsupported sentences were removed before showing this answer."
            else:
                status = "accepted"
                verdict_summary = f"Accepted: {len(kept)} of {len(kept)} sentences supported"
                message = ""

            trace = TraceRecord(
                trace_id=tid,
                question=req.question,
                status=status,
                verdict_summary=verdict_summary,
                trust_score=trust_score,
                strategy_name=strategy.name,
                strategy_version=strategy.version,
                index_id=self.manifest.index_id,
                retrieval_latency_ms=ret.latency_ms,
                total_latency_ms=total_ms,
                token_cost=tokens,
                cost_usd=cost_usd,
                paid_retrieval_calls=ret.paid_calls,
                expanded_queries=ret.expanded_queries,
                stages=ret.passages,
                claims=all_claims,
                created_at=datetime.now(UTC),
            )
            self.db.save_trace(trace)
            return QueryResponse(
                trace_id=tid,
                question=req.question,
                status=status,
                verdict_summary=verdict_summary,
                answer_sentences=kept,
                dropped_sentences=dropped,
                passages=ret.passages,
                trust_score=trust_score,
                strategy_name=strategy.name,
                strategy_version=strategy.version,
                index_id=self.manifest.index_id,
                retrieval_latency_ms=ret.latency_ms,
                total_latency_ms=total_ms,
                token_cost=tokens,
                cost_usd=cost_usd,
                expanded_queries=ret.expanded_queries,
                message=message,
                created_at=trace.created_at,
            )
        except BudgetExceededError:
            raise
        except Exception as exc:
            total_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            trace = TraceRecord(
                trace_id=tid,
                question=req.question,
                status="error",
                verdict_summary="Search step failed.",
                trust_score=0.0,
                strategy_name=strategy.name,
                strategy_version=strategy.version,
                index_id=self.manifest.index_id,
                retrieval_latency_ms=0.0,
                total_latency_ms=total_ms,
                token_cost=0,
                cost_usd=0.0,
                error_message=str(exc),
                stages=[],
                claims=[],
                created_at=datetime.now(UTC),
            )
            self.db.save_trace(trace)
            raise

    def record_reader_failure(
        self, trace_id: str, gold_chunk_ids: list[str] | None = None
    ) -> SuiteItem:
        """Promote a reader-flagged answer from the Search screen into the regression suite."""
        trace = self.db.get_trace(trace_id)
        if trace is None:
            raise KeyError(f"Trace '{trace_id}' not found.")
        signals = detect_trace_failure(trace, gold_chunk_ids=gold_chunk_ids)
        sig = "generation_failure"
        if "retrieval_miss" in signals:
            sig = "retrieval_miss"
        elif "ranking_miss" in signals:
            sig = "ranking_miss"
        gold = gold_chunk_ids or ([trace.stages[0].chunk_id] if trace.stages else ["unknown"])
        item = SuiteItem(
            question_id=f"rdr-{trace_id}",
            question=trace.question,
            gold_chunk_ids=gold,
            slice="short_factual",
            signature=sig,
            added_at=datetime.now(UTC),
            source="reader",
        )
        self.db.upsert_suite_item(item, max_suite_size=self.settings.max_suite_size)
        return item

    def load_eval_split(self, split: str) -> list[EvalQuestion]:
        mapping = {
            "loop": self.settings.eval_dir / "questions_300.json",
            "holdout": self.settings.eval_dir / "holdout_60.json",
            "control": self.settings.eval_dir / "control_100.json",
        }
        if split == "suite":
            return [
                EvalQuestion(
                    question_id=i.question_id,
                    question=i.question,
                    gold_chunk_ids=i.gold_chunk_ids,
                    slice=i.slice,
                    split="loop",
                )
                for i in self.db.list_suite_items()
            ]
        path = mapping[split]
        return load_questions(path)
