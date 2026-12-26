"""File-driven strategy registry and Appendix B catalogue enforcement (FR-8)."""

from __future__ import annotations

import json
from pathlib import Path

from pipeline.models import CatalogueEntry, FailureSignature, StrategyConfig

# Closed catalogue of permitted repairs per failure signature (Table 11 + Appendix B).
PERMITTED_REPAIRS: dict[FailureSignature, list[CatalogueEntry]] = {
    "retrieval_miss": [
        "hybrid_fused",
        "sparse_only",
        "query_expansion",
        "neighbour_expansion",
        "metadata_filter",
    ],
    "ranking_miss": [
        "hybrid_rerank",
        "metadata_filter",
    ],
    "chunk_boundary": [
        "neighbour_expansion",
        "query_expansion",
    ],
    "generation_failure": [
        "hybrid_rerank",
        "neighbour_expansion",
    ],
    "label_fault": [],
}


class StrategyRegistry:
    """Loads, validates, and versions named strategies from config files without code changes."""

    def __init__(self, strategies_dir: Path) -> None:
        self.strategies_dir = strategies_dir
        self._strategies: dict[str, StrategyConfig] = {}
        self.reload()

    def reload(self) -> None:
        """Load all *.json strategy files in sorted order; invalid files raise immediately."""
        loaded: dict[str, StrategyConfig] = {}
        if not self.strategies_dir.is_dir():
            raise FileNotFoundError(f"Strategies directory not found: {self.strategies_dir}")
        for path in sorted(self.strategies_dir.glob("*.json")):
            raw = json.loads(path.read_text(encoding="utf-8"))
            cfg = StrategyConfig.model_validate(raw)
            if cfg.name in loaded:
                raise ValueError(f"Duplicate strategy name '{cfg.name}' in {path.name}")
            loaded[cfg.name] = cfg
        self._strategies = loaded

    def register_runtime(self, cfg: StrategyConfig) -> None:
        """Register a versioned candidate or accepted strategy (validated by Pydantic)."""
        self._strategies[cfg.name] = cfg

    def list_all(self) -> list[StrategyConfig]:
        """Return all registered strategies sorted by name."""
        return [self._strategies[k] for k in sorted(self._strategies)]

    def get(self, name: str) -> StrategyConfig:
        """Fetch a strategy by name or raise KeyError."""
        if name not in self._strategies:
            available = ", ".join(sorted(self._strategies))
            raise KeyError(f"Unknown strategy '{name}'. Available: {available}")
        return self._strategies[name]

    def has(self, name: str) -> bool:
        return name in self._strategies

    def get_by_catalogue(self, entry: CatalogueEntry) -> list[StrategyConfig]:
        """Return all strategies matching a given Appendix B catalogue entry."""
        return [cfg for cfg in self.list_all() if cfg.catalogue_entry == entry]

    def save_strategy_file(self, cfg: StrategyConfig) -> Path:
        """Persist a new strategy configuration file to disk."""
        self.strategies_dir.mkdir(parents=True, exist_ok=True)
        path = self.strategies_dir / f"{cfg.name}.json"
        path.write_text(json.dumps(cfg.model_dump(), indent=2), encoding="utf-8")
        self._strategies[cfg.name] = cfg
        return path
