from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from backend.agents import deal_expiry, price_monitor
from backend.routers import agents, businesses, chat, deals, favorites, health, pages, search, stores, users, voice

from backend.ratelimit import limiter  # noqa: E402  (limits are set per route)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # APScheduler only runs on persistent servers (Railway/local), not Vercel serverless
    scheduler = None
    try:
        from apscheduler.schedulers.asyncio import AsyncIOScheduler
        scheduler = AsyncIOScheduler()
        scheduler.add_job(deal_expiry.run, "cron", hour=0, minute=0)
        scheduler.add_job(price_monitor.run, "cron", day_of_week="mon", hour=8, minute=0)
        scheduler.start()
    except Exception:
        pass
    yield
    if scheduler and scheduler.running:
        scheduler.shutdown()


app = FastAPI(title="LiveKaart API", lifespan=lifespan)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request, exc):
    from fastapi.responses import JSONResponse

    from backend.error_log import capture
    await capture(
        source=f"unhandled:{request.method} {request.url.path}",
        exc=exc,
        context={"query": str(request.url.query)[:500]},
    )
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://livekaart.com",
        "https://www.livekaart.com",
        "https://api.livekaart.com",
    ],
    # Any localhost port — Expo web / local dev servers pick ports freely
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(deals.router)
app.include_router(businesses.router)
app.include_router(stores.router)
app.include_router(users.router)
app.include_router(favorites.router)
app.include_router(pages.router)
app.include_router(agents.router)
app.include_router(chat.router)
app.include_router(voice.router)
app.include_router(search.router)

# Production health monitoring (/ops routes, request and AI-call recording).
# Observes only; see backend/ops/__init__.py. Never raises at startup.
from backend.ops import install as install_ops  # noqa: E402

install_ops(app)
