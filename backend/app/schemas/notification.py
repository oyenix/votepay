# File: backend/app/schemas/notification.py
"""Pydantic v2 schemas for the notification bell."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel


class NotificationOut(BaseModel):
    id: str
    campaign_id: str
    campaign_title: str
    kind: str                       # vote | award | status | content | team | withdrawal | settings
    message: str
    amount_naira: Decimal | None    # creator only; None for admins
    created_at: datetime
    unread: bool


class NotificationsOut(BaseModel):
    unread_count: int
    items: list[NotificationOut]