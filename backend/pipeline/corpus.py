"""Corpus loader for Markdown, plain text, and PDF files (FR-1)."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path

from pypdf import PdfReader

from pipeline.models import DocumentRecord

SUPPORTED_EXTENSIONS = {".md", ".markdown", ".txt", ".pdf"}
_FRONTMATTER_RE = re.compile(r"^---\s*\n(.*?)\n---\s*\n?", re.DOTALL)


def _parse_frontmatter(raw: str) -> tuple[dict[str, str], str]:
    """Extract simple YAML-style key: value frontmatter without mutating body text."""
    match = _FRONTMATTER_RE.match(raw)
    if not match:
        return {}, raw
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        if ":" in line:
            key, val = line.split(":", 1)
            meta[key.strip().lower()] = val.strip().strip('"').strip("'")
    return meta, raw[match.end() :]


def _safe_doc_id(path: Path) -> str:
    stem = path.stem.lower()
    cleaned = re.sub(r"[^a-z0-9]+", "-", stem).strip("-")
    return cleaned or "doc"


def load_pdf(path: Path) -> tuple[str, int]:
    """Extract text from a text-layered PDF; raise ValueError if no text layer exists."""
    reader = PdfReader(str(path))
    pages: list[str] = []
    for idx, page in enumerate(reader.pages, start=1):
        extracted = (page.extract_text() or "").strip()
        if extracted:
            pages.append(f"\n[[PAGE:{idx}]]\n{extracted}")
    joined = "\n\n".join(pages).strip()
    if not joined:
        raise ValueError(f"PDF '{path.name}' has no extractable text layer (scanned PDFs are out of scope).")
    return joined, len(reader.pages)


def load_document(path: Path, base_dir: Path | None = None) -> DocumentRecord:
    """Load a single document safely from disk without changing its text content."""
    resolved = path.resolve()
    if base_dir is not None:
        base_resolved = base_dir.resolve()
        if not resolved.is_relative_to(base_resolved):
            raise ValueError(f"Refusing to load path outside corpus directory: {path.name}")
    if not resolved.is_file():
        raise FileNotFoundError(f"Document not found: {resolved}")
    suffix = resolved.suffix.lower()
    if suffix not in SUPPORTED_EXTENSIONS:
        raise ValueError(f"Unsupported corpus file type '{suffix}' for {resolved.name}")

    title = resolved.stem.replace("-", " ").replace("_", " ").strip()
    date = ""
    url = ""
    page_count = 1

    if suffix == ".pdf":
        body, page_count = load_pdf(resolved)
    else:
        raw = resolved.read_text(encoding="utf-8")
        meta, body = _parse_frontmatter(raw)
        title = meta.get("title", title)
        date = meta.get("date", "")
        url = meta.get("url", "")

    return DocumentRecord(
        doc_id=_safe_doc_id(resolved),
        title=title,
        source=resolved.name,
        date=date,
        url=url,
        text=body,
        page_count=page_count,
    )


def load_corpus(corpus_dir: Path) -> list[DocumentRecord]:
    """Load all supported files in deterministic sorted filename order."""
    if not corpus_dir.is_dir():
        raise FileNotFoundError(f"Corpus directory not found: {corpus_dir}")
    files = sorted(
        p for p in corpus_dir.iterdir() if p.is_file() and p.suffix.lower() in SUPPORTED_EXTENSIONS
    )
    if not files:
        raise ValueError(f"No supported documents found in {corpus_dir}")
    return [load_document(f, base_dir=corpus_dir) for f in files]


def hash_documents(docs: list[DocumentRecord]) -> dict[str, str]:
    """Compute stable SHA-256 hashes per source document for index manifests."""
    return {
        doc.source: hashlib.sha256(doc.text.encode("utf-8")).hexdigest()[:16]
        for doc in sorted(docs, key=lambda d: d.source)
    }
