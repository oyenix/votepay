# File: backend/app/schemas/award.py
"""Pydantic v2 schemas for award-sales campaigns."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, EmailStr, Field, field_validator

MIN_AWARD_PRICE = Decimal("50.00")


class AwardCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=200, examples=["Tallest Guy in Class"])
    description: str | None = Field(None, max_length=500)
    price_naira: Decimal = Field(..., gt=0, decimal_places=2, examples=["5000.00"])
    sort_order: int = Field(0, ge=0)

    @field_validator("price_naira")
    @classmethod
    def minimum_price(cls, v: Decimal) -> Decimal:
        if v < MIN_AWARD_PRICE:
            raise ValueError(f"Minimum award price is ₦{MIN_AWARD_PRICE:,.2f}")
        return v


class AwardOut(BaseModel):
    id: str
    campaign_id: str
    title: str
    description: str | None
    price_naira: Decimal
    sort_order: int
    status: str                       # available | reserved | won
    winner_name: str | None
    won_at: datetime | None
    reserved_until: datetime | None   # when status == reserved
    created_at: datetime


class AwardBuyRequest(BaseModel):
    buyer_name: str = Field(..., min_length=2, max_length=160)
    buyer_email: EmailStr
    buyer_phone: str | None = Field(None, pattern=r"^\+?[0-9]{10,15}$")
    winner_name: str = Field(..., min_length=2, max_length=160)

    @field_validator("buyer_name", "winner_name")
    @classmethod
    def strip(cls, v: str) -> str:
        return v.strip()


class AwardBuyResponse(BaseModel):
    tx_ref: str
    payment_link: str
    amount_naira: Decimal
    award_id: str
    campaign_id: str
    reserved_until: datetime


class AwardPurchaseStatus(BaseModel):
    tx_ref: str
    status: str               # pending | successful | failed | refunded
    award_title: str
    winner_name: str
    amount_naira: Decimal
    campaign_id: str
    note: str | None