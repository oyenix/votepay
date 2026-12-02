# File: backend/app/services/flutterwave.py
"""Flutterwave payment service — async wrappers around the Flutterwave v3 API."""

import hashlib
import hmac
import logging

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)

_FLW_BASE = "https://api.flutterwave.com/v3"

# ── Shared async HTTP client ───────────────────────────────────────────────────
# Re-used across calls within the same process; avoids per-call DNS + TLS overhead.
_client: httpx.AsyncClient | None = None


def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        settings = get_settings()
        _client = httpx.AsyncClient(
            base_url=_FLW_BASE,
            headers={
                "Authorization": f"Bearer {settings.flutterwave_secret_key}",
                "Content-Type": "application/json",
            },
            timeout=httpx.Timeout(30.0),
        )
    return _client


# ─────────────────────────────────────────────────────────────────────────────
# Public service functions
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
    session_minutes: int | None = None,
) -> str:
    """Create a Flutterwave hosted payment link and return its URL.

    Raises ``RuntimeError`` if the Flutterwave API returns an error, so the
    caller can surface an appropriate HTTP 502 to the client.

    Args:
        tx_ref: VotePay's unique transaction reference.
        amount_naira: Total charge amount in Naira (float OK here; Flutterwave accepts it).
        customer_email: Voter's email address.
        customer_name: Voter's full name.
        customer_phone: Voter's phone number (optional).
        description: Human-readable description shown on the payment page.
        redirect_path: Frontend page Flutterwave sends the payer back to.
        session_minutes: If set, the checkout link stops accepting payment
            after this many minutes (used for the 15-minute award hold).

    Returns:
        The hosted payment page URL the voter should be redirected to.
    """
    settings = get_settings()
    client = _get_client()

    redirect_url = f"{settings.frontend_url}{redirect_path}?tx_ref={tx_ref}"

    payload: dict = {
        "tx_ref": tx_ref,
        "amount": amount_naira,
        "currency": "NGN",
        "redirect_url": redirect_url,
        "payment_options": "card, banktransfer, ussd",
        "customer": {
            "email": customer_email,
            "name": customer_name,
        },
        "customizations": {
            "title": "VotePay",
            "description": description,
            "logo": f"{settings.frontend_url}/logo.png",
        },
    }
    if customer_phone:
        payload["customer"]["phonenumber"] = customer_phone
    if session_minutes:
        payload["configurations"] = {"session_duration": session_minutes, "max_retry_attempt": 5}

    try:
        response = await client.post("/payments", json=payload)
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        logger.error(
            "Flutterwave payment initiation failed: status=%s body=%s",
            exc.response.status_code, exc.response.text,
        )
        raise RuntimeError("Failed to create Flutterwave payment link") from exc
    except httpx.RequestError as exc:
        logger.error("Flutterwave request error: %s", exc)
        raise RuntimeError("Could not reach Flutterwave") from exc

    data = response.json()
    if data.get("status") != "success":
        logger.error("Flutterwave returned non-success: %s", data)
        raise RuntimeError(data.get("message", "Unknown Flutterwave error"))

    link: str = data["data"]["link"]
    return link


async def verify_transaction(
    *,
    transaction_id: str,
    expected_amount_kobo: int,
    expected_currency: str = "NGN",
) -> bool:
    """Verify a completed transaction against the Flutterwave API.

    Re-fetches the transaction by ID and checks that:
    - ``status`` is ``"successful"``
    - ``currency`` matches ``expected_currency``
    - ``charged_amount`` (in Naira) equals ``expected_amount_kobo / 100`` within
      a ±0.01 NGN tolerance (Flutterwave rounds to 2 decimal places).

    Args:
        transaction_id: The Flutterwave ``id`` from the webhook data block.
        expected_amount_kobo: Amount we expect in kobo, from our DB record.
        expected_currency: ISO 4217 currency code (default "NGN").

    Returns:
        ``True`` if the transaction is genuine and the amount matches, else ``False``.
    """
    client = _get_client()

    try:
        response = await client.get(f"/transactions/{transaction_id}/verify")
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        logger.error(
            "Flutterwave verify error: status=%s body=%s",
            exc.response.status_code, exc.response.text,
        )
        return False
    except httpx.RequestError as exc:
        logger.error("Flutterwave verify request error: %s", exc)
        return False

    data = response.json()
    if data.get("status") != "success":
        logger.warning("Flutterwave verify returned non-success: %s", data)
        return False

    tx = data.get("data", {})

    # Check payment status
    if tx.get("status") != "successful":
        logger.info("Transaction %s status is '%s', not successful", transaction_id, tx.get("status"))
        return False

    # Check currency
    if tx.get("currency") != expected_currency:
        logger.warning(
            "Currency mismatch: expected=%s got=%s", expected_currency, tx.get("currency")
        )
        return False

    # Check amount (compare in kobo to avoid float issues; allow ±1 kobo rounding tolerance)
    flw_amount_naira: float = float(tx.get("charged_amount", 0))
    flw_amount_kobo = round(flw_amount_naira * 100)
    if abs(flw_amount_kobo - expected_amount_kobo) > 1:
        logger.warning(
            "Amount mismatch: expected_kobo=%d flw_kobo=%d", expected_amount_kobo, flw_amount_kobo
        )
        return False

    return True


def verify_webhook_hash(received_hash: str | None, secret: str) -> bool:
    """Verify the ``verif-hash`` header sent by Flutterwave.

    Flutterwave sends a plain-text hash set in the dashboard (not an HMAC).
    A constant-time comparison prevents timing attacks.

    Args:
        received_hash: Value of the ``verif-hash`` HTTP header.
        secret: The webhook secret configured in the Flutterwave dashboard and our ``.env``.

    Returns:
        ``True`` if the header matches the secret exactly.
    """
    if received_hash is None:
        return False
    return hmac.compare_digest(received_hash, secret)


# ─────────────────────────────────────────────────────────────────────────────
# Payouts (organizer withdrawals)
# ─────────────────────────────────────────────────────────────────────────────

class FlutterwaveError(RuntimeError):
    """Raised when Flutterwave rejects a request. ``str(exc)`` is safe to show users."""


async def _flw_request(method: str, path: str, **kwargs) -> dict:
    """Call the Flutterwave API and return the ``data`` block, or raise FlutterwaveError."""
    client = _get_client()
    try:
        response = await client.request(method, path, **kwargs)
    except httpx.RequestError as exc:
        logger.error("Flutterwave request error on %s %s: %s", method, path, exc)
        raise FlutterwaveError("Could not reach Flutterwave. Please try again.") from exc

    try:
        body = response.json()
    except ValueError:
        body = {}

    if response.status_code >= 400 or body.get("status") != "success":
        logger.error(
            "Flutterwave %s %s failed: status=%s body=%s",
            method, path, response.status_code, response.text,
        )
        raise FlutterwaveError(body.get("message") or "Flutterwave rejected the request.")
    return body.get("data") or {}


_banks_cache: list[dict] | None = None


async def list_banks() -> list[dict]:
    """Return Nigerian banks as ``[{"code", "name"}]`` sorted by name (cached per process)."""
    global _banks_cache
    if _banks_cache is None:
        data = await _flw_request("GET", "/banks/NG")
        banks = [{"code": str(b["code"]), "name": str(b["name"]).strip()} for b in data if b.get("code")]
        _banks_cache = sorted(banks, key=lambda b: b["name"].lower())
    return _banks_cache


async def resolve_account(*, account_number: str, bank_code: str) -> str:
    """Return the account holder's name for a Nigerian bank account."""
    data = await _flw_request(
        "POST",
        "/accounts/resolve",
        json={"account_number": account_number, "account_bank": bank_code},
    )
    name = (data.get("account_name") or "").strip()
    if not name:
        raise FlutterwaveError("We couldn't verify this account. Check the number and bank.")
    return name


async def initiate_transfer(
    *,
    reference: str,
    amount_naira: float,
    bank_code: str,
    account_number: str,
    narration: str,
) -> str:
    """Send money to a bank account. Returns Flutterwave's transfer id.

    The transfer is processed asynchronously; the final result arrives on the
    ``transfer.completed`` webhook.
    """
    settings = get_settings()
    data = await _flw_request(
        "POST",
        "/transfers",
        json={
            "account_bank": bank_code,
            "account_number": account_number,
            "amount": amount_naira,
            "currency": "NGN",
            "narration": narration[:100],
            "reference": reference,
            "callback_url": f"{settings.base_url}/webhooks/flutterwave",
            "debit_currency": "NGN",
        },
    )
    return str(data.get("id", ""))


async def get_transfer(transfer_id: str) -> dict:
    """Fetch a transfer by id (used to double-check webhook results)."""
    return await _flw_request("GET", f"/transfers/{transfer_id}")


async def refund_transaction(transaction_id: str) -> bool:
    """Ask Flutterwave to refund a charge in full. Returns True if accepted."""
    try:
        await _flw_request("POST", f"/transactions/{transaction_id}/refund")
        return True
    except FlutterwaveError:
        return False