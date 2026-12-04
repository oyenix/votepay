# File: backend/app/routers/awards.py
"""Awards router — award-sales campaigns.

An award (e.g. "Tallest Guy in Class") has a fixed price. The first person to
pay for it wins it, and the name they typed becomes the winner.
Buyers must be logged in (registered members), so every purchase is tied to an
account. Voters, by contrast, don't need one.
(Awards marked ``is_bidding`` are sold by bidding instead; see ``bids.py``.)

How double-buying is prevented:
1. Clicking Buy puts a 15-minute hold on the award (a ``pending`` purchase with
   ``expires_at``). While that hold is active nobody else can start paying.
2. The Bachs checkout link itself expires after 15 minutes.
3. If a payment still arrives after someone else has already won (very rare,
   e.g. a delayed bank transfer), the webhook refunds it automatically.
"""

from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, status

from app import activity
from app.config import get_settings
from app.dependencies import CurrentUser, DbConn
from app.permissions import require_role
from app.schemas.award import (
    AwardBuyRequest,
    AwardBuyResponse,
    AwardCreate,
    AwardOut,
    AwardPurchaseStatus,
    MyAwardPurchase,
)
from app.routers.webhooks import confirm_award_payment
from app.services.bachs import (
    MIN_CHARGE_KOBO,
    BachsError,
    checkout_id_from,
    clean_ref,
    initiate_payment,
    paid_charge_for_checkout,
)

router = APIRouter()

HOLD_MINUTES = 15
TX_PREFIX = "VPAW-"


def _naira_or_none(kobo) -> Decimal | None:
    return None if kobo is None else Decimal(kobo) / 100


def _award_out(row) -> AwardOut:
    if row["winner_name"]:
        state, until = "won", None
    elif row.get("is_bidding"):
        state, until = "bidding", None
    elif row["reserved_until"]:
        state, until = "reserved", row["reserved_until"]
    else:
        state, until = "available", None
    return AwardOut(
        id=str(row["id"]),
        campaign_id=str(row["campaign_id"]),
        title=row["title"],
        description=row["description"],
        price_naira=Decimal(row["price_kobo"]) / 100,
        sort_order=row["sort_order"],
        status=state,
        winner_name=row["winner_name"],
        won_at=row["won_at"],
        reserved_until=until,
        created_at=row["created_at"],
        is_bidding=row.get("is_bidding") or False,
        bid_state=row.get("bid_state") or "open",
        bid_count=row.get("bid_count") or 0,
        highest_bid_naira=_naira_or_none(row.get("highest_kobo")),
        leader_name=row.get("leader_name"),
        pay_by=row.get("pay_by"),
        runner_up_name=row.get("runner_up_name"),
        runner_up_naira=_naira_or_none(row.get("runner_up_kobo")),
        my_bid_id=str(row["my_bid_id"]) if row.get("my_bid_id") else None,
    )


_AWARDS_SQL = """
    SELECT a.*,
           (SELECT max(p.expires_at) FROM award_purchases p
             WHERE p.award_id = a.id AND p.status = 'pending' AND p.expires_at > NOW()) AS reserved_until,
           -- bidding: every bid whose deposit was ever paid counts
           (SELECT count(*) FROM award_bids b
             WHERE b.award_id = a.id AND b.deposit_paid_at IS NOT NULL) AS bid_count,
           top.amount_kobo AS highest_kobo, top.winner_name AS leader_name,
           nxt.amount_kobo AS runner_up_kobo, nxt.bidder_name AS runner_up_name,
           -- the logged-in member's own bid ($2 is NULL for visitors)
           (SELECT b.id FROM award_bids b
             WHERE b.award_id = a.id AND b.user_id = $2 AND b.deposit_status <> 'failed'
             ORDER BY b.created_at DESC LIMIT 1) AS my_bid_id
    FROM awards a
    LEFT JOIN LATERAL (
        SELECT amount_kobo, winner_name FROM award_bids b
        WHERE b.award_id = a.id AND b.deposit_paid_at IS NOT NULL
        ORDER BY amount_kobo DESC, deposit_paid_at ASC LIMIT 1
    ) top ON a.is_bidding
    LEFT JOIN LATERAL (
        -- the runner-up waiting for the creator's decision
        SELECT amount_kobo, bidder_name FROM award_bids b
        WHERE b.award_id = a.id AND b.deposit_status = 'paid'
        ORDER BY amount_kobo DESC, deposit_paid_at ASC LIMIT 1
    ) nxt ON a.bid_state = 'awaiting_creator'
    WHERE {where}
    ORDER BY a.sort_order, a.created_at
"""


async def list_awards_for(conn, campaign_id: str, user_id=None) -> list[AwardOut]:
    """Awards of one campaign with live status (used by the campaign page).

    ``user_id`` (the logged-in member, if any) fills in ``my_bid_id``.
    """
    rows = await conn.fetch(_AWARDS_SQL.format(where="a.campaign_id = $1"), campaign_id, user_id)
    return [_award_out(r) for r in rows]


# ─────────────────────────────────────────────────────────────────────────────
# Organizer: add awards
# ─────────────────────────────────────────────────────────────────────────────

@router.post(
    "/campaigns/{campaign_id}/awards",
    response_model=AwardOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add an award for sale (owner or admin)",
)
async def create_award(campaign_id: str, body: AwardCreate, conn: DbConn, current_user: CurrentUser) -> AwardOut:
    campaign, _ = await require_role(conn, campaign_id, current_user)
    if campaign["campaign_type"] != "awards":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Awards can only be added to an award-sales campaign",
        )
    row = await conn.fetchrow(
        """
        INSERT INTO awards (campaign_id, title, description, price_kobo, sort_order, is_bidding)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *, NULL::timestamptz AS reserved_until
        """,
        campaign_id, body.title.strip(), body.description, int(body.price_naira * 100), body.sort_order, body.is_bidding,
    )
    price_text = f"minimum bid ₦{body.price_naira:,.2f}" if body.is_bidding else f"₦{body.price_naira:,.2f}"
    await activity.log(
        conn, campaign_id, "content",
        f"{current_user['full_name']} added the award “{body.title.strip()}” ({price_text})",
    )
    return _award_out(row)


# ─────────────────────────────────────────────────────────────────────────────
# Public: buy an award
# ─────────────────────────────────────────────────────────────────────────────

@router.post(
    "/awards/{award_id}/buy",
    response_model=AwardBuyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Reserve an award for 15 minutes and get a payment link (members only)",
)
async def buy_award(award_id: str, body: AwardBuyRequest, conn: DbConn, current_user: CurrentUser) -> AwardBuyResponse:
    settings = get_settings()
    buyer_name, buyer_email = current_user["full_name"], current_user["email"]
    buyer_phone = body.buyer_phone or current_user.get("phone")
    tx_ref = f"{TX_PREFIX}{uuid4().hex[:20].upper()}"
    expires_at = datetime.now(tz=timezone.utc) + timedelta(minutes=HOLD_MINUTES)

    # ── 1. Check and reserve under a row lock (no two holds at once) ─────────
    async with conn.transaction():
        award = await conn.fetchrow(
            """
            SELECT a.*, c.status AS campaign_status, c.campaign_type
            FROM awards a JOIN campaigns c ON c.id = a.campaign_id
            WHERE a.id = $1
            FOR UPDATE OF a
            """,
            award_id,
        )
        if award is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Award not found")
        if award["campaign_status"] != "active":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"This campaign isn't selling awards right now (status: {award['campaign_status']})",
            )
        if award["winner_name"]:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Sorry, this award has already been won by {award['winner_name']}",
            )
        if award["is_bidding"]:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This award is sold by bidding. Place a bid instead.",
            )
        hold_until = await conn.fetchval(
            """
            SELECT max(expires_at) FROM award_purchases
            WHERE award_id = $1 AND status = 'pending' AND expires_at > NOW()
            """,
            award_id,
        )
        if hold_until:
            minutes = max(1, int((hold_until - datetime.now(tz=timezone.utc)).total_seconds() // 60) + 1)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Someone is paying for this award right now. If they don't finish, it opens again in about {minutes} min.",
            )

        amount_kobo = award["price_kobo"]
        if amount_kobo < MIN_CHARGE_KOBO:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="This award costs less than ₦100, the minimum online payment. Ask the organizer to raise the price.",
            )
        platform_fee_kobo = int(amount_kobo * settings.platform_fee_percent / 100)
        await conn.execute(
            """
            INSERT INTO award_purchases (
                tx_ref, award_id, campaign_id, user_id, buyer_name, buyer_email, buyer_phone, winner_name,
                amount_kobo, platform_fee_kobo, organizer_amount_kobo, expires_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
            """,
            tx_ref, award_id, award["campaign_id"], current_user["id"], buyer_name, buyer_email, buyer_phone,
            body.winner_name, amount_kobo, platform_fee_kobo, amount_kobo - platform_fee_kobo, expires_at,
        )

    # ── 2. Payment link (expires with the hold) ──────────────────────────────
    try:
        link, checkout_id = await initiate_payment(
            tx_ref=tx_ref,
            amount_naira=amount_kobo / 100,
            customer_email=buyer_email,
            customer_name=buyer_name,
            customer_phone=buyer_phone,
            description=f"Award: {award['title']} for {body.winner_name}",
            redirect_path="/award/callback",
            cancel_path=f"/c/{award['campaign_id']}",
            session_minutes=HOLD_MINUTES,
        )
    except BachsError as exc:
        # Release the hold so the next person can try.
        await conn.execute("UPDATE award_purchases SET status = 'failed', note = $1 WHERE tx_ref = $2", str(exc), tx_ref)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Couldn't start the payment. Please try again.")

    # Remember the checkout so the status page can ask Bachs directly if the
    # webhook is late. (The webhook later replaces it with the charge id.)
    if checkout_id:
        await conn.execute(
            "UPDATE award_purchases SET flw_transaction_id = $1 WHERE tx_ref = $2 AND status = 'pending'",
            checkout_id, tx_ref,
        )

    return AwardBuyResponse(
        tx_ref=tx_ref,
        payment_link=link,
        amount_naira=Decimal(amount_kobo) / 100,
        award_id=award_id,
        campaign_id=str(award["campaign_id"]),
        reserved_until=expires_at,
    )


@router.get(
    "/awards/purchases/mine",
    response_model=list[MyAwardPurchase],
    summary="Awards I bought at a fixed price (members)",
)
async def my_award_purchases(conn: DbConn, current_user: CurrentUser) -> list[MyAwardPurchase]:
    rows = await conn.fetch(
        """
        SELECT p.*, a.title AS award_title, c.title AS campaign_title
        FROM award_purchases p JOIN awards a ON a.id = p.award_id JOIN campaigns c ON c.id = p.campaign_id
        WHERE p.user_id = $1
        ORDER BY p.created_at DESC LIMIT 200
        """,
        current_user["id"],
    )
    return [
        MyAwardPurchase(
            tx_ref=r["tx_ref"], award_title=r["award_title"], campaign_id=str(r["campaign_id"]),
            campaign_title=r["campaign_title"], winner_name=r["winner_name"],
            amount_naira=Decimal(r["amount_kobo"]) / 100, status=r["status"], note=r["note"], created_at=r["created_at"],
        )
        for r in rows
    ]


@router.get(
    "/awards/status/{tx_ref}",
    response_model=AwardPurchaseStatus,
    summary="Poll the status of an award purchase",
)
async def award_purchase_status(tx_ref: str, conn: DbConn) -> AwardPurchaseStatus:
    raw_ref = tx_ref
    tx_ref = clean_ref(tx_ref)
    row = await _purchase_row(conn, tx_ref)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase not found")

    # Backup for a late or missing webhook: ask Bachs whether this checkout
    # was paid, and if so finish it exactly as the webhook would.
    if row["status"] == "pending":
        stored = row["flw_transaction_id"] or ""
        checkout_id = stored if stored.startswith("chk_") else checkout_id_from(raw_ref)
        if checkout_id:
            charge_id = await paid_charge_for_checkout(checkout_id)
            if charge_id:
                try:
                    await confirm_award_payment(conn, tx_ref, charge_id)
                except HTTPException:
                    pass  # couldn't verify right now; the next poll tries again
                row = await _purchase_row(conn, tx_ref)

    return AwardPurchaseStatus(
        tx_ref=row["tx_ref"],
        status=row["status"],
        award_title=row["title"],
        winner_name=row["winner_name"],
        amount_naira=Decimal(row["amount_kobo"]) / 100,
        campaign_id=str(row["campaign_id"]),
        note=row["note"],
    )


async def _purchase_row(conn, tx_ref: str):
    return await conn.fetchrow(
        """
        SELECT p.tx_ref, p.status, p.winner_name, p.amount_kobo, p.campaign_id, p.note,
               p.flw_transaction_id, a.title
        FROM award_purchases p JOIN awards a ON a.id = p.award_id
        WHERE p.tx_ref = $1
        """,
        tx_ref,
    )