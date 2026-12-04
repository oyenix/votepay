# File: backend/app/routers/bids.py
"""Bids router — bidding on awards.

The rules live in ``app/services/auctions.py``. These routes let people:

Bidders (registered members, must be logged in)
- ``POST /awards/{award_id}/bids``   first bid → pay the 70% deposit
- ``GET  /bids/mine``                all my bids, newest first
- ``GET  /bids/{bid_id}``            see my bid (the bid page polls this)
- ``POST /bids/{bid_id}/raise``      raise my bid (free)
- ``POST /bids/{bid_id}/pay``        winner pays the rest

Every bid belongs to the member who made it. Only that member can see, raise
or pay for it, and each member can hold one bid per award. Their name, email
and phone come from their account, so the campaign team knows who is bidding.

Campaign team
- ``GET  /awards/{award_id}/bids``             list bidders
- ``POST /awards/{award_id}/bidding/decision`` offer to the runner-up, or void
"""

from decimal import Decimal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Query, status

from app import activity
from app.dependencies import CurrentUser, DbConn
from app.permissions import require_role
from app.schemas.award import (
    BidAdminOut,
    BidCreate,
    BidCreateResponse,
    BidDecision,
    BidOut,
    BidPayResponse,
    BidRaise,
)
from app.services.auctions import (
    BALANCE_PREFIX,
    BID_STEP_KOBO,
    DEPOSIT_PREFIX,
    confirm_bid_payment,
    decide,
    deposit_for,
    highest_bid,
    min_next_bid,
    naira,
)
from app.services.bachs import BachsError, checkout_id_from, clean_ref, initiate_payment, paid_charge_for_checkout

router = APIRouter()

CHECKOUT_MINUTES = 30


def _kobo(amount_naira: Decimal) -> int:
    return int(amount_naira * 100)


def _not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bid not found")


async def _my_bid(conn, bid_id: str, user: dict):
    """Load the member's own bid, or 404 (also for someone else's bid)."""
    try:
        UUID(bid_id)
    except ValueError:
        raise _not_found()
    bid = await conn.fetchrow("SELECT * FROM award_bids WHERE id = $1 AND user_id = $2", bid_id, user["id"])
    if bid is None:
        raise _not_found()
    return bid


async def _award_for_update(conn, award_id):
    return await conn.fetchrow(
        """
        SELECT a.*, c.status AS campaign_status, c.campaign_type, c.title AS campaign_title, c.ends_at
        FROM awards a JOIN campaigns c ON c.id = a.campaign_id
        WHERE a.id = $1 FOR UPDATE OF a
        """,
        award_id,
    )


def _check_open(award) -> None:
    if award is None or not award["is_bidding"]:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bidding award not found")
    if award["bid_state"] != "open" or award["campaign_status"] == "ended":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Bidding on this award has closed")
    if award["campaign_status"] != "active":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Bidding isn't open right now")


def _too_low(minimum: int) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail=f"Your bid must be at least {naira(minimum)}",
    )


# ─────────────────────────────────────────────────────────────────────────────
# Bidders (members)
# ─────────────────────────────────────────────────────────────────────────────

@router.post(
    "/awards/{award_id}/bids",
    response_model=BidCreateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Place a first bid and get the deposit payment link (members only)",
)
async def place_bid(award_id: str, body: BidCreate, conn: DbConn, current_user: CurrentUser) -> BidCreateResponse:
    amount = _kobo(body.amount_naira)
    user_id = current_user["id"]
    name, email = current_user["full_name"], current_user["email"].lower()
    phone = body.bidder_phone or current_user.get("phone")
    bid_id = str(uuid4())
    tx_ref = f"{DEPOSIT_PREFIX}{uuid4().hex[:20].upper()}"

    async with conn.transaction():
        award = await _award_for_update(conn, award_id)
        _check_open(award)
        minimum = await min_next_bid(conn, award)
        if amount < minimum:
            raise _too_low(minimum)
        mine = await conn.fetchval(
            "SELECT 1 FROM award_bids WHERE award_id = $1 AND user_id = $2 AND deposit_status = 'paid'",
            award_id, user_id,
        )
        if mine:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You already have a bid on this award. Open “My bids” to raise it.",
            )
        # An earlier unpaid attempt by the same member is replaced by this one.
        await conn.execute(
            "UPDATE award_bids SET deposit_status = 'failed' WHERE award_id = $1 AND user_id = $2 AND deposit_status = 'pending'",
            award_id, user_id,
        )
        deposit = deposit_for(amount)
        await conn.execute(
            """
            INSERT INTO award_bids (id, award_id, campaign_id, user_id, bidder_name, bidder_email, bidder_phone,
                                    winner_name, amount_kobo, deposit_kobo, deposit_tx_ref)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            """,
            bid_id, award_id, award["campaign_id"], user_id, name, email, phone,
            body.winner_name, amount, deposit, tx_ref,
        )

    try:
        link, checkout_id = await initiate_payment(
            tx_ref=tx_ref,
            amount_naira=deposit / 100,
            customer_email=email,
            customer_name=name,
            customer_phone=phone,
            description=f"70% deposit: {naira(amount)} bid on {award['title']}",
            redirect_path=f"/bid/{bid_id}",
            cancel_path=f"/c/{award['campaign_id']}",
            session_minutes=CHECKOUT_MINUTES,
        )
    except BachsError:
        await conn.execute("UPDATE award_bids SET deposit_status = 'failed' WHERE id = $1", bid_id)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Couldn't start the payment. Please try again.")
    if checkout_id:
        await conn.execute(
            "UPDATE award_bids SET deposit_charge_id = $1 WHERE id = $2 AND deposit_status = 'pending'", checkout_id, bid_id
        )

    return BidCreateResponse(
        bid_id=bid_id, payment_link=link,
        deposit_naira=Decimal(deposit) / 100, amount_naira=Decimal(amount) / 100,
    )


@router.get("/bids/mine", response_model=list[BidOut], summary="All my bids (members)")
async def my_bids(conn: DbConn, current_user: CurrentUser) -> list[BidOut]:
    ids = await conn.fetch(
        """
        SELECT id FROM award_bids WHERE user_id = $1 AND deposit_status <> 'failed'
        ORDER BY created_at DESC LIMIT 100
        """,
        current_user["id"],
    )
    return [await _bid_out(conn, str(r["id"])) for r in ids]


@router.get("/bids/{bid_id}", response_model=BidOut, summary="My bid (only its owner can see it)")
async def get_bid(
    bid_id: str,
    conn: DbConn,
    current_user: CurrentUser,
    tx_ref: str | None = Query(None, description="Reference from the payment return URL"),
) -> BidOut:
    bid = await _my_bid(conn, bid_id, current_user)

    # Backup for a late webhook: ask Bachs whether a pending payment went through.
    for ref, stored, pending in (
        (bid["deposit_tx_ref"], bid["deposit_charge_id"], bid["deposit_status"] == "pending"),
        (bid["balance_tx_ref"], bid["balance_charge_id"], bid["balance_status"] == "pending"),
    ):
        if not pending or not ref:
            continue
        checkout_id = stored if (stored or "").startswith("chk_") else None
        if checkout_id is None and tx_ref and clean_ref(tx_ref) == ref:
            checkout_id = checkout_id_from(tx_ref)
        if checkout_id:
            charge_id = await paid_charge_for_checkout(checkout_id)
            if charge_id:
                try:
                    await confirm_bid_payment(conn, ref, charge_id)
                except HTTPException:
                    pass  # couldn't verify now; the next poll tries again
    return await _bid_out(conn, bid_id)


@router.post("/bids/{bid_id}/raise", response_model=BidOut, summary="Raise my bid (no extra payment)")
async def raise_bid(bid_id: str, body: BidRaise, conn: DbConn, current_user: CurrentUser) -> BidOut:
    bid = await _my_bid(conn, bid_id, current_user)
    amount = _kobo(body.amount_naira)
    async with conn.transaction():
        award = await _award_for_update(conn, bid["award_id"])
        _check_open(award)
        bid = await conn.fetchrow("SELECT * FROM award_bids WHERE id = $1 FOR UPDATE", bid_id)
        if bid["deposit_status"] != "paid":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Pay your deposit first, then you can raise your bid")
        top = await highest_bid(conn, award["id"])
        minimum = max(top + BID_STEP_KOBO, bid["amount_kobo"] + BID_STEP_KOBO)
        if amount < minimum:
            raise _too_low(minimum)
        await conn.execute("UPDATE award_bids SET amount_kobo = $1 WHERE id = $2", amount, bid_id)
    await activity.log(conn, bid["campaign_id"], "award", f"{bid['bidder_name']} raised their bid on “{award['title']}” to {naira(amount)}")
    return await _bid_out(conn, bid_id)


@router.post("/bids/{bid_id}/pay", response_model=BidPayResponse, summary="Winner: pay the rest of my bid")
async def pay_balance(bid_id: str, conn: DbConn, current_user: CurrentUser) -> BidPayResponse:
    bid = await _my_bid(conn, bid_id, current_user)
    award = await conn.fetchrow("SELECT * FROM awards WHERE id = $1", bid["award_id"])
    if award["bid_state"] != "awaiting_payment" or award["offer_bid_id"] != bid["id"]:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="There's nothing for you to pay on this award")
    if bid["balance_status"] == "paid":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="You've already paid")

    balance = bid["amount_kobo"] - bid["deposit_kobo"]
    tx_ref = f"{BALANCE_PREFIX}{uuid4().hex[:20].upper()}"
    # A new checkout replaces any earlier unfinished one.
    await conn.execute(
        "UPDATE award_bids SET balance_status = 'pending', balance_tx_ref = $1, balance_charge_id = NULL WHERE id = $2",
        tx_ref, bid_id,
    )
    try:
        link, checkout_id = await initiate_payment(
            tx_ref=tx_ref,
            amount_naira=balance / 100,
            customer_email=bid["bidder_email"],
            customer_name=bid["bidder_name"],
            customer_phone=bid["bidder_phone"],
            description=f"Balance for {award['title']} ({naira(bid['amount_kobo'])} bid)",
            redirect_path=f"/bid/{bid_id}",
            cancel_path=f"/bid/{bid_id}",
            session_minutes=CHECKOUT_MINUTES,
        )
    except BachsError:
        await conn.execute("UPDATE award_bids SET balance_status = 'none' WHERE id = $1 AND balance_tx_ref = $2", bid_id, tx_ref)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Couldn't start the payment. Please try again.")
    if checkout_id:
        await conn.execute(
            "UPDATE award_bids SET balance_charge_id = $1 WHERE id = $2 AND balance_tx_ref = $3", checkout_id, bid_id, tx_ref
        )
    return BidPayResponse(payment_link=link, balance_naira=Decimal(balance) / 100)


async def _bid_out(conn, bid_id: str) -> BidOut:
    row = await conn.fetchrow(
        """
        SELECT b.*, a.title AS award_title, a.bid_state, a.offer_bid_id, a.pay_by, a.price_kobo, a.is_bidding,
               c.title AS campaign_title, c.ends_at, c.status AS campaign_status
        FROM award_bids b JOIN awards a ON a.id = b.award_id JOIN campaigns c ON c.id = b.campaign_id
        WHERE b.id = $1
        """,
        bid_id,
    )
    top = await highest_bid(conn, row["award_id"])
    if row["bid_state"] == "open":
        next_min = row["price_kobo"] if top is None else top + BID_STEP_KOBO
        if row["deposit_status"] == "paid":
            next_min = max(next_min, row["amount_kobo"] + BID_STEP_KOBO)
    else:
        next_min = row["amount_kobo"]
    must_pay = row["bid_state"] == "awaiting_payment" and row["offer_bid_id"] == row["id"]
    return BidOut(
        id=str(row["id"]),
        award_id=str(row["award_id"]),
        award_title=row["award_title"],
        campaign_id=str(row["campaign_id"]),
        campaign_title=row["campaign_title"],
        bidder_name=row["bidder_name"],
        winner_name=row["winner_name"],
        amount_naira=Decimal(row["amount_kobo"]) / 100,
        deposit_naira=Decimal(row["deposit_kobo"]) / 100,
        balance_naira=Decimal(row["amount_kobo"] - row["deposit_kobo"]) / 100,
        deposit_status=row["deposit_status"],
        balance_status=row["balance_status"],
        award_state=row["bid_state"],
        highest_naira=None if top is None else Decimal(top) / 100,
        min_next_naira=Decimal(next_min) / 100,
        is_leading=row["deposit_status"] == "paid" and top is not None and row["amount_kobo"] >= top,
        must_pay=must_pay,
        pay_by=row["pay_by"] if must_pay else None,
        bidding_ends_at=row["ends_at"],
        note=row["note"],
        created_at=row["created_at"],
    )


# ─────────────────────────────────────────────────────────────────────────────
# Campaign team
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/awards/{award_id}/bids", response_model=list[BidAdminOut], summary="Bidders on an award (owner or admin)")
async def list_bids(award_id: str, conn: DbConn, current_user: CurrentUser) -> list[BidAdminOut]:
    award = await conn.fetchrow("SELECT campaign_id FROM awards WHERE id = $1", award_id)
    if award is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Award not found")
    await require_role(conn, str(award["campaign_id"]), current_user)
    rows = await conn.fetch(
        """
        SELECT * FROM award_bids WHERE award_id = $1 AND deposit_paid_at IS NOT NULL
        ORDER BY amount_kobo DESC, deposit_paid_at ASC
        """,
        award_id,
    )
    return [
        BidAdminOut(
            id=str(r["id"]), bidder_name=r["bidder_name"], bidder_email=r["bidder_email"], bidder_phone=r["bidder_phone"],
            winner_name=r["winner_name"], amount_naira=Decimal(r["amount_kobo"]) / 100,
            deposit_naira=Decimal(r["deposit_kobo"]) / 100, deposit_status=r["deposit_status"],
            balance_status=r["balance_status"], created_at=r["created_at"],
        )
        for r in rows
    ]


@router.post(
    "/awards/{award_id}/bidding/decision",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="After a winner didn't pay: offer to the runner-up, or void (owner or admin)",
)
async def bidding_decision(award_id: str, body: BidDecision, conn: DbConn, current_user: CurrentUser) -> None:
    award = await conn.fetchrow("SELECT campaign_id FROM awards WHERE id = $1", award_id)
    if award is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Award not found")
    await require_role(conn, str(award["campaign_id"]), current_user)
    await decide(conn, award_id, body.action, current_user["full_name"])