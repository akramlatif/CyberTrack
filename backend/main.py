from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.exceptions import RequestValidationError
import psycopg
from . import auth, incidents, explorer, vault
from .core import ROOT, HOSTED

app = FastAPI(title="CyberTrack · Synthetic lab")
for module in [auth, incidents, explorer, vault]:
    app.include_router(module.router)


@app.exception_handler(RequestValidationError)
@app.exception_handler(psycopg.IntegrityError)
async def invalid(request, exc):
    return JSONResponse({"detail": "Check the form values and try again"}, 422)


@app.middleware("http")
async def limit(request, call_next):
    if request.method in ("POST", "PATCH"):
        length = request.headers.get("content-length", "")
        if not length.isdigit() or int(length) > 5300000:
            return JSONResponse({"detail": "Body too large or length missing"}, 413)
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


if not HOSTED and (ROOT / "web/dist").exists():
    app.mount("/", StaticFiles(directory=ROOT / "web/dist", html=True))
