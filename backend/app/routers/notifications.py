# File: backend/app/routers/notifications.py
"""Notifications router — activity on campaigns you created or help run."""

from decimal import Decimal

from fastapi import APIRouter, Query

from app.dependencies import CurrentUser, DbConn
from app.schemas.notification import NotificationOut, NotificationsOut

router = APIRouter()

# Campaigns the user can see activity for, plus whether they own each one.
_VISIBLE = """
    WITH mine AS (
        SELECT c.id, c.title, (c.organizer_id = $1) AS is_owner
        FROM campaigns c
        WHERE c.organizer_id = $1
           OR EXISTS (SELECT 1 FROM campaign_admins a
                      WHERE a.campaign_id = c.id AND a.email = $2 AND a.status = 'accepted')
    )
"""


@router.get("", response_model=NotificationsOut, summary="Your latest notifications")
async def list_notifications(
    conn: DbConn,
    current_user: CurrentUser,
    limit: int = Query(30, ge=1, le=100),
) -> NotificationsOut:
    args = (current_user["id"], str(current_user["email"]).lower())
    seen_at = current_user.get("notifications_seen_at")

    rows = await conn.fetch(
        _VISIBLE
        + """
        SELECT act.*, m.title AS campaign_title, m.is_owner
        FROM campaign_activity act
        JOIN mine m ON m.id = act.campaign_id
        WHERE (NOT act.owner_only OR m.is_owner)
        ORDER BY act.created_at DESC
        LIMIT $3
        """,
        *args, limit,
    )
    unread = await conn.fetchval(
        _VISIBLE
        + """
        SELECT count(*) FROM campaign_activity act
        JOIN mine m ON m.id = act.campaign_id
        WHERE (NOT act.owner_only OR m.is_owner)
          AND ($3::timestamptz IS NULL OR act.created_at > $3)
        """,
        *args, seen_at,
    )

    items = [
        NotificationOut(
            id=str(r["id"]),
            campaign_id=str(r["campaign_id"]),
            campaign_title=r["campaign_title"],
            kind=r["kind"],
            message=r["message"],
            amount_naira=(Decimal(r["amount_kobo"]) / 100) if (r["is_owner"] and r["amount_kobo"] is not None) else None,
            created_at=r["created_at"],
            unread=seen_at is None or r["created_at"] > seen_at,
        )
        for r in rows
    ]
    return NotificationsOut(unread_count=unread, items=items)


@router.post("/read", summary="Mark all notifications as read")
async def mark_read(conn: DbConn, current_user: CurrentUser) -> dict:
    await conn.execute("UPDATE users SET notifications_seen_at = NOW() WHERE id = $1", current_user["id"])
    return {"status": "ok"}