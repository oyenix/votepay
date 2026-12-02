# File: backend/app/routers/withdrawals.py
"""Withdrawals router — organizers cash out campaign earnings to a Nigerian bank account.

Flow:
1. ``GET  /banks``                          → bank list for the form
2. ``POST /banks/resolve``                  → confirm the account holder's name
3. ``POST /campaigns/{id}/withdrawals``     → reserve the money and start a Bachs payout
4. Bachs posts ``payout.paid`` / ``payout.failed`` to ``/webhooks/bachs``, which marks the
   withdrawal ``completed`` or, if the payout failed, ``failed`` and puts the money back.
"""

import logging
from decimal import Decimal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, status

from app import activity
from app.dependencies import CurrentUser, DbConn
from app.schemas.withdrawal import (
    BankOut,
    ResolveAccountRequest,
    ResolveAccountResponse,
    WithdrawalCreate,
    WithdrawalOut,
)
from app.services.bachs import (
    BachsError,
    initiate_transfer,
    list_banks,
    resolve_account,
)

logger = logging.getLogger(__name__)
router = APIRouter()

MIN_WITHDRAWAL_KOBO = 10_000  # ₦100.00
REFERENCE_PREFIX = "VPW-"


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

def withdrawal_reference(withdrawal_id: str) -> str:
    """Bachs payout reference for a withdrawal (letters, digits and '-')."""
    return REFERENCE_PREFIX + UUID(str(withdrawal_id)).hex.upper()


def withdrawal_id_from_reference(reference: str) -> str | None:
    """Reverse of ``withdrawal_reference``; ``None`` if it isn't one of ours."""
    if not reference or not reference.startswith(REFERENCE_PREFIX):
        return None
    try:
        return str(UUID(reference[len(REFERENCE_PREFIX):]))
    except ValueError:
        return None


async def _bank_names() -> dict[str, str]:
    try:
        return {b["code"]: b["name"] for b in await list_banks()}
    except BachsError:
        return {}


def _row_to_out(row: dict, bank_names: dict[str, str]) -> WithdrawalOut:
    return WithdrawalOut(
        id=str(row["id"]),
        campaign_id=str(row["campaign_id"]),
        amount_naira=Decimal(row["amount_kobo"]) / 100,
        bank_code=row["bank_code"],
        bank_name=bank_names.get(row["bank_code"]),
        account_number=row["account_number"],
        account_name=row["account_name"],
        status=row["status"],
        failure_reason=row["failure_reason"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


async def _assert_organizer(conn, campaign_id: str, user_id: str) -> None:
    row = await conn.fetchrow("SELECT organizer_id FROM campaigns WHERE id = $1", campaign_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
    if str(row["organizer_id"]) != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not the organizer of this campaign",
        )


# ─────────────────────────────────────────────────────────────────────────────
# Banks
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/banks", response_model=list[BankOut], summary="List Nigerian banks")
async def get_banks(current_user: CurrentUser) -> list[BankOut]:
    try:
        return [BankOut(**b) for b in await list_banks()]
    except BachsError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))


@router.post(
    "/banks/resolve",
    response_model=ResolveAccountResponse,
    summary="Look up the account holder's name",
)
async def post_resolve_account(body: ResolveAccountRequest, current_user: CurrentUser) -> ResolveAccountResponse:
    try:
        name = await resolve_account(account_number=body.account_number, bank_code=body.bank_code)
    except BachsError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    return ResolveAccountResponse(account_name=name)


# ─────────────────────────────────────────────────────────────────────────────
# Withdrawals
# ─────────────────────────────────────────────────────────────────────────────

@router.get(
    "/campaigns/{campaign_id}/withdrawals",
    response_model=list[WithdrawalOut],
    summary="List a campaign's withdrawals (organizer only)",
)
async def list_withdrawals(campaign_id: str, conn: DbConn, current_user: CurrentUser) -> list[WithdrawalOut]:
    await _assert_organizer(conn, campaign_id, str(current_user["id"]))
    rows = await conn.fetch(
        "SELECT * FROM withdrawals WHERE campaign_id = $1 ORDER BY created_at DESC",
        campaign_id,
    )
    names = await _bank_names()
    return [_row_to_out(dict(r), names) for r in rows]


@router.post(
    "/campaigns/{campaign_id}/withdrawals",
    response_model=WithdrawalOut,
    status_code=status.HTTP_201_CREATED,
    summary="Withdraw campaign earnings to a bank account (organizer only)",
)
async def create_withdrawal(
    campaign_id: str,
    body: WithdrawalCreate,
    conn: DbConn,
    current_user: CurrentUser,
) -> WithdrawalOut:
    """Reserve the amount, then ask Bachs to send it.

    The amount is deducted from the available balance straight away (by raising
    ``organizer_withdrawn_kobo``) inside a row lock, so two requests at the same
    time can never withdraw the same money twice. If Bachs rejects the
    payout, the amount is put back.
    """
    user_id = str(current_user["id"])
    amount_kobo = int(body.amount_naira * 100)
    if amount_kobo < MIN_WITHDRAWAL_KOBO:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The minimum withdrawal is ₦100.00",
        )

    # Never trust a name typed by the client: confirm it with the bank.
    try:
        account_name = await resolve_account(account_number=body.account_number, bank_code=body.bank_code)
    except BachsError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    withdrawal_id = str(uuid4())

    # ── 1. Reserve the money (row lock prevents double spending) ────────────
    async with conn.transaction():
        campaign = await conn.fetchrow(
            """
            SELECT organizer_id, title, organizer_earned_kobo, organizer_withdrawn_kobo
            FROM campaigns WHERE id = $1 FOR UPDATE
            """,
            campaign_id,
        )
        if campaign is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
        if str(campaign["organizer_id"]) != user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not the organizer of this campaign",
            )

        available = campaign["organizer_earned_kobo"] - campaign["organizer_withdrawn_kobo"]
        if amount_kobo > available:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"You can withdraw at most ₦{Decimal(max(available, 0)) / 100:,.2f}",
            )

        await conn.execute(
            "UPDATE campaigns SET organizer_withdrawn_kobo = organizer_withdrawn_kobo + $1 WHERE id = $2",
            amount_kobo, campaign_id,
        )
        await conn.execute(
            """
            INSERT INTO withdrawals (id, campaign_id, organizer_id, amount_kobo, bank_code, account_number, account_name)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            """,
            withdrawal_id, campaign_id, user_id, amount_kobo,
            body.bank_code, body.account_number, account_name,
        )

    # ── 2. Start the transfer ────────────────────────────────────────────────
    try:
        payout_id = await initiate_transfer(
            reference=withdrawal_reference(withdrawal_id),
            amount_naira=amount_kobo / 100,
            bank_code=body.bank_code,
            account_number=body.account_number,
            narration="VotePay payout",  # banks show only the first ~15 characters
        )
    except BachsError as exc:
        # Transfer never started: mark failed and give the money back.
        async with conn.transaction():
            await conn.execute(
                "UPDATE withdrawals SET status = 'failed', failure_reason = $1 WHERE id = $2",
                str(exc), withdrawal_id,
            )
            await conn.execute(
                "UPDATE campaigns SET organizer_withdrawn_kobo = organizer_withdrawn_kobo - $1 WHERE id = $2",
                amount_kobo, campaign_id,
            )
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Withdrawal failed: {exc}")

    row = await conn.fetchrow(
        """
        UPDATE withdrawals SET status = 'processing', flw_transfer_id = $1  -- column keeps its old name; holds the Bachs payout id
        WHERE id = $2 AND status = 'pending'
        RETURNING *
        """,
        payout_id, withdrawal_id,
    )
    if row is None:  # webhook already finished it
        row = await conn.fetchrow("SELECT * FROM withdrawals WHERE id = $1", withdrawal_id)

    await activity.log(
        conn, campaign_id, "withdrawal",
        f"Withdrawal to {account_name} ••••{body.account_number[-4:]} started",
        amount_kobo=amount_kobo, owner_only=True,
    )
    logger.info("Withdrawal %s started: %d kobo for campaign %s", withdrawal_id, amount_kobo, campaign_id)
    return _row_to_out(dict(row), await _bank_names())