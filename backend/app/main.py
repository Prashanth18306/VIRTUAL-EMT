"""FastAPI application entry point for Virtual EMT."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.geometry import router as geometry_router
from app.api.simulation import router as simulation_router

app = FastAPI(
    title="Virtual EMT — Transient CHT Oven Validation",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(geometry_router)
app.include_router(simulation_router)


@app.get("/health")
def health_check() -> dict:
    """Health check endpoint."""
    return {"status": "ok", "service": "virtual-emt-backend"}
