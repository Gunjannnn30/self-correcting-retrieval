"""Post-deploy smoke test (Section 4.7): asks one question and asserts a citation comes back."""

from __future__ import annotations

import sys

import httpx


def main() -> int:
    base_url = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000").rstrip("/")
    print(f"Smoke testing {base_url} ...")
    with httpx.Client(timeout=30.0) as client:
        h = client.get(f"{base_url}/health")
        h.raise_for_status()
        health = h.json()
        print("Health:", health)
        assert health["status"] == "ok"
        assert health["chunk_count"] > 0

        q = client.post(
            f"{base_url}/query",
            json={"question": "Why does poor data quality cause AI models to fail in production?"},
        )
        q.raise_for_status()
        ans = q.json()
        assert ans.get("trace_id"), "Missing trace_id"
        assert ans.get("passages"), "Missing retrieved passages"
        assert ans.get("answer_sentences"), "Missing answer sentences"
        first_sent = ans["answer_sentences"][0]
        assert first_sent.get("cited_chunk_ids"), "Answer sentence missing citation"
        print(
            f"PASS: trace={ans['trace_id']} status={ans['status']} "
            f"citations={first_sent['cited_chunk_ids']} ret_ms={ans['retrieval_latency_ms']}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
