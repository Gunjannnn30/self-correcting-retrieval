"""SQLite 3 auditable store implementing Table 7 with zero identity fields (NFR-7, NFR-12)."""

from __future__ import annotations

import json
import shutil
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

from pipeline.db_records import AuditRecordsMixin
from pipeline.db_schema import SCHEMA_SQL as _SCHEMA_SQL
from pipeline.models import ClaimCheck, IndexManifest, StageScore, StrategyConfig, TraceRecord


class AuditDB(AuditRecordsMixin):
    """Single-file SQLite store holding traces, manifests, decisions, suite, and scorecards."""

    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(_SCHEMA_SQL)

    def save_manifest(self, manifest: IndexManifest) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR IGNORE INTO index_manifests
                (index_id, chunker_version, chunk_size_chars, chunk_overlap_chars,
                 embedding_model, embedding_dim, document_count, chunk_count, doc_hashes_json, built_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    manifest.index_id,
                    manifest.chunker_version,
                    manifest.chunk_size_chars,
                    manifest.chunk_overlap_chars,
                    manifest.embedding_model,
                    manifest.embedding_dim,
                    manifest.document_count,
                    manifest.chunk_count,
                    json.dumps(manifest.doc_hashes),
                    manifest.built_at.isoformat(),
                ),
            )

    def get_latest_manifest(self) -> IndexManifest | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM index_manifests ORDER BY built_at DESC LIMIT 1"
            ).fetchone()
        if not row:
            return None
        return IndexManifest(
            index_id=row["index_id"],
            chunker_version=row["chunker_version"],
            chunk_size_chars=row["chunk_size_chars"],
            chunk_overlap_chars=row["chunk_overlap_chars"],
            embedding_model=row["embedding_model"],
            embedding_dim=row["embedding_dim"],
            document_count=row["document_count"],
            chunk_count=row["chunk_count"],
            doc_hashes=json.loads(row["doc_hashes_json"]),
            built_at=datetime.fromisoformat(row["built_at"]),
        )

    def save_trace(self, trace: TraceRecord) -> None:
        """Append-only trace persistence (never edited in place)."""
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO traces
                (trace_id, question_id, question, status, verdict_summary, trust_score,
                 strategy_name, strategy_version, index_id, retrieval_latency_ms,
                 total_latency_ms, token_cost, cost_usd, paid_retrieval_calls,
                 error_message, expanded_queries_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    trace.trace_id,
                    trace.question_id,
                    trace.question,
                    trace.status,
                    trace.verdict_summary,
                    trace.trust_score,
                    trace.strategy_name,
                    trace.strategy_version,
                    trace.index_id,
                    trace.retrieval_latency_ms,
                    trace.total_latency_ms,
                    trace.token_cost,
                    trace.cost_usd,
                    trace.paid_retrieval_calls,
                    trace.error_message,
                    json.dumps(trace.expanded_queries),
                    trace.created_at.isoformat(),
                ),
            )
            for s in trace.stages:
                conn.execute(
                    """
                    INSERT INTO stages
                    (trace_id, passage_number, chunk_id, source, title, heading, page, text,
                     dense_rank, dense_score, sparse_rank, sparse_score, fused_rank, fused_score,
                     rerank_rank, rerank_score, final_rank, final_score, expanded_from)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        trace.trace_id,
                        s.passage_number,
                        s.chunk_id,
                        s.source,
                        s.title,
                        s.heading,
                        s.page,
                        s.text,
                        s.dense_rank,
                        s.dense_score,
                        s.sparse_rank,
                        s.sparse_score,
                        s.fused_rank,
                        s.fused_score,
                        s.rerank_rank,
                        s.rerank_score,
                        s.final_rank,
                        s.final_score,
                        s.expanded_from,
                    ),
                )
            for c in trace.claims:
                conn.execute(
                    """
                    INSERT INTO claims
                    (trace_id, sentence, cited_chunk_ids_json, cited_passage_numbers_json,
                     verdict, quoted_span, reason, dropped)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        trace.trace_id,
                        c.sentence,
                        json.dumps(c.cited_chunk_ids),
                        json.dumps(c.cited_passage_numbers),
                        c.verdict,
                        c.quoted_span,
                        c.reason,
                        1 if c.dropped else 0,
                    ),
                )

    def get_trace(self, trace_id: str) -> TraceRecord | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM traces WHERE trace_id = ?", (trace_id,)).fetchone()
            if not row:
                return None
            stage_rows = conn.execute(
                "SELECT * FROM stages WHERE trace_id = ? ORDER BY final_rank ASC", (trace_id,)
            ).fetchall()
            claim_rows = conn.execute(
                "SELECT * FROM claims WHERE trace_id = ? ORDER BY id ASC", (trace_id,)
            ).fetchall()
        stages = [
            StageScore(
                passage_number=r["passage_number"],
                chunk_id=r["chunk_id"],
                source=r["source"],
                title=r["title"],
                heading=r["heading"],
                page=r["page"],
                text=r["text"],
                dense_rank=r["dense_rank"],
                dense_score=r["dense_score"],
                sparse_rank=r["sparse_rank"],
                sparse_score=r["sparse_score"],
                fused_rank=r["fused_rank"],
                fused_score=r["fused_score"],
                rerank_rank=r["rerank_rank"],
                rerank_score=r["rerank_score"],
                final_rank=r["final_rank"],
                final_score=r["final_score"],
                expanded_from=r["expanded_from"],
            )
            for r in stage_rows
        ]
        claims = [
            ClaimCheck(
                sentence=r["sentence"],
                cited_chunk_ids=json.loads(r["cited_chunk_ids_json"]),
                cited_passage_numbers=json.loads(r["cited_passage_numbers_json"]),
                verdict=r["verdict"],
                quoted_span=r["quoted_span"],
                reason=r["reason"],
                dropped=bool(r["dropped"]),
            )
            for r in claim_rows
        ]
        return TraceRecord(
            trace_id=row["trace_id"],
            question_id=row["question_id"],
            question=row["question"],
            status=row["status"],
            verdict_summary=row["verdict_summary"],
            trust_score=row["trust_score"],
            strategy_name=row["strategy_name"],
            strategy_version=row["strategy_version"],
            index_id=row["index_id"],
            retrieval_latency_ms=row["retrieval_latency_ms"],
            total_latency_ms=row["total_latency_ms"],
            token_cost=row["token_cost"],
            cost_usd=row["cost_usd"],
            paid_retrieval_calls=row["paid_retrieval_calls"],
            error_message=row["error_message"],
            expanded_queries=json.loads(row["expanded_queries_json"]),
            stages=stages,
            claims=claims,
            created_at=datetime.fromisoformat(row["created_at"]),
        )

    def save_strategy(self, cfg: StrategyConfig, is_served: bool = False) -> None:
        with self._connect() as conn:
            if is_served:
                conn.execute("UPDATE strategies SET is_served = 0")
            conn.execute(
                """
                INSERT OR REPLACE INTO strategies
                (name, version, parameters_json, parent_version, is_served, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    cfg.name,
                    cfg.version,
                    cfg.model_dump_json(),
                    cfg.parent_version,
                    1 if is_served else 0,
                    datetime.now(UTC).isoformat(),
                ),
            )

    def get_served_strategy(self) -> StrategyConfig | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT parameters_json FROM strategies WHERE is_served = 1 ORDER BY created_at DESC LIMIT 1"
            ).fetchone()
        return StrategyConfig.model_validate_json(row["parameters_json"]) if row else None

    def get_strategy_history(self, name: str) -> list[StrategyConfig]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT parameters_json FROM strategies WHERE name = ? ORDER BY created_at DESC",
                (name,),
            ).fetchall()
        return [StrategyConfig.model_validate_json(r["parameters_json"]) for r in rows]

    def count_traces(self) -> int:
        with self._connect() as conn:
            return int(conn.execute("SELECT COUNT(*) FROM traces").fetchone()[0])

    def backup_to(self, dest_path: Path) -> Path:
        """Create a consistent SQLite backup file (NFR-12)."""
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as src, sqlite3.connect(str(dest_path)) as dst:
            src.backup(dst)
        return dest_path

    @staticmethod
    def restore_from(backup_path: Path, target_path: Path) -> Path:
        """Restore a SQLite database from a backup file into target_path."""
        target_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(backup_path, target_path)
        return target_path
