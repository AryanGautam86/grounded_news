"""Vercel entry point: serves the FastAPI app for every path (see vercel.json)."""

from app.main import app  # noqa: F401
