"""Checker tests in two groups: real mistakes it must catch, and accurate
sentences it must NOT flag (false alarms throw away good summaries)."""

import pytest

from ingest.checker import check, names_in, numbers_in

SOURCES = [
    # [1]
    "OpenAI raises $6.6 billion at a $157 billion valuation. Reuters. "
    "OpenAI said on Wednesday it closed a funding round led by Thrive Capital, "
    "with participation from Microsoft and Nvidia. The company has 1,000 employees.",
    # [2]
    "OpenAI's new funding round. The Verge. Sam Altman told staff the money "
    "will go toward compute. The round values OpenAI at $157B.",
    # [3]
    "@OpenAI on X: We're opening a new office in Bengaluru next year.",
]


def summary(bullets, headline="OpenAI raises $6.6 billion", topic="Business"):
    return {"headline": headline, "topic": topic, "bullets": bullets}


# --- must pass (no false alarms) ------------------------------------------

@pytest.mark.parametrize("text,cites", [
    ("OpenAI raised $6.6 billion in a round led by Thrive Capital.", [1]),
    ("The round values the company at $157 billion.", [1, 2]),
    ("Sam Altman told staff the money will go toward compute.", [2]),
    ("Microsoft and Nvidia also invested.", [1]),
    ("The company has 1000 employees.", [1]),                 # comma-free number form
    ("OpenAI’s round closed on Wednesday.", [1]),              # curly apostrophe, weekday
    ("It plans a new office in Bengaluru.", [3]),
    ("According to Reuters, the round closed this week.", [1]),
])
def test_accurate_bullets_pass(text, cites):
    report = check(summary([{"text": text, "citations": cites}]), SOURCES)
    assert report.ok, report.feedback()


# --- must fail (real mistakes) --------------------------------------------

def test_wrong_number_is_caught():
    report = check(summary([{"text": "OpenAI raised $8 billion.", "citations": [1]}]), SOURCES)
    assert [f.code for f in report.failures] == ["number"]
    assert '"8"' in report.failures[0].message


def test_name_not_in_cited_source_is_caught_even_if_another_source_has_it():
    # Sam Altman is in [2], but this bullet cites only [1].
    report = check(summary([{"text": "OpenAI chief Sam Altman led the raise.", "citations": [1]}]), SOURCES)
    assert {f.message.split('"')[1] for f in report.failures} == {"Sam", "Altman"}


def test_invented_brand_at_sentence_start_is_caught():
    report = check(summary([{"text": "SoftBank joined the round.", "citations": [1]}]), SOURCES)
    assert [f.code for f in report.failures] == ["name"]
    assert "SoftBank" in report.failures[0].message


def test_known_gap_plain_name_at_sentence_start_is_not_caught():
    # Documented limitation: a plain capitalised word opening a sentence looks like
    # any other sentence start ("Researchers", "Shares"), so "Google" here slips by.
    report = check(summary([{"text": "Google joined the round.", "citations": [1]}]), SOURCES)
    assert report.ok


def test_invented_investor_mid_sentence_is_caught():
    report = check(summary([{"text": "The round included SoftBank.", "citations": [1]}]), SOURCES)
    assert [f.code for f in report.failures] == ["name"]


def test_missing_and_out_of_range_citations_are_caught():
    report = check(summary([
        {"text": "OpenAI raised money.", "citations": []},
        {"text": "OpenAI raised money.", "citations": [4]},
    ]), SOURCES)
    assert [f.code for f in report.failures] == ["citation", "citation"]


def test_number_that_is_a_substring_of_a_source_number_is_still_caught():
    # Regression: "10" used to pass because the source contains "1000".
    report = check(summary([{"text": "OpenAI has 10 employees.", "citations": [1]}]), SOURCES)
    assert [f.code for f in report.failures] == ["number"]


def test_headline_with_unsupported_number_is_caught():
    report = check(summary([{"text": "OpenAI raised money.", "citations": [1]}],
                           headline="OpenAI raises $10 billion"), SOURCES)
    assert [f.code for f in report.failures] == ["headline"]


def test_filler_and_bad_schema_are_caught():
    report = check({"headline": "x" * 120, "topic": "Gossip",
                    "bullets": [{"text": "In a groundbreaking move, OpenAI raised money.", "citations": [1]}]},
                   SOURCES)
    assert sorted(f.code for f in report.failures) == ["filler", "schema", "schema"]


def test_feedback_names_the_exact_problem():
    report = check(summary([{"text": "OpenAI raised $8 billion.", "citations": [1]}]), SOURCES)
    assert 'bullet 1: says "8" but cited source [1] does not contain it' in report.feedback()


# --- helpers ----------------------------------------------------------------

def test_numbers_are_normalised():
    assert numbers_in("$6.60 billion, 1,000 staff, 40%") == {"6.6", "1000", "40"}


def test_sentence_initial_and_common_words_are_not_names():
    assert names_in("The CEO met Nvidia on Monday. Later, AI chips from AMD shipped.") == {"Nvidia", "AMD"}
    assert names_in("OpenAI and xAI disagree over iPhone apps.") == {"OpenAI", "xAI", "iPhone"}
