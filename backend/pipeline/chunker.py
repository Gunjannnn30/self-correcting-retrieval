"""Deterministic paragraph- and sentence-boundary chunker with versioned manifests (FR-2, FR-3)."""

from __future__ import annotations

import hashlib
import re
from datetime import UTC, datetime

from pipeline.corpus import hash_documents
from pipeline.models import ChunkRecord, DocumentRecord, IndexManifest

_HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*$")
_PAGE_MARK_RE = re.compile(r"^\[\[PAGE:(\d+)\]\]$")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9“\"'(\[])")


def _split_sentences(paragraph: str) -> list[str]:
    """Split a paragraph into complete sentences without breaking mid-sentence."""
    parts = [p.strip() for p in _SENTENCE_SPLIT_RE.split(paragraph.strip()) if p.strip()]
    return parts if parts else ([paragraph.strip()] if paragraph.strip() else [])


def _extract_sections(doc: DocumentRecord) -> list[tuple[str, int, str]]:
    """Return ordered (heading, page, paragraph_text) units without altering source wording."""
    heading = doc.title
    page = 1
    units: list[tuple[str, int, str]] = []
    buffer: list[str] = []

    def flush() -> None:
        if buffer:
            para = "\n".join(buffer).strip()
            if para:
                units.append((heading, page, para))
            buffer.clear()

    for raw_line in doc.text.splitlines():
        stripped = raw_line.strip()
        if not stripped:
            flush()
            continue
        page_match = _PAGE_MARK_RE.match(stripped)
        if page_match:
            flush()
            page = int(page_match.group(1))
            continue
        heading_match = _HEADING_RE.match(stripped)
        if heading_match:
            flush()
            heading = heading_match.group(2).strip()
            continue
        buffer.append(raw_line.rstrip())
    flush()
    return units


def chunk_document(
    doc: DocumentRecord,
    chunk_size_chars: int = 900,
    chunk_overlap_chars: int = 120,
) -> list[ChunkRecord]:
    """Chunk one document deterministically respecting paragraph and sentence boundaries."""
    if chunk_size_chars < 100:
        raise ValueError("chunk_size_chars must be at least 100")
    if chunk_overlap_chars < 0 or chunk_overlap_chars >= chunk_size_chars:
        raise ValueError("chunk_overlap_chars must be >= 0 and < chunk_size_chars")

    units = _extract_sections(doc)
    if not units:
        return []

    # Expand oversized paragraphs only at sentence boundaries.
    segments: list[tuple[str, int, str]] = []
    for heading, page, para in units:
        if len(para) <= chunk_size_chars:
            segments.append((heading, page, para))
        else:
            sents = _split_sentences(para)
            current = ""
            for sent in sents:
                candidate = f"{current} {sent}".strip() if current else sent
                if len(candidate) <= chunk_size_chars or not current:
                    current = candidate
                else:
                    segments.append((heading, page, current))
                    current = sent
            if current:
                segments.append((heading, page, current))

    raw_chunks: list[tuple[str, int, str]] = []
    current_parts: list[str] = []
    current_len = 0
    current_heading = segments[0][0]
    current_page = segments[0][1]

    for heading, page, seg in segments:
        sep = 2 if current_parts else 0
        if current_parts and current_len + sep + len(seg) > chunk_size_chars:
            raw_chunks.append((current_heading, current_page, "\n\n".join(current_parts)))
            # Carry tail paragraphs/sentences as overlap while staying deterministic.
            overlap_parts: list[str] = []
            overlap_len = 0
            for prev in reversed(current_parts):
                if overlap_len + len(prev) > chunk_overlap_chars and overlap_parts:
                    break
                if len(prev) <= chunk_overlap_chars or not overlap_parts:
                    if len(prev) <= chunk_overlap_chars:
                        overlap_parts.insert(0, prev)
                        overlap_len += len(prev) + (2 if len(overlap_parts) > 1 else 0)
                    else:
                        sents = _split_sentences(prev)
                        tail = sents[-1]
                        if len(tail) <= chunk_overlap_chars * 1.5:
                            overlap_parts.insert(0, tail)
                            overlap_len += len(tail)
                        break
            current_parts = overlap_parts
            current_len = sum(len(p) for p in current_parts) + max(0, (len(current_parts) - 1) * 2)
            current_heading = heading
            current_page = page

        if not current_parts:
            current_heading = heading
            current_page = page
        current_parts.append(seg)
        current_len += (2 if len(current_parts) > 1 else 0) + len(seg)

    if current_parts:
        raw_chunks.append((current_heading, current_page, "\n\n".join(current_parts)))

    short_prefix = doc.doc_id[:28].rstrip("-")
    records: list[ChunkRecord] = []
    for idx, (heading, page, text) in enumerate(raw_chunks, start=1):
        chunk_id = f"{short_prefix}-{idx:03d}"
        records.append(
            ChunkRecord(
                chunk_id=chunk_id,
                doc_id=doc.doc_id,
                title=doc.title,
                source=doc.source,
                heading=heading,
                page=page,
                position=idx,
                text=text,
                char_count=len(text),
            )
        )

    for i, rec in enumerate(records):
        if i > 0:
            rec.neighbour_prev_id = records[i - 1].chunk_id
        if i + 1 < len(records):
            rec.neighbour_next_id = records[i + 1].chunk_id
    return records


def chunk_corpus(
    docs: list[DocumentRecord],
    chunk_size_chars: int = 900,
    chunk_overlap_chars: int = 120,
) -> list[ChunkRecord]:
    """Deterministically chunk all documents in sorted doc_id order."""
    chunks: list[ChunkRecord] = []
    for doc in sorted(docs, key=lambda d: d.doc_id):
        chunks.extend(
            chunk_document(doc, chunk_size_chars=chunk_size_chars, chunk_overlap_chars=chunk_overlap_chars)
        )
    return chunks


def build_index_id(
    docs: list[DocumentRecord],
    chunker_version: str,
    chunk_size_chars: int,
    chunk_overlap_chars: int,
    embedding_model: str,
) -> str:
    """Compute a deterministic content-addressed index ID (FR-3)."""
    doc_hashes = hash_documents(docs)
    payload = "|".join(
        [
            chunker_version,
            str(chunk_size_chars),
            str(chunk_overlap_chars),
            embedding_model,
            ",".join(f"{k}:{v}" for k, v in sorted(doc_hashes.items())),
        ]
    )
    digest = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:12]
    return f"idx-{digest}"


def build_manifest(
    docs: list[DocumentRecord],
    chunks: list[ChunkRecord],
    chunker_version: str,
    chunk_size_chars: int,
    chunk_overlap_chars: int,
    embedding_model: str,
    embedding_dim: int,
) -> IndexManifest:
    """Construct an immutable IndexManifest for a corpus build."""
    return IndexManifest(
        index_id=build_index_id(
            docs=docs,
            chunker_version=chunker_version,
            chunk_size_chars=chunk_size_chars,
            chunk_overlap_chars=chunk_overlap_chars,
            embedding_model=embedding_model,
        ),
        chunker_version=chunker_version,
        chunk_size_chars=chunk_size_chars,
        chunk_overlap_chars=chunk_overlap_chars,
        embedding_model=embedding_model,
        embedding_dim=embedding_dim,
        document_count=len(docs),
        chunk_count=len(chunks),
        doc_hashes=hash_documents(docs),
        built_at=datetime.now(UTC),
    )
