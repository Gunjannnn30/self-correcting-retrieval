"""Tests for FR-9..FR-12: citations, support checking, abstention, and trace recording."""

from __future__ import annotations

import pytest

from pipeline.answer import AnswerService, parse_llm_cited_output, validate_citations
from pipeline.config import Settings
from pipeline.judge import SupportChecker, judge_claim, split_claims
from pipeline.llm import BudgetExceededError, LLMClient
from pipeline.models import AnswerSentence, JudgeAuditCase, QueryRequest, StageScore
from pipeline.service import AppService


def test_fr09_reject_uncited_and_unknown_citations() -> None:
    """FR-9: Parser rejects uncited sentences or passage ids that were not retrieved."""
    bad = [AnswerSentence(sentence="Floating claim.", cited_chunk_ids=[])]
    with pytest.raises(ValueError, match="Uncited"):
        validate_citations(bad, {"c1"})
    unknown = [AnswerSentence(sentence="Fake ref.", cited_chunk_ids=["missing"])]
    with pytest.raises(ValueError, match="non-retrieved"):
        validate_citations(unknown, {"c1"})

    stage = StageScore(
        passage_number=1, chunk_id="c1", source="a.md", title="A", heading="H",
        page=1, text="hello", final_rank=1, final_score=0.9,
    )
    parsed = parse_llm_cited_output("Supported fact here. [1]", [stage])
    assert parsed[0].cited_chunk_ids == ["c1"]
    with pytest.raises(ValueError, match="uncited"):
        parse_llm_cited_output("No bracket citation here.", [stage])


def test_fr10_support_checker_ten_known_claims() -> None:
    """FR-10: On ten fixture claims with known labels, checker matches at least nine."""
    passage = (
        "More than 80% of AI projects fail to reach meaningful production deployment. "
        "Gartner estimates organizations lose 12.9 million annually due to poor data quality. "
        "Clean training splits prevent data leakage and keep validation metrics honest."
    )
    fixtures = [
        ("More than 80% of AI projects fail to reach meaningful production deployment.", "supported"),
        ("Gartner estimates organizations lose 12.9 million annually due to poor data quality.", "supported"),
        ("Clean training splits prevent data leakage and keep validation metrics honest.", "supported"),
        ("More than 80% of AI projects fail before reaching production.", "supported"),
        ("Organizations lose 12.9 million annually due to poor data quality and weak server cooling.", "partly_supported"),
        ("Clean training splits prevent data leakage across Kubernetes clusters worldwide.", "partly_supported"),
        ("Only 15% of AI projects fail to reach production deployment.", "unsupported"),
        ("Gartner estimates losses of 999 million annually for software teams.", "unsupported"),
        ("Spotify recommends songs using whale audio telemetry.", "unsupported"),
        ("Buffer overflows always require manual assembly rewrites in Rust.", "unsupported"),
    ]
    hits = 0
    for claim, expected in fixtures:
        verdict, span, _reason = judge_claim(claim, passage)
        if verdict == expected:
            hits += 1
        assert isinstance(span, str)
    assert hits >= 9


def test_fr11_drops_unsupported_and_abstains_when_empty() -> None:
    """FR-11: Bad sentence is dropped; answer with no surviving sentence returns abstention."""
    checker = SupportChecker()
    passage = StageScore(
        passage_number=1, chunk_id="c1", source="a.md", title="A", heading="H",
        page=1, text="More than 80% of AI projects fail to reach production.",
        final_rank=1, final_score=0.9,
    )
    sents = [
        AnswerSentence(
            sentence="More than 80% of AI projects fail to reach production.",
            cited_chunk_ids=["c1"], cited_passage_numbers=[1],
        ),
        AnswerSentence(
            sentence="Only 5% of startups ever write unit tests.",
            cited_chunk_ids=["c1"], cited_passage_numbers=[1],
        ),
    ]
    kept, dropped, trust = checker.check_answer(sents, [passage])
    assert len(kept) == 1
    assert len(dropped) == 1
    assert trust == 0.5

    kept_none, dropped_all, trust_zero = checker.check_answer([sents[1]], [passage])
    assert kept_none == []
    assert len(dropped_all) == 1
    assert trust_zero == 0.0


def test_fr12_trace_recorded_and_retrievable(tmp_service: AppService) -> None:
    """FR-12: Every query response returns a trace id resolving to stages and claims."""
    resp = tmp_service.answer_query(QueryRequest(question="What percentage of AI projects fail?"))
    trace = tmp_service.db.get_trace(resp.trace_id)
    assert trace is not None
    assert trace.trace_id == resp.trace_id
    assert len(trace.stages) == len(resp.passages)
    assert trace.index_id == resp.index_id


def test_judge_calibration_audit_and_budget_cap() -> None:
    """Section 8.4 & NFR-4: Audit reports per-class agreement; budget cap blocks overspend."""
    checker = SupportChecker()
    cases = [
        JudgeAuditCase(
            case_id="1", sentence="AI models fail without clean data.",
            passage_text="AI models fail without clean data.", chunk_id="c1", expected_verdict="supported",
        ),
        JudgeAuditCase(
            case_id="2", sentence="Bananas grow on Mars.",
            passage_text="AI models fail without clean data.", chunk_id="c1", expected_verdict="unsupported",
        ),
    ]
    report = checker.run_calibration_audit(cases)
    assert report.passed is True
    assert report.overall_agreement == 1.0

    # NFR-4: enforce cap before spending on hosted provider.
    low_cap = Settings(
        llm_provider="openai",
        llm_api_key="fake-test-key",
        max_tokens_per_answer=10,
    )
    client = LLMClient(low_cap)
    with pytest.raises(BudgetExceededError):
        client.check_budget("A" * 500, max_output_tokens=200)
    assert split_claims("One. Two.") == ["One.", "Two."]
    assert AnswerService(LLMClient(Settings())).generate("hi", []) == ([], 0, 0.0)
