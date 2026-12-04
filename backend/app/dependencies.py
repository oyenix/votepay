# File: backend/app/dependencies.py
"""FastAPI dependency functions shared across routers."""

from typing import Annotated

import asyncpg
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt

from app.config import get_settings
from app.database import get_pool
from app.services.auctions import settle_auctions
from app.services.campaign_service import sync_campaign_status

# ── HTTP Bearer extraction ─────────────────────────────────────────────────────
_bearer = HTTPBearer(auto_error=True)
_optional_bearer = HTTPBearer(auto_error=False)


# ── Database connection ────────────────────────────────────────────────────────
async def get_db() -> asyncpg.Connection:
    """Yield an asyncpg connection from the pool for the duration of a request.

    The connection is released back to the pool automatically once the request
    handler (and any background tasks that depend on it) have finished.

    Before handing it over, campaigns are opened or closed according to their
    start and end time, and bidding awards move on (close, forfeit, refund),
    so every endpoint sees the up-to-date status.
    """
    pool = get_pool()
    async with pool.acquire() as conn:
        await sync_campaign_status(conn)
        await settle_auctions(conn)
        yield conn


# ── Current user from JWT ──────────────────────────────────────────────────────
async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(_bearer)],
    conn: Annotated[asyncpg.Connection, Depends(get_db)],
) -> dict:
    """Validate the Bearer JWT and return the matching user record.

    Raises HTTP 401 for missing / invalid tokens and HTTP 403 for inactive
    accounts.  The returned dict contains every column from the ``users`` table.
    """
    settings = get_settings()
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
        )
        user_id: str | None = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    row = await conn.fetchrow(
        "SELECT * FROM users WHERE id = $1",
        user_id,
    )
    if row is None:
        raise credentials_exception

    user = dict(row)
    if not user["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive",
        )
    return user


# ── Optional user (public endpoints) ──────────────────────────────────────────
async def get_optional_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_optional_bearer)],
    conn: Annotated[asyncpg.Connection, Depends(get_db)],
) -> dict | None:
    """Return the logged-in user if a valid Bearer token is sent, otherwise ``None``.

    Used by public endpoints (e.g. the campaign page) that show extra data to the
    organizer but must still work for anonymous voters. A missing, expired or
    invalid token never raises; the request is simply treated as anonymous.
    """
    if credentials is None:
        return None

    settings = get_settings()
    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
        )
    except JWTError:
        return None

    user_id: str | None = payload.get("sub")
    if user_id is None:
        return None

    row = await conn.fetchrow("SELECT * FROM users WHERE id = $1", user_id)
    if row is None or not row["is_active"]:
        return None
    return dict(row)


# ── Type aliases for annotated injection ──────────────────────────────────────
DbConn = Annotated[asyncpg.Connection, Depends(get_db)]
CurrentUser = Annotated[dict, Depends(get_current_user)]
OptionalUser = Annotated[dict | None, Depends(get_optional_user)]