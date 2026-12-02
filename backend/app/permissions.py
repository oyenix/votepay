# File: backend/app/permissions.py
"""Who can do what on a campaign.

- owner: the person who created it. Can do everything, including seeing
  earnings, withdrawing and managing the team.
- admin: invited by email and accepted the invite. Can manage positions,
  candidates, awards, details and voting status, but never money or the team.
  A pending or declined invite gives no access.
"""

from typing import Literal

from fastapi import HTTPException, status

Role = Literal["owner", "admin"]


async def get_role(conn, campaign: dict, user: dict | None) -> Role | None:
    """Return the user's role on ``campaign`` (a campaigns row), or ``None``."""
    if user is None:
        return None
    if str(campaign["organizer_id"]) == str(user["id"]):
        return "owner"
    is_admin = await conn.fetchval(
        "SELECT 1 FROM campaign_admins WHERE campaign_id = $1 AND email = $2 AND status = 'accepted'",
        campaign["id"], str(user["email"]).lower(),
    )
    return "admin" if is_admin else None


async def require_role(conn, campaign_id: str, user: dict, *, owner_only: bool = False) -> tuple[dict, Role]:
    """Load the campaign and check access. Raises 404 / 403."""
    row = await conn.fetchrow("SELECT * FROM campaigns WHERE id = $1", campaign_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
    campaign = dict(row)
    role = await get_role(conn, campaign, user)
    if role is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You don't have access to this campaign",
        )
    if owner_only and role != "owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the campaign creator can do this",
        )
    return campaign, role