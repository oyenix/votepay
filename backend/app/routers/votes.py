# File: backend/app/routers/votes.py
"""Votes router — initiate a payment-gated vote."""

import secrets
from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, status

from app.config import get_settings
from app.dependencies import DbConn
from app.routers.webhooks import confirm_vote_payment
from app.schemas.vote import (
    TransactionStatusOut,
    VoteInitiateRequest,
    VoteInitiateResponse,
)
from app.services.bachs import (
    MIN_CHARGE_KOBO,
    BachsError,
    checkout_id_from,
    clean_ref,
    initiate_payment,
    paid_charge_for_checkout,
)

router = APIRouter()


@router.post(
    "/initiate",
    response_model=VoteInitiateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Initiate a vote purchase via Bachs",
)
async def initiate_vote(
    body: VoteInitiateRequest,
    conn: DbConn,
) -> VoteInitiateResponse:
    """Create a pending vote transaction and return a Bachs checkout link.

    Workflow:
    1. Validate that the campaign is active and the candidate belongs to it.
    2. Calculate the total amount server-side (vote_price_kobo × quantity).
    3. Split platform fee (10%) and organizer share (90%) — stored on the transaction
       row for idempotent reconciliation in the webhook.
    4. Insert a ``pending`` transaction row.
    5. Ask Bachs for a hosted checkout link and return it.

    The client should redirect the voter to ``payment_link``. After payment,
    Bachs posts ``collection.succeeded`` to ``/webhooks/bachs``, which credits the votes.
    """
    settings = get_settings()

    # ── 1. Validate campaign ──────────────────────────────────────────────────
    campaign = await conn.fetchrow(
        "SELECT id, status, vote_price_kobo, campaign_type FROM campaigns WHERE id = $1",
        body.campaign_id,
    )
    if campaign is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
    if campaign["campaign_type"] != "voting":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This campaign sells awards; it doesn't take votes",
        )
    if campaign["status"] != "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Campaign is not accepting votes (status: {campaign['status']})",
        )

    # ── 2. Validate candidate belongs to this campaign ────────────────────────
    candidate = await conn.fetchrow(
        "SELECT id, name FROM candidates WHERE id = $1 AND campaign_id = $2",
        body.candidate_id, body.campaign_id,
    )
    if candidate is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Candidate not found in this campaign",
        )

    # ── 3. Server-side pricing ────────────────────────────────────────────────
    vote_price_kobo: int = campaign["vote_price_kobo"]
    amount_kobo = vote_price_kobo * body.vote_quantity

    if amount_kobo < MIN_CHARGE_KOBO:
        need = -(-MIN_CHARGE_KOBO // vote_price_kobo)  # round up
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"The minimum payment is ₦100. Please buy at least {need} votes.",
        )

    platform_fee_kobo = int(amount_kobo * settings.platform_fee_percent / 100)
    organizer_amount_kobo = amount_kobo - platform_fee_kobo

    amount_naira = Decimal(amount_kobo) / 100

    # ── 4. Create pending transaction row ─────────────────────────────────────
    # tx_ref must be globally unique; use a prefixed random token
    tx_ref = f"VPAY-{uuid4().hex[:20].upper()}"

    await conn.execute(
        """
        INSERT INTO vote_transactions (
            tx_ref, campaign_id, candidate_id,
            voter_email, voter_name, voter_phone,
            vote_quantity, amount_kobo, platform_fee_kobo, organizer_amount_kobo
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        """,
        tx_ref,
        body.campaign_id,
        body.candidate_id,
        body.voter_email,
        body.voter_name,
        body.voter_phone,
        body.vote_quantity,
        amount_kobo,
        platform_fee_kobo,
        organizer_amount_kobo,
    )

    # ── 5. Get Bachs checkout link ────────────────────────────────────────────
    try:
        payment_link, checkout_id = await initiate_payment(
            tx_ref=tx_ref,
            amount_naira=float(amount_naira),
            customer_email=body.voter_email,
            customer_name=body.voter_name,
            customer_phone=body.voter_phone,
            description=f"Vote for {candidate['name']} — {body.vote_quantity} vote(s)",
            cancel_path=f"/c/{body.campaign_id}",
        )
    except BachsError as exc:
        await conn.execute(
            "UPDATE vote_transactions SET status = 'failed' WHERE tx_ref = $1 AND status = 'pending'",
            tx_ref,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Couldn't start the payment: {exc}",
        )

    # Remember the checkout so the status page can ask Bachs directly if the
    # webhook is late. (The webhook later replaces it with the charge id.)
    if checkout_id:
        await conn.execute(
            "UPDATE vote_transactions SET flw_transaction_id = $1 WHERE tx_ref = $2 AND status = 'pending'",
            checkout_id, tx_ref,
        )

    return VoteInitiateResponse(
        tx_ref=tx_ref,
        payment_link=payment_link,
        amount_naira=amount_naira,
        vote_quantity=body.vote_quantity,
        candidate_id=body.candidate_id,
        campaign_id=body.campaign_id,
    )


@router.get(
    "/status/{tx_ref}",
    response_model=TransactionStatusOut,
    summary="Poll the status of a vote transaction",
)
async def get_vote_status(tx_ref: str, conn: DbConn) -> TransactionStatusOut:
    """Return the current processing status of a vote transaction.

    Clients may poll this endpoint while waiting for the Bachs webhook
    to confirm payment. If the webhook hasn't arrived, this also checks the
    checkout with Bachs directly. Returns ``404`` if the reference is unknown.
    """
    raw_ref = tx_ref
    tx_ref = clean_ref(tx_ref)
    row = await _status_row(conn, tx_ref)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found")

    # Backup for a late or missing webhook: ask Bachs whether this checkout
    # was paid, and if so credit it exactly as the webhook would.
    if row["status"] == "pending":
        stored = row["flw_transaction_id"] or ""
        checkout_id = stored if stored.startswith("chk_") else checkout_id_from(raw_ref)
        if checkout_id:
            charge_id = await paid_charge_for_checkout(checkout_id)
            if charge_id:
                try:
                    await confirm_vote_payment(conn, tx_ref, charge_id)
                except HTTPException:
                    pass  # couldn't verify right now; the next poll tries again
                row = await _status_row(conn, tx_ref)

    return TransactionStatusOut(
        tx_ref=row["tx_ref"],
        status=row["status"],
        vote_quantity=row["vote_quantity"],
        candidate_id=str(row["candidate_id"]),
        campaign_id=str(row["campaign_id"]),
        amount_naira=Decimal(row["amount_kobo"]) / 100,
    )


async def _status_row(conn, tx_ref: str):
    return await conn.fetchrow(
        """
        SELECT tx_ref, status, vote_quantity, candidate_id, campaign_id, amount_kobo, flw_transaction_id
        FROM vote_transactions WHERE tx_ref = $1
        """,
        tx_ref,
    )