"""Runtime configuration, paths, budgets, and hard loop caps."""

from __future__ import annotations

import os
from pathlib import Path

from pydantic import BaseModel, Field

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CORPUS_DIR = REPO_ROOT / "data" / "corpus"
DEFAULT_STRATEGIES_DIR = REPO_ROOT / "data" / "strategies"
DEFAULT_EVAL_DIR = REPO_ROOT / "data" / "eval"
DEFAULT_RUNTIME_DIR = REPO_ROOT / "data" / "runtime"
DEFAULT_RESULTS_DIR = REPO_ROOT / "results"


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return int(raw)


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return float(raw)


class Settings(BaseModel):
    """Typed, immutable settings loaded from environment variables."""

    # Paths
    corpus_dir: Path = Field(default_factory=lambda: Path(os.getenv("CORPUS_DIR", str(DEFAULT_CORPUS_DIR))))
    strategies_dir: Path = Field(default_factory=lambda: Path(os.getenv("STRATEGIES_DIR", str(DEFAULT_STRATEGIES_DIR))))
    eval_dir: Path = Field(default_factory=lambda: Path(os.getenv("EVAL_DIR", str(DEFAULT_EVAL_DIR))))
    runtime_dir: Path = Field(default_factory=lambda: Path(os.getenv("RUNTIME_DIR", str(DEFAULT_RUNTIME_DIR))))
    results_dir: Path = Field(default_factory=lambda: Path(os.getenv("RESULTS_DIR", str(DEFAULT_RESULTS_DIR))))
    sqlite_path: Path = Field(
        default_factory=lambda: Path(os.getenv("SQLITE_PATH", str(DEFAULT_RUNTIME_DIR / "audit.sqlite3")))
    )
    qdrant_path: Path = Field(
        default_factory=lambda: Path(os.getenv("QDRANT_PATH", str(DEFAULT_RUNTIME_DIR / "qdrant")))
    )
    qdrant_url: str | None = Field(default_factory=lambda: os.getenv("QDRANT_URL") or None)
    qdrant_api_key: str | None = Field(default_factory=lambda: os.getenv("QDRANT_API_KEY") or None)

    # Models (Section 4.6)
    embedding_model: str = Field(default_factory=lambda: os.getenv("EMBEDDING_MODEL", "BAAI/bge-small-en-v1.5"))
    embedding_dim: int = Field(default_factory=lambda: _env_int("EMBEDDING_DIM", 384))
    reranker_model: str = Field(
        default_factory=lambda: os.getenv("RERANKER_MODEL", "Xenova/ms-marco-MiniLM-L-6-v2")
    )
    use_model_fallback: bool = Field(
        default_factory=lambda: os.getenv("USE_MODEL_FALLBACK", "false").lower() == "true"
    )

    # LLM interface (Table 9: hosted models behind one interface, local grounded default)
    llm_provider: str = Field(default_factory=lambda: os.getenv("LLM_PROVIDER", "local-grounded"))
    answer_model: str = Field(default_factory=lambda: os.getenv("ANSWER_MODEL", "local-grounded-v1"))
    judge_model: str = Field(default_factory=lambda: os.getenv("JUDGE_MODEL", "local-entailment-v1"))
    llm_api_key: str | None = Field(
        default_factory=lambda: (
            os.getenv("LLM_API_KEY")
            or os.getenv("OPENAI_API_KEY")
            or os.getenv("GEMINI_API_KEY")
            or os.getenv("ANTHROPIC_API_KEY")
            or None
        )
    )
    prompt_template_version: str = Field(
        default_factory=lambda: os.getenv("PROMPT_TEMPLATE_VERSION", "cited-v1")
    )

    # Chunker defaults (FR-2)
    chunk_size_chars: int = Field(default_factory=lambda: _env_int("CHUNK_SIZE_CHARS", 900))
    chunk_overlap_chars: int = Field(default_factory=lambda: _env_int("CHUNK_OVERLAP_CHARS", 120))
    chunker_version: str = "deterministic-para-v1"

    # Budgets & SLOs (Table 3, NFR-1, NFR-4)
    max_tokens_per_answer: int = Field(default_factory=lambda: _env_int("MAX_TOKENS_PER_ANSWER", 1500))
    max_cost_usd_per_answer: float = Field(default_factory=lambda: _env_float("MAX_COST_USD_PER_ANSWER", 0.05))
    max_total_budget_usd: float = Field(default_factory=lambda: _env_float("MAX_TOTAL_BUDGET_USD", 20.0))
    retrieval_p95_target_ms: float = Field(default_factory=lambda: _env_float("RETRIEVAL_P95_TARGET_MS", 400.0))
    end_to_end_p95_target_ms: float = Field(default_factory=lambda: _env_float("E2E_P95_TARGET_MS", 4000.0))
    max_query_length: int = 5000

    # Self-correction loop caps (FR-21, Section 5.6, 5.8, 8.3, 8.4)
    max_candidates_per_signature_per_run: int = 5
    max_proposals_per_day: int = 20
    max_accepted_changes_per_week: int = 2
    cooldown_consecutive_rejections: int = 3
    cooldown_days: int = 7
    max_suite_size: int = 200
    max_slice_drop: float = 0.03
    max_holdout_drop: float = 0.02
    min_judge_agreement: float = 0.80
    bootstrap_resamples: int = 1000
    trust_score_threshold: float = 0.90
    shadow_timeout_seconds: float = 900.0

    # Served defaults
    default_strategy: str = Field(default_factory=lambda: os.getenv("DEFAULT_STRATEGY", "hybrid_rrf"))
    cors_origins: str = Field(default_factory=lambda: os.getenv("CORS_ORIGINS", "*"))
    api_read_key: str | None = Field(default_factory=lambda: os.getenv("API_READ_KEY") or None)
    api_admin_key: str | None = Field(default_factory=lambda: os.getenv("API_ADMIN_KEY") or None)
    log_level: str = Field(default_factory=lambda: os.getenv("LOG_LEVEL", "INFO"))

    def ensure_dirs(self) -> None:
        """Create required runtime and results directories."""
        self.runtime_dir.mkdir(parents=True, exist_ok=True)
        self.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        self.results_dir.mkdir(parents=True, exist_ok=True)
