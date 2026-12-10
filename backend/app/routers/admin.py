"""Admin dashboard data, password protected (FR-A1..A12)."""

from fastapi import APIRouter

router = APIRouter(tags=["admin"])


@router.post("/login")
def login() -> dict:
    # TODO(step 6): check password or share key, set signed cookie
    return {"ok": False}


@router.get("/overview")
def overview(range: str = "24h") -> dict:
    # TODO(step 6): users, engagement, clicks, acquisition
    return {"range": range}


@router.get("/pipeline")
def pipeline(range: str = "24h") -> dict:
    # TODO(step 6): ingestion health, checker rates, LLM latency
    return {"range": range}


@router.get("/events/recent")
def recent_events() -> dict:
    # TODO(step 6): last 50 events
    return {"events": []}
