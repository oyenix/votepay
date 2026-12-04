# File: backend/app/routers/campaigns.py
"""Campaigns router — CRUD for campaigns, posts, candidates, and results."""

from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query, status

from app.dependencies import CurrentUser, DbConn, OptionalUser
from app.schemas.campaign import (
    CampaignCreate,
    CampaignDetail,
    CampaignEarnings,
    CampaignOut,
    CampaignResults,
    CampaignUpdate,
    CandidateCreate,
    CandidateOut,
    CandidateResult,
    PostCreate,
    PostOut,
    PostResult,
    PostWithCandidates,
)
from app.routers.awards import list_awards_for
from app.services.campaign_service import get_campaign_with_results, status_from_times
from app import activity
from app.permissions import get_role, require_role

router = APIRouter()


# ─────────────────────────────────────────────────────────────────────────────
# Helper utilities
# ─────────────────────────────────────────────────────────────────────────────

def _row_to_campaign_out(row: dict) -> CampaignOut:
    d = dict(row)
    d["id"] = str(d["id"])
    d["organizer_id"] = str(d["organizer_id"])
    d["vote_price_naira"] = Decimal(d["vote_price_kobo"]) / 100
    return CampaignOut(**d)


async def _assert_campaign_manager(conn, campaign_id: str, user: dict) -> dict:
    """Return the campaign row if ``user`` is its owner or an admin; else 404 / 403."""
    campaign, _ = await require_role(conn, campaign_id, user)
    return campaign


# ─────────────────────────────────────────────────────────────────────────────
# Campaign endpoints
# ─────────────────────────────────────────────────────────────────────────────

@router.get(
    "/campaigns",
    response_model=list[CampaignOut],
    summary="List all active campaigns",
)
async def list_campaigns(
    conn: DbConn,
    status_filter: str | None = Query(None, alias="status"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
) -> list[CampaignOut]:
    """Return a paginated list of campaigns.

    Optionally filter by ``status`` (draft | active | paused | ended).
    """
    if status_filter:
        rows = await conn.fetch(
            "SELECT * FROM campaigns WHERE status = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3",
            status_filter, limit, offset,
        )
    else:
        rows = await conn.fetch(
            "SELECT * FROM campaigns ORDER BY created_at DESC LIMIT $1 OFFSET $2",
            limit, offset,
        )
    return [_row_to_campaign_out(dict(r)) for r in rows]


@router.post(
    "/campaigns",
    response_model=CampaignOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new campaign (voting or award sales)",
)
async def create_campaign(
    body: CampaignCreate,
    conn: DbConn,
    current_user: CurrentUser,
) -> CampaignOut:
    """Create a new campaign owned by the authenticated user.

    ``vote_price_naira`` is converted to kobo server-side before storage.
    Award campaigns don't sell votes; their vote price is stored as the
    minimum only because the column can't be empty.
    """
    campaign_id = str(uuid4())
    price = body.vote_price_naira if body.campaign_type == "voting" else Decimal("50.00")
    vote_price_kobo = int(price * 100)

    row = await conn.fetchrow(
        """
        INSERT INTO campaigns (id, organizer_id, title, description, vote_price_kobo, starts_at, ends_at, campaign_type, cover_image_url)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING *
        """,
        campaign_id,
        current_user["id"],
        body.title,
        body.description,
        vote_price_kobo,
        body.starts_at,
        body.ends_at,
        body.campaign_type,
        (body.cover_image_url or "").strip() or None,
    )
    return _row_to_campaign_out(dict(row))


@router.get(
    "/campaigns/{campaign_id}",
    response_model=CampaignDetail,
    summary="Get a campaign with all posts and candidates",
)
async def get_campaign(
    campaign_id: str,
    conn: DbConn,
    current_user: OptionalUser,
) -> CampaignDetail:
    """Return full campaign detail including posts and candidates.

    ``my_role`` tells the caller whether they own or help run the campaign.
    Earnings are included only for the owner.
    Authentication is optional for public viewing.
    """
    campaign_row = await conn.fetchrow("SELECT * FROM campaigns WHERE id = $1", campaign_id)
    if campaign_row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")

    campaign = dict(campaign_row)
    campaign["id"] = str(campaign["id"])
    campaign["organizer_id"] = str(campaign["organizer_id"])
    campaign["vote_price_naira"] = Decimal(campaign["vote_price_kobo"]) / 100

    # Build posts → candidates tree
    post_rows = await conn.fetch(
        "SELECT * FROM posts WHERE campaign_id = $1 ORDER BY sort_order, created_at",
        campaign_id,
    )
    candidate_rows = await conn.fetch(
        "SELECT * FROM candidates WHERE campaign_id = $1 ORDER BY name",
        campaign_id,
    )

    # Index candidates by post_id
    cand_map: dict[str, list[CandidateOut]] = {}
    for c in candidate_rows:
        pid = str(c["post_id"])
        cand_map.setdefault(pid, []).append(
            CandidateOut(
                id=str(c["id"]),
                post_id=str(c["post_id"]),
                campaign_id=str(c["campaign_id"]),
                name=c["name"],
                bio=c["bio"],
                image_url=c["image_url"],
                vote_count=c["vote_count"],
                created_at=c["created_at"],
            )
        )

    posts = [
        PostWithCandidates(
            id=str(p["id"]),
            campaign_id=str(p["campaign_id"]),
            title=p["title"],
            description=p["description"],
            sort_order=p["sort_order"],
            created_at=p["created_at"],
            candidates=cand_map.get(str(p["id"]), []),
        )
        for p in post_rows
    ]

    my_role = await get_role(conn, campaign_row, current_user)

    # Earnings only visible to the owner (admins manage candidates, not money)
    earnings: CampaignEarnings | None = None
    if my_role == "owner":
        def to_naira(kobo: int) -> Decimal:
            return Decimal(kobo) / 100

        available = campaign["organizer_earned_kobo"] - campaign["organizer_withdrawn_kobo"]
        earnings = CampaignEarnings(
            total_collected_naira=to_naira(campaign["total_collected_kobo"]),
            platform_earned_naira=to_naira(campaign["platform_earned_kobo"]),
            organizer_earned_naira=to_naira(campaign["organizer_earned_kobo"]),
            organizer_withdrawn_naira=to_naira(campaign["organizer_withdrawn_kobo"]),
            available_to_withdraw_naira=to_naira(max(available, 0)),
        )

    awards = (
        await list_awards_for(conn, campaign_id, current_user["id"] if current_user else None)
        if campaign["campaign_type"] == "awards"
        else []
    )

    return CampaignDetail(**campaign, posts=posts, awards=awards, earnings=earnings, my_role=my_role)


@router.put(
    "/campaigns/{campaign_id}",
    response_model=CampaignOut,
    summary="Update a campaign (owner or admin)",
)
async def update_campaign(
    campaign_id: str,
    body: CampaignUpdate,
    conn: DbConn,
    current_user: CurrentUser,
) -> CampaignOut:
    """Update mutable fields of a campaign.

    The owner and campaign admins may update it.  Only provided fields are
    changed (PATCH semantics despite using PUT verb).
    """
    before = await _assert_campaign_manager(conn, campaign_id, current_user)

    # Build dynamic SET clause from non-None fields
    updates: dict[str, object] = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No fields to update",
        )

    # Voting opens and closes by the start and end time; only pause / resume is manual.
    wanted = updates.get("status")
    if wanted == "paused" and before["status"] != "active":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only a live campaign can be paused")
    if wanted == "active" and before["status"] != "paused":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The campaign opens and closes automatically at its start and end time",
        )

    starts_at = updates.get("starts_at", before["starts_at"])
    ends_at = updates.get("ends_at", before["ends_at"])
    if starts_at and ends_at and ends_at <= starts_at:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="End time must be after the start time")
    if "starts_at" in updates or "ends_at" in updates or wanted == "active":
        current = "active" if wanted == "active" else before["status"]
        updates["status"] = status_from_times(current, starts_at, ends_at)

    set_parts = []
    values: list = []
    for i, (col, val) in enumerate(updates.items(), start=1):
        if col == "cover_image_url":
            val = str(val).strip() or None  # empty string removes the cover
        set_parts.append(f"{col} = ${i}")
        values.append(val)
    values.append(campaign_id)

    row = await conn.fetchrow(
        f"UPDATE campaigns SET {', '.join(set_parts)} WHERE id = ${len(values)} RETURNING *",
        *values,
    )

    who = current_user["full_name"]
    new_status = updates.get("status")
    if new_status and new_status != before["status"]:
        selling = "award sales" if before.get("campaign_type") == "awards" else "voting"
        message = {
            "active": f"{who} resumed {selling}" if before["status"] == "paused" else f"{selling.capitalize()} opened",
            "paused": f"{who} paused {selling}",
            "ended": f"{selling.capitalize()} closed at the end time. Results are final.",
            "draft": f"{selling.capitalize()} will open at the new start time",
        }[new_status]
        await activity.log(conn, campaign_id, "status", message)
    if set(updates) - {"status"}:
        await activity.log(conn, campaign_id, "settings", f"{who} edited the campaign details")

    return _row_to_campaign_out(dict(row))


# ─────────────────────────────────────────────────────────────────────────────
# Post endpoints
# ─────────────────────────────────────────────────────────────────────────────

@router.post(
    "/campaigns/{campaign_id}/posts",
    response_model=PostOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add a voting position to a campaign",
)
async def create_post(
    campaign_id: str,
    body: PostCreate,
    conn: DbConn,
    current_user: CurrentUser,
) -> PostOut:
    """Add a new position (e.g. 'School President') to the campaign.

    The owner and campaign admins may add posts.
    """
    await _assert_campaign_manager(conn, campaign_id, current_user)

    post_id = str(uuid4())
    row = await conn.fetchrow(
        """
        INSERT INTO posts (id, campaign_id, title, description, sort_order)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING *
        """,
        post_id, campaign_id, body.title, body.description, body.sort_order,
    )
    await activity.log(conn, campaign_id, "content", f"{current_user['full_name']} added the position “{body.title}”")
    return PostOut(
        id=str(row["id"]),
        campaign_id=str(row["campaign_id"]),
        title=row["title"],
        description=row["description"],
        sort_order=row["sort_order"],
        created_at=row["created_at"],
    )


# ─────────────────────────────────────────────────────────────────────────────
# Candidate endpoints
# ─────────────────────────────────────────────────────────────────────────────

@router.post(
    "/posts/{post_id}/candidates",
    response_model=CandidateOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add a candidate to a post",
)
async def create_candidate(
    post_id: str,
    body: CandidateCreate,
    conn: DbConn,
    current_user: CurrentUser,
) -> CandidateOut:
    """Add a candidate to an existing post.

    The owner and campaign admins may add candidates.
    """
    post_row = await conn.fetchrow("SELECT * FROM posts WHERE id = $1", post_id)
    if post_row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")

    campaign_id = str(post_row["campaign_id"])
    await _assert_campaign_manager(conn, campaign_id, current_user)

    candidate_id = str(uuid4())
    row = await conn.fetchrow(
        """
        INSERT INTO candidates (id, post_id, campaign_id, name, bio, image_url)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
        """,
        candidate_id, post_id, campaign_id, body.name, body.bio, body.image_url,
    )
    await activity.log(
        conn, campaign_id, "content",
        f"{current_user['full_name']} added {body.name} to “{post_row['title']}”",
    )
    return CandidateOut(
        id=str(row["id"]),
        post_id=str(row["post_id"]),
        campaign_id=str(row["campaign_id"]),
        name=row["name"],
        bio=row["bio"],
        image_url=row["image_url"],
        vote_count=row["vote_count"],
        created_at=row["created_at"],
    )


# ─────────────────────────────────────────────────────────────────────────────
# Results endpoint
# ─────────────────────────────────────────────────────────────────────────────

@router.get(
    "/campaigns/{campaign_id}/results",
    response_model=CampaignResults,
    summary="Get live vote results for a campaign",
)
async def get_campaign_results(
    campaign_id: str,
    conn: DbConn,
) -> CampaignResults:
    """Return live vote counts per candidate, grouped by post.

    Counts are sourced from the cached ``vote_count`` column on candidates,
    which is updated atomically by a database trigger on each confirmed payment.
    """
    return await get_campaign_with_results(conn, campaign_id)