"""Group articles about the same event into stories (FR-D2, D3, D5).

An article joins the most similar live story when
  cosine(article, story centroid) >= SIM_THRESHOLD, or
  cosine >= TITLE_SIM_FLOOR and the titles share most of their words,
and the article is also within SEED_FLOOR of the story's first article (a growing
centroid gets generic and pulls in loosely related pieces without this), and the
story's latest article is within WINDOW. Otherwise it starts a new story.
Pure functions: no database, so the logic is tested on its own.
"""

import math
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta

import numpy as np

SIM_THRESHOLD = 0.86      # tuned on 568 live articles (Dec 10): 0.84 over-merged, 0.88 split stories
TITLE_SIM_FLOOR = 0.72    # with strong title overlap, accept a lower embedding match
TITLE_OVERLAP = 0.5       # Jaccard on content words
SEED_FLOOR = 0.80         # must also stay close to the story's first article (stops drift)
WINDOW = timedelta(hours=48)
HALF_LIFE_HOURS = 12.0
X_BONUS = 0.5             # a post on X counts a little extra: it is often the primary source

_STOP = {"the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with", "at", "by",
         "from", "is", "are", "its", "it", "as", "after", "new", "says", "said", "how", "why"}


def title_words(title: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", title.lower()) if w not in _STOP and len(w) > 1}


def jaccard(a: set[str], b: set[str]) -> float:
    return len(a & b) / len(a | b) if a and b else 0.0


@dataclass
class StoryState:
    id: str | None                  # None = new story, not yet saved
    centroid: np.ndarray
    seed: np.ndarray                # first article's vector; the centroid may drift, this doesn't
    size: int
    last_published: datetime
    titles: list[set[str]] = field(default_factory=list)
    changed: bool = False

    def add(self, vec: np.ndarray, published: datetime, words: set[str]) -> None:
        c = self.centroid * self.size + vec
        self.centroid = c / np.linalg.norm(c)
        self.size += 1
        self.last_published = max(self.last_published, published)
        self.titles.append(words)
        self.changed = True


@dataclass
class Incoming:
    key: int                        # index into the caller's article list
    vec: np.ndarray
    published: datetime
    title: str


def assign(stories: list[StoryState], incoming: list[Incoming]) -> dict[int, StoryState]:
    """Assign each incoming article to a story. Mutates `stories` (appends new ones).

    Articles are processed oldest first, so a story grows in publication order.
    Returns {article key: story}.
    """
    result: dict[int, StoryState] = {}
    for art in sorted(incoming, key=lambda a: a.published):
        words = title_words(art.title)
        best, best_sim = None, -1.0
        for story in stories:
            if abs(art.published - story.last_published) > WINDOW:
                continue
            sim = float(story.centroid @ art.vec)
            if float(story.seed @ art.vec) < SEED_FLOOR:
                continue
            title_match = max((jaccard(words, t) for t in story.titles), default=0.0)
            ok = sim >= SIM_THRESHOLD or (sim >= TITLE_SIM_FLOOR and title_match >= TITLE_OVERLAP)
            if ok and sim > best_sim:
                best, best_sim = story, sim
        if best is None:
            best = StoryState(id=None, centroid=art.vec.copy(), seed=art.vec.copy(), size=0,
                              last_published=art.published)
            stories.append(best)
        best.add(art.vec, art.published, words)
        result[art.key] = best
    return result


def score(distinct_outlets: int, has_x: bool, last_published: datetime, now: datetime) -> float:
    """Rank = coverage weight x recency decay (FR-D5)."""
    coverage = math.log2(1 + distinct_outlets) + (X_BONUS if has_x else 0.0)
    age_h = max((now - last_published).total_seconds() / 3600, 0.0)
    return coverage * 0.5 ** (age_h / HALF_LIFE_HOURS)
