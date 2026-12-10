"""Canonical URLs, clean text and content hashes for exact dedupe (FR-I7)."""

import hashlib
import html
import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

_TRACKING_PREFIXES = ("utm_", "mc_", "ga_")
_TRACKING_KEYS = {"fbclid", "gclid", "ref", "ref_src", "ref_url", "cmpid", "s", "t", "smid", "taid", "mbid"}
_TAG = re.compile(r"<[^>]+>")
_WS = re.compile(r"\s+")
_NON_WORD = re.compile(r"[^a-z0-9]+")


def canonical_url(url: str) -> str:
    parts = urlsplit(url.strip())
    host = parts.netloc.lower().removeprefix("www.").removeprefix("mobile.")
    if host == "twitter.com":
        host = "x.com"
    query = [
        (k, v) for k, v in parse_qsl(parts.query, keep_blank_values=False)
        if not k.lower().startswith(_TRACKING_PREFIXES) and k.lower() not in _TRACKING_KEYS
    ]
    path = parts.path.rstrip("/") or "/"
    return urlunsplit(("https", host, path, urlencode(sorted(query)), ""))


def clean_text(text: str | None) -> str:
    if not text:
        return ""
    text = html.unescape(_TAG.sub(" ", text))
    return _WS.sub(" ", text).strip()


def content_hash(title: str, body: str) -> str:
    """Same headline + same opening text = same item, even under different URLs."""
    key = _NON_WORD.sub(" ", f"{title} {body[:300]}".lower()).strip()
    return hashlib.sha1(key.encode()).hexdigest()
