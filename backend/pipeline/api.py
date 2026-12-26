"""FastAPI service exposing Table 8 endpoints, structured logging, and observability."""

from __future__ import annotations

import json
import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from pipeline.config import Settings
from pipeline.harness import compare_scorecards
from pipeline.llm import BudgetExceededError
from pipeline.models import (
    EvalRunRequest,
    FailureReportRequest,
    LoopRunRequest,
    QueryRequest,
    QueryResponse,
)
from pipeline.service import AppService

logger = logging.getLogger("scr.api")


class JsonLogFormatter(logging.Formatter):
    """Structured JSON logging including request/trace id (NFR-5)."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        trace_id = getattr(record, "trace_id", None)
        if trace_id:
            payload["trace_id"] = trace_id
        return json.dumps(payload)


def _setup_logging(level: str) -> None:
    root = logging.getLogger()
    root.setLevel(level)
    if not root.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(JsonLogFormatter())
        root.addHandler(handler)


def create_app(service: AppService | None = None) -> FastAPI:
    """Factory building the FastAPI app (supports test injection without a running server)."""
    settings = service.settings if service is not None else Settings()
    _setup_logging(settings.log_level)

    state: dict[str, Any] = {"service": service, "requests_total": 0, "errors_total": 0}

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if state["service"] is None:
            state["service"] = AppService(settings=settings)
        yield

    app = FastAPI(
        title="Self-Correcting Retrieval API",
        version="1.0.0",
        description="Hybrid retrieval with sentence-level support checking, scorecards, and a gated self-correction loop.",
        lifespan=lifespan,
    )

    origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins or ["*"],
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    def get_svc() -> AppService:
        svc: AppService | None = state["service"]
        if svc is None:
            svc = AppService(settings=settings)
            state["service"] = svc
        return svc

    def require_admin(x_api_key: str | None = Header(default=None)) -> None:
        if settings.api_admin_key and x_api_key != settings.api_admin_key:
            raise HTTPException(status_code=401, detail="Admin API key required for mutating endpoint.")

    @app.middleware("http")
    async def request_context(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        req_id = request.headers.get("x-request-id") or f"tr-{uuid.uuid4().hex[:8]}"
        request.state.trace_id = req_id
        t0 = time.perf_counter()
        state["requests_total"] += 1
        try:
            response = await call_next(request)
        except Exception:
            state["errors_total"] += 1
            logger.exception("Unhandled error", extra={"trace_id": req_id})
            raise
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        response.headers["X-Trace-Id"] = req_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        logger.info(
            "%s %s -> %d (%.1fms)",
            request.method,
            request.url.path,
            response.status_code,
            elapsed_ms,
            extra={"trace_id": req_id},
        )
        return response

    @app.get("/health")
    def health(svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        served = svc.get_served_strategy()
        manifest = svc.manifest
        audit = svc.db.get_latest_judge_audit()
        return {
            "status": "ok",
            "index_id": manifest.index_id if manifest else None,
            "document_count": manifest.document_count if manifest else 0,
            "chunk_count": manifest.chunk_count if manifest else 0,
            "served_strategy": {"name": served.name, "version": served.version},
            "models": {
                "embedding": svc.embedder.model_name,
                "reranker": svc.reranker.model_name,
                "answer": svc.settings.answer_model,
                "judge": svc.settings.judge_model,
            },
            "judge_status": audit.status if audit else "unaudited",
            "strategy_count": len(svc.registry.list_all()),
        }

    @app.get("/metrics")
    def metrics(svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        return {
            "requests_total": state["requests_total"],
            "errors_total": state["errors_total"],
            "traces_stored": svc.db.count_traces(),
            "scorecards_stored": len(svc.db.list_scorecards()),
            "decisions_stored": len(svc.db.list_decisions()),
            "suite_size": len(svc.db.list_suite_items()),
            "index_id": svc.manifest.index_id if svc.manifest else None,
        }

    @app.get("/examples")
    def examples(svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        path = svc.settings.eval_dir / "examples.json"
        if path.is_file():
            return dict(json.loads(path.read_text(encoding="utf-8")))
        return {
            "examples": [
                "How is narrow AI different from AGI?",
                "Why do fuzzers and static analysis tools miss logical bugs?",
                "Why does poor data quality cause AI models to fail in production?",
            ]
        }

    @app.post("/query", response_model=QueryResponse)
    def query(request: Request, body: QueryRequest, svc: AppService = Depends(get_svc)) -> QueryResponse:
        trace_id = getattr(request.state, "trace_id", None)
        if not body.question.strip():
            raise HTTPException(status_code=422, detail="Question cannot be empty.")
        try:
            return svc.answer_query(body, trace_id=trace_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except BudgetExceededError as exc:
            raise HTTPException(status_code=429, detail=str(exc)) from exc
        except Exception as exc:
            state["errors_total"] += 1
            return JSONResponse(  # type: ignore[return-value]
                status_code=500,
                content={
                    "detail": "The search step failed, so this answer is unavailable.",
                    "trace_id": trace_id,
                    "error": str(exc),
                },
            )

    @app.get("/trace/{trace_id}")
    def get_trace(trace_id: str, svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        trace = svc.db.get_trace(trace_id)
        if trace is None:
            raise HTTPException(status_code=404, detail=f"Trace '{trace_id}' not found.")
        return trace.model_dump(mode="json")

    @app.get("/strategies")
    def list_strategies(svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        served = svc.get_served_strategy()
        items = []
        for s in svc.registry.list_all():
            d = s.model_dump()
            d["is_served"] = (s.name == served.name and s.version == served.version)
            items.append(d)
        return {"served": f"{served.name}@{served.version}", "strategies": items}

    @app.post("/eval/run", dependencies=[Depends(require_admin)])
    def run_eval(body: EvalRunRequest, svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        if svc.manifest is None:
            raise HTTPException(status_code=503, detail="Index not ready.")
        questions = svc.load_eval_split(body.split)
        if body.limit:
            questions = questions[: body.limit]
        names = body.strategies or [svc.get_served_strategy().name]
        runs = []
        for name in names:
            strat = svc.registry.get(name)
            sc = svc.harness.evaluate_questions(
                questions=questions,
                strategy=strat,
                index_id=svc.manifest.index_id,
                split=body.split,
            )
            runs.append(sc.model_dump(mode="json"))
        return {"runs": runs}

    @app.get("/eval/runs")
    def list_eval_runs(svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        runs = svc.db.list_scorecards()
        summaries = [
            {
                "run_id": r.run_id,
                "strategy_name": r.strategy_name,
                "strategy_version": r.strategy_version,
                "index_id": r.index_id,
                "split": r.split,
                "status": r.status,
                "question_count": r.question_count,
                "metrics": r.metrics.model_dump(),
                "slices": [s.model_dump() for s in r.slices],
                "latency": r.latency.model_dump(),
                "tokens_per_answer": r.tokens_per_answer,
                "cost_usd_per_answer": r.cost_usd_per_answer,
                "paid_retrieval_calls": r.paid_retrieval_calls,
                "created_at": r.created_at.isoformat(),
            }
            for r in runs
        ]
        return {"runs": summaries}

    @app.get("/eval/runs/{run_id}")
    def get_eval_run(run_id: str, svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        sc = svc.db.get_scorecard(run_id)
        if sc is None:
            raise HTTPException(status_code=404, detail=f"Scorecard '{run_id}' not found.")
        return sc.model_dump(mode="json")

    @app.get("/eval/compare")
    def compare_runs(
        baseline_id: str,
        candidate_id: str,
        svc: AppService = Depends(get_svc),
    ) -> dict[str, Any]:
        b = svc.db.get_scorecard(baseline_id)
        c = svc.db.get_scorecard(candidate_id)
        if b is None or c is None:
            raise HTTPException(status_code=404, detail="One or both scorecards not found.")
        try:
            comp = compare_scorecards(b, c, resamples=svc.settings.bootstrap_resamples)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return comp.model_dump(mode="json")

    @app.post("/loop/run", dependencies=[Depends(require_admin)])
    def run_loop(body: LoopRunRequest, svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        sc = (
            svc.db.get_scorecard(body.scorecard_run_id)
            if body.scorecard_run_id
            else (svc.db.list_scorecards()[0] if svc.db.list_scorecards() else None)
        )
        if sc is None:
            raise HTTPException(status_code=400, detail="Run an evaluation scorecard first.")
        loop_qs = svc.load_eval_split("loop")
        ctrl_qs = svc.load_eval_split("control")
        hold_qs = svc.load_eval_split("holdout") if body.run_holdout else None
        decisions, stop_reason = svc.loop_runner.run(
            baseline_scorecard=sc,
            loop_questions=loop_qs,
            control_questions=ctrl_qs,
            holdout_questions=hold_qs,
            dry_run=body.dry_run,
            max_signatures=body.max_signatures,
        )
        return {
            "decisions": [d.model_dump(mode="json") for d in decisions],
            "stop_reason": stop_reason,
            "suite_size": len(svc.db.list_suite_items()),
        }

    @app.get("/loop/decisions")
    def list_decisions(
        signature: str | None = None,
        verdict: str | None = None,
        svc: AppService = Depends(get_svc),
    ) -> dict[str, Any]:
        items = svc.db.list_decisions(signature=signature, verdict=verdict)
        return {
            "decisions": [d.model_dump(mode="json") for d in items],
            "suite_size": len(svc.db.list_suite_items()),
        }

    @app.post("/loop/decisions/{decision_id}/approve", dependencies=[Depends(require_admin)])
    def approve_decision(decision_id: str, svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        try:
            updated = svc.loop_runner.approve_decision(decision_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        return updated.model_dump(mode="json")

    @app.post("/strategies/{name}/revert", dependencies=[Depends(require_admin)])
    def revert_strategy(name: str, svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        try:
            reverted = svc.loop_runner.revert_strategy(name)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"served": f"{reverted.name}@{reverted.version}", "strategy": reverted.model_dump()}

    @app.post("/failures")
    def report_failure(body: FailureReportRequest, svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        try:
            item = svc.record_reader_failure(body.trace_id, gold_chunk_ids=body.gold_chunk_ids or None)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        return {"recorded": True, "suite_item": item.model_dump(mode="json")}

    @app.get("/suite")
    def get_suite(svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        items = svc.db.list_suite_items()
        return {"count": len(items), "items": [i.model_dump(mode="json") for i in items]}

    @app.get("/judge/audit")
    def get_judge_audit(svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        audit = svc.db.get_latest_judge_audit()
        if audit is None:
            return {"status": "unaudited", "audit": None}
        return {"status": audit.status, "audit": audit.model_dump(mode="json")}

    @app.get("/index/manifest")
    def get_manifest(svc: AppService = Depends(get_svc)) -> dict[str, Any]:
        if svc.manifest is None:
            raise HTTPException(status_code=404, detail="No manifest found.")
        return svc.manifest.model_dump(mode="json")

    return app


app = create_app()
