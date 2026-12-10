"""Grounded News API (FastAPI). Deployed to Vercel as a Python function.

Routes are listed in docs/FRD.md section 9.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import admin, events, stories

app = FastAPI(title="Grounded News API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_credentials=False,   # admin auth is a bearer token, not cookies
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

app.include_router(stories.router, prefix="/api")
app.include_router(events.router, prefix="/api")
app.include_router(admin.router, prefix="/api/admin")


@app.get("/api/health")
def health() -> dict:
    return {"ok": True}
