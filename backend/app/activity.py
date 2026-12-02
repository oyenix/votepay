# File: backend/app/activity.py
"""Activity log → the notification bell.

``log()`` records something that happened on a campaign. It never breaks the
action that called it: it runs inside a savepoint, so if logging fails (for
example the table hasn't been created yet) only the log entry is skipped.
"""

import logging

logger = logging.getLogger(__name__)


async def log(
    conn,
    campaign_id,
    kind: str,
    message: str,
    *,
    amount_kobo: int | None = None,
    owner_only: bool = False,
) -> None:
    try:
        async with conn.transaction():  # savepoint when already inside a transaction
            await conn.execute(
                """
                INSERT INTO campaign_activity (campaign_id, kind, message, amount_kobo, owner_only)
                VALUES ($1, $2, $3, $4, $5)
                """,
                campaign_id, kind, message[:300], amount_kobo, owner_only,
            )
    except Exception as exc:  # noqa: BLE001 — logging must never break the real action
        logger.warning("Could not record activity for campaign %s: %s", campaign_id, exc)


def first_name(user: dict) -> str:
    return (str(user.get("full_name") or "").split() or ["Someone"])[0]