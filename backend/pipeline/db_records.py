"""SQLite persistence mixin for decisions, suite items, scorecards, and judge audits."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime

from pipeline.models import DecisionRecord, JudgeAuditReport, ScorecardRecord, SuiteItem


def _norm_q(text: str) -> str:
    return " ".join(text.lower().strip().rstrip("?.!").split())


class AuditRecordsMixin:
    """Mixin implementing decision log, regression suite, scorecard, and audit CRUD."""

    def _connect(self) -> sqlite3.Connection:
        raise NotImplementedError

    def save_decision(self, decision: DecisionRecord) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO decisions
                (decision_id, signature, target_slice, payload_json, verdict, index_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    decision.decision_id,
                    decision.signature,
                    decision.target_slice,
                    decision.model_dump_json(),
                    decision.verdict,
                    decision.index_id,
                    decision.created_at.isoformat(),
                ),
            )

    def list_decisions(
        self, signature: str | None = None, verdict: str | None = None
    ) -> list[DecisionRecord]:
        clauses: list[str] = []
        params: list[str] = []
        if signature:
            clauses.append("signature = ?")
            params.append(signature)
        if verdict:
            clauses.append("verdict = ?")
            params.append(verdict)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT payload_json FROM decisions {where} ORDER BY created_at DESC", params
            ).fetchall()
        return [DecisionRecord.model_validate_json(r["payload_json"]) for r in rows]

    def get_decision(self, decision_id: str) -> DecisionRecord | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT payload_json FROM decisions WHERE decision_id = ?", (decision_id,)
            ).fetchone()
        return DecisionRecord.model_validate_json(row["payload_json"]) if row else None

    def upsert_suite_item(self, item: SuiteItem, max_suite_size: int = 200) -> bool:
        """Promote a failed question into the suite with dedup and cap (Section 8.3)."""
        norm = _norm_q(item.question)
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT question_id, times_failed_since FROM suite_items WHERE question_norm = ?",
                (norm,),
            ).fetchone()
            if existing:
                conn.execute(
                    "UPDATE suite_items SET times_failed_since = ?, signature = ? WHERE question_id = ?",
                    (existing["times_failed_since"] + 1, item.signature, existing["question_id"]),
                )
                return False
            count = int(
                conn.execute("SELECT COUNT(*) FROM suite_items WHERE retired = 0").fetchone()[0]
            )
            if count >= max_suite_size:
                return False
            conn.execute(
                """
                INSERT OR IGNORE INTO suite_items
                (question_id, question_norm, question, gold_chunk_ids_json, slice,
                 signature, added_at, times_failed_since, source, retired)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item.question_id,
                    norm,
                    item.question,
                    json.dumps(item.gold_chunk_ids),
                    item.slice,
                    item.signature,
                    item.added_at.isoformat(),
                    item.times_failed_since,
                    item.source,
                    1 if item.retired else 0,
                ),
            )
            return True

    def list_suite_items(self, include_retired: bool = False) -> list[SuiteItem]:
        where = "" if include_retired else "WHERE retired = 0"
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM suite_items {where} ORDER BY added_at DESC"
            ).fetchall()
        return [
            SuiteItem(
                question_id=r["question_id"],
                question=r["question"],
                gold_chunk_ids=json.loads(r["gold_chunk_ids_json"]),
                slice=r["slice"],
                signature=r["signature"],
                added_at=datetime.fromisoformat(r["added_at"]),
                times_failed_since=r["times_failed_since"],
                source=r["source"],
                retired=bool(r["retired"]),
            )
            for r in rows
        ]

    def save_scorecard(self, scorecard: ScorecardRecord) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO scorecards
                (run_id, strategy_name, strategy_version, split, index_id, status, payload_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    scorecard.run_id,
                    scorecard.strategy_name,
                    scorecard.strategy_version,
                    scorecard.split,
                    scorecard.index_id,
                    scorecard.status,
                    scorecard.model_dump_json(),
                    scorecard.created_at.isoformat(),
                ),
            )

    def list_scorecards(self) -> list[ScorecardRecord]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT payload_json FROM scorecards ORDER BY created_at DESC"
            ).fetchall()
        return [ScorecardRecord.model_validate_json(r["payload_json"]) for r in rows]

    def get_scorecard(self, run_id: str) -> ScorecardRecord | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT payload_json FROM scorecards WHERE run_id = ?", (run_id,)
            ).fetchone()
        return ScorecardRecord.model_validate_json(row["payload_json"]) if row else None

    def save_judge_audit(self, report: JudgeAuditReport) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO judge_audits
                (audit_id, passed, overall_agreement, payload_json, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    report.audit_id,
                    1 if report.passed else 0,
                    report.overall_agreement,
                    report.model_dump_json(),
                    report.created_at.isoformat(),
                ),
            )

    def get_latest_judge_audit(self) -> JudgeAuditReport | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT payload_json FROM judge_audits ORDER BY created_at DESC LIMIT 1"
            ).fetchone()
        return JudgeAuditReport.model_validate_json(row["payload_json"]) if row else None
