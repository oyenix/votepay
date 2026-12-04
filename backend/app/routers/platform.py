# File: backend/app/routers/platform.py
"""Platform router — the VotePay owner's view of VotePay's own money.

Only people whose email is in ``PLATFORM_ADMIN_EMAILS`` can use these routes.

Money rules
-----------
Every payment is split: the organizer gets 90%, VotePay keeps 10% (the
platform fee). Bachs takes its processing fee (``PAYMENT_FEE_PERCENT``, about
1.5%) out of the payment before it lands in the Bachs balance, and that fee is
paid from VotePay's 10%, never from the organizer's 90%. So:

    available to the platform owner
        = all platform fees earned
        + forfeited bid deposits (a winner who didn't pay loses it to VotePay)
        − Bachs processing fees on every payment, including refunded bid deposits
        − platform withdrawals already made (not counting failed ones)

The organizers' money (earned − withdrawn) is never touched.

Flow:
1. ``GET  /platform/summary``      → totals and the amount you can withdraw
2. ``POST /platform/withdrawals``  → reserve it and start a Bachs payout
3. Bachs posts ``payout.paid`` / ``payout.failed`` to ``/webhooks/bachs``,
   which finishes the withdrawal (see ``webhooks._handle_platform_payout``).
"""

import logging
from datetime import datetime
from decimal import Decimal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app.config import get_settings
from app.dependencies import CurrentUser, DbConn
from app.routers.withdrawals import MIN_WITHDRAWAL_KOBO, _bank_names
from app.schemas.withdrawal import WithdrawalCreate
from app.services.bachs import BachsError, initiate_transfer, resolve_account

logger = logging.getLogger(__name__)
router = APIRouter()

REFERENCE_PREFIX = "VPP-"
_LOCK_KEY = 7_202_612  # advisory lock so two withdrawals can't run at once


def platform_reference(withdrawal_id: str) -> str:
    return REFERENCE_PREFIX + UUID(str(withdrawal_id)).hex.upper()


def platform_withdrawal_id_from_reference(reference: str) -> str | None:
    if not reference or not reference.startswith(REFERENCE_PREFIX):
        return None
    try:
        return str(UUID(reference[len(REFERENCE_PREFIX):]))
    except ValueError:
        return None


async def require_platform_admin(current_user: CurrentUser) -> dict:
    if current_user["email"].lower() not in get_settings().platform_admins:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the platform owner can open this page")
    return current_user


# ── Schemas ───────────────────────────────────────────────────────────────────

class PlatformSummary(BaseModel):
    campaigns: int
    paid_transactions: int
    total_collected_naira: Decimal          # everything voters/buyers paid
    platform_earned_naira: Decimal          # VotePay's fee share (10%)
    payment_fees_naira: Decimal             # Bachs processing fees (estimate)
    platform_withdrawn_naira: Decimal       # already sent / on the way to you
    available_naira: Decimal                # what you can withdraw now
    organizers_balance_naira: Decimal       # organizers' money still in Bachs (not yours)
    platform_fee_percent: int
    payment_fee_percent: float


class PlatformWithdrawalOut(BaseModel):
    id: str
    amount_naira: Decimal
    bank_code: str
    bank_name: str | None = None
    account_number: str
    account_name: str
    status: str  # pending | processing | completed | failed
    failure_reason: str | None
    requested_by_name: str | None = None
    created_at: datetime
    updated_at: datetime


# ── Helpers ───────────────────────────────────────────────────────────────────

def _naira(kobo: int) -> Decimal:
    return Decimal(kobo) / 100


async def _totals(conn) -> dict:
    """All money figures in kobo."""
    settings = get_settings()
    c = await conn.fetchrow(
        """
        SELECT count(*) AS campaigns,
               COALESCE(sum(total_collected_kobo), 0)     AS collected,
               COALESCE(sum(platform_earned_kobo), 0)     AS platform_earned,
               COALESCE(sum(organizer_earned_kobo), 0)    AS organizer_earned,
               COALESCE(sum(organizer_withdrawn_kobo), 0) AS organizer_withdrawn
        FROM campaigns
        """
    )
    paid = await conn.fetchval(
        """
        SELECT (SELECT count(*) FROM vote_transactions WHERE status = 'successful')
             + (SELECT count(*) FROM award_purchases WHERE status = 'successful')
             + (SELECT count(*) FROM award_bids WHERE balance_status = 'paid')
        """
    )
    withdrawn = await conn.fetchval(
        "SELECT COALESCE(sum(amount_kobo), 0) FROM platform_withdrawals WHERE status <> 'failed'"
    )
    # Bid deposits and late payments that were refunded still cost a payment
    # fee, and VotePay absorbs it. (Sales and forfeited deposits are already
    # inside "collected".)
    refunded = await conn.fetchval(
        """
        SELECT COALESCE(sum(deposit_kobo) FILTER (WHERE deposit_status IN ('refunding', 'refunded', 'refund_failed')), 0)
             + COALESCE(sum(amount_kobo - deposit_kobo) FILTER (WHERE balance_status = 'refunded'), 0)
        FROM award_bids
        """
    )
    fees = round((int(c["collected"]) + int(refunded)) * settings.payment_fee_percent / 100)
    available = int(c["platform_earned"]) - fees - int(withdrawn)
    return {
        "campaigns": c["campaigns"],
        "paid": paid or 0,
        "collected": int(c["collected"]),
        "platform_earned": int(c["platform_earned"]),
        "fees": fees,
        "withdrawn": int(withdrawn),
        "available": max(available, 0),
        "organizers_balance": int(c["organizer_earned"]) - int(c["organizer_withdrawn"]),
    }


def _row_out(row: dict, names: dict[str, str]) -> PlatformWithdrawalOut:
    return PlatformWithdrawalOut(
        id=str(row["id"]),
        amount_naira=_naira(row["amount_kobo"]),
        bank_code=row["bank_code"],
        bank_name=names.get(row["bank_code"]),
        account_number=row["account_number"],
        account_name=row["account_name"],
        status=row["status"],
        failure_reason=row["failure_reason"],
        requested_by_name=row.get("requested_by_name"),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("/platform/summary", response_model=PlatformSummary, summary="VotePay's earnings (platform owner)")
async def platform_summary(conn: DbConn, _admin: dict = Depends(require_platform_admin)) -> PlatformSummary:
    t = await _totals(conn)
    s = get_settings()
    return PlatformSummary(
        campaigns=t["campaigns"],
        paid_transactions=t["paid"],
        total_collected_naira=_naira(t["collected"]),
        platform_earned_naira=_naira(t["platform_earned"]),
        payment_fees_naira=_naira(t["fees"]),
        platform_withdrawn_naira=_naira(t["withdrawn"]),
        available_naira=_naira(t["available"]),
        organizers_balance_naira=_naira(t["organizers_balance"]),
        platform_fee_percent=s.platform_fee_percent,
        payment_fee_percent=s.payment_fee_percent,
    )


_LIST_SQL = """
    SELECT w.*, u.full_name AS requested_by_name
    FROM platform_withdrawals w JOIN users u ON u.id = w.requested_by
"""


@router.get("/platform/withdrawals", response_model=list[PlatformWithdrawalOut], summary="Platform payouts history")
async def list_platform_withdrawals(conn: DbConn, _admin: dict = Depends(require_platform_admin)) -> list[PlatformWithdrawalOut]:
    rows = await conn.fetch(_LIST_SQL + " ORDER BY w.created_at DESC LIMIT 200")
    names = await _bank_names()
    return [_row_out(dict(r), names) for r in rows]


@router.post(
    "/platform/withdrawals",
    response_model=PlatformWithdrawalOut,
    status_code=status.HTTP_201_CREATED,
    summary="Withdraw VotePay's earnings to a bank account (platform owner)",
)
async def create_platform_withdrawal(
    body: WithdrawalCreate, conn: DbConn, admin: dict = Depends(require_platform_admin)
) -> PlatformWithdrawalOut:
    amount_kobo = int(body.amount_naira * 100)
    if amount_kobo < MIN_WITHDRAWAL_KOBO:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="The minimum withdrawal is ₦100.00")

    # Never trust a name typed by the client: confirm it with the bank.
    try:
        account_name = await resolve_account(account_number=body.account_number, bank_code=body.bank_code)
    except BachsError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    withdrawal_id = str(uuid4())

    # ── 1. Reserve the money (one platform withdrawal at a time) ─────────────
    async with conn.transaction():
        await conn.execute("SELECT pg_advisory_xact_lock($1)", _LOCK_KEY)
        available = (await _totals(conn))["available"]
        if amount_kobo > available:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"You can withdraw at most ₦{_naira(available):,.2f}",
            )
        await conn.execute(
            """
            INSERT INTO platform_withdrawals (id, requested_by, amount_kobo, bank_code, account_number, account_name)
            VALUES ($1, $2, $3, $4, $5, $6)
            """,
            withdrawal_id, admin["id"], amount_kobo, body.bank_code, body.account_number, account_name,
        )

    # ── 2. Start the payout ──────────────────────────────────────────────────
    try:
        payout_id = await initiate_transfer(
            reference=platform_reference(withdrawal_id),
            amount_naira=amount_kobo / 100,
            bank_code=body.bank_code,
            account_number=body.account_number,
            narration="VotePay fees",
        )
    except BachsError as exc:
        # Payout never started: mark failed (failed rows don't count, so the money is free again).
        await conn.execute(
            "UPDATE platform_withdrawals SET status = 'failed', failure_reason = $1 WHERE id = $2", str(exc), withdrawal_id
        )
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Withdrawal failed: {exc}")

    await conn.execute(
        "UPDATE platform_withdrawals SET status = 'processing', payout_id = $1 WHERE id = $2 AND status = 'pending'",
        payout_id, withdrawal_id,
    )
    row = await conn.fetchrow(_LIST_SQL + " WHERE w.id = $1", withdrawal_id)
    logger.info("Platform withdrawal %s started: %d kobo", withdrawal_id, amount_kobo)
    return _row_out(dict(row), await _bank_names())