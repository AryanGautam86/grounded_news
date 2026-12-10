"""Common shape every source returns, so the pipeline treats them all the same."""

from dataclasses import dataclass, field
from datetime import datetime


@dataclass
class RawItem:
    source_kind: str          # 'x' | 'rss' | 'gnews' | 'hn'
    source_key: str           # handle or feed URL, matches sources.handle_or_url
    source_name: str
    external_id: str
    url: str
    title: str
    body: str
    author: str | None
    published_at: datetime    # timezone-aware UTC
    extra: dict = field(default_factory=dict)
