"""One-command CLI for ingest, eval, compare, loop, revert, judge audit, backup, and restore."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from pipeline.config import Settings
from pipeline.db import AuditDB
from pipeline.harness import compare_scorecards
from pipeline.models import JudgeAuditCase, ScorecardRecord
from pipeline.service import AppService


def main() -> None:
    parser = argparse.ArgumentParser(prog="scr", description="Self-Correcting Retrieval CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_ing = sub.add_parser("ingest", help="Ingest corpus and build immutable versioned index")
    p_ing.add_argument("--chunk-size", type=int, default=None)
    p_ing.add_argument("--chunk-overlap", type=int, default=None)

    p_eval = sub.add_parser("eval", help="Run strategy evaluation and write Appendix A scorecard")
    p_eval.add_argument("--strategies", nargs="+", default=None)
    p_eval.add_argument("--split", choices=["loop", "holdout", "control", "suite"], default="loop")
    p_eval.add_argument("--out", type=str, default=None)

    p_cmp = sub.add_parser("compare", help="Compare two scorecard JSON files")
    p_cmp.add_argument("baseline")
    p_cmp.add_argument("candidate")
    p_cmp.add_argument("--out", type=str, default=None)

    p_loop = sub.add_parser("loop", help="Run bounded self-correction loop")
    p_loop.add_argument("--dry-run", action="store_true")
    p_loop.add_argument("--max-signatures", type=int, default=5)
    p_loop.add_argument("--strategy", type=str, default="dense_only")
    p_loop.add_argument("--no-holdout", action="store_true")

    p_rev = sub.add_parser("revert", help="Revert a strategy to its previous version")
    p_rev.add_argument("name")

    p_aud = sub.add_parser("audit-judge", help="Run 100-claim judge calibration audit")
    p_aud.add_argument("--file", type=str, default=None)

    p_bkp = sub.add_parser("backup", help="Backup SQLite trace store")
    p_bkp.add_argument("dest")

    p_rst = sub.add_parser("restore", help="Restore SQLite trace store from backup")
    p_rst.add_argument("src")
    p_rst.add_argument("dest")

    args = parser.parse_args()
    settings = Settings()

    if args.command == "restore":
        AuditDB.restore_from(Path(args.src), Path(args.dest))
        print(f"Restored {args.src} -> {args.dest}")
        return

    if args.command == "compare":
        b = ScorecardRecord.model_validate_json(Path(args.baseline).read_text(encoding="utf-8"))
        c = ScorecardRecord.model_validate_json(Path(args.candidate).read_text(encoding="utf-8"))
        comp = compare_scorecards(b, c, resamples=settings.bootstrap_resamples)
        text = comp.model_dump_json(indent=2)
        if args.out:
            Path(args.out).write_text(text, encoding="utf-8")
        print(text)
        return

    svc = AppService(settings=settings)
    if args.command == "ingest":
        m = svc.ingest_corpus(args.chunk_size, args.chunk_overlap)
        print(m.model_dump_json(indent=2))
    elif args.command == "eval":
        qs = svc.load_eval_split(args.split)
        names = args.strategies or [svc.get_served_strategy().name]
        assert svc.manifest is not None
        for name in names:
            strat = svc.registry.get(name)
            out_path = Path(args.out) if args.out and len(names) == 1 else (
                settings.results_dir / f"{name}_{args.split}_scorecard.json"
            )
            sc = svc.harness.evaluate_questions(qs, strat, svc.manifest.index_id, split=args.split, save_path=out_path)
            print(
                f"{name}@{strat.version} [{args.split}] n={sc.question_count} "
                f"R@1={sc.metrics.recall_at_1.value:.3f} R@10={sc.metrics.recall_at_10.value:.3f} "
                f"MRR={sc.metrics.mrr_at_10.value:.3f} support={sc.metrics.support_rate.value:.3f} "
                f"ret_p95={sc.latency.retrieval_p95_ms:.1f}ms -> {out_path}"
            )
    elif args.command == "loop":
        assert svc.manifest is not None
        qs = svc.load_eval_split("loop")
        ctrl = svc.load_eval_split("control")
        hold = None if args.no_holdout else svc.load_eval_split("holdout")
        base_strat = svc.registry.get(args.strategy)
        base_sc = svc.harness.evaluate_questions(qs, base_strat, svc.manifest.index_id, split="loop")
        decisions, reason = svc.loop_runner.run(
            base_sc, qs, ctrl, holdout_questions=hold, dry_run=args.dry_run, max_signatures=args.max_signatures
        )
        print(json.dumps({"decisions": len(decisions), "stop_reason": reason}, indent=2))
    elif args.command == "revert":
        strat = svc.loop_runner.revert_strategy(args.name)
        print(f"Reverted to {strat.name}@{strat.version}")
    elif args.command == "audit-judge":
        path = Path(args.file) if args.file else settings.eval_dir / "judge_audit_100.json"
        raw = json.loads(path.read_text(encoding="utf-8"))
        cases = [JudgeAuditCase.model_validate(c) for c in raw["cases"]]
        report = svc.support_checker.run_calibration_audit(
            cases, judge_model=settings.judge_model, min_agreement=settings.min_judge_agreement
        )
        svc.db.save_judge_audit(report)
        out = settings.results_dir / "judge_audit.json"
        out.write_text(report.model_dump_json(indent=2), encoding="utf-8")
        print(f"Judge agreement={report.overall_agreement:.4f} status={report.status} -> {out}")
    elif args.command == "backup":
        dest = svc.db.backup_to(Path(args.dest))
        print(f"Backed up SQLite store -> {dest}")


if __name__ == "__main__":
    main()
