# File: backend/app/services/bachs.py
"""Bachs payment service — async wrappers around the Bachs REST API (https://docs.bachs.io).

Used for:
- Hosted checkout for votes and award purchases  (POST /v1/checkout-sessions)
- Re-checking a payment before crediting it       (GET  /v1/payments/{charge_id})
- Refunding late award payments                   (POST /v1/refunds)
- Organizer withdrawals to Nigerian banks         (banks, resolve, destinations, payouts)
- Verifying webhook signatures                    (X-Bachs-Signature-V2, HMAC-SHA256)

Amounts sent to / received from Bachs are decimal strings in Naira, e.g. "500.00".
VotePay stores money in kobo, so we convert at this boundary.

Sandbox vs live is picked from the key: keys starting with ``sk_sandbox_`` use
https://sandbox-api.bachs.io, everything else uses https://api.bachs.io.
"""

import hashlib
import hmac
import logging
import re
import time
from decimal import Decimal

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)

SANDBOX_URL = "https://sandbox-api.bachs.io"
LIVE_URL = "https://api.bachs.io"

# Bachs won't create a checkout for less than ₦100.00.
MIN_CHARGE_KOBO = 10_000


class BachsError(RuntimeError):
    """Raised when Bachs rejects a request or can't be reached. ``str(exc)`` is safe to show users."""


# ── Shared async HTTP client ───────────────────────────────────────────────────
_client: httpx.AsyncClient | None = None


def _base_url() -> str:
    settings = get_settings()
    if settings.bachs_api_url:
        return settings.bachs_api_url.rstrip("/")
    return SANDBOX_URL if settings.bachs_secret_key.startswith("sk_sandbox_") else LIVE_URL


def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        settings = get_settings()
        _client = httpx.AsyncClient(
            base_url=_base_url(),
            headers={
                "Authorization": f"Bearer {settings.bachs_secret_key}",
                "Content-Type": "application/json",
            },
            timeout=httpx.Timeout(30.0),
        )
    return _client


def _naira(kobo_or_naira: float | int | Decimal, *, is_kobo: bool = False) -> str:
    """Format money the way Bachs wants it: a decimal string with 2 places."""
    value = Decimal(kobo_or_naira) / 100 if is_kobo else Decimal(str(kobo_or_naira))
    return f"{value.quantize(Decimal('0.01'))}"


def _to_kobo(amount: str | float | int | None) -> int:
    if amount in (None, ""):
        return 0
    return int((Decimal(str(amount)) * 100).quantize(Decimal("1")))


def _unwrap(body):
    """Bachs returns objects directly; tolerate a ``{"data": ...}`` envelope too."""
    if isinstance(body, dict) and "data" in body and len(body) <= 3 and isinstance(body["data"], (dict, list)):
        return body["data"]
    return body


def _error_message(body, fallback: str) -> str:
    if isinstance(body, dict):
        err = body.get("error")
        if isinstance(err, dict) and err.get("message"):
            return str(err["message"])
        for key in ("message", "detail", "error"):
            if isinstance(body.get(key), str) and body[key]:
                return body[key]
    return fallback


async def _request(method: str, path: str, **kwargs):
    """Call Bachs and return the parsed JSON body, or raise BachsError."""
    client = _get_client()
    try:
        response = await client.request(method, path, **kwargs)
    except httpx.RequestError as exc:
        logger.error("Bachs request error on %s %s: %s", method, path, exc)
        raise BachsError("Could not reach the payment provider. Please try again.") from exc

    try:
        body = response.json()
    except ValueError:
        body = {}

    if response.status_code >= 400:
        logger.error("Bachs %s %s failed: status=%s body=%s", method, path, response.status_code, response.text)
        raise BachsError(_error_message(body, "The payment provider rejected the request."))
    return _unwrap(body)


def clean_ref(tx_ref: str) -> str:
    """Bachs appends ``?checkout_id=...`` to our return URL; strip anything after our reference."""
    return tx_ref.split("?")[0].split("&")[0].strip()


def checkout_id_from(raw: str | None) -> str | None:
    """Pull ``chk_...`` out of a reference that had ``?checkout_id=chk_...`` glued on."""
    m = re.search(r"checkout_id=(chk_[A-Za-z0-9_]+)", raw or "")
    return m.group(1) if m else None


# ─────────────────────────────────────────────────────────────────────────────
# Collections (votes and award purchases)
# ─────────────────────────────────────────────────────────────────────────────

async def initiate_payment(
    *,
    tx_ref: str,
    amount_naira: float,
    customer_email: str,
    customer_name: str,
    customer_phone: str | None,
    description: str,
    redirect_path: str = "/vote/callback",
    cancel_path: str = "/",
    session_minutes: int | None = None,
) -> tuple[str, str]:
    """Create a Bachs hosted checkout session. Returns ``(checkout_url, checkout_id)``.

    Our ``tx_ref`` is sent as the checkout ``reference`` and comes back on the
    ``collection.succeeded`` webhook, which is how we match the payment. The
    ``checkout_id`` is saved so the status page can ask Bachs directly if the
    webhook is late.
    """
    settings = get_settings()
    customer: dict = {"email": customer_email, "name": customer_name}
    if customer_phone:
        customer["phone_number"] = customer_phone

    payload: dict = {
        "pricing": {"currency": "NGN", "amount": _naira(amount_naira)},
        "customer": customer,
        "reference": tx_ref,
        "metadata": {"tx_ref": tx_ref, "description": description[:200]},
        "success_url": f"{settings.frontend_url}{redirect_path}?tx_ref={tx_ref}",
        "cancel_url": f"{settings.frontend_url}{cancel_path}",
        "expires_in_minutes": session_minutes or 60,
    }
    data = await _request("POST", "/v1/checkout-sessions", json=payload)
    url = data.get("checkout_url") if isinstance(data, dict) else None
    if not url:
        logger.error("Bachs checkout response had no checkout_url: %s", data)
        raise BachsError("The payment provider didn't return a checkout link.")
    return str(url), str(data.get("checkout_id") or "")


async def paid_charge_for_checkout(checkout_id: str) -> str | None:
    """Return the payment id if this checkout has been paid, else ``None``.

    Used as a backup when the webhook hasn't arrived. Never raises: any
    problem just means "not confirmed yet".
    """
    try:
        session = await _request("GET", f"/v1/checkout-sessions/{checkout_id}")
    except BachsError:
        return None
    if not isinstance(session, dict):
        return None
    paid = str(session.get("status", "")).lower() == "completed" or str(session.get("payment_status", "")).lower() == "succeeded"
    charge = session.get("charge") or {}
    payment_id = charge.get("payment_id") or charge.get("charge_id") or charge.get("id")
    return str(payment_id) if paid and payment_id else None


async def verify_transaction(
    *,
    transaction_id: str,
    expected_amount_kobo: int,
    expected_currency: str = "NGN",
    expected_reference: str | None = None,
) -> bool:
    """Re-fetch a payment from Bachs and check it is really paid in full.

    Returns ``False`` if the payment isn't successful or doesn't match.
    Raises ``BachsError`` if Bachs can't be reached (so the webhook is retried).
    """
    pay = await _request("GET", f"/v1/payments/{transaction_id}")
    if not isinstance(pay, dict):
        return False

    status = str(pay.get("status", "")).lower()
    if status not in ("succeeded", "overpaid"):
        logger.info("Payment %s status is '%s', not succeeded", transaction_id, status)
        return False

    if str(pay.get("currency", "")).upper() != expected_currency:
        logger.warning("Currency mismatch on %s: %s", transaction_id, pay.get("currency"))
        return False

    if expected_reference and pay.get("reference") and clean_ref(str(pay["reference"])) != expected_reference:
        logger.warning("Reference mismatch on %s: %s != %s", transaction_id, pay.get("reference"), expected_reference)
        return False

    paid_kobo = _to_kobo(pay.get("amount_paid") or pay.get("amount"))
    if paid_kobo + 1 < expected_amount_kobo:
        logger.warning("Amount too low on %s: expected_kobo=%d paid_kobo=%d", transaction_id, expected_amount_kobo, paid_kobo)
        return False
    return True


async def refund_transaction(transaction_id: str, reference: str | None = None) -> bool:
    """Refund a charge in full. Returns True if Bachs accepted the refund."""
    ref = (reference or f"RF-{transaction_id}")[:128]
    try:
        refund = await _request(
            "POST",
            "/v1/refunds",
            json={
                "charge_id": transaction_id,
                "reference": ref,
                "reason": "Award was already won by someone else",
                "idempotency_key": ref,
            },
        )
    except BachsError:
        return False
    return str((refund or {}).get("status", "")).lower() in ("processing", "success")


# ─────────────────────────────────────────────────────────────────────────────
# Webhooks
# ─────────────────────────────────────────────────────────────────────────────

def verify_webhook_signature(
    *,
    raw_body: bytes,
    secret: str,
    signature_v2: str | None,
    signature: str | None = None,
    timestamp: str | None = None,
    tolerance_seconds: int = 300,
) -> bool:
    """Check a Bachs webhook signature (HMAC-SHA256 of ``"{timestamp}.{raw_body}"``).

    Prefers the ``X-Bachs-Signature-V2`` header (``t=...,v1=...``), falling back
    to ``X-Bachs-Signature`` + ``X-Bachs-Timestamp``. Old timestamps are rejected
    to stop replays.
    """
    if not secret:
        return False

    candidates: list[str] = []
    ts: str | None = None
    if signature_v2:
        for part in signature_v2.split(","):
            key, _, value = part.strip().partition("=")
            if key == "t":
                ts = value
            elif key == "v1" and value:
                candidates.append(value)
    elif signature and timestamp:
        ts, candidates = timestamp, [signature]

    if not ts or not candidates:
        return False
    try:
        if abs(time.time() - int(ts)) > tolerance_seconds:
            return False
    except ValueError:
        return False

    expected = hmac.new(secret.encode(), f"{ts}.".encode() + raw_body, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(expected, c) for c in candidates)


# ─────────────────────────────────────────────────────────────────────────────
# Payouts (organizer withdrawals)
# ─────────────────────────────────────────────────────────────────────────────

_banks_cache: list[dict] | None = None


async def list_banks() -> list[dict]:
    """Return Nigerian banks as ``[{"code", "name"}]`` sorted by name (cached per process)."""
    global _banks_cache
    if _banks_cache is None:
        data = await _request("GET", "/v1/reference/banks", params={"country": "NG"})
        items = data.get("banks", []) if isinstance(data, dict) else data
        banks = [{"code": str(b["code"]), "name": str(b["name"]).strip()} for b in items or [] if b.get("code")]
        _banks_cache = sorted(banks, key=lambda b: b["name"].lower())
    return _banks_cache


async def resolve_account(*, account_number: str, bank_code: str) -> str:
    """Return the account holder's name for a Nigerian bank account."""
    data = await _request(
        "POST",
        "/v1/misc/bank-accounts/resolve",
        json={"account_number": account_number, "bank_code": bank_code, "country": "NG"},
    )
    name = str((data or {}).get("account_name") or "").strip()
    if not (data or {}).get("resolved") or not name:
        raise BachsError((data or {}).get("message") or "We couldn't verify this account. Check the number and bank.")
    return name


async def initiate_transfer(
    *,
    reference: str,
    amount_naira: float,
    bank_code: str,
    account_number: str,
    narration: str,
) -> str:
    """Send NGN to a bank account. Returns the Bachs payout id.

    Two steps: create (or re-use) a payout destination for the account, then a
    payout to it. The result arrives later on ``payout.paid`` / ``payout.failed``.
    """
    dest = await _request(
        "POST",
        "/v1/payouts/destinations",
        json={"type": "bank_account", "currency": "NGN", "bank_code": bank_code, "account_number": account_number},
    )
    dest_id = (dest or {}).get("id") or (dest or {}).get("destination_id")
    if not dest_id:
        raise BachsError("Couldn't set up this bank account for payouts.")
    if dest.get("is_usable") is False:
        raise BachsError(dest.get("status_reason") or "This bank account can't receive payouts right now.")

    payout = await _request(
        "POST",
        "/v1/payouts",
        headers={"Idempotency-Key": reference},
        json={
            "destination": dest_id,
            "amount": _naira(amount_naira),
            "reference": reference,
            "narration": narration[:100],
        },
    )
    return str((payout or {}).get("id") or (payout or {}).get("payout_id") or "")


async def get_transfer(payout_id: str) -> dict:
    """Fetch a payout by id (used to double-check webhook results)."""
    data = await _request("GET", f"/v1/payouts/{payout_id}")
    return data if isinstance(data, dict) else {}