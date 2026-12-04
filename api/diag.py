"""Temporary diagnostic endpoint: reports whether the main API imports."""

import traceback

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

_DIAG_TOKEN = "dbg-9f3c1a7e5b"

app = FastAPI()

_import_ok = False
_import_error = ""

try:
    import api.index  # noqa: F401
    _import_ok = True
except BaseException:
    _import_error = traceback.format_exc()


@app.get("/api/diag")
def diag(request: Request):
    if request.headers.get("x-diag-token") != _DIAG_TOKEN:
        return JSONResponse(status_code=404, content={"detail": "Not found"})
    return JSONResponse(
        status_code=200 if _import_ok else 500,
        content={"import_ok": _import_ok, "trace": _import_error},
    )
