# File: backend/app/schemas/campaign.py
"""Pydantic v2 schemas for campaign, post, and candidate resources."""

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


# ── Candidate ─────────────────────────────────────────────────────────────────

class CandidateCreate(BaseModel):
    """Payload for adding a candidate to a post."""

    name: str = Field(..., min_length=2, max_length=160)
    bio: str | None = Field(None, max_length=1000)
    image_url: str | None = Field(None, max_length=2048)


class CandidateOut(BaseModel):
    """Candidate representation returned to clients."""

    id: str
    post_id: str
    campaign_id: str
    name: str
    bio: str | None
    image_url: str | None
    vote_count: int
    created_at: datetime


# ── Post ──────────────────────────────────────────────────────────────────────

class PostCreate(BaseModel):
    """Payload for creating a voting position within a campaign."""

    title: str = Field(..., min_length=2, max_length=200, examples=["School President"])
    description: str | None = Field(None, max_length=500)
    sort_order: int = Field(0, ge=0)


class PostOut(BaseModel):
    """Post representation without nested candidates."""

    id: str
    campaign_id: str
    title: str
    description: str | None
    sort_order: int
    created_at: datetime


class PostWithCandidates(PostOut):
    """Post including its candidates list — used in campaign detail views."""

    candidates: list[CandidateOut] = []


# ── Campaign ──────────────────────────────────────────────────────────────────

MIN_VOTE_PRICE = Decimal("50.00")

class CampaignCreate(BaseModel):
    """Payload for creating a new campaign.

    ``campaign_type``:
    - ``voting``: people pay per vote (``vote_price_naira`` required).
    - ``awards``: people buy awards outright; each award has its own price,
      so ``vote_price_naira`` is not needed.

    Money fields are in naira; the backend stores kobo to avoid float drift.
    """

    title: str = Field(..., min_length=3, max_length=200)
    description: str | None = Field(None, max_length=2000)
    campaign_type: Literal["voting", "awards"] = "voting"
    vote_price_naira: Decimal | None = Field(None, gt=0, decimal_places=2, examples=["100.00"])
    cover_image_url: str | None = Field(None, max_length=2048)
    starts_at: datetime
    ends_at: datetime

    @model_validator(mode="after")
    def check(self) -> "CampaignCreate":
        if self.campaign_type == "voting":
            if self.vote_price_naira is None:
                raise ValueError("vote_price_naira is required for a voting campaign")
            if self.vote_price_naira < MIN_VOTE_PRICE:
                raise ValueError(f"Minimum vote price is ₦{MIN_VOTE_PRICE:,.2f}")
        if self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be after starts_at")
        if self.ends_at <= datetime.now(tz=self.ends_at.tzinfo):
            raise ValueError("ends_at must be in the future")
        return self


class CampaignUpdate(BaseModel):
    """Partial update payload for a campaign.  All fields optional."""

    title: str | None = Field(None, min_length=3, max_length=200)
    description: str | None = None
    # Start and end times open and close the campaign; only pause / resume is manual.
    status: str | None = Field(None, pattern="^(active|paused)$")
    cover_image_url: str | None = Field(None, max_length=2048)  # "" removes the cover
    starts_at: datetime | None = None
    ends_at: datetime | None = None


class CampaignOut(BaseModel):
    """Lightweight campaign summary for list responses."""

    id: str
    organizer_id: str
    title: str
    description: str | None
    vote_price_kobo: int
    vote_price_naira: Decimal
    campaign_type: str = "voting"  # voting | awards
    cover_image_url: str | None = None
    status: str
    starts_at: datetime | None
    ends_at: datetime | None
    created_at: datetime
    updated_at: datetime
    role: str | None = None  # "owner" | "admin" — only filled in on /campaigns/mine

    @classmethod
    def from_row(cls, row: dict) -> "CampaignOut":
        """Construct from an asyncpg row dict, deriving vote_price_naira."""
        data = dict(row)
        data["vote_price_naira"] = Decimal(data["vote_price_kobo"]) / 100
        return cls(**data)


class CampaignEarnings(BaseModel):
    """Earnings breakdown visible only to the campaign organizer."""

    total_collected_naira: Decimal
    platform_earned_naira: Decimal
    organizer_earned_naira: Decimal
    organizer_withdrawn_naira: Decimal
    available_to_withdraw_naira: Decimal


class CampaignDetail(CampaignOut):
    """Full campaign detail including posts → candidates."""

    posts: list[PostWithCandidates] = []
    awards: list["AwardOut"] = []  # award-sales campaigns only
    earnings: CampaignEarnings | None = None  # Only populated for the owner
    my_role: str | None = None  # "owner" | "admin" | None (visitor)


# ── Results / leaderboard ─────────────────────────────────────────────────────

class CandidateResult(BaseModel):
    candidate_id: str
    candidate_name: str
    vote_count: int
    percentage: float


class PostResult(BaseModel):
    post_id: str
    post_title: str
    total_votes: int
    candidates: list[CandidateResult]


class CampaignResults(BaseModel):
    """Aggregated live results for a campaign."""

    campaign_id: str
    campaign_title: str
    posts: list[PostResult]


from app.schemas.award import AwardOut  # noqa: E402  (avoid circular import at top)

CampaignDetail.model_rebuild()