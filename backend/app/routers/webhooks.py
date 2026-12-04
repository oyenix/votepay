# File: backend/app/routers/webhooks.py
"""Webhooks router — receives and processes Bachs payment and payout notifications.

Bachs sends every event to one URL: ``POST {BASE_URL}/webhooks/bachs``.
Events handled:
- ``collection.succeeded`` → credit votes / give an award / bid deposits and balances
- ``payout.paid`` / ``payout.failed`` → finish an organizer withdrawal
Everything else is acknowledged and ignored.
"""

import json
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Header, HTTPException, Request, status

from app import activity
from app.config import get_settings
from app.dependencies import DbConn
from app.routers.platform import platform_withdrawal_id_from_reference
from app.routers.withdrawals import withdrawal_id_from_reference
from app.services.auctions import BALANCE_PREFIX, DEPOSIT_PREFIX, confirm_bid_payment
from app.services.bachs import (
    BachsError,
    clean_ref,
    get_transfer,
    refund_transaction,
    verify_transaction,
    verify_webhook_signature,
)

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post(
    "/bachs",
    status_code=status.HTTP_200_OK,
    summary="Receive Bachs webhooks",
)
async def bachs_webhook(
    request: Request,
    conn: DbConn,
    signature_v2: str | None = Header(None, alias="X-Bachs-Signature-V2"),
    signature: str | None = Header(None, alias="X-Bachs-Signature"),
    timestamp: str | None = Header(None, alias="X-Bachs-Timestamp"),
) -> dict:
    """Process a Bachs webhook event.

    Security:
    - Checks the HMAC signature (``X-Bachs-Signature-V2``) against the raw body.
    - Re-fetches the payment / payout from the Bachs API before changing anything.

    Idempotency:
    - Bachs may deliver an event more than once. Every update only applies to a
      record that is still ``pending``/``processing``, so repeats change nothing.
    """
    # ── 1. Verify webhook signature (on the raw body, before parsing) ─────────
    raw_body = await request.body()
    settings = get_settings()

    if not verify_webhook_signature(
        raw_body=raw_body,
        secret=settings.bachs_webhook_secret,
        signature_v2=signature_v2,
        signature=signature,
        timestamp=timestamp,
    ):
        logger.warning("Received Bachs webhook with invalid signature")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook signature")

    # ── 2. Parse and route by event type ──────────────────────────────────────
    try:
        event = json.loads(raw_body)
        event_type = str(event.get("type") or "")
        data = event.get("data") or {}
    except (ValueError, AttributeError):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Malformed webhook payload")

    if event_type in ("payout.paid", "payout.failed"):
        return await _handle_payout_webhook(conn, data)

    if event_type != "collection.succeeded":
        logger.info("Ignoring Bachs event: %s", event_type)
        return {"status": "ignored", "event": event_type}

    tx_ref = clean_ref(str(data.get("reference") or (data.get("metadata") or {}).get("tx_ref") or ""))
    charge_id = str(data.get("charge_id") or "")
    if not tx_ref or not charge_id:
        logger.warning("collection.succeeded without reference/charge_id; ignoring")
        return {"status": "unknown_ref"}

    # Award purchases and bids use their own tables and rules.
    if tx_ref.startswith((DEPOSIT_PREFIX, BALANCE_PREFIX)):
        return await confirm_bid_payment(conn, tx_ref, charge_id)
    if tx_ref.startswith("VPAW-"):
        return await confirm_award_payment(conn, tx_ref, charge_id)
    return await confirm_vote_payment(conn, tx_ref, charge_id)


# ─────────────────────────────────────────────────────────────────────────────
# Votes
# ─────────────────────────────────────────────────────────────────────────────

async def confirm_vote_payment(conn, tx_ref: str, charge_id: str) -> dict:
    """Credit a vote purchase once Bachs confirms the payment.

    Called by the webhook, and by ``GET /votes/status`` as a backup when the
    webhook is late. Safe to call more than once: only a ``pending``
    transaction is ever credited.
    """
    # ── 1. Look up our pending transaction ────────────────────────────────────
    tx_row = await conn.fetchrow(
        "SELECT * FROM vote_transactions WHERE tx_ref = $1",
        tx_ref,
    )
    if tx_row is None:
        # Unknown reference — log and return 200 so Bachs doesn't retry
        logger.warning("Webhook for unknown tx_ref=%s; ignoring", tx_ref)
        return {"status": "unknown_ref"}

    # ── 2. Idempotency guard ──────────────────────────────────────────────────
    if tx_row["status"] == "successful":
        logger.info("tx_ref=%s already processed; skipping", tx_ref)
        return {"status": "already_processed"}

    if tx_row["status"] not in ("pending",):
        logger.warning(
            "tx_ref=%s in terminal state '%s'; skipping", tx_ref, tx_row["status"]
        )
        return {"status": "terminal_state", "current_status": tx_row["status"]}

    # ── 3. Verify with the Bachs API ──────────────────────────────────────────
    # Never trust the webhook payload alone — re-verify against the API.
    try:
        verified = await verify_transaction(
            transaction_id=charge_id,
            expected_amount_kobo=tx_row["amount_kobo"],
            expected_currency="NGN",
            expected_reference=tx_ref,
        )
    except BachsError:
        # Bachs unreachable: answer with an error so Bachs retries later.
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not verify payment")

    if not verified:
        # Payment failed or amount mismatch; mark failed
        await conn.execute(
            """
            UPDATE vote_transactions
            SET status = 'failed', flw_transaction_id = $1, webhook_received_at = $2
            WHERE tx_ref = $3 AND status = 'pending'
            """,
            charge_id,
            datetime.now(tz=timezone.utc),
            tx_ref,
        )
        logger.warning("tx_ref=%s failed Bachs verification", tx_ref)
        return {"status": "payment_failed"}

    # ── 4. Credit votes atomically ────────────────────────────────────────────
    # The UPDATE fires two database triggers:
    #   • trg_sync_candidate_votes   → increments candidates.vote_count
    #   • trg_sync_campaign_earnings → increments campaign totals
    # Only one caller can win the "status = 'pending'" race, so votes are
    # never counted twice even if the webhook and the status page arrive together.
    # (flw_transaction_id keeps its old column name; it now holds the Bachs charge id.)
    async with conn.transaction():
        result = await conn.execute(
            """
            UPDATE vote_transactions
            SET
                status = 'successful',
                flw_transaction_id = $1,
                webhook_received_at = $2
            WHERE tx_ref = $3 AND status = 'pending'
            """,
            charge_id,
            datetime.now(tz=timezone.utc),
            tx_ref,
        )
    if result.endswith(" 0"):
        return {"status": "already_processed"}

    cand = await conn.fetchrow(
        "SELECT c.name, p.title FROM candidates c JOIN posts p ON p.id = c.post_id WHERE c.id = $1",
        tx_row["candidate_id"],
    )
    q = tx_row["vote_quantity"]
    await activity.log(
        conn, tx_row["campaign_id"], "vote",
        f"{tx_row['voter_name']} bought {q} vote{'s' if q != 1 else ''} for {cand['name']} ({cand['title']})",
        amount_kobo=tx_row["amount_kobo"],
    )

    logger.info(
        "tx_ref=%s credited %d vote(s) to candidate %s",
        tx_ref, tx_row["vote_quantity"], tx_row["candidate_id"],
    )
    return {"status": "success", "tx_ref": tx_ref}


# ─────────────────────────────────────────────────────────────────────────────
# Organizer payouts
# ─────────────────────────────────────────────────────────────────────────────

async def _handle_payout_webhook(conn, data: dict) -> dict:
    """Finish a withdrawal when Bachs reports the payout result.

    - ``completed`` → withdrawal ``completed``.
    - ``failed``    → withdrawal ``failed`` and the amount goes back to the
      campaign's available balance.

    The result is re-checked with the Bachs API, and every update only applies
    to a withdrawal that is still ``pending``/``processing``, so a repeated
    webhook changes nothing.
    """
    reference = str(data.get("reference") or "")
    if platform_withdrawal_id_from_reference(reference):
        return await _handle_platform_payout(conn, data, reference)
    withdrawal_id = withdrawal_id_from_reference(reference)
    if withdrawal_id is None:
        logger.warning("Payout webhook with unknown reference=%s; ignoring", reference)
        return {"status": "unknown_ref"}

    row = await conn.fetchrow("SELECT * FROM withdrawals WHERE id = $1", withdrawal_id)
    if row is None:
        logger.warning("Payout webhook for missing withdrawal %s; ignoring", withdrawal_id)
        return {"status": "unknown_ref"}
    if row["status"] in ("completed", "failed"):
        return {"status": "already_processed"}

    # Never trust the webhook body alone: ask Bachs for the real status.
    # (flw_transfer_id keeps its old column name; it holds the Bachs payout id.)
    payout_id = str(row["flw_transfer_id"] or data.get("withdrawal_id") or data.get("id") or "")
    try:
        payout = await get_transfer(payout_id)
    except BachsError:
        # Let Bachs retry later.
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not verify payout")

    if payout.get("reference") and str(payout.get("reference")) != reference:
        logger.warning("Payout %s reference mismatch; ignoring", payout_id)
        return {"status": "reference_mismatch"}

    payout_status = str(payout.get("status", "")).lower()

    if payout_status in ("completed", "paid", "success", "succeeded"):
        await conn.execute(
            """
            UPDATE withdrawals SET status = 'completed', flw_transfer_id = $1
            WHERE id = $2 AND status IN ('pending', 'processing')
            """,
            payout_id, withdrawal_id,
        )
        await activity.log(
            conn, row["campaign_id"], "withdrawal",
            f"Withdrawal to {row['account_name']} ••••{row['account_number'][-4:]} has been paid",
            amount_kobo=row["amount_kobo"], owner_only=True,
        )
        logger.info("Withdrawal %s completed", withdrawal_id)
        return {"status": "completed"}

    if payout_status == "failed":
        reason = str(payout.get("failure_reason") or payout.get("status_reason") or "Payout failed")
        async with conn.transaction():
            updated = await conn.fetchrow(
                """
                UPDATE withdrawals SET status = 'failed', failure_reason = $1, flw_transfer_id = $2
                WHERE id = $3 AND status IN ('pending', 'processing')
                RETURNING campaign_id, amount_kobo
                """,
                reason, payout_id, withdrawal_id,
            )
            if updated is not None:
                await conn.execute(
                    "UPDATE campaigns SET organizer_withdrawn_kobo = organizer_withdrawn_kobo - $1 WHERE id = $2",
                    updated["amount_kobo"], updated["campaign_id"],
                )
        await activity.log(
            conn, row["campaign_id"], "withdrawal",
            f"Withdrawal to {row['account_name']} failed ({reason}). The money is back in your balance.",
            amount_kobo=row["amount_kobo"], owner_only=True,
        )
        logger.warning("Withdrawal %s failed: %s", withdrawal_id, reason)
        return {"status": "failed"}

    # pending / processing: nothing to do yet.
    return {"status": "pending"}


async def _handle_platform_payout(conn, data: dict, reference: str) -> dict:
    """Finish a platform-owner withdrawal (reference ``VPP-...``).

    A failed payout just becomes ``failed``: failed rows don't count against
    the platform balance, so the money is available again automatically.
    """
    withdrawal_id = platform_withdrawal_id_from_reference(reference)
    row = await conn.fetchrow("SELECT * FROM platform_withdrawals WHERE id = $1", withdrawal_id)
    if row is None:
        return {"status": "unknown_ref"}
    if row["status"] in ("completed", "failed"):
        return {"status": "already_processed"}

    payout_id = str(row["payout_id"] or data.get("withdrawal_id") or data.get("id") or "")
    try:
        payout = await get_transfer(payout_id)
    except BachsError:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not verify payout")
    if payout.get("reference") and str(payout.get("reference")) != reference:
        return {"status": "reference_mismatch"}

    payout_status = str(payout.get("status", "")).lower()
    if payout_status in ("completed", "paid", "success", "succeeded"):
        await conn.execute(
            "UPDATE platform_withdrawals SET status = 'completed', payout_id = $1 WHERE id = $2 AND status IN ('pending', 'processing')",
            payout_id, withdrawal_id,
        )
        logger.info("Platform withdrawal %s completed", withdrawal_id)
        return {"status": "completed"}
    if payout_status == "failed":
        reason = str(payout.get("failure_reason") or payout.get("status_reason") or "Payout failed")
        await conn.execute(
            "UPDATE platform_withdrawals SET status = 'failed', failure_reason = $1, payout_id = $2 WHERE id = $3 AND status IN ('pending', 'processing')",
            reason, payout_id, withdrawal_id,
        )
        logger.warning("Platform withdrawal %s failed: %s", withdrawal_id, reason)
        return {"status": "failed"}
    return {"status": "pending"}


# ─────────────────────────────────────────────────────────────────────────────
# Award purchases
# ─────────────────────────────────────────────────────────────────────────────

async def confirm_award_payment(conn, tx_ref: str, charge_id: str) -> dict:
    """Give the award to the buyer's chosen winner once payment is confirmed.

    Called by the webhook, and by ``GET /awards/status`` as a backup when the
    webhook is late.

    - Still unclaimed → winner is set, purchase ``successful`` (the DB trigger
      adds the money to campaign earnings with the usual 90/10 split).
    - Someone else already won (late payment) → the charge is refunded.
    """
    purchase = await conn.fetchrow("SELECT * FROM award_purchases WHERE tx_ref = $1", tx_ref)
    if purchase is None:
        logger.warning("Award webhook for unknown tx_ref=%s; ignoring", tx_ref)
        return {"status": "unknown_ref"}
    if purchase["status"] != "pending":
        return {"status": "already_processed"}

    try:
        verified = await verify_transaction(
            transaction_id=charge_id,
            expected_amount_kobo=purchase["amount_kobo"],
            expected_currency="NGN",
            expected_reference=tx_ref,
        )
    except BachsError:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not verify payment")
    now = datetime.now(tz=timezone.utc)
    if not verified:
        await conn.execute(
            """
            UPDATE award_purchases SET status = 'failed', flw_transaction_id = $1, webhook_received_at = $2
            WHERE tx_ref = $3 AND status = 'pending'
            """,
            charge_id, now, tx_ref,
        )
        return {"status": "payment_failed"}

    async with conn.transaction():
        award = await conn.fetchrow(
            "SELECT id, title, winner_name FROM awards WHERE id = $1 FOR UPDATE",
            purchase["award_id"],
        )
        # The webhook and the status page can both get here for the same
        # payment; whoever is second sees it is no longer pending and stops.
        still_pending = await conn.fetchval(
            "SELECT status = 'pending' FROM award_purchases WHERE tx_ref = $1 FOR UPDATE", tx_ref,
        )
        if not still_pending:
            return {"status": "already_processed"}
        if award["winner_name"] is None:
            await conn.execute(
                "UPDATE awards SET winner_name = $1, won_at = $2 WHERE id = $3",
                purchase["winner_name"], now, purchase["award_id"],
            )
            await conn.execute(
                """
                UPDATE award_purchases
                SET status = 'successful', flw_transaction_id = $1, webhook_received_at = $2
                WHERE tx_ref = $3 AND status = 'pending'
                """,
                charge_id, now, tx_ref,
            )
            await activity.log(
                conn, purchase["campaign_id"], "award",
                f"{purchase['buyer_name']} bought “{award['title']}” for {purchase['winner_name']}",
                amount_kobo=purchase["amount_kobo"],
            )
            logger.info("Award %s won by %s (tx_ref=%s)", purchase["award_id"], purchase["winner_name"], tx_ref)
            return {"status": "awarded", "tx_ref": tx_ref}
        taken_by = award["winner_name"]

    # Too late: someone else won first. Give the money back.
    refunded = await refund_transaction(charge_id, reference=f"RF-{tx_ref}")
    note = (
        f"This award was already won by {taken_by}. Your payment has been refunded."
        if refunded
        else f"This award was already won by {taken_by}. We're refunding your payment; contact support if it doesn't arrive."
    )
    await conn.execute(
        """
        UPDATE award_purchases
        SET status = $1, note = $2, flw_transaction_id = $3, webhook_received_at = $4
        WHERE tx_ref = $5 AND status = 'pending'
        """,
        "refunded" if refunded else "failed", note, charge_id, now, tx_ref,
    )
    await activity.log(
        conn, purchase["campaign_id"], "award",
        f"A late payment from {purchase['buyer_name']} for “{award['title']}” was "
        + ("refunded automatically" if refunded else "NOT refunded automatically. Please refund it in your Bachs dashboard."),
        owner_only=True,
    )
    logger.warning("Late award payment tx_ref=%s; refund %s", tx_ref, "ok" if refunded else "FAILED - needs manual refund")
    return {"status": "refunded" if refunded else "refund_failed"}