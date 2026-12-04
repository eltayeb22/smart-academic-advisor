"""Vercel entrypoint.

Imports the real FastAPI application and, if startup fails, exposes the
traceback behind a private diagnostic header so deployment issues can be
inspected without dashboard access.
"""

import traceback

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

_DIAG_TOKEN = "dbg-9f3c1a7e5b"

try:
    from api.app_impl import app  # noqa: F401  (re-exported for Vercel)
except BaseException:  # noqa: BLE001 - startup diagnostics must never crash
    _startup_error = traceback.format_exc()
    app = FastAPI(title="Startup diagnostics")

    @app.api_route(
        "/{path:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
        include_in_schema=False,
    )
    async def startup_failure(request: Request, path: str = ""):
        if request.headers.get("x-diag-token") != _DIAG_TOKEN:
            return JSONResponse(status_code=500, content={"detail": "Service failed to start."})
        return JSONResponse(status_code=500, content={"trace": _startup_error})
