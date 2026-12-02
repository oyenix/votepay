# File: backend/app/routers/team.py
"""Team router — invite admins by email, accept/decline invites, list "my campaigns".

How an invite works:
1. The campaign creator adds an email → a ``pending`` invite.
2. Whoever signs in to VotePay with that email sees it (popup + notification
   bell) and accepts or declines. This works even if they sign up later.
3. Only an ``accepted`` invite gives admin access.
"""

from decimal import Decimal

from fastapi import APIRouter, HTTPException, status

from app import activity
from app.dependencies import CurrentUser, DbConn
from app.permissions import require_role
from app.schemas.campaign import CampaignOut
from app.schemas.team import AdminInvite, AdminOut, InviteOut, TeamOut

router = APIRouter()


def _admin_out(row) -> AdminOut:
    return AdminOut(
        id=str(row["id"]),
        email=row["email"],
        full_name=row["full_name"],
        joined=row["full_name"] is not None,
        status=row["status"],
        created_at=row["created_at"],
    )


_ADMIN_SELECT = """
    SELECT a.id, a.email, a.status, a.created_at, u.full_name
    FROM campaign_admins a
    LEFT JOIN users u ON u.email = a.email
"""


# ─────────────────────────────────────────────────────────────────────────────
# My campaigns
# ─────────────────────────────────────────────────────────────────────────────

@router.get(
    "/campaigns/mine",
    response_model=list[CampaignOut],
    summary="Campaigns you created or help run",
)
async def my_campaigns(conn: DbConn, current_user: CurrentUser) -> list[CampaignOut]:
    rows = await conn.fetch(
        """
        SELECT c.*,
               CASE WHEN c.organizer_id = $1 THEN 'owner' ELSE 'admin' END AS role
        FROM campaigns c
        WHERE c.organizer_id = $1
           OR EXISTS (
                SELECT 1 FROM campaign_admins a
                WHERE a.campaign_id = c.id AND a.email = $2 AND a.status = 'accepted'
           )
        ORDER BY c.created_at DESC
        """,
        current_user["id"], str(current_user["email"]).lower(),
    )
    out = []
    for r in rows:
        d = dict(r)
        d["id"] = str(d["id"])
        d["organizer_id"] = str(d["organizer_id"])
        d["vote_price_naira"] = Decimal(d["vote_price_kobo"]) / 100
        out.append(CampaignOut(**{k: v for k, v in d.items() if k in CampaignOut.model_fields}))
    return out


# ─────────────────────────────────────────────────────────────────────────────
# Invites for the signed-in user
# ─────────────────────────────────────────────────────────────────────────────

@router.get(
    "/invites",
    response_model=list[InviteOut],
    summary="Admin invites waiting for you to accept or decline",
)
async def my_invites(conn: DbConn, current_user: CurrentUser) -> list[InviteOut]:
    rows = await conn.fetch(
        """
        SELECT a.id, a.campaign_id, a.created_at, c.title, c.campaign_type, u.full_name AS invited_by
        FROM campaign_admins a
        JOIN campaigns c ON c.id = a.campaign_id
        JOIN users u ON u.id = a.added_by
        WHERE a.email = $1 AND a.status = 'pending'
        ORDER BY a.created_at DESC
        """,
        str(current_user["email"]).lower(),
    )
    return [
        InviteOut(
            id=str(r["id"]),
            campaign_id=str(r["campaign_id"]),
            campaign_title=r["title"],
            campaign_type=r["campaign_type"],
            invited_by=r["invited_by"],
            created_at=r["created_at"],
        )
        for r in rows
    ]


async def _respond(conn, invite_id: str, user: dict, new_status: str) -> dict:
    row = await conn.fetchrow(
        """
        UPDATE campaign_admins SET status = $1, responded_at = NOW()
        WHERE id = $2 AND email = $3 AND status = 'pending'
        RETURNING campaign_id
        """,
        new_status, invite_id, str(user["email"]).lower(),
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This invite is no longer available")
    if new_status == "accepted":
        await activity.log(conn, row["campaign_id"], "team", f"{user['full_name']} joined the team as an admin")
    else:
        await activity.log(conn, row["campaign_id"], "team", f"{user['full_name']} declined your admin invite", owner_only=True)
    return {"status": new_status, "campaign_id": str(row["campaign_id"])}


@router.post("/invites/{invite_id}/accept", summary="Accept an admin invite")
async def accept_invite(invite_id: str, conn: DbConn, current_user: CurrentUser) -> dict:
    return await _respond(conn, invite_id, current_user, "accepted")


@router.post("/invites/{invite_id}/decline", summary="Decline an admin invite")
async def decline_invite(invite_id: str, conn: DbConn, current_user: CurrentUser) -> dict:
    return await _respond(conn, invite_id, current_user, "declined")


# ─────────────────────────────────────────────────────────────────────────────
# Campaign team (creator manages, admins can view)
# ─────────────────────────────────────────────────────────────────────────────

@router.get(
    "/campaigns/{campaign_id}/admins",
    response_model=TeamOut,
    summary="See who runs a campaign (owner or admin)",
)
async def list_admins(campaign_id: str, conn: DbConn, current_user: CurrentUser) -> TeamOut:
    campaign, role = await require_role(conn, campaign_id, current_user)
    owner = await conn.fetchrow("SELECT full_name, email FROM users WHERE id = $1", campaign["organizer_id"])
    rows = await conn.fetch(_ADMIN_SELECT + " WHERE a.campaign_id = $1 ORDER BY a.created_at", campaign_id)
    admins = [_admin_out(r) for r in rows]
    if role != "owner":
        # Admins only see the people actually on the team.
        admins = [a for a in admins if a.status == "accepted"]
    return TeamOut(owner_name=owner["full_name"], owner_email=owner["email"], admins=admins)


@router.post(
    "/campaigns/{campaign_id}/admins",
    response_model=AdminOut,
    status_code=status.HTTP_201_CREATED,
    summary="Invite an admin by email (owner only)",
)
async def add_admin(campaign_id: str, body: AdminInvite, conn: DbConn, current_user: CurrentUser) -> AdminOut:
    await require_role(conn, campaign_id, current_user, owner_only=True)
    email = str(body.email).strip().lower()

    if email == str(current_user["email"]).lower():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="That's your own email. You already own this campaign.",
        )

    existing = await conn.fetchrow(
        "SELECT id, status FROM campaign_admins WHERE campaign_id = $1 AND email = $2",
        campaign_id, email,
    )
    if existing and existing["status"] == "accepted":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This person is already an admin")
    if existing and existing["status"] == "pending":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This person already has an invite waiting")

    if existing:  # declined before → invite again
        admin_id = existing["id"]
        await conn.execute(
            """
            UPDATE campaign_admins
            SET status = 'pending', responded_at = NULL, added_by = $1, created_at = NOW()
            WHERE id = $2
            """,
            current_user["id"], admin_id,
        )
    else:
        admin_id = await conn.fetchval(
            """
            INSERT INTO campaign_admins (campaign_id, email, added_by, status)
            VALUES ($1, $2, $3, 'pending')
            RETURNING id
            """,
            campaign_id, email, current_user["id"],
        )

    await activity.log(conn, campaign_id, "team", f"You invited {email} to be an admin", owner_only=True)
    row = await conn.fetchrow(_ADMIN_SELECT + " WHERE a.id = $1", admin_id)
    return _admin_out(row)


@router.delete(
    "/campaigns/{campaign_id}/admins/{admin_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove an admin or cancel an invite (owner), or leave a campaign (the admin)",
)
async def remove_admin(campaign_id: str, admin_id: str, conn: DbConn, current_user: CurrentUser) -> None:
    _, role = await require_role(conn, campaign_id, current_user)

    admin = await conn.fetchrow(
        "SELECT a.email, a.status, u.full_name FROM campaign_admins a "
        "LEFT JOIN users u ON u.email = a.email WHERE a.id = $1 AND a.campaign_id = $2",
        admin_id, campaign_id,
    )
    if admin is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Admin not found")

    is_self = admin["email"] == str(current_user["email"]).lower()
    if role != "owner" and not is_self:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the campaign creator can remove admins",
        )

    await conn.execute("DELETE FROM campaign_admins WHERE id = $1", admin_id)
    who = admin["full_name"] or admin["email"]
    if is_self:
        await activity.log(conn, campaign_id, "team", f"{who} left the team")
    elif admin["status"] == "accepted":
        await activity.log(conn, campaign_id, "team", f"{current_user['full_name']} removed {who} from the team")
    else:
        await activity.log(conn, campaign_id, "team", f"You cancelled the invite for {admin['email']}", owner_only=True)