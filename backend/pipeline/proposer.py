"""Closed-catalogue single-change proposer (Section 5.4, Appendix B, FR-17)."""

from __future__ import annotations

import hashlib

from pipeline.models import (
    CatalogueEntry,
    FailureSignature,
    ProposalRecord,
    QuestionEvalOutcome,
    StrategyConfig,
)
from pipeline.strategies import PERMITTED_REPAIRS, StrategyRegistry

_PRIMARY_METRIC: dict[FailureSignature, str] = {
    "retrieval_miss": "mrr_at_10",
    "ranking_miss": "mrr_at_10",
    "chunk_boundary": "support_rate",
    "generation_failure": "support_rate",
    "label_fault": "none",
}

_CHANGE_REASONS: dict[CatalogueEntry, str] = {
    "hybrid_fused": "Dense-only or sparse-only missed gold passages; combine dense and BM25 with RRF.",
    "sparse_only": "Rare exact terms missed by dense vectors; test BM25 sparse ranking.",
    "query_expansion": "Vocabulary mismatch hid gold passages; expand query with domain synonyms.",
    "neighbour_expansion": "Supporting facts spanned adjacent chunks; include previous and next chunk.",
    "hybrid_rerank": "Gold passage appeared in top 10 below rank 3; rerank top candidates with cross-encoder.",
    "metadata_filter": "Failures concentrated in one document; test section/source filtering.",
    "question_decomposition": "Multi-part question required separate evidence pieces.",
    "dense_only": "Baseline dense semantic retrieval.",
}


def compute_evidence_key(index_id: str, suite_size: int, failing_ids: list[str]) -> str:
    """Hash current evidence so rejected candidates aren't retried unless evidence changes."""
    payload = f"{index_id}|{suite_size}|{','.join(sorted(failing_ids))}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:12]


class RepairProposer:
    """Selects exactly one catalogue-permitted repair candidate per failure signature."""

    def __init__(self, registry: StrategyRegistry) -> None:
        self.registry = registry

    def propose(
        self,
        signature: FailureSignature,
        target_slice: str,
        failing_batch: list[QuestionEvalOutcome],
        current_strategy: StrategyConfig,
        index_id: str,
        suite_size: int,
        rejected_keys: set[tuple[str, str, str]],
        max_candidates: int = 5,
    ) -> list[ProposalRecord]:
        """Return ordered single-change proposals strictly within Appendix B catalogue."""
        if signature == "label_fault":
            return []

        permitted = PERMITTED_REPAIRS.get(signature, [])
        if not permitted:
            return []

        failing_ids = [o.question_id for o in failing_batch]
        evidence_key = compute_evidence_key(index_id, suite_size, failing_ids)
        proposals: list[ProposalRecord] = []

        for entry in permitted:
            matching = self.registry.get_by_catalogue(entry)
            for candidate in matching:
                if (
                    candidate.name == current_strategy.name
                    and candidate.version == current_strategy.version
                ):
                    continue
                # Skip identical parameters so we never propose a no-op.
                if (
                    candidate.mode == current_strategy.mode
                    and candidate.rerank_enabled == current_strategy.rerank_enabled
                    and candidate.query_expansion == current_strategy.query_expansion
                    and candidate.neighbour_expansion == current_strategy.neighbour_expansion
                    and candidate.question_decomposition == current_strategy.question_decomposition
                    and candidate.rerank_top_n == current_strategy.rerank_top_n
                    and candidate.top_k == current_strategy.top_k
                ):
                    continue

                dedup_key = (signature, f"{candidate.name}:{candidate.version}", evidence_key)
                if dedup_key in rejected_keys:
                    continue

                change_summary = f"Switch {current_strategy.name} -> {candidate.name} ({entry})"
                reason = (
                    f"{_CHANGE_REASONS[entry]} "
                    f"Evidence: {len(failing_ids)} {signature.replace('_', ' ')} failure(s) "
                    f"in slice '{target_slice}'."
                )
                proposals.append(
                    ProposalRecord(
                        signature=signature,
                        target_slice=target_slice,
                        failing_question_ids=failing_ids,
                        expected_metric=_PRIMARY_METRIC[signature],
                        catalogue_entry=entry,
                        candidate_strategy=candidate.model_copy(
                            update={"parent_version": f"{current_strategy.name}@{current_strategy.version}"}
                        ),
                        change_summary=change_summary,
                        reason=reason,
                        evidence_key=evidence_key,
                    )
                )
                if len(proposals) >= max_candidates:
                    return proposals

        return proposals
