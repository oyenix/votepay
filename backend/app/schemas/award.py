# File: backend/app/schemas/award.py
"""Pydantic v2 schemas for award-sales campaigns."""

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

MIN_AWARD_PRICE = Decimal("50.00")
MIN_BID_PRICE = Decimal("1000.00")  # minimum bid on a bidding award


class AwardCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=200, examples=["Tallest Guy in Class"])
    description: str | None = Field(None, max_length=500)
    price_naira: Decimal = Field(..., gt=0, decimal_places=2, examples=["5000.00"])  # minimum bid when bidding
    sort_order: int = Field(0, ge=0)
    is_bidding: bool = False

    @field_validator("price_naira")
    @classmethod
    def minimum_price(cls, v: Decimal) -> Decimal:
        if v < MIN_AWARD_PRICE:
            raise ValueError(f"Minimum award price is ₦{MIN_AWARD_PRICE:,.2f}")
        return v

    @model_validator(mode="after")
    def minimum_bid(self) -> "AwardCreate":
        if self.is_bidding and self.price_naira < MIN_BID_PRICE:
            raise ValueError(f"The minimum bid must be at least ₦{MIN_BID_PRICE:,.2f}")
        return self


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
    # Bidding (only meaningful when is_bidding)
    is_bidding: bool = False
    bid_state: str = "open"           # open | awaiting_payment | awaiting_creator | sold | void | unsold
    bid_count: int = 0
    highest_bid_naira: Decimal | None = None
    leader_name: str | None = None    # name the top bidder wants on the award
    pay_by: datetime | None = None    # deadline for the bidder who must pay now
    runner_up_name: str | None = None
    runner_up_naira: Decimal | None = None
    my_bid_id: str | None = None      # the logged-in member's bid on this award, if any


class AwardBuyRequest(BaseModel):
    """Buyer must be logged in; their name and email come from their account."""

    buyer_phone: str | None = Field(None, pattern=r"^\+?[0-9]{10,15}$")  # defaults to the account phone
    winner_name: str = Field(..., min_length=2, max_length=160)

    @field_validator("winner_name")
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


# ── Bidding ───────────────────────────────────────────────────────────────────

class BidCreate(BaseModel):
    """Bidder must be logged in; their name and email come from their account."""

    bidder_phone: str | None = Field(None, pattern=r"^\+?[0-9]{10,15}$")  # defaults to the account phone
    winner_name: str = Field(..., min_length=2, max_length=160)
    amount_naira: Decimal = Field(..., gt=0, decimal_places=2)

    @field_validator("winner_name")
    @classmethod
    def strip(cls, v: str) -> str:
        return v.strip()


class BidCreateResponse(BaseModel):
    bid_id: str
    payment_link: str
    deposit_naira: Decimal
    amount_naira: Decimal


class BidRaise(BaseModel):
    amount_naira: Decimal = Field(..., gt=0, decimal_places=2)


class BidPayResponse(BaseModel):
    payment_link: str
    balance_naira: Decimal


class BidDecision(BaseModel):
    action: Literal["offer_next", "void"]


class BidOut(BaseModel):
    """A bid as its owner (the logged-in bidder) sees it."""

    id: str
    award_id: str
    award_title: str
    campaign_id: str
    campaign_title: str
    bidder_name: str
    winner_name: str
    amount_naira: Decimal
    deposit_naira: Decimal
    balance_naira: Decimal            # what's left to pay if this bid wins
    deposit_status: str               # pending | paid | refunding | refunded | forfeited | applied | failed
    balance_status: str               # none | pending | paid | refunded
    award_state: str                  # the award's bid_state
    highest_naira: Decimal | None
    min_next_naira: Decimal           # smallest bid allowed right now
    is_leading: bool
    must_pay: bool                    # true when this bid has been offered the award
    pay_by: datetime | None
    bidding_ends_at: datetime | None
    note: str | None
    created_at: datetime


class BidAdminOut(BaseModel):
    """A bid as the campaign team sees it."""

    id: str
    bidder_name: str
    bidder_email: str
    bidder_phone: str | None
    winner_name: str
    amount_naira: Decimal
    deposit_naira: Decimal
    deposit_status: str
    balance_status: str
    created_at: datetime


class MyAwardPurchase(BaseModel):
    """An award the logged-in member bought (or tried to buy) at a fixed price."""

    tx_ref: str
    award_title: str
    campaign_id: str
    campaign_title: str
    winner_name: str
    amount_naira: Decimal
    status: str               # pending | successful | failed | refunded
    note: str | None
    created_at: datetime