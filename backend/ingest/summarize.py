"""Write a story summary with Groq, check it, repair once, else fall back (FR-S1, S5, S6).

verified    passed the checker on the first try
repaired    failed, got the exact failures back, passed on the retry
unverified  failed twice (or the model was unavailable): show the best source's
            headline only, never the text that failed the check
"""

import json
import os
import time
from dataclasses import dataclass, field

from ingest.checker import TOPICS, CheckReport, check

MAX_SOURCES = 8          # per prompt; enough coverage, keeps tokens under Groq's 8K/min
SOURCE_CHARS = 500

SYSTEM = f"""You write short, factual news summaries from numbered sources.

Rules:
- Use ONLY facts stated in the sources. No outside knowledge, no speculation.
- Every bullet lists, in "citations", the numbers of the sources that state it.
- Copy names and numbers exactly as the sources write them.
- Plain, neutral wording. No hype, no filler, no rhetorical questions.
- headline: at most 90 characters, says what happened.
- bullets: 2 to 4 bullets (1 if there is only one source), each at most 250 characters,
  most important fact first. If sources disagree, say so and cite each side.
- topic: one of {sorted(TOPICS)}.

Reply with JSON only:
{{"headline": str, "topic": str, "bullets": [{{"text": str, "citations": [int]}}]}}"""


@dataclass
class SourceDoc:
    outlet: str          # "Reuters", "@OpenAI on X"
    title: str
    body: str

    def as_check_text(self) -> str:
        return f"{self.outlet}. {self.title}. {self.body}"


@dataclass
class SummaryResult:
    summary: dict
    status: str                      # verified | repaired | unverified
    reports: list[dict] = field(default_factory=list)
    calls: int = 0
    tokens: int = 0
    ms: int = 0
    rate_limited: bool = False


def build_prompt(sources: list[SourceDoc]) -> str:
    parts = []
    for i, s in enumerate(sources, start=1):
        body = s.body if s.body and s.body != s.title else ""
        parts.append(f"[{i}] {s.outlet}: {s.title}\n{body[:SOURCE_CHARS]}".strip())
    return "Sources:\n\n" + "\n\n".join(parts)


def fallback(sources: list[SourceDoc]) -> dict:
    return {"headline": sources[0].title[:140], "topic": "Other", "bullets": []}


class GroqClient:
    """Thin wrapper so tests can pass a fake with the same .complete() method."""

    def __init__(self, model: str | None = None):
        from groq import Groq

        self.client = Groq(api_key=os.environ["GROQ_API_KEY"], max_retries=3)
        self.model = model or os.environ.get("GROQ_MODEL") or "openai/gpt-oss-120b"

    def complete(self, messages: list[dict]) -> tuple[str, int]:
        extra = {"extra_body": {"reasoning_effort": "low"}} if self.model.startswith("openai/gpt-oss") else {}
        resp = self.client.chat.completions.create(
            model=self.model, messages=messages, temperature=0.2, max_tokens=1500,
            response_format={"type": "json_object"}, **extra,
        )
        return resp.choices[0].message.content or "", resp.usage.total_tokens if resp.usage else 0


def _parse(text: str) -> dict:
    try:
        data = json.loads(text)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


def summarize(sources: list[SourceDoc], client) -> SummaryResult:
    sources = sources[:MAX_SOURCES]
    texts = [s.as_check_text() for s in sources]
    messages = [{"role": "system", "content": SYSTEM},
                {"role": "user", "content": build_prompt(sources)}]
    result = SummaryResult(summary={}, status="unverified")
    started = time.monotonic()

    for attempt in range(2):
        try:
            reply, tokens = client.complete(messages)
        except Exception as exc:  # noqa: BLE001 - rate limit or network: fall back, keep the run going
            result.rate_limited = "rate" in str(exc).lower() or "429" in str(exc)
            result.reports.append({"ok": False, "error": f"{type(exc).__name__}: {exc}"[:300]})
            break
        result.calls += 1
        result.tokens += tokens
        summary = _parse(reply)
        report: CheckReport = check(summary, texts)
        result.reports.append(report.to_json())
        if report.ok:
            result.summary = summary
            result.status = "verified" if attempt == 0 else "repaired"
            break
        messages += [{"role": "assistant", "content": reply},
                     {"role": "user", "content": report.feedback()}]

    if not result.summary:
        result.summary = fallback(sources)
    result.ms = int((time.monotonic() - started) * 1000)
    return result
