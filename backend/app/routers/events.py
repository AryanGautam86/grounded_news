"""Analytics ingestion: POST /api/events (FR-T1..T5)."""

from fastapi import APIRouter

router = APIRouter(tags=["events"])


@router.post("/events")
def collect_events() -> dict:
    # TODO(step 5): validate the batch, upsert session, insert events, rate-limit
    return {"accepted": 0}
