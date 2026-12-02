# File: backend/app/routers/votes.py
"""Votes router — initiate a payment-gated vote."""

import secrets
from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, status

from app.config import get_settings
from app.dependencies import DbConn
from app.schemas.vote import (
    TransactionStatusOut,
    VoteInitiateRequest,
    VoteInitiateResponse,
)
from app.services.bachs import BachsError, clean_ref, initiate_payment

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
        payment_link = await initiate_payment(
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
    to confirm payment.  Returns ``404`` if the reference is unknown.
    """
    tx_ref = clean_ref(tx_ref)
    row = await conn.fetchrow(
        """
        SELECT tx_ref, status, vote_quantity, candidate_id, campaign_id, amount_kobo
        FROM vote_transactions WHERE tx_ref = $1
        """,
        tx_ref,
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found")

    return TransactionStatusOut(
        tx_ref=row["tx_ref"],
        status=row["status"],
        vote_quantity=row["vote_quantity"],
        candidate_id=str(row["candidate_id"]),
        campaign_id=str(row["campaign_id"]),
        amount_naira=Decimal(row["amount_kobo"]) / 100,
    )