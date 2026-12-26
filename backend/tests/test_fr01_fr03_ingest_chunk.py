"""Tests for FR-1, FR-2, FR-3: ingestion, deterministic chunking, and immutable index manifests."""

from __future__ import annotations

from pathlib import Path

import pytest

from pipeline.chunker import build_index_id, chunk_corpus, chunk_document
from pipeline.config import REPO_ROOT
from pipeline.corpus import load_corpus, load_document


def test_fr01_ingest_six_post_corpus_metadata() -> None:
    """FR-1: Ingesting the six-post corpus resolves every chunk back to source and heading."""
    docs = load_corpus(REPO_ROOT / "data" / "corpus")
    assert len(docs) == 6
    chunks = chunk_corpus(docs)
    assert len(chunks) > 50
    for c in chunks:
        assert c.source
        assert c.heading
        assert c.page >= 1
        assert c.text.strip()


def test_fr01_reject_path_traversal(tmp_path: Path) -> None:
    """FR-1 / NFR-6: Refuse loading a file outside the corpus directory."""
    outside = tmp_path / "secret.txt"
    outside.write_text("secret", encoding="utf-8")
    base = tmp_path / "corpus"
    base.mkdir()
    with pytest.raises(ValueError, match="outside corpus directory"):
        load_document(outside, base_dir=base)


def test_fr02_chunker_byte_identical_and_boundaries(tmp_path: Path) -> None:
    """FR-2: Running chunker twice produces byte-identical chunks split at paragraph boundaries."""
    doc_path = tmp_path / "fixture.md"
    doc_path.write_text(
        "# Section A\n\n"
        "First complete sentence stays intact here.\n\n"
        "Second complete sentence stays intact here too.\n\n"
        "Third complete sentence stays intact as well.\n",
        encoding="utf-8",
    )
    doc = load_document(doc_path)
    run1 = chunk_document(doc, chunk_size_chars=120, chunk_overlap_chars=20)
    run2 = chunk_document(doc, chunk_size_chars=120, chunk_overlap_chars=20)
    assert [c.model_dump() for c in run1] == [c.model_dump() for c in run2]
    assert len(run1) >= 2
    for ch in run1:
        assert ch.text.strip().endswith(".")


def test_fr02_invalid_chunk_params(tmp_path: Path) -> None:
    doc_path = tmp_path / "small.md"
    doc_path.write_text("Hello world sentence.", encoding="utf-8")
    doc = load_document(doc_path)
    with pytest.raises(ValueError):
        chunk_document(doc, chunk_size_chars=50, chunk_overlap_chars=10)
    with pytest.raises(ValueError):
        chunk_document(doc, chunk_size_chars=200, chunk_overlap_chars=250)


def test_fr03_different_settings_produce_different_index_ids() -> None:
    """FR-3: Two builds with different parameters produce distinct versioned index ids."""
    docs = load_corpus(REPO_ROOT / "data" / "corpus")
    id_a = build_index_id(docs, "v1", 900, 120, "BAAI/bge-small-en-v1.5")
    id_b = build_index_id(docs, "v1", 600, 120, "BAAI/bge-small-en-v1.5")
    id_c = build_index_id(docs, "v1", 900, 120, "BAAI/bge-small-en-v1.5")
    assert id_a != id_b
    assert id_a == id_c
