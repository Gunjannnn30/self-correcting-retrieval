"""Claim splitter, support judge with quoted spans, abstention, and calibration audit (FR-10, FR-11)."""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime

from pipeline.models import (
    AnswerSentence,
    ClaimCheck,
    JudgeAuditCase,
    JudgeAuditReport,
    StageScore,
    Verdict,
)
from pipeline.sparse import tokenize

_SENT_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")
_NUM_RE = re.compile(r"\b\d+(?:[.,]\d+)?%?\b")


def split_claims(text: str) -> list[str]:
    """Split a paragraph or answer into individual claim sentences."""
    return [s.strip() for s in _SENT_SPLIT_RE.split(text.strip()) if s.strip()]


def _normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower()).strip()


def _best_quoted_span(claim: str, passage_text: str) -> tuple[str, float, float, int]:
    """Find the single sentence in passage_text that best supports claim."""
    c_toks = set(tokenize(claim, remove_stopwords=True))
    if not c_toks:
        return "", 0.0, 0.0, 0

    norm_claim = _normalize(claim).rstrip(".")
    norm_passage = _normalize(passage_text)
    if norm_claim and norm_claim in norm_passage:
        return claim.strip(), 1.0, 1.0, len(c_toks)

    candidates = split_claims(passage_text) or [passage_text.strip()]
    best_span = ""
    best_overlap = 0.0
    best_num_match = 1.0
    best_shared = 0
    c_nums = set(_NUM_RE.findall(claim))

    for span in candidates:
        s_toks = set(tokenize(span, remove_stopwords=True))
        if not s_toks:
            continue
        shared = len(c_toks & s_toks)
        overlap = shared / len(c_toks)
        s_nums = set(_NUM_RE.findall(span))
        num_match = (len(c_nums & s_nums) / len(c_nums)) if c_nums else 1.0
        combined = 0.8 * overlap + 0.2 * num_match
        if combined > (0.8 * best_overlap + 0.2 * best_num_match):
            best_overlap = overlap
            best_num_match = num_match
            best_shared = shared
            best_span = span.strip()

    return best_span[:280], round(best_overlap, 4), round(best_num_match, 4), best_shared


def judge_claim(
    sentence: str,
    cited_text: str,
) -> tuple[Verdict, str, str]:
    """Judge one claim against ONLY its cited passage text (Table 6 contract)."""
    if not cited_text.strip():
        return "unsupported", "", "Cited passage is empty."

    span, overlap, num_match, shared = _best_quoted_span(sentence, cited_text)

    # Numeric contradiction check: if claim introduces specific numbers absent from passage, fail strictly.
    c_nums = set(_NUM_RE.findall(sentence))
    if c_nums and num_match < 0.5:
        return (
            "unsupported",
            span,
            "Numbers in the claim do not match the cited passage.",
        )

    if overlap >= 0.72 and num_match >= 0.8:
        return (
            "supported",
            span,
            "Passage directly states the claim with matching key facts.",
        )
    if overlap >= 0.28 and shared >= 2:
        return (
            "partly_supported",
            span,
            "Passage covers part of the claim, but wording or detail goes further.",
        )
    return (
        "unsupported",
        span,
        "Cited passage does not state this claim.",
    )


class SupportChecker:
    """Checks every answer sentence against its cited passage and drops unsupported claims."""

    def check_answer(
        self,
        answer_sentences: list[AnswerSentence],
        passages: list[StageScore],
    ) -> tuple[list[ClaimCheck], list[ClaimCheck], float]:
        """Return (kept_claims, dropped_claims, trust_score)."""
        passage_map = {p.chunk_id: p.text for p in passages}
        kept: list[ClaimCheck] = []
        dropped: list[ClaimCheck] = []

        for ans in answer_sentences:
            combined_cited = "\n\n".join(
                passage_map[cid] for cid in ans.cited_chunk_ids if cid in passage_map
            )
            verdict, span, reason = judge_claim(ans.sentence, combined_cited)
            record = ClaimCheck(
                sentence=ans.sentence,
                cited_chunk_ids=ans.cited_chunk_ids,
                cited_passage_numbers=ans.cited_passage_numbers,
                verdict=verdict,
                quoted_span=span,
                reason=reason,
                dropped=(verdict == "unsupported"),
            )
            if record.dropped:
                dropped.append(record)
            else:
                kept.append(record)

        total = len(kept) + len(dropped)
        if total == 0:
            return [], [], 0.0
        fully_supported = sum(1 for c in kept if c.verdict == "supported")
        trust_score = round(fully_supported / total, 4)
        return kept, dropped, trust_score

    def run_calibration_audit(
        self,
        cases: list[JudgeAuditCase],
        judge_model: str = "local-entailment-v1",
        min_agreement: float = 0.80,
    ) -> JudgeAuditReport:
        """Audit judge agreement per class against human-labelled claims (Section 8.4)."""
        class_totals: dict[str, int] = {"supported": 0, "partly_supported": 0, "unsupported": 0}
        class_hits: dict[str, int] = {"supported": 0, "partly_supported": 0, "unsupported": 0}
        disagreements: list[JudgeAuditCase] = []
        agreed_count = 0

        for case in cases:
            pred, span, _reason = judge_claim(case.sentence, case.passage_text)
            agreed = pred == case.expected_verdict
            class_totals[case.expected_verdict] = class_totals.get(case.expected_verdict, 0) + 1
            if agreed:
                class_hits[case.expected_verdict] = class_hits.get(case.expected_verdict, 0) + 1
                agreed_count += 1
            else:
                disagreements.append(
                    case.model_copy(
                        update={
                            "predicted_verdict": pred,
                            "quoted_span": span,
                            "agreed": False,
                        }
                    )
                )

        total = len(cases)
        overall = round((agreed_count / total) if total else 0.0, 4)
        per_class = {
            k: round((class_hits[k] / class_totals[k]) if class_totals[k] else 0.0, 4)
            for k in ("supported", "partly_supported", "unsupported")
        }
        passed = overall >= min_agreement
        return JudgeAuditReport(
            audit_id=f"audit-{uuid.uuid4().hex[:8]}",
            judge_model=judge_model,
            total_cases=total,
            overall_agreement=overall,
            per_class_agreement=per_class,
            disagreements=disagreements,
            passed=passed,
            status="trusted" if passed else "provisional",
            created_at=datetime.now(UTC),
        )
