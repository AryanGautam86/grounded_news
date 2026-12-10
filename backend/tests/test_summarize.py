import json

from ingest.summarize import SourceDoc, summarize

SOURCES = [
    SourceDoc("Reuters", "Nvidia cuts Jensen Huang's salary to $1", "Nvidia cut CEO Jensen Huang's salary to $1."),
    SourceDoc("@nvidia on X", "Update on leadership", "Jensen Huang returns as CEO."),
]

GOOD = {"headline": "Nvidia cuts Jensen Huang's salary to $1", "topic": "Business",
        "bullets": [{"text": "Nvidia cut Jensen Huang's salary to $1.", "citations": [1]},
                    {"text": "Jensen Huang returns as CEO.", "citations": [2]}]}
BAD = {**GOOD, "bullets": [{"text": "Nvidia cut Jensen Huang's salary to $5.", "citations": [1]}]}


class FakeClient:
    def __init__(self, replies):
        self.replies = list(replies)
        self.seen = []

    def complete(self, messages):
        self.seen.append(messages)
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return json.dumps(reply), 100


def test_first_pass_is_verified():
    r = summarize(SOURCES, FakeClient([GOOD]))
    assert r.status == "verified" and r.summary == GOOD and r.calls == 1


def test_failed_check_is_repaired_with_exact_feedback():
    client = FakeClient([BAD, GOOD])
    r = summarize(SOURCES, client)
    assert r.status == "repaired" and r.summary == GOOD
    feedback = client.seen[1][-1]["content"]
    assert 'says "5" but cited source [1] does not contain it' in feedback


def test_two_failures_fall_back_to_source_headline_never_the_failed_text():
    r = summarize(SOURCES, FakeClient([BAD, BAD]))
    assert r.status == "unverified"
    assert r.summary["bullets"] == []
    assert r.summary["headline"] == SOURCES[0].title


def test_model_error_falls_back_and_flags_rate_limit():
    r = summarize(SOURCES, FakeClient([RuntimeError("429 rate limit reached")]))
    assert r.status == "unverified" and r.rate_limited and r.calls == 0
