"""Evaluation harness writing Appendix A scorecards and paired comparisons (FR-13, FR-14)."""

from __future__ import annotations

import hashlib
import json
import platform
import subprocess
import time
from datetime import UTC, datetime
from pathlib import Path

from pipeline.answer import AnswerService
from pipeline.config import Settings
from pipeline.db import AuditDB
from pipeline.diagnose import classify_outcome
from pipeline.judge import SupportChecker
from pipeline.metrics import (
    compare_paired_metric,
    compute_latency_summary,
    compute_metrics_bundle,
)
from pipeline.models import (
    AnswerStatus,
    EvalQuestion,
    MetricDelta,
    QuestionEvalOutcome,
    ScorecardComparison,
    ScorecardRecord,
    SliceMetrics,
    StrategyConfig,
)
from pipeline.retrieval import RetrievalService


def load_questions(path: Path) -> list[EvalQuestion]:
    """Load a versioned JSON question set (loop, holdout, or control)."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    items = raw["questions"] if isinstance(raw, dict) and "questions" in raw else raw
    return [EvalQuestion.model_validate(item) for item in items]


def _git_commit() -> str:
    try:
        out = subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], stderr=subprocess.DEVNULL)
        return out.decode("utf-8").strip()
    except Exception:
        return "unknown"


def _make_run_id(strategy: StrategyConfig, index_id: str, split: str) -> str:
    ts = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    h = hashlib.sha256(f"{strategy.name}|{strategy.version}|{index_id}|{split}".encode()).hexdigest()[:6]
    return f"run-{ts}-{h}"


class EvaluationHarness:
    """Runs named strategies over labelled question sets and writes immutable scorecards."""

    def __init__(
        self,
        settings: Settings,
        db: AuditDB,
        retrieval: RetrievalService,
        answer_service: AnswerService,
        support_checker: SupportChecker,
    ) -> None:
        self.settings = settings
        self.db = db
        self.retrieval = retrieval
        self.answer_service = answer_service
        self.support_checker = support_checker

    def evaluate_questions(
        self,
        questions: list[EvalQuestion],
        strategy: StrategyConfig,
        index_id: str,
        split: str = "loop",
        persist: bool = True,
        save_path: Path | None = None,
    ) -> ScorecardRecord:
        """Evaluate one strategy across questions and always return/save a ScorecardRecord."""
        manifest = self.db.get_latest_manifest()
        chunk_count = manifest.chunk_count if manifest else 0
        run_id = _make_run_id(strategy, index_id, split)
        env_info = {
            "commit": _git_commit(),
            "python": platform.python_version(),
            "machine": platform.node() or "local",
            "platform": platform.system(),
        }

        audit = self.db.get_latest_judge_audit()
        status_flag: str = "completed"
        if audit is not None and not audit.passed:
            status_flag = "provisional"

        outcomes: list[QuestionEvalOutcome] = []
        paid_retrieval_total = 0
        error_msg: str | None = None

        try:
            for q in questions:
                t0 = time.perf_counter()
                ret = self.retrieval.retrieve(
                    index_id=index_id,
                    query=q.question,
                    strategy=strategy,
                )
                paid_retrieval_total += ret.paid_calls

                retrieved_ids = [p.chunk_id for p in ret.passages]
                gold_set = set(q.gold_chunk_ids)
                gold_rank: int | None = None
                for idx, cid in enumerate(retrieved_ids, start=1):
                    if cid in gold_set:
                        gold_rank = idx
                        break

                hit1 = gold_rank is not None and gold_rank <= 1
                hit5 = gold_rank is not None and gold_rank <= 5
                hit10 = gold_rank is not None and gold_rank <= 10
                rr = round((1.0 / gold_rank), 4) if (gold_rank is not None and gold_rank <= 10) else 0.0

                ans_sents, tokens, cost_usd = self.answer_service.generate(
                    question=q.question,
                    passages=ret.passages,
                    template_version=strategy.answer_template,
                    abstention_threshold=strategy.abstention_threshold,
                )
                kept, dropped, trust_score = self.support_checker.check_answer(ans_sents, ret.passages)
                all_claims = kept + dropped
                abstained = len(kept) == 0
                ans_status: AnswerStatus
                if not ret.passages:
                    ans_status = "no_result"
                elif abstained:
                    ans_status = "refused"
                elif dropped or any(c.verdict == "partly_supported" for c in kept):
                    ans_status = "partial"
                else:
                    ans_status = "accepted"

                abst_correct: bool | None = None
                if abstained:
                    abst_correct = q.unanswerable or (gold_rank is None or gold_rank > 10)

                total_ms = (time.perf_counter() - t0) * 1000.0
                outcome = QuestionEvalOutcome(
                    question_id=q.question_id,
                    question=q.question,
                    slice=q.slice,
                    gold_chunk_ids=q.gold_chunk_ids,
                    retrieved_chunk_ids=retrieved_ids,
                    gold_rank=gold_rank,
                    hit_at_1=hit1,
                    hit_at_5=hit5,
                    hit_at_10=hit10,
                    reciprocal_rank=rr,
                    support_rate=trust_score,
                    abstained=abstained,
                    abstention_correct=abst_correct,
                    retrieval_latency_ms=round(ret.latency_ms, 2),
                    total_latency_ms=round(total_ms, 2),
                    token_cost=tokens,
                    cost_usd=cost_usd,
                    status=ans_status,
                    dense_ranks={p.chunk_id: p.dense_rank for p in ret.passages if p.dense_rank},
                    sparse_ranks={p.chunk_id: p.sparse_rank for p in ret.passages if p.sparse_rank},
                    fused_ranks={p.chunk_id: p.fused_rank for p in ret.passages if p.fused_rank},
                    rerank_scores={p.chunk_id: p.rerank_score for p in ret.passages if p.rerank_score is not None},
                    claims=all_claims,
                )
                outcome.failure_signature = classify_outcome(outcome)
                outcomes.append(outcome)
        except Exception as exc:
            status_flag = "failed"
            error_msg = str(exc)

        metrics = compute_metrics_bundle(outcomes, resamples=self.settings.bootstrap_resamples)
        slices_map: dict[str, list[QuestionEvalOutcome]] = {}
        for o in outcomes:
            slices_map.setdefault(o.slice, []).append(o)
        slice_metrics = [
            SliceMetrics(
                slice=sl,
                count=len(items),
                metrics=compute_metrics_bundle(items, resamples=min(500, self.settings.bootstrap_resamples)),
            )
            for sl, items in sorted(slices_map.items())
        ]
        latency = compute_latency_summary(outcomes)
        n = max(1, len(outcomes))
        total_tokens = sum(o.token_cost for o in outcomes)
        total_usd = sum(o.cost_usd for o in outcomes)
        failures = [o for o in outcomes if o.failure_signature is not None]

        scorecard = ScorecardRecord(
            run_id=run_id,
            index_id=index_id,
            chunk_count=chunk_count,
            embedding_model=self.retrieval.embedder.model_name,
            strategy_name=strategy.name,
            strategy_version=strategy.version,
            strategy_params=strategy.model_dump(),
            answer_model=self.settings.answer_model,
            judge_model=self.settings.judge_model,
            prompt_template_version=strategy.answer_template,
            question_count=len(outcomes),
            split=split,
            metrics=metrics,
            slices=slice_metrics,
            latency=latency,
            tokens_per_answer=round(total_tokens / n, 2),
            cost_usd_per_answer=round(total_usd / n, 6),
            total_cost_usd=round(total_usd, 6),
            paid_retrieval_calls=paid_retrieval_total,
            failures=failures,
            per_question=outcomes,
            environment=env_info,
            status="failed" if status_flag == "failed" else ("provisional" if status_flag == "provisional" else "completed"),
            error=error_msg,
            created_at=datetime.now(UTC),
        )
        if persist:
            self.db.save_scorecard(scorecard)
        if save_path is not None:
            save_path.parent.mkdir(parents=True, exist_ok=True)
            save_path.write_text(scorecard.model_dump_json(indent=2), encoding="utf-8")
        return scorecard


def compare_scorecards(
    baseline: ScorecardRecord,
    candidate: ScorecardRecord,
    alpha: float = 0.05,
    resamples: int = 1000,
) -> ScorecardComparison:
    """Compare two scorecards on paired question IDs with bootstrap intervals (FR-14)."""
    if baseline.index_id != candidate.index_id:
        raise ValueError(
            f"Cannot compare scorecards from different indexes: {baseline.index_id} vs {candidate.index_id}"
        )
    b_by_id = {o.question_id: o for o in baseline.per_question}
    c_by_id = {o.question_id: o for o in candidate.per_question}
    common_ids = sorted(set(b_by_id) & set(c_by_id))
    b_list = [b_by_id[qid] for qid in common_ids]
    c_list = [c_by_id[qid] for qid in common_ids]

    overall = [
        compare_paired_metric(
            "mrr_at_10",
            [o.reciprocal_rank for o in b_list],
            [o.reciprocal_rank for o in c_list],
            alpha=alpha,
            resamples=resamples,
        ),
        compare_paired_metric(
            "recall_at_1",
            [1.0 if o.hit_at_1 else 0.0 for o in b_list],
            [1.0 if o.hit_at_1 else 0.0 for o in c_list],
            alpha=alpha,
            resamples=resamples,
        ),
        compare_paired_metric(
            "recall_at_5",
            [1.0 if o.hit_at_5 else 0.0 for o in b_list],
            [1.0 if o.hit_at_5 else 0.0 for o in c_list],
            alpha=alpha,
            resamples=resamples,
        ),
        compare_paired_metric(
            "recall_at_10",
            [1.0 if o.hit_at_10 else 0.0 for o in b_list],
            [1.0 if o.hit_at_10 else 0.0 for o in c_list],
            alpha=alpha,
            resamples=resamples,
        ),
        compare_paired_metric(
            "support_rate",
            [o.support_rate for o in b_list],
            [o.support_rate for o in c_list],
            alpha=alpha,
            resamples=resamples,
        ),
    ]

    slice_deltas: dict[str, list[MetricDelta]] = {}
    all_slices = sorted({o.slice for o in b_list})
    for sl in all_slices:
        bs = [o for o in b_list if o.slice == sl]
        cs = [o for o in c_list if o.slice == sl]
        slice_deltas[sl] = [
            compare_paired_metric(
                "mrr_at_10",
                [o.reciprocal_rank for o in bs],
                [o.reciprocal_rank for o in cs],
                alpha=alpha,
                resamples=min(500, resamples),
            ),
            compare_paired_metric(
                "recall_at_1",
                [1.0 if o.hit_at_1 else 0.0 for o in bs],
                [1.0 if o.hit_at_1 else 0.0 for o in cs],
                alpha=alpha,
                resamples=min(500, resamples),
            ),
        ]

    return ScorecardComparison(
        baseline_run_id=baseline.run_id,
        candidate_run_id=candidate.run_id,
        baseline_strategy=f"{baseline.strategy_name}@{baseline.strategy_version}",
        candidate_strategy=f"{candidate.strategy_name}@{candidate.strategy_version}",
        index_id=baseline.index_id,
        overall_deltas=overall,
        slice_deltas=slice_deltas,
        significance_level=alpha,
    )
