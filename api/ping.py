"""Minimal health probe: verifies the Vercel Python runtime without app imports."""

from fastapi import FastAPI

app = FastAPI()


@app.get("/api/ping")
def ping():
    return {"ok": True}
