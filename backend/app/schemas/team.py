# File: backend/app/schemas/team.py
"""Pydantic v2 schemas for campaign team (admins)."""

from datetime import datetime

from pydantic import BaseModel, EmailStr


class AdminInvite(BaseModel):
    email: EmailStr


class AdminOut(BaseModel):
    id: str
    email: str
    full_name: str | None  # None until they sign up with this email
    joined: bool           # True once a VotePay account exists for this email
    status: str            # pending | accepted | declined
    created_at: datetime


class InviteOut(BaseModel):
    """An invite waiting for the signed-in user to accept or decline."""

    id: str
    campaign_id: str
    campaign_title: str
    campaign_type: str
    invited_by: str
    created_at: datetime


class TeamOut(BaseModel):
    owner_name: str
    owner_email: str
    admins: list[AdminOut]