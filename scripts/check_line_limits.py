"""Mechanical check enforcing NFR-10: no backend module exceeds 400 lines."""

from __future__ import annotations

import sys
from pathlib import Path

LIMIT = 400
PIPELINE_DIR = Path(__file__).resolve().parents[1] / "backend" / "pipeline"


def main() -> int:
    violations: list[tuple[str, int]] = []
    for py_file in sorted(PIPELINE_DIR.glob("*.py")):
        count = len(py_file.read_text(encoding="utf-8").splitlines())
        status = "OK" if count <= LIMIT else "FAIL"
        print(f"  {status:4s} {py_file.name:20s} {count:4d} lines")
        if count > LIMIT:
            violations.append((py_file.name, count))
    if violations:
        print(f"\nFAIL: {len(violations)} module(s) exceed {LIMIT} lines.")
        return 1
    print(f"\nPASS: All backend modules are <= {LIMIT} lines.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
