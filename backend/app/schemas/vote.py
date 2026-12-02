# File: backend/app/schemas/vote.py
"""Pydantic v2 schemas for vote initiation and payment status."""

from decimal import Decimal
from typing import Any

from pydantic import BaseModel, EmailStr, Field, field_validator


class VoteInitiateRequest(BaseModel):
    """Payload sent by the voter's client to begin a vote purchase.

    The platform always recalculates the amount server-side from the
    campaign's ``vote_price_kobo``; the client never controls pricing.
    """

    campaign_id: str
    candidate_id: str
    vote_quantity: int = Field(1, ge=1, le=100)
    voter_name: str = Field(..., min_length=2, max_length=160)
    voter_email: EmailStr
    voter_phone: str | None = Field(None, pattern=r"^\+?[0-9]{10,15}$")

    @field_validator("voter_name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        return v.strip()


class VoteInitiateResponse(BaseModel):
    """Returned to the client after a payment session is created."""

    tx_ref: str               # VotePay-generated reference; poll this for status
    payment_link: str         # Bachs hosted checkout URL
    amount_naira: Decimal     # Total charged (informational; authoritative is server side)
    vote_quantity: int
    candidate_id: str
    campaign_id: str


class TransactionStatusOut(BaseModel):
    """Public status of a vote transaction (for polling from the frontend)."""

    tx_ref: str
    status: str
    vote_quantity: int
    candidate_id: str
    campaign_id: str
    amount_naira: Decimal