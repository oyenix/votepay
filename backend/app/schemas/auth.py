# File: backend/app/schemas/auth.py
"""Pydantic v2 schemas for authentication endpoints."""

from pydantic import BaseModel, EmailStr, Field, field_validator


class RegisterRequest(BaseModel):
    """Payload for creating a new user account."""

    full_name: str = Field(..., min_length=2, max_length=120, examples=["Amaka Okafor"])
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    phone: str | None = Field(None, pattern=r"^\+?[0-9]{10,15}$", examples=["+2348012345678"])

    @field_validator("full_name")
    @classmethod
    def strip_whitespace(cls, v: str) -> str:
        return v.strip()


class LoginRequest(BaseModel):
    """Payload for obtaining a JWT access token."""

    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    """JWT access token returned after successful authentication."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int  # seconds


class UserOut(BaseModel):
    """Public-facing user representation (no password hash)."""

    id: str
    email: str
    full_name: str
    phone: str | None
    is_active: bool
    is_platform_admin: bool = False  # can open the Platform page (PLATFORM_ADMIN_EMAILS)