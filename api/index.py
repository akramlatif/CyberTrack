"""Single Vercel entry point for the CyberTrack API."""

from functools import cache
from fastapi.concurrency import run_in_threadpool
from backend.main import app
from backend.seed import seed

# An advisory transaction lock in seed() serializes concurrent cold starts.
initialize = cache(seed)


@app.middleware("http")
async def bootstrap(request, call_next):
    if request.method == "POST" and request.url.path.rstrip("/") in {
        "/api/login",
        "/api/signup",
    }:
        await run_in_threadpool(initialize)
    return await call_next(request)
