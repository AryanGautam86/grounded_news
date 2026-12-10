"""Reader endpoints: story list, story detail, pipeline status (FR-R1..R6)."""

from fastapi import APIRouter

router = APIRouter(tags=["stories"])


@router.get("/stories")
def list_stories(topic: str | None = None, q: str | None = None, limit: int = 30) -> dict:
    # TODO(step 4): ranked stories from Postgres
    return {"stories": [], "topic": topic, "q": q, "limit": limit}


@router.get("/stories/{story_id}")
def get_story(story_id: str) -> dict:
    # TODO(step 4): story + bullets + sources + check report
    return {"id": story_id}


@router.get("/status")
def status() -> dict:
    # TODO(step 4): last ingest run, for the "Last updated N min ago" bar
    return {"last_run": None}
