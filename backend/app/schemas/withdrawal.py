"""Pydantic v2 schemas for banks and organizer withdrawals."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field


class BankOut(BaseModel):
    code: str
    name: str


class ResolveAccountRequest(BaseModel):
    account_number: str = Field(..., pattern=r"^[0-9]{10}$", examples=["0690000031"])
    bank_code: str = Field(..., min_length=2, max_length=10, examples=["044"])


class ResolveAccountResponse(BaseModel):
    account_name: str


class WithdrawalCreate(BaseModel):
    """Organizer's request to cash out part of a campaign's earnings."""

    amount_naira: Decimal = Field(..., gt=0, decimal_places=2, examples=["5000.00"])
    account_number: str = Field(..., pattern=r"^[0-9]{10}$")
    bank_code: str = Field(..., min_length=2, max_length=10)


class WithdrawalOut(BaseModel):
    id: str
    campaign_id: str
    amount_naira: Decimal
    bank_code: str
    bank_name: str | None = None
    account_number: str
    account_name: str
    status: str  # pending | processing | completed | failed
    failure_reason: str | None
    created_at: datetime
    updated_at: datetime