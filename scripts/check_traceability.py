"""Mechanical traceability check (Section 3.4): every FR/NFR maps to at least one test."""

from __future__ import annotations

import re
import sys
from pathlib import Path

TESTS_DIR = Path(__file__).resolve().parents[1] / "backend" / "tests"
EXPECTED_IDS = [f"FR{i:02d}" for i in range(1, 23)] + [f"NFR{i:02d}" for i in range(1, 15)]


def main() -> int:
    corpus = "\n".join(p.read_text(encoding="utf-8") for p in sorted(TESTS_DIR.glob("test_*.py")))
    upper = corpus.upper().replace("-", "")
    missing = [rid for rid in EXPECTED_IDS if not re.search(rf"(?<![A-Z0-9]){rid}(?![0-9])", upper)]
    if missing:
        print(f"FAIL: Missing test traceability for: {', '.join(missing)}")
        return 1
    print(f"PASS: All {len(EXPECTED_IDS)} FR/NFR requirements referenced in test suite.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
