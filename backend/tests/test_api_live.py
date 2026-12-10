"""API integration test against the real database (skipped without DATABASE_URL).

Writes one anonymous test session and deletes it afterwards.
"""

import json
import os
import uuid

import pytest

import dotenv_loader  # noqa: F401

pytestmark = pytest.mark.skipif(not os.environ.get("DATABASE_URL"), reason="needs DATABASE_URL")


@pytest.fixture(scope="module")
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    return TestClient(app)


@pytest.fixture
def test_session():
    import psycopg

    vid, sid = str(uuid.uuid4()), str(uuid.uuid4())
    yield vid, sid
    with psycopg.connect(os.environ["DATABASE_URL"], prepare_threshold=None, autocommit=True) as conn:
        conn.execute("delete from events where session_id = %s", (sid,))
        conn.execute("delete from sessions where id = %s", (sid,))


def _token(client):
    from app.config import get_settings

    return client.post("/api/admin/login", json={"password": get_settings().admin_password}).json()["token"]


def test_reader_endpoints(client):
    stories = client.get("/api/stories?limit=5").json()["stories"]
    assert stories and all(s["headline"] for s in stories)
    assert stories == sorted(stories, key=lambda s: s["score"], reverse=True)

    detail = client.get(f"/api/stories/{stories[0]['id']}").json()
    assert detail["articles"]
    for bullet in detail["story"]["bullets"]:               # every citation resolves to an article
        assert all(detail["citations"].get(str(n)) for n in bullet["citations"])

    assert client.get("/api/stories/not-a-uuid").status_code == 404
    assert client.get("/api/status").json()["last_run"] is not None


def test_events_flow_into_admin_metrics(client, test_session):
    vid, sid = test_session
    story_id = client.get("/api/stories?limit=1").json()["stories"][0]["id"]
    batch = {"visitor_id": vid, "session_id": sid, "context": {"landing_path": "/", "device": "desktop"},
             "events": [{"type": "page_view", "path": "/"},
                        {"type": "story_open", "story_id": story_id},
                        {"type": "source_click", "story_id": story_id, "meta": {"outlet": "Reuters"}},
                        {"type": "heartbeat", "meta": {"ms": 15000}}]}
    r = client.post("/api/events", content=json.dumps(batch), headers={"content-type": "text/plain"})
    assert r.status_code == 202 and r.json()["accepted"] == 4

    h = {"Authorization": f"Bearer {_token(client)}"}
    overview = client.get("/api/admin/overview?range=24h", headers=h).json()
    assert overview["users"]["sessions"] >= 1 and overview["clicks"]["source_clicks"] >= 1
    recent = client.get("/api/admin/events/recent", headers=h).json()["events"]
    assert any(e["visitor"] == vid[:8] for e in recent)


def test_admin_requires_valid_login(client):
    assert client.get("/api/admin/overview").status_code == 401
    assert client.get("/api/admin/overview", headers={"Authorization": "Bearer forged"}).status_code == 401
    assert client.post("/api/admin/login", json={"password": "wrong"}).status_code == 401
    pipeline = client.get("/api/admin/pipeline?range=7d",
                          headers={"Authorization": f"Bearer {_token(client)}"}).json()
    assert pipeline["totals"]["runs"] >= 1 and pipeline["sources"]


def test_invalid_event_batches_are_rejected(client):
    assert client.post("/api/events", content=b'{"events":[{"type":"hack"}]}').status_code == 422
    assert client.post("/api/events", content=b"not json").status_code == 422
