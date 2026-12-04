# File: backend/app/services/auctions.py
"""Bidding on awards — the rules, in one place.

Rules
-----
• ``awards.price_kobo`` is the minimum bid. The opening bid must be at least
  that; every later bid must be at least ``BID_STEP_KOBO`` (₦1,000) above the
  current highest bid.
• A bidder's FIRST bid needs a deposit of ``DEPOSIT_PERCENT`` (70%) of that
  bid. The bid only counts once the deposit is paid. Raising later is free.
• Bidding closes at the campaign's end time. Then:
    - the highest bidder has ``PAY_HOURS`` (48h) to pay the rest
      (bid − deposit);
    - the runner-up's deposit is held, in case the winner doesn't pay;
    - everyone else gets their deposit back.
• Winner pays → award sold. The full bid is shared 90/10 like any sale and the
  runner-up is refunded.
• Winner doesn't pay in time → their deposit goes to the platform. The creator
  then offers the award to the runner-up (who gets 48h) or voids it.
  If the creator doesn't choose within ``DECIDE_DAYS`` the award is voided so
  the runner-up's money isn't held forever.
• VotePay absorbs the payment fee on every refunded deposit.

``settle_auctions`` moves awards along these steps. It runs at the start of
every request (see ``get_db``), the same way campaigns open and close by time,
so no background job is needed.
"""

import hashlib
import logging
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status

from app import activity
from app.config import get_settings
from app.services.bachs import BachsError, refund_transaction, verify_transaction

logger = logging.getLogger(__name__)

DEPOSIT_PERCENT = 70
BID_STEP_KOBO = 100_000        # ₦1,000
MIN_BID_KOBO = 100_000         # a bidding award's minimum bid is at least ₦1,000
PAY_HOURS = 48
DECIDE_DAYS = 7
DEPOSIT_PREFIX = "VPBD-"
BALANCE_PREFIX = "VPBB-"


def hash_key(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def deposit_for(amount_kobo: int) -> int:
    return (amount_kobo * DEPOSIT_PERCENT + 99) // 100  # round up to the kobo


def naira(kobo: int) -> str:
    return f"₦{kobo / 100:,.2f}"


def _now() -> datetime:
    return datetime.now(tz=timezone.utc)


async def highest_bid(conn, award_id) -> int | None:
    """Highest bid that currently counts (deposit paid)."""
    return await conn.fetchval(
        "SELECT max(amount_kobo) FROM award_bids WHERE award_id = $1 AND deposit_status = 'paid'", award_id
    )


async def min_next_bid(conn, award) -> int:
    top = await highest_bid(conn, award["id"])
    return award["price_kobo"] if top is None else top + BID_STEP_KOBO


# ─────────────────────────────────────────────────────────────────────────────
# Refunds
# ─────────────────────────────────────────────────────────────────────────────

async def _refund_deposits(conn, bids: list) -> None:
    """Refund deposits already marked ``refunding`` (outside any transaction)."""
    for bid in bids:
        ok = await refund_transaction(bid["deposit_charge_id"], reference=f"RF-{bid['deposit_tx_ref']}")
        await conn.execute(
            "UPDATE award_bids SET deposit_status = $1, note = $2 WHERE id = $3 AND deposit_status = 'refunding'",
            "refunded" if ok else "refund_failed",
            "Your deposit has been refunded." if ok else "We're refunding your deposit; contact support if it doesn't arrive.",
            bid["id"],
        )
        if not ok:
            await activity.log(
                conn, bid["campaign_id"], "award",
                f"The deposit refund for {bid['bidder_name']} ({naira(bid['deposit_kobo'])}) did NOT go through automatically. "
                "Please refund it in your Bachs dashboard.",
                owner_only=True,
            )
            logger.warning("Deposit refund failed for bid %s", bid["id"])


async def _mark_refunding(conn, award_id, keep_ids: list) -> list:
    """Mark every held deposit on the award, except ``keep_ids``, for refund."""
    return await conn.fetch(
        """
        UPDATE award_bids SET deposit_status = 'refunding'
        WHERE award_id = $1 AND deposit_status = 'paid' AND NOT (id = ANY($2::uuid[]))
        RETURNING *
        """,
        award_id, keep_ids,
    )


# ─────────────────────────────────────────────────────────────────────────────
# Moving awards along (runs on every request)
# ─────────────────────────────────────────────────────────────────────────────

async def settle_auctions(conn) -> None:
    """Close finished bidding, forfeit unpaid winners, void stale decisions."""
    due = await conn.fetch(
        """
        SELECT a.id FROM awards a JOIN campaigns c ON c.id = a.campaign_id
        WHERE a.is_bidding AND (
              (a.bid_state = 'open' AND c.status = 'ended')
           OR (a.bid_state = 'awaiting_payment' AND a.pay_by <= NOW())
           OR (a.bid_state = 'awaiting_creator' AND a.pay_by <= NOW() - make_interval(days => $1))
        )
        """,
        DECIDE_DAYS,
    )
    for row in due:
        try:
            await _settle_one(conn, row["id"])
        except Exception:  # noqa: BLE001 — one bad award must not break every request
            logger.exception("Could not settle bidding for award %s", row["id"])


async def _settle_one(conn, award_id) -> None:
    to_refund: list = []
    async with conn.transaction():
        award = await conn.fetchrow(
            """
            SELECT a.*, c.status AS campaign_status FROM awards a JOIN campaigns c ON c.id = a.campaign_id
            WHERE a.id = $1 FOR UPDATE OF a SKIP LOCKED
            """,
            award_id,
        )
        if award is None:  # someone else is settling it right now
            return
        now = _now()

        # ── 1. Bidding closed: pick the winner ────────────────────────────────
        if award["bid_state"] == "open" and award["campaign_status"] == "ended":
            bids = await conn.fetch(
                """
                SELECT * FROM award_bids WHERE award_id = $1 AND deposit_status = 'paid'
                ORDER BY amount_kobo DESC, deposit_paid_at ASC
                """,
                award_id,
            )
            if not bids:
                await conn.execute("UPDATE awards SET bid_state = 'unsold' WHERE id = $1", award_id)
                await activity.log(conn, award["campaign_id"], "award", f"Bidding on “{award['title']}” closed with no bids")
                return
            top = bids[0]
            await conn.execute(
                "UPDATE awards SET bid_state = 'awaiting_payment', offer_bid_id = $1, pay_by = $2 WHERE id = $3",
                top["id"], now + timedelta(hours=PAY_HOURS), award_id,
            )
            keep = [b["id"] for b in bids[:2]]  # winner + runner-up
            to_refund = list(await _mark_refunding(conn, award_id, keep))
            await activity.log(
                conn, award["campaign_id"], "award",
                f"Bidding on “{award['title']}” closed. {top['bidder_name']} won with {naira(top['amount_kobo'])} "
                f"and has {PAY_HOURS} hours to pay the rest.",
            )

        # ── 2. The offered bidder didn't pay in time ──────────────────────────
        elif award["bid_state"] == "awaiting_payment" and award["pay_by"] <= now:
            bid = await conn.fetchrow(
                """
                UPDATE award_bids SET deposit_status = 'forfeited',
                       note = 'You did not pay the rest in time, so your deposit was forfeited.'
                WHERE id = $1 AND deposit_status = 'paid'
                RETURNING *
                """,
                award["offer_bid_id"],
            )
            if bid is not None:
                # The forfeited deposit belongs to the platform (none to the organizer).
                await conn.execute(
                    """
                    UPDATE campaigns SET total_collected_kobo = total_collected_kobo + $1,
                                         platform_earned_kobo = platform_earned_kobo + $1
                    WHERE id = $2
                    """,
                    bid["deposit_kobo"], award["campaign_id"],
                )
            runner_up = await conn.fetchval(
                "SELECT count(*) FROM award_bids WHERE award_id = $1 AND deposit_status = 'paid'", award_id
            )
            new_state = "awaiting_creator" if runner_up else "void"
            await conn.execute(
                "UPDATE awards SET bid_state = $1, offer_bid_id = NULL, pay_by = $2 WHERE id = $3",
                new_state, now, award_id,
            )
            who = bid["bidder_name"] if bid else "The winning bidder"
            await activity.log(
                conn, award["campaign_id"], "award",
                f"{who} didn't pay for “{award['title']}” in time and lost their deposit. "
                + ("Offer it to the runner-up or void it." if runner_up else "There's no runner-up, so the award is void."),
            )

        # ── 3. Creator never decided: void so the runner-up gets their money ──
        elif award["bid_state"] == "awaiting_creator":
            await conn.execute("UPDATE awards SET bid_state = 'void' WHERE id = $1", award_id)
            to_refund = list(await _mark_refunding(conn, award_id, []))
            await activity.log(
                conn, award["campaign_id"], "award",
                f"No decision on “{award['title']}” for {DECIDE_DAYS} days, so it was voided and the runner-up refunded.",
            )

    await _refund_deposits(conn, to_refund)


async def decide(conn, award_id, action: str, who: str) -> None:
    """Creator's choice after a winner didn't pay: ``offer_next`` or ``void``."""
    to_refund: list = []
    async with conn.transaction():
        award = await conn.fetchrow("SELECT * FROM awards WHERE id = $1 FOR UPDATE", award_id)
        if award is None or not award["is_bidding"]:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bidding award not found")
        if award["bid_state"] != "awaiting_creator":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="There's nothing to decide on this award right now")

        if action == "offer_next":
            nxt = await conn.fetchrow(
                """
                SELECT * FROM award_bids WHERE award_id = $1 AND deposit_status = 'paid'
                ORDER BY amount_kobo DESC, deposit_paid_at ASC LIMIT 1
                """,
                award_id,
            )
            if nxt is None:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="There's no runner-up left to offer it to")
            await conn.execute(
                "UPDATE awards SET bid_state = 'awaiting_payment', offer_bid_id = $1, pay_by = $2 WHERE id = $3",
                nxt["id"], _now() + timedelta(hours=PAY_HOURS), award_id,
            )
            await activity.log(
                conn, award["campaign_id"], "award",
                f"{who} offered “{award['title']}” to {nxt['bidder_name']} at {naira(nxt['amount_kobo'])}. "
                f"They have {PAY_HOURS} hours to pay the rest.",
            )
        else:
            await conn.execute("UPDATE awards SET bid_state = 'void' WHERE id = $1", award_id)
            to_refund = list(await _mark_refunding(conn, award_id, []))
            await activity.log(conn, award["campaign_id"], "award", f"{who} voided “{award['title']}”. Held deposits are refunded.")

    await _refund_deposits(conn, to_refund)


# ─────────────────────────────────────────────────────────────────────────────
# Payments (called by the webhook and by the bid page as a backup)
# ─────────────────────────────────────────────────────────────────────────────

async def confirm_bid_payment(conn, tx_ref: str, charge_id: str) -> dict:
    if tx_ref.startswith(DEPOSIT_PREFIX):
        return await _confirm_deposit(conn, tx_ref, charge_id)
    return await _confirm_balance(conn, tx_ref, charge_id)


async def _verify(charge_id: str, amount_kobo: int, tx_ref: str) -> bool:
    try:
        return await verify_transaction(
            transaction_id=charge_id, expected_amount_kobo=amount_kobo,
            expected_currency="NGN", expected_reference=tx_ref,
        )
    except BachsError:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not verify payment")


async def _confirm_deposit(conn, tx_ref: str, charge_id: str) -> dict:
    bid = await conn.fetchrow("SELECT * FROM award_bids WHERE deposit_tx_ref = $1", tx_ref)
    if bid is None:
        return {"status": "unknown_ref"}
    if bid["deposit_status"] != "pending":
        return {"status": "already_processed"}
    if not await _verify(charge_id, bid["deposit_kobo"], tx_ref):
        await conn.execute(
            "UPDATE award_bids SET deposit_status = 'failed', deposit_charge_id = $1 WHERE id = $2 AND deposit_status = 'pending'",
            charge_id, bid["id"],
        )
        return {"status": "payment_failed"}

    late = None
    async with conn.transaction():
        award = await conn.fetchrow(
            """
            SELECT a.*, c.status AS campaign_status FROM awards a JOIN campaigns c ON c.id = a.campaign_id
            WHERE a.id = $1 FOR UPDATE OF a
            """,
            bid["award_id"],
        )
        still_pending = await conn.fetchval(
            "SELECT deposit_status = 'pending' FROM award_bids WHERE id = $1 FOR UPDATE", bid["id"]
        )
        if not still_pending:
            return {"status": "already_processed"}
        if award["bid_state"] == "open" and award["campaign_status"] != "ended":
            await conn.execute(
                """
                UPDATE award_bids SET deposit_status = 'paid', deposit_charge_id = $1, deposit_paid_at = $2, note = NULL
                WHERE id = $3
                """,
                charge_id, _now(), bid["id"],
            )
            await activity.log(
                conn, bid["campaign_id"], "award",
                f"{bid['bidder_name']} bid {naira(bid['amount_kobo'])} on “{award['title']}”",
            )
            return {"status": "bid_placed"}
        # Bidding closed while they were paying: give it back.
        late = await conn.fetchrow(
            "UPDATE award_bids SET deposit_status = 'refunding', deposit_charge_id = $1 WHERE id = $2 RETURNING *",
            charge_id, bid["id"],
        )
    await _refund_deposits(conn, [late])
    return {"status": "refunded"}


async def _confirm_balance(conn, tx_ref: str, charge_id: str) -> dict:
    bid = await conn.fetchrow("SELECT * FROM award_bids WHERE balance_tx_ref = $1", tx_ref)
    if bid is None:
        return {"status": "unknown_ref"}
    if bid["balance_status"] != "pending":
        return {"status": "already_processed"}
    balance = bid["amount_kobo"] - bid["deposit_kobo"]
    if not await _verify(charge_id, balance, tx_ref):
        await conn.execute(
            "UPDATE award_bids SET balance_status = 'none', balance_charge_id = $1 WHERE id = $2 AND balance_status = 'pending'",
            charge_id, bid["id"],
        )
        return {"status": "payment_failed"}

    to_refund: list = []
    async with conn.transaction():
        award = await conn.fetchrow("SELECT * FROM awards WHERE id = $1 FOR UPDATE", bid["award_id"])
        still_pending = await conn.fetchval(
            "SELECT balance_status = 'pending' FROM award_bids WHERE id = $1 FOR UPDATE", bid["id"]
        )
        if not still_pending:
            return {"status": "already_processed"}
        if award["bid_state"] == "awaiting_payment" and award["offer_bid_id"] == bid["id"]:
            now = _now()
            await conn.execute(
                """
                UPDATE award_bids SET balance_status = 'paid', balance_charge_id = $1, deposit_status = 'applied', note = NULL
                WHERE id = $2
                """,
                charge_id, bid["id"],
            )
            await conn.execute(
                "UPDATE awards SET bid_state = 'sold', winner_name = $1, won_at = $2, pay_by = NULL WHERE id = $3",
                bid["winner_name"], now, award["id"],
            )
            # The whole bid is a sale: 90% organizer / 10% platform, like every payment.
            fee = int(bid["amount_kobo"] * get_settings().platform_fee_percent / 100)
            await conn.execute(
                """
                UPDATE campaigns SET total_collected_kobo = total_collected_kobo + $1,
                                     platform_earned_kobo = platform_earned_kobo + $2,
                                     organizer_earned_kobo = organizer_earned_kobo + $3
                WHERE id = $4
                """,
                bid["amount_kobo"], fee, bid["amount_kobo"] - fee, bid["campaign_id"],
            )
            to_refund = list(await _mark_refunding(conn, award["id"], []))
            await activity.log(
                conn, bid["campaign_id"], "award",
                f"{bid['bidder_name']} paid and won “{award['title']}” for {bid['winner_name']}",
                amount_kobo=bid["amount_kobo"],
            )
            result = {"status": "awarded"}
        else:
            # Too late (deadline passed or the award moved on): refund this payment.
            ok = await refund_transaction(charge_id, reference=f"RF-{tx_ref}")
            await conn.execute(
                "UPDATE award_bids SET balance_status = 'refunded', balance_charge_id = $1, note = $2 WHERE id = $3",
                charge_id,
                "Your payment came after the deadline and has been refunded."
                if ok else "Your payment came after the deadline. We're refunding it; contact support if it doesn't arrive.",
                bid["id"],
            )
            result = {"status": "refunded" if ok else "refund_failed"}
    await _refund_deposits(conn, to_refund)
    return result