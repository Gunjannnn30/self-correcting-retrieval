"""Unified answer/judge LLM interface with strict budget enforcement (NFR-4, Section 4.6)."""

from __future__ import annotations

import logging
from dataclasses import dataclass

import httpx

from pipeline.config import Settings

logger = logging.getLogger(__name__)


class BudgetExceededError(RuntimeError):
    """Raised before spending when estimated token or dollar cost exceeds the configured cap."""


@dataclass(frozen=True)
class LLMResponse:
    """Standardized response carrying token count and cost."""

    text: str
    tokens_used: int
    cost_usd: float
    model: str


def estimate_tokens(text: str) -> int:
    """Approximate token count (4 chars/token) for pre-flight budget enforcement."""
    return max(1, (len(text) + 3) // 4)


class LLMClient:
    """Single interface wrapping hosted LLM APIs and deterministic local-grounded mode."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.provider = settings.llm_provider.lower()
        self.api_key = settings.llm_api_key

    def is_hosted(self) -> bool:
        return self.provider in {"openai", "gemini", "anthropic"} and bool(self.api_key)

    def check_budget(self, prompt_text: str, max_output_tokens: int = 350) -> tuple[int, float]:
        """Enforce NFR-4 pre-flight cap instead of reporting overspend afterwards."""
        in_tokens = estimate_tokens(prompt_text)
        est_total = in_tokens + max_output_tokens
        if not self.is_hosted():
            # Local grounded mode uses zero paid tokens/USD, still checks token ceiling.
            if in_tokens > self.settings.max_tokens_per_answer * 8:
                raise BudgetExceededError(
                    f"Prompt too large ({in_tokens} est tokens exceeds safe ceiling)."
                )
            return est_total, 0.0

        est_cost = (in_tokens * 0.15 + max_output_tokens * 0.60) / 1_000_000.0
        if est_total > self.settings.max_tokens_per_answer:
            raise BudgetExceededError(
                f"Estimated tokens ({est_total}) exceed configured cap ({self.settings.max_tokens_per_answer})."
            )
        if est_cost > self.settings.max_cost_usd_per_answer:
            raise BudgetExceededError(
                f"Estimated cost (${est_cost:.5f}) exceeds per-answer cap (${self.settings.max_cost_usd_per_answer:.5f})."
            )
        return est_total, est_cost

    def generate(self, system_prompt: str, user_prompt: str, model: str | None = None) -> LLMResponse:
        """Call the configured hosted provider; raise BudgetExceededError if over cap."""
        target_model = model or self.settings.answer_model
        combined = f"{system_prompt}\n\n{user_prompt}"
        est_tokens, est_cost = self.check_budget(combined)

        if not self.is_hosted():
            raise RuntimeError("No hosted LLM configured; caller should use deterministic local path.")

        if self.provider == "openai":
            return self._call_openai(system_prompt, user_prompt, target_model, est_tokens, est_cost)
        if self.provider == "gemini":
            return self._call_gemini(system_prompt, user_prompt, target_model, est_tokens, est_cost)
        if self.provider == "anthropic":
            return self._call_anthropic(system_prompt, user_prompt, target_model, est_tokens, est_cost)
        raise ValueError(f"Unsupported LLM provider: {self.provider}")

    def _call_openai(
        self, system_prompt: str, user_prompt: str, model: str, est_tokens: int, est_cost: float
    ) -> LLMResponse:
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={
                    "model": model,
                    "temperature": 0.0,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            resp.raise_for_status()
            data = resp.json()
        text = str(data["choices"][0]["message"]["content"])
        usage = data.get("usage", {})
        total_tokens = int(usage.get("total_tokens", est_tokens))
        return LLMResponse(text=text, tokens_used=total_tokens, cost_usd=round(est_cost, 6), model=model)

    def _call_gemini(
        self, system_prompt: str, user_prompt: str, model: str, est_tokens: int, est_cost: float
    ) -> LLMResponse:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                url,
                params={"key": self.api_key or ""},
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                    "generationConfig": {"temperature": 0.0},
                },
            )
            resp.raise_for_status()
            data = resp.json()
        text = str(data["candidates"][0]["content"]["parts"][0]["text"])
        return LLMResponse(text=text, tokens_used=est_tokens, cost_usd=round(est_cost, 6), model=model)

    def _call_anthropic(
        self, system_prompt: str, user_prompt: str, model: str, est_tokens: int, est_cost: float
    ) -> LLMResponse:
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": self.api_key or "",
                    "anthropic-version": "2023-06-01",
                },
                json={
                    "model": model,
                    "max_tokens": 512,
                    "temperature": 0.0,
                    "system": system_prompt,
                    "messages": [{"role": "user", "content": user_prompt}],
                },
            )
            resp.raise_for_status()
            data = resp.json()
        text = str(data["content"][0]["text"])
        usage = data.get("usage", {})
        total_tokens = int(usage.get("input_tokens", 0)) + int(usage.get("output_tokens", 0)) or est_tokens
        return LLMResponse(text=text, tokens_used=total_tokens, cost_usd=round(est_cost, 6), model=model)
