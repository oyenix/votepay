# File: backend/app/main.py
"""VotePay API — entry point.

Wires together the FastAPI application, registers routers, configures CORS, and
manages the asyncpg connection pool via the lifespan context manager.
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import close_pool, create_pool
from app.routers import auth, awards, bids, campaigns, notifications, platform, team, uploads, votes, webhooks, withdrawals


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage startup and shutdown resources.

    On startup: open the asyncpg pool.
    On shutdown: drain and close the pool gracefully.
    """
    await create_pool()
    yield
    await close_pool()


settings = get_settings()

app = FastAPI(
    title="VotePay API",
    description=(
        "Nigerian payment-gated voting platform. "
        "Voters pay via Bachs; votes are credited only after payment confirmation."
    ),
    version="1.0.0",
    docs_url="/docs" if not settings.is_production else None,
    redoc_url="/redoc" if not settings.is_production else None,
    lifespan=lifespan,
)

# ── CORS ──────────────────────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────────────────────────
app.include_router(auth.router,      prefix="/auth",     tags=["Authentication"])
app.include_router(team.router,     prefix="",          tags=["Team"])  # before campaigns: /campaigns/mine
app.include_router(campaigns.router, prefix="",          tags=["Campaigns"])
app.include_router(votes.router,     prefix="/votes",    tags=["Votes"])
app.include_router(awards.router,    prefix="",          tags=["Awards"])
app.include_router(bids.router,      prefix="",          tags=["Bidding"])
app.include_router(withdrawals.router, prefix="",       tags=["Withdrawals"])
app.include_router(platform.router,  prefix="",          tags=["Platform"])
app.include_router(uploads.router,  prefix="/uploads",  tags=["Uploads"])
app.include_router(notifications.router, prefix="/notifications", tags=["Notifications"])
app.include_router(webhooks.router,  prefix="/webhooks", tags=["Webhooks"])


@app.get("/health", tags=["Health"])
async def health_check() -> dict:
    """Return a simple liveness response used by load balancers."""
    return {"status": "ok", "service": "votepay-api"}