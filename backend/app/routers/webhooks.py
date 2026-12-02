# File: backend/app/routers/webhooks.py
"""Webhooks router — receives and processes Flutterwave payment notifications."""

import json
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Header, HTTPException, Request, status

from app import activity
from app.config import get_settings
from app.dependencies import DbConn
from app.schemas.vote import FlutterwaveWebhookPayload
from app.routers.withdrawals import withdrawal_id_from_reference
from app.services.flutterwave import (
    FlutterwaveError,
    get_transfer,
    refund_transaction,
    verify_transaction,
    verify_webhook_hash,
)

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post(
    "/flutterwave",
    status_code=status.HTTP_200_OK,
    summary="Receive Flutterwave payment webhook",
)
async def flutterwave_webhook(
    request: Request,
    conn: DbConn,
    verif_hash: str | None = Header(None, alias="verif-hash"),
) -> dict:
    """Process a Flutterwave charge.completed webhook event.

    Security:
    - Validates the ``verif-hash`` header against the configured secret.
    - Verifies the transaction with Flutterwave's API before crediting votes.

    Idempotency:
    - If the ``tx_ref`` is already ``successful``, the handler returns 200
      immediately without double-crediting.

    On success:
    - Marks the transaction ``successful``.
    - Database triggers atomically increment ``candidates.vote_count`` and
      update ``campaigns`` earnings totals.
    """
    # ── 1. Verify webhook signature ───────────────────────────────────────────
    raw_body = await request.body()
    settings = get_settings()

    if not verify_webhook_hash(verif_hash, settings.flutterwave_webhook_secret):
        logger.warning("Received Flutterwave webhook with invalid hash")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid webhook signature",
        )

    # ── 2. Parse payload ──────────────────────────────────────────────────────
    # Organizer payouts arrive as "transfer.completed" and have a different shape.
    try:
        event_name = json.loads(raw_body).get("event")
    except (ValueError, AttributeError):
        event_name = None
    if event_name in ("transfer.completed", "Transfer"):
        return await _handle_transfer_webhook(conn, json.loads(raw_body))

    try:
        payload = FlutterwaveWebhookPayload.model_validate_json(raw_body)
    except Exception as exc:
        logger.error("Failed to parse Flutterwave webhook payload: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Malformed webhook payload",
        )

    # Only handle charge completed events; silently acknowledge others
    if payload.event != "charge.completed":
        logger.info("Ignoring Flutterwave event: %s", payload.event)
        return {"status": "ignored", "event": payload.event}

    tx_ref = payload.data.tx_ref
    flw_transaction_id = str(payload.data.id)

    # Award purchases use their own table and rules.
    if tx_ref.startswith("VPAW-"):
        return await _handle_award_payment(conn, tx_ref, flw_transaction_id)

    # ── 3. Look up our pending transaction ────────────────────────────────────
    tx_row = await conn.fetchrow(
        "SELECT * FROM vote_transactions WHERE tx_ref = $1",
        tx_ref,
    )
    if tx_row is None:
        # Unknown reference — log and return 200 so Flutterwave doesn't retry
        logger.warning("Webhook for unknown tx_ref=%s; ignoring", tx_ref)
        return {"status": "unknown_ref"}

    # ── 4. Idempotency guard ──────────────────────────────────────────────────
    if tx_row["status"] == "successful":
        logger.info("tx_ref=%s already processed; skipping", tx_ref)
        return {"status": "already_processed"}

    if tx_row["status"] not in ("pending",):
        logger.warning(
            "tx_ref=%s in terminal state '%s'; skipping", tx_ref, tx_row["status"]
        )
        return {"status": "terminal_state", "current_status": tx_row["status"]}

    # ── 5. Verify with Flutterwave API ────────────────────────────────────────
    # Never trust the webhook payload alone — re-verify against the API.
    verified = await verify_transaction(
        transaction_id=flw_transaction_id,
        expected_amount_kobo=tx_row["amount_kobo"],
        expected_currency="NGN",
    )

    if not verified:
        # Payment failed or amount mismatch; mark failed
        await conn.execute(
            """
            UPDATE vote_transactions
            SET status = 'failed', flw_transaction_id = $1, webhook_received_at = $2
            WHERE tx_ref = $3
            """,
            flw_transaction_id,
            datetime.now(tz=timezone.utc),
            tx_ref,
        )
        logger.warning("tx_ref=%s failed Flutterwave verification", tx_ref)
        return {"status": "payment_failed"}

    # ── 6. Credit votes atomically ────────────────────────────────────────────
    # The UPDATE fires two database triggers:
    #   • trg_sync_candidate_votes   → increments candidates.vote_count
    #   • trg_sync_campaign_earnings → increments campaign totals
    # All changes happen in the same transaction so they cannot diverge.
    async with conn.transaction():
        await conn.execute(
            """
            UPDATE vote_transactions
            SET
                status = 'successful',
                flw_transaction_id = $1,
                webhook_received_at = $2
            WHERE tx_ref = $3 AND status = 'pending'
            """,
            flw_transaction_id,
            datetime.now(tz=timezone.utc),
            tx_ref,
        )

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

async def _handle_transfer_webhook(conn, body: dict) -> dict:
    """Finish a withdrawal when Flutterwave reports the transfer result.

    - SUCCESSFUL → withdrawal ``completed``.
    - FAILED     → withdrawal ``failed`` and the amount goes back to the
      campaign's available balance.

    The result is re-checked with Flutterwave's API, and every update only
    applies to a withdrawal that is still ``pending``/``processing``, so a
    repeated webhook changes nothing.
    """
    data = body.get("data") or {}
    reference = str(data.get("reference") or "")
    withdrawal_id = withdrawal_id_from_reference(reference)
    if withdrawal_id is None:
        logger.warning("Transfer webhook with unknown reference=%s; ignoring", reference)
        return {"status": "unknown_ref"}

    row = await conn.fetchrow("SELECT * FROM withdrawals WHERE id = $1", withdrawal_id)
    if row is None:
        logger.warning("Transfer webhook for missing withdrawal %s; ignoring", withdrawal_id)
        return {"status": "unknown_ref"}
    if row["status"] in ("completed", "failed"):
        return {"status": "already_processed"}

    # Never trust the webhook body alone: ask Flutterwave for the real status.
    transfer_id = str(data.get("id") or row["flw_transfer_id"] or "")
    try:
        transfer = await get_transfer(transfer_id)
    except FlutterwaveError:
        # Let Flutterwave retry later.
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not verify transfer")

    if str(transfer.get("reference")) != reference:
        logger.warning("Transfer %s reference mismatch; ignoring", transfer_id)
        return {"status": "reference_mismatch"}

    flw_status = str(transfer.get("status", "")).upper()

    if flw_status == "SUCCESSFUL":
        await conn.execute(
            """
            UPDATE withdrawals SET status = 'completed', flw_transfer_id = $1
            WHERE id = $2 AND status IN ('pending', 'processing')
            """,
            transfer_id, withdrawal_id,
        )
        await activity.log(
            conn, row["campaign_id"], "withdrawal",
            f"Withdrawal to {row['account_name']} ••••{row['account_number'][-4:]} has been paid",
            amount_kobo=row["amount_kobo"], owner_only=True,
        )
        logger.info("Withdrawal %s completed", withdrawal_id)
        return {"status": "completed"}

    if flw_status == "FAILED":
        reason = str(transfer.get("complete_message") or "Transfer failed")
        async with conn.transaction():
            updated = await conn.fetchrow(
                """
                UPDATE withdrawals SET status = 'failed', failure_reason = $1, flw_transfer_id = $2
                WHERE id = $3 AND status IN ('pending', 'processing')
                RETURNING campaign_id, amount_kobo
                """,
                reason, transfer_id, withdrawal_id,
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

    # NEW / PENDING: nothing to do yet.
    return {"status": "pending"}


# ─────────────────────────────────────────────────────────────────────────────
# Award purchases
# ─────────────────────────────────────────────────────────────────────────────

async def _handle_award_payment(conn, tx_ref: str, flw_transaction_id: str) -> dict:
    """Give the award to the buyer's chosen winner once payment is confirmed.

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

    verified = await verify_transaction(
        transaction_id=flw_transaction_id,
        expected_amount_kobo=purchase["amount_kobo"],
        expected_currency="NGN",
    )
    now = datetime.now(tz=timezone.utc)
    if not verified:
        await conn.execute(
            """
            UPDATE award_purchases SET status = 'failed', flw_transaction_id = $1, webhook_received_at = $2
            WHERE tx_ref = $3 AND status = 'pending'
            """,
            flw_transaction_id, now, tx_ref,
        )
        return {"status": "payment_failed"}

    async with conn.transaction():
        award = await conn.fetchrow(
            "SELECT id, title, winner_name FROM awards WHERE id = $1 FOR UPDATE",
            purchase["award_id"],
        )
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
                flw_transaction_id, now, tx_ref,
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
    refunded = await refund_transaction(flw_transaction_id)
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
        "refunded" if refunded else "failed", note, flw_transaction_id, now, tx_ref,
    )
    await activity.log(
        conn, purchase["campaign_id"], "award",
        f"A late payment from {purchase['buyer_name']} for “{award['title']}” was "
        + ("refunded automatically" if refunded else "NOT refunded automatically. Please refund it in Flutterwave."),
        owner_only=True,
    )
    logger.warning("Late award payment tx_ref=%s; refund %s", tx_ref, "ok" if refunded else "FAILED - needs manual refund")
    return {"status": "refunded" if refunded else "refund_failed"}