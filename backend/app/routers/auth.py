# File: backend/app/routers/auth.py
"""Authentication router — register and login."""

from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi import APIRouter, HTTPException, status
from jose import jwt
from passlib.context import CryptContext

from app.config import get_settings
from app.dependencies import CurrentUser, DbConn
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse, UserOut

router = APIRouter()
_pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")


def _hash_password(plain: str) -> str:
    return _pwd_ctx.hash(plain)


def _verify_password(plain: str, hashed: str) -> bool:
    return _pwd_ctx.verify(plain, hashed)


def _create_access_token(user_id: str) -> tuple[str, int]:
    """Return (jwt_token, expires_in_seconds)."""
    settings = get_settings()
    expire_seconds = settings.access_token_expire_minutes * 60
    expire = datetime.now(tz=timezone.utc) + timedelta(seconds=expire_seconds)
    payload = {"sub": user_id, "exp": expire, "iat": datetime.now(tz=timezone.utc)}
    token = jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    return token, expire_seconds


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user account",
)
async def register(body: RegisterRequest, conn: DbConn) -> TokenResponse:
    """Create a new VotePay account and return a JWT access token.

    Returns ``409 Conflict`` if the email is already registered.
    """
    existing = await conn.fetchval(
        "SELECT id FROM users WHERE email = $1",
        body.email.lower(),
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with that email already exists",
        )

    user_id = str(uuid4())
    hashed = _hash_password(body.password)

    await conn.execute(
        """
        INSERT INTO users (id, email, full_name, phone, hashed_password)
        VALUES ($1, $2, $3, $4, $5)
        """,
        user_id,
        body.email.lower(),
        body.full_name,
        body.phone,
        hashed,
    )

    token, expires_in = _create_access_token(user_id)
    return TokenResponse(access_token=token, expires_in=expires_in)


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Authenticate and receive a JWT access token",
)
async def login(body: LoginRequest, conn: DbConn) -> TokenResponse:
    """Validate email and password, then return a JWT.

    Returns ``401 Unauthorized`` for any credential mismatch to avoid
    leaking whether the email exists.
    """
    row = await conn.fetchrow(
        "SELECT id, hashed_password, is_active FROM users WHERE email = $1",
        body.email.lower(),
    )
    if row is None or not _verify_password(body.password, row["hashed_password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not row["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive",
        )

    token, expires_in = _create_access_token(str(row["id"]))
    return TokenResponse(access_token=token, expires_in=expires_in)


@router.get(
    "/me",
    response_model=UserOut,
    summary="Return the authenticated user's profile",
)
async def get_me(current_user: CurrentUser) -> UserOut:
    """Return the currently authenticated user's public profile data."""
    return UserOut(
        id=str(current_user["id"]),
        email=current_user["email"],
        full_name=current_user["full_name"],
        phone=current_user["phone"],
        is_active=current_user["is_active"],
        is_platform_admin=current_user["email"].lower() in get_settings().platform_admins,
    )