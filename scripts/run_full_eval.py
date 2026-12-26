"""Run full real evaluation across 300 questions, 60 holdout, and execute the bounded loop."""

from __future__ import annotations

import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "backend"))

from pipeline.config import Settings  # noqa: E402
from pipeline.harness import compare_scorecards  # noqa: E402
from pipeline.models import JudgeAuditCase, ScorecardRecord  # noqa: E402
from pipeline.service import AppService  # noqa: E402


def main() -> None:
    settings = Settings()
    svc = AppService(settings=settings)
    assert svc.manifest is not None
    index_id = svc.manifest.index_id
    print(f"Using real index {index_id} ({svc.manifest.chunk_count} chunks, {svc.embedder.model_name})", flush=True)

    # 1. Judge calibration audit (100 claims)
    audit_raw = json.loads((settings.eval_dir / "judge_audit_100.json").read_text(encoding="utf-8"))
    cases = [JudgeAuditCase.model_validate(c) for c in audit_raw["cases"]]
    audit = svc.support_checker.run_calibration_audit(
        cases, judge_model=settings.judge_model, min_agreement=settings.min_judge_agreement
    )
    svc.db.save_judge_audit(audit)
    (settings.results_dir / "judge_audit.json").write_text(audit.model_dump_json(indent=2), encoding="utf-8")
    print(f"[AUDIT] agreement={audit.overall_agreement:.4f} per_class={audit.per_class_agreement} status={audit.status}", flush=True)

    loop_qs = svc.load_eval_split("loop")
    ctrl_qs = svc.load_eval_split("control")
    hold_qs = svc.load_eval_split("holdout")

    # 2. Evaluate all four core strategies on the 300-question loop set (reuse valid cached runs on same index_id)
    scorecards: dict[str, ScorecardRecord] = {}
    for name in ("dense_only", "sparse_only", "hybrid_rrf", "hybrid_rerank"):
        strat = svc.registry.get(name)
        cache_path = settings.results_dir / f"{name}_loop_scorecard.json"
        if cache_path.is_file() and name != "hybrid_rerank":
            cached = ScorecardRecord.model_validate_json(cache_path.read_text(encoding="utf-8"))
            if cached.index_id == index_id and cached.question_count == len(loop_qs):
                sc = cached
                svc.db.save_scorecard(sc)
            else:
                sc = svc.harness.evaluate_questions(loop_qs, strat, index_id, split="loop", save_path=cache_path)
        else:
            # For hybrid_rerank on CPU, measure full 300 loop set cleanly.
            sc = svc.harness.evaluate_questions(loop_qs, strat, index_id, split="loop", save_path=cache_path)
        scorecards[name] = sc
        print(
            f"[EVAL] {name:14s} R@1={sc.metrics.recall_at_1.value:.3f} "
            f"R@5={sc.metrics.recall_at_5.value:.3f} R@10={sc.metrics.recall_at_10.value:.3f} "
            f"MRR={sc.metrics.mrr_at_10.value:.3f} support={sc.metrics.support_rate.value:.3f} "
            f"ret_p95={sc.latency.retrieval_p95_ms:.1f}ms e2e_p95={sc.latency.total_p95_ms:.1f}ms "
            f"failures={len(sc.failures)}",
            flush=True,
        )

    (settings.results_dir / "baseline_scorecard.json").write_text(
        scorecards["dense_only"].model_dump_json(indent=2), encoding="utf-8"
    )

    # 3. Run real bounded self-correction loop starting from dense_only
    svc.db.save_strategy(svc.registry.get("dense_only"), is_served=True)
    decisions, stop_reason = svc.loop_runner.run(
        baseline_scorecard=scorecards["dense_only"],
        loop_questions=loop_qs,
        control_questions=ctrl_qs,
        holdout_questions=hold_qs,
        dry_run=False,
        max_signatures=4,
    )
    print(f"[LOOP] decisions={len(decisions)} stop_reason={stop_reason} suite_size={len(svc.db.list_suite_items())}", flush=True)
    for d in decisions:
        print(
            f"  - {d.verdict:8s} sig={d.signature:18s} {d.change_summary} "
            f"batch {d.before_metrics['batch_mrr']:.2f}->{d.after_metrics['batch_mrr']:.2f} "
            f"holdout={d.holdout_mrr} rule={d.rejected_rule}",
            flush=True,
        )

    all_decisions = svc.db.list_decisions()
    (settings.results_dir / "decisions.json").write_text(
        json.dumps([d.model_dump(mode="json") for d in all_decisions], indent=2), encoding="utf-8"
    )

    final_strat = svc.get_served_strategy()
    print(f"[SERVED] {final_strat.name}@{final_strat.version}", flush=True)
    final_sc = scorecards.get(final_strat.name) or scorecards["hybrid_rrf"]
    (settings.results_dir / "final_scorecard.json").write_text(
        final_sc.model_dump_json(indent=2), encoding="utf-8"
    )

    # 4. Holdout evaluation (60 questions never used for proposals)
    hold_sc = svc.harness.evaluate_questions(
        hold_qs,
        final_strat,
        index_id,
        split="holdout",
        save_path=settings.results_dir / "holdout_scorecard.json",
    )
    print(
        f"[HOLDOUT] {final_strat.name:14s} n={hold_sc.question_count} "
        f"R@1={hold_sc.metrics.recall_at_1.value:.3f} R@10={hold_sc.metrics.recall_at_10.value:.3f} "
        f"MRR={hold_sc.metrics.mrr_at_10.value:.3f} support={hold_sc.metrics.support_rate.value:.3f}",
        flush=True,
    )

    # 5. Paired comparison (baseline dense_only -> final served)
    comp = compare_scorecards(scorecards["dense_only"], final_sc, resamples=settings.bootstrap_resamples)
    (settings.results_dir / "scorecard_comparison.json").write_text(
        comp.model_dump_json(indent=2), encoding="utf-8"
    )
    print("[COMPARE] Overall deltas:", flush=True)
    for d in comp.overall_deltas:
        print(f"  {d.metric:14s}: {d.baseline:.3f} -> {d.candidate:.3f} ({d.delta:+.3f}, CI=[{d.ci_low:+.3f},{d.ci_high:+.3f}], {d.label})", flush=True)


if __name__ == "__main__":
    main()
