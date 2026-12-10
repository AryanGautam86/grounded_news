from datetime import UTC, datetime, timedelta

import numpy as np

from ingest import cluster

T0 = datetime(2026, 12, 10, 9, tzinfo=UTC)


def unit(*xs):
    v = np.array(xs + (0.0,) * (8 - len(xs)), dtype=np.float32)
    return v / np.linalg.norm(v)


def inc(key, vec, title, hours=0.0):
    return cluster.Incoming(key, vec, T0 + timedelta(hours=hours), title)


def test_near_duplicates_merge_and_different_events_do_not():
    a = unit(1, 0.05)
    b = unit(1, 0.08)           # cosine ~0.999 with a
    c = unit(0, 1)              # unrelated
    stories = []
    out = cluster.assign(stories, [inc(0, a, "Nvidia cuts Huang pay"),
                                   inc(1, b, "Huang salary cut to $1", 1),
                                   inc(2, c, "Microsoft calls for AI rules", 2)])
    assert out[0] is out[1]
    assert out[2] is not out[0]
    assert len(stories) == 2


def test_articles_outside_the_48h_window_start_a_new_story():
    v = unit(1, 0.05)
    stories = []
    out = cluster.assign(stories, [inc(0, v, "x"), inc(1, v, "x", hours=60)])
    assert out[0] is not out[1]


def test_strong_title_overlap_rescues_a_borderline_embedding_match():
    a = unit(1, 0)
    b = unit(1, 0.75)           # cosine 0.8: below SIM_THRESHOLD, above TITLE_SIM_FLOOR and SEED_FLOOR
    assert cluster.TITLE_SIM_FLOOR <= float(a @ b) < cluster.SIM_THRESHOLD
    out = cluster.assign([], [inc(0, a, "Anthropic launches Claude Explore page"),
                              inc(1, b, "Anthropic launches Claude Explore beta page", 1)])
    assert out[0] is out[1]


def test_seed_floor_stops_centroid_drift():
    # A chain where each step is close to the growing centroid but the last
    # article has drifted far from the story's first article.
    seed = unit(1, 0)
    story = cluster.StoryState(None, seed.copy(), seed.copy(), 0, T0)
    story.add(seed, T0, set())
    story.centroid = unit(1, 1.2)          # pretend the centroid has drifted
    drifted = unit(1, 1.3)                 # close to centroid, far from seed
    assert float(story.centroid @ drifted) >= cluster.SIM_THRESHOLD
    assert float(story.seed @ drifted) < cluster.SEED_FLOOR
    out = cluster.assign([story], [inc(0, drifted, "unrelated", 1)])
    assert out[0] is not story


def test_score_prefers_wider_coverage_and_decays_with_age():
    now = T0
    wide = cluster.score(6, False, now, now)
    narrow = cluster.score(1, False, now, now)
    old_wide = cluster.score(6, False, now - timedelta(hours=24), now)
    assert wide > narrow
    assert abs(old_wide - wide / 4) < 1e-9        # two half-lives
