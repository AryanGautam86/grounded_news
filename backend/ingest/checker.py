"""Mechanical checker for story summaries. No LLM judge (FR-S2..S4).

A summary is {"headline": str, "topic": str, "bullets": [{"text": str, "citations": [int]}]}
and the sources are numbered 1..n. Checks:

  schema     shape, lengths, 1-5 bullets, topic from the fixed list
  citation   every bullet cites at least one source, and every cited number exists
  number     every number in a bullet appears in a source that bullet cites
  name       every proper name in a bullet appears in a source that bullet cites
  headline   numbers and names in the headline appear in at least one source
  filler     no stock AI phrases ("in a groundbreaking move", ...)

Each failure carries a precise message that is sent back to the model for repair.
Bias: a missed problem is bad, but a false alarm throws away a good summary, so
the name check ignores common capitalised words and sentence-initial words.
"""

import re
from dataclasses import dataclass, field

TOPICS = {"Models", "Research", "Policy", "Business", "Hardware", "Products", "Safety", "Other"}
MAX_HEADLINE = 90
MAX_BULLET = 280

FILLER = [
    "in a groundbreaking move", "game-changer", "game changer", "it remains to be seen",
    "only time will tell", "in today's fast-paced", "a testament to", "delve into",
    "revolutionize the way", "sent shockwaves", "the landscape of", "paving the way",
    "in an era of", "marks a significant milestone",
]

# Capitalised words that are not names: sentence glue, titles, months, AI jargon.
COMMON = {
    "the", "a", "an", "and", "but", "or", "for", "nor", "so", "yet", "in", "on", "at", "to",
    "of", "by", "with", "from", "as", "its", "it", "this", "that", "these", "those", "his",
    "her", "their", "our", "we", "they", "he", "she", "i", "you", "after", "before", "while",
    "also", "new", "according", "meanwhile", "however", "separately", "both", "some", "many",
    "ceo", "cto", "cfo", "founder", "chief", "president", "inc", "corp", "ltd", "co",
    "ai", "agi", "llm", "llms", "api", "gpu", "gpus", "chip", "chips", "model", "models",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
    "january", "february", "march", "april", "may", "june", "july", "august",
    "september", "october", "november", "december", "jan", "feb", "mar", "apr", "jun",
    "jul", "aug", "sep", "sept", "oct", "nov", "dec", "us", "u.s", "uk", "eu",
}

_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")
_WORD = re.compile(r"[A-Za-z][A-Za-z0-9.&'-]*")
_SENTENCE_START = re.compile(r"(?:^|[.!?:;]\s+|\n)$")


@dataclass
class Failure:
    code: str      # schema | citation | number | name | headline | filler
    where: str     # "headline", "bullet 2", "summary"
    message: str


@dataclass
class CheckReport:
    failures: list[Failure] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.failures

    def feedback(self) -> str:
        """The repair message sent back to the model."""
        lines = [f"- {f.where}: {f.message}" for f in self.failures]
        return "Your summary failed these checks. Fix every one, and change nothing else:\n" + "\n".join(lines)

    def to_json(self) -> dict:
        return {"ok": self.ok, "failures": [f.__dict__ for f in self.failures]}


def _norm_number(raw: str) -> str:
    n = raw.replace(",", "")
    if "." in n:
        n = n.rstrip("0").rstrip(".")
    return n


def numbers_in(text: str) -> set[str]:
    return {_norm_number(m) for m in _NUMBER.findall(text)}


def _haystack(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace(",", "").replace("’", "'")).lower()


def _looks_like_brand(word: str) -> bool:
    """A capital or digit after the first letter: OpenAI, SoftBank, GPT-5, xAI."""
    return any(c.isupper() or c.isdigit() for c in word[1:])


def names_in(text: str) -> set[str]:
    """Capitalised words that are not sentence-initial and not common words."""
    text = text.replace("’", "'")
    names = set()
    for m in _WORD.finditer(text):
        word = m.group(0).removesuffix("'s").strip(".'-")
        if len(word) < 2 or not (word[0].isupper() or _looks_like_brand(word)):
            continue
        if _SENTENCE_START.search(text[: m.start()]) and not _looks_like_brand(word):
            continue  # "Researchers said..." is not a name; "SoftBank said..." is
        if word.lower() in COMMON:
            continue
        names.add(word)
    return names


def _missing_numbers(text: str, haystack: str) -> list[str]:
    # Whole-number match only: a substring test would accept "10" because of "1000".
    hay_numbers = numbers_in(haystack)
    return sorted(n for n in numbers_in(text) if n not in hay_numbers)


def _missing_names(text: str, haystack: str) -> list[str]:
    return sorted(n for n in names_in(text) if n.lower() not in haystack)


def check(summary: dict, sources: list[str]) -> CheckReport:
    """sources[i] is the full text (title + body + publisher) of source number i+1."""
    report = CheckReport()
    fail = report.failures.append
    n = len(sources)

    # schema ---------------------------------------------------------------
    headline = summary.get("headline")
    bullets = summary.get("bullets")
    if not isinstance(headline, str) or not headline.strip():
        fail(Failure("schema", "headline", "headline is missing or empty"))
        headline = ""
    elif len(headline) > MAX_HEADLINE:
        fail(Failure("schema", "headline", f"headline is {len(headline)} characters; the limit is {MAX_HEADLINE}"))
    if summary.get("topic") not in TOPICS:
        fail(Failure("schema", "topic", f"topic must be one of {sorted(TOPICS)}"))
    if not isinstance(bullets, list) or not 1 <= len(bullets) <= 5:
        fail(Failure("schema", "bullets", "give between 1 and 5 bullets"))
        bullets = bullets if isinstance(bullets, list) else []

    all_sources = _haystack(" ".join(sources))

    # headline grounding ---------------------------------------------------
    for num in _missing_numbers(headline, all_sources):
        fail(Failure("headline", "headline", f'"{num}" does not appear in any source'))
    for name in _missing_names(headline, all_sources):
        fail(Failure("headline", "headline", f'"{name}" does not appear in any source'))

    # bullets --------------------------------------------------------------
    for i, bullet in enumerate(bullets, start=1):
        where = f"bullet {i}"
        if not isinstance(bullet, dict) or not isinstance(bullet.get("text"), str):
            fail(Failure("schema", where, 'each bullet must be {"text": str, "citations": [int]}'))
            continue
        text = bullet["text"]
        if len(text) > MAX_BULLET:
            fail(Failure("schema", where, f"bullet is {len(text)} characters; the limit is {MAX_BULLET}"))
        cites = bullet.get("citations")
        if not isinstance(cites, list) or not cites:
            fail(Failure("citation", where, "cites no source; every bullet needs at least one citation"))
            continue
        bad = [c for c in cites if not isinstance(c, int) or not 1 <= c <= n]
        if bad:
            fail(Failure("citation", where, f"cites {bad}, but only sources 1-{n} exist"))
            continue

        cited = _haystack(" ".join(sources[c - 1] for c in cites))
        cite_str = ", ".join(f"[{c}]" for c in cites)
        for num in _missing_numbers(text, cited):
            fail(Failure("number", where, f'says "{num}" but cited source {cite_str} does not contain it'))
        for name in _missing_names(text, cited):
            fail(Failure("name", where, f'mentions "{name}" but cited source {cite_str} does not'))

    # filler ---------------------------------------------------------------
    full = " ".join([headline] + [b.get("text", "") for b in bullets if isinstance(b, dict)]).lower()
    for phrase in FILLER:
        if phrase in full:
            fail(Failure("filler", "summary", f'remove the stock phrase "{phrase}"; state the fact plainly'))

    return report
