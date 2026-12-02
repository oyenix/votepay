# File: backend/app/database.py
"""asyncpg connection pool, wired to Supabase PostgreSQL.

On startup this also runs every file in backend/migrations/ (001, 002, 003, ...)
so the database always has the tables/columns the code expects. All migrations
are written to be safe to run again.
"""

import logging
from pathlib import Path
from urllib.parse import urlparse

import asyncpg

from app.config import get_settings

log = logging.getLogger("uvicorn.error")

# Module-level pool; initialised in main.py lifespan and shared across requests.
_pool: asyncpg.Pool | None = None

MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"


async def _run_migrations(pool: asyncpg.Pool) -> None:
    """Apply backend/migrations/*.sql in order. Each file is idempotent."""
    files = sorted(MIGRATIONS_DIR.glob("0*.sql"))
    if not files:
        log.warning("VotePay: no migration files found in %s", MIGRATIONS_DIR)
        return
    async with pool.acquire() as conn:
        for f in files:
            try:
                await conn.execute(f.read_text())
                log.info("VotePay: migration %s OK", f.name)
            except Exception as exc:  # keep the server running, but say what failed
                log.error("VotePay: migration %s FAILED: %s", f.name, exc)


async def create_pool() -> asyncpg.Pool:
    """Create and return the asyncpg connection pool.

    Called once during application startup. The pool is stored in the module
    global ``_pool`` so that ``get_pool()`` can return it cheaply.
    """
    global _pool
    settings = get_settings()
    u = urlparse(settings.database_url)
    log.info("VotePay: connecting to %s:%s", u.hostname, u.port)

    _pool = await asyncpg.create_pool(
        dsn=settings.database_url,
        min_size=1,
        max_size=10,
        command_timeout=30,
        timeout=30,
        # REQUIRED for Supabase's pooler (pgbouncer). Without this you get
        # "prepared statement __asyncpg_stmt_N__ does not exist / already exists".
        statement_cache_size=0,
        # Supabase requires SSL.
        ssl="require",
    )
    await _run_migrations(_pool)
    return _pool


async def close_pool() -> None:
    """Gracefully close the connection pool during application shutdown."""
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


def get_pool() -> asyncpg.Pool:
    """Return the active pool. Raises RuntimeError if called before startup."""
    if _pool is None:
        raise RuntimeError("Database pool has not been initialised. Check lifespan setup.")
    return _pool