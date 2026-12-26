"""Bounded self-correction loop runner with shadow runs, caps, approval, and revert (FR-15..FR-21)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from pipeline.config import Settings
from pipeline.db import AuditDB
from pipeline.diagnose import group_failures_by_signature_and_slice
from pipeline.gate import evaluate_gate
from pipeline.harness import EvaluationHarness
from pipeline.models import (
    DecisionRecord,
    EvalQuestion,
    QuestionEvalOutcome,
    ScorecardRecord,
    StrategyConfig,
    SuiteItem,
)
from pipeline.proposer import RepairProposer
from pipeline.strategies import StrategyRegistry


def _suite_to_eval_questions(items: list[SuiteItem]) -> list[EvalQuestion]:
    return [
        EvalQuestion(
            question_id=i.question_id,
            question=i.question,
            gold_chunk_ids=i.gold_chunk_ids,
            slice=i.slice,
            split="loop",
        )
        for i in items
        if not i.retired
    ]


class LoopRunner:
    """Runs bounded Detect -> Diagnose -> Propose -> Shadow run -> Gate cycles."""

    def __init__(
        self,
        settings: Settings,
        db: AuditDB,
        registry: StrategyRegistry,
        harness: EvaluationHarness,
    ) -> None:
        self.settings = settings
        self.db = db
        self.registry = registry
        self.harness = harness
        self.proposer = RepairProposer(registry)

    def _cap_counts(self) -> tuple[int, int, dict[str, int]]:
        """Compute (proposals_today, accepted_this_week, consecutive_rejections_by_sig)."""
        now = datetime.now(UTC)
        day_ago = now - timedelta(days=1)
        week_ago = now - timedelta(days=7)
        decisions = self.db.list_decisions()
        proposals_today = sum(1 for d in decisions if d.created_at >= day_ago)
        accepted_week = sum(
            1 for d in decisions if d.verdict == "accepted" and d.created_at >= week_ago
        )
        streak: dict[str, int] = {}
        seen_break: set[str] = set()
        for d in decisions:
            if d.signature in seen_break:
                continue
            if d.verdict == "rejected" and d.created_at >= week_ago:
                streak[d.signature] = streak.get(d.signature, 0) + 1
            else:
                seen_break.add(d.signature)
        return proposals_today, accepted_week, streak

    def _rejected_evidence_keys(self) -> set[tuple[str, str, str]]:
        keys: set[tuple[str, str, str]] = set()
        for d in self.db.list_decisions(verdict="rejected"):
            keys.add((d.signature, f"{d.candidate_strategy_name}:{d.candidate_strategy_version}", d.index_id))
        return keys

    def promote_failures_to_suite(self, failures: list[QuestionEvalOutcome]) -> int:
        """Promote failing questions into the permanent regression suite (FR-15, Section 8.3)."""
        added = 0
        now = datetime.now(UTC)
        for o in failures:
            if not o.gold_chunk_ids or o.failure_signature is None:
                continue
            item = SuiteItem(
                question_id=o.question_id,
                question=o.question,
                gold_chunk_ids=o.gold_chunk_ids,
                slice=o.slice,
                signature=o.failure_signature,
                added_at=now,
                source="loop",
            )
            if self.db.upsert_suite_item(item, max_suite_size=self.settings.max_suite_size):
                added += 1
        return added

    def run(
        self,
        baseline_scorecard: ScorecardRecord,
        loop_questions: list[EvalQuestion],
        control_questions: list[EvalQuestion],
        holdout_questions: list[EvalQuestion] | None = None,
        dry_run: bool = False,
        max_signatures: int = 5,
    ) -> tuple[list[DecisionRecord], str | None]:
        """Execute one bounded loop run across failure batches; returns (decisions, stop_reason)."""
        audit = self.db.get_latest_judge_audit()
        if audit is not None and not audit.passed:
            return [], f"loop_paused_judge_agreement_below_{self.settings.min_judge_agreement:.2f}"

        proposals_today, accepted_week, reject_streak = self._cap_counts()
        if proposals_today >= self.settings.max_proposals_per_day:
            return [], f"daily_proposal_cap_reached ({self.settings.max_proposals_per_day})"
        if not dry_run and accepted_week >= self.settings.max_accepted_changes_per_week:
            return [], f"weekly_acceptance_cap_reached ({self.settings.max_accepted_changes_per_week})"

        current_strategy = self.db.get_served_strategy() or self.registry.get(
            baseline_scorecard.strategy_name
        )
        index_id = baseline_scorecard.index_id
        q_by_id = {q.question_id: q for q in loop_questions}

        # Promote failing questions into the regression suite (always kept even if candidate rejected).
        self.promote_failures_to_suite(baseline_scorecard.failures)
        suite_questions = _suite_to_eval_questions(self.db.list_suite_items())
        if not suite_questions:
            suite_questions = [q for q in loop_questions if q.question_id in {f.question_id for f in baseline_scorecard.failures}][:30]

        grouped = group_failures_by_signature_and_slice(baseline_scorecard.failures)
        ordered_groups = sorted(grouped.items(), key=lambda item: -len(item[1]))[:max_signatures]

        # Compute baseline suite & control once against the served strategy.
        base_suite_sc = self.harness.evaluate_questions(
            suite_questions, current_strategy, index_id, split="suite", persist=False
        )
        base_control_sc = self.harness.evaluate_questions(
            control_questions, current_strategy, index_id, split="control", persist=False
        )
        holdout_base_mrr: float | None = None
        if holdout_questions:
            h_sc = self.harness.evaluate_questions(
                holdout_questions, current_strategy, index_id, split="holdout", persist=False
            )
            holdout_base_mrr = h_sc.metrics.mrr_at_10.value

        new_decisions: list[DecisionRecord] = []
        stop_reason: str | None = None
        rejected_keys = self._rejected_evidence_keys()

        for (signature, sl), batch in ordered_groups:
            if reject_streak.get(signature, 0) >= self.settings.cooldown_consecutive_rejections:
                continue
            if proposals_today >= self.settings.max_proposals_per_day:
                stop_reason = f"daily_proposal_cap_reached ({self.settings.max_proposals_per_day})"
                break

            proposals = self.proposer.propose(
                signature=signature,
                target_slice=sl,
                failing_batch=batch,
                current_strategy=current_strategy,
                index_id=index_id,
                suite_size=len(suite_questions),
                rejected_keys=rejected_keys,
                max_candidates=self.settings.max_candidates_per_signature_per_run,
            )
            if not proposals:
                continue

            batch_questions = [q_by_id[o.question_id] for o in batch if o.question_id in q_by_id]
            if not batch_questions:
                continue

            base_batch_sc = self.harness.evaluate_questions(
                batch_questions, current_strategy, index_id, split="batch", persist=False
            )

            for attempt_idx, proposal in enumerate(proposals, start=1):
                if proposals_today >= self.settings.max_proposals_per_day:
                    stop_reason = f"daily_proposal_cap_reached ({self.settings.max_proposals_per_day})"
                    break

                cand = proposal.candidate_strategy
                # Shadow run on failing batch, suite, and frozen control sample (FR-18).
                cand_batch_sc = self.harness.evaluate_questions(
                    batch_questions, cand, index_id, split="batch", persist=False
                )
                cand_suite_sc = self.harness.evaluate_questions(
                    suite_questions, cand, index_id, split="suite", persist=False
                )
                cand_control_sc = self.harness.evaluate_questions(
                    control_questions, cand, index_id, split="control", persist=False
                )
                holdout_cand_mrr: float | None = None
                if holdout_questions:
                    ch_sc = self.harness.evaluate_questions(
                        holdout_questions, cand, index_id, split="holdout", persist=False
                    )
                    holdout_cand_mrr = ch_sc.metrics.mrr_at_10.value

                passed, checks, rejected_rule = evaluate_gate(
                    proposal=proposal,
                    baseline_batch=base_batch_sc.per_question,
                    candidate_batch=cand_batch_sc.per_question,
                    baseline_suite=base_suite_sc.per_question,
                    candidate_suite=cand_suite_sc.per_question,
                    baseline_control=base_control_sc.per_question,
                    candidate_control=cand_control_sc.per_question,
                    candidate_scorecard=cand_control_sc,
                    settings=self.settings,
                    candidates_tried_for_signature=attempt_idx,
                    holdout_baseline_mrr=holdout_base_mrr,
                    holdout_candidate_mrr=holdout_cand_mrr,
                )

                verdict = "accepted" if passed else "rejected"
                if passed and cand.requires_human_approval:
                    verdict = "pending_approval"
                elif passed and dry_run:
                    verdict = "skipped"

                decision = DecisionRecord(
                    decision_id=f"dec-{uuid.uuid4().hex[:8]}",
                    signature=signature,
                    target_slice=sl,
                    candidate_strategy_name=cand.name,
                    candidate_strategy_version=cand.version,
                    baseline_strategy_name=current_strategy.name,
                    baseline_strategy_version=current_strategy.version,
                    change_summary=proposal.change_summary,
                    reason=proposal.reason,
                    failing_question_ids=proposal.failing_question_ids,
                    before_metrics={
                        "batch_mrr": base_batch_sc.metrics.mrr_at_10.value,
                        "batch_support": base_batch_sc.metrics.support_rate.value,
                        "suite_mrr": base_suite_sc.metrics.mrr_at_10.value,
                        "control_mrr": base_control_sc.metrics.mrr_at_10.value,
                        "retrieval_p95_ms": base_control_sc.latency.retrieval_p95_ms,
                    },
                    after_metrics={
                        "batch_mrr": cand_batch_sc.metrics.mrr_at_10.value,
                        "batch_support": cand_batch_sc.metrics.support_rate.value,
                        "suite_mrr": cand_suite_sc.metrics.mrr_at_10.value,
                        "control_mrr": cand_control_sc.metrics.mrr_at_10.value,
                        "retrieval_p95_ms": cand_control_sc.latency.retrieval_p95_ms,
                    },
                    suite_size=len(suite_questions),
                    holdout_mrr=holdout_cand_mrr,
                    control_mrr_before=base_control_sc.metrics.mrr_at_10.value,
                    control_mrr_after=cand_control_sc.metrics.mrr_at_10.value,
                    gate_checks=checks,
                    verdict=verdict,
                    rejected_rule=rejected_rule,
                    requires_human_approval=cand.requires_human_approval,
                    index_id=index_id,
                    created_at=datetime.now(UTC),
                )
                self.db.save_decision(decision)
                new_decisions.append(decision)
                proposals_today += 1

                if rejected_rule == "the_holdout_holds":
                    stop_reason = "loop_paused_holdout_dropped"
                    return new_decisions, stop_reason

                if verdict == "accepted" and not dry_run:
                    self.registry.register_runtime(cand)
                    self.db.save_strategy(current_strategy, is_served=False)
                    self.db.save_strategy(cand, is_served=True)
                    current_strategy = cand
                    base_suite_sc = cand_suite_sc
                    base_control_sc = cand_control_sc
                    if holdout_cand_mrr is not None:
                        holdout_base_mrr = holdout_cand_mrr
                    accepted_week += 1
                    if accepted_week >= self.settings.max_accepted_changes_per_week:
                        stop_reason = f"weekly_acceptance_cap_reached ({self.settings.max_accepted_changes_per_week})"
                        return new_decisions, stop_reason
                    break

        return new_decisions, stop_reason

    def approve_decision(self, decision_id: str) -> DecisionRecord:
        """Human approval endpoint for changes touching prompts or thresholds (Section 1.5, Table 8)."""
        decision = self.db.get_decision(decision_id)
        if decision is None:
            raise KeyError(f"Decision '{decision_id}' not found.")
        cand = self.registry.get(decision.candidate_strategy_name)
        prev = self.db.get_served_strategy()
        if prev is not None:
            self.db.save_strategy(prev, is_served=False)
        self.db.save_strategy(cand, is_served=True)
        updated = decision.model_copy(
            update={"verdict": "accepted", "approved_at": datetime.now(UTC)}
        )
        self.db.save_decision(updated)
        return updated

    def revert_strategy(self, name: str) -> StrategyConfig:
        """Revert served strategy to the previous recorded version in one command (FR-20)."""
        history = self.db.get_strategy_history(name)
        if not history:
            raise KeyError(f"No history recorded for strategy '{name}'.")
        current = history[0]
        target: StrategyConfig | None = None
        if current.parent_version and "@" in current.parent_version:
            parent_name, _parent_ver = current.parent_version.split("@", 1)
            if self.registry.has(parent_name):
                target = self.registry.get(parent_name)
        if target is None and len(history) > 1:
            target = history[1]
        if target is None:
            raise ValueError(f"No previous version available to revert '{name}'.")
        self.db.save_strategy(target, is_served=True)
        return target
