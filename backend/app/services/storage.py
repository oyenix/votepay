"""Supabase Storage helper — uploads candidate photos and returns a public URL."""

import logging

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)


class StorageError(RuntimeError):
    """Raised when Supabase Storage rejects an upload. ``str(exc)`` is safe to show users."""


def _headers(content_type: str | None = None) -> dict[str, str]:
    key = get_settings().supabase_service_role_key
    headers = {"apikey": key}
    # Legacy service_role keys are JWTs and also go in Authorization.
    # New sb_secret_ keys only need the apikey header.
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"
    if content_type:
        headers["Content-Type"] = content_type
    return headers


def _client() -> httpx.AsyncClient:
    """Separate function so tests can swap in a fake transport."""
    return httpx.AsyncClient(timeout=httpx.Timeout(30.0))


async def _create_bucket(client: httpx.AsyncClient, base: str, bucket: str) -> None:
    """Create the public bucket (first upload only)."""
    resp = await client.post(
        f"{base}/storage/v1/bucket",
        headers=_headers("application/json"),
        json={"id": bucket, "name": bucket, "public": True},
    )
    # 200 = created; 400/409 = already exists (race with another request).
    if resp.status_code not in (200, 201, 400, 409):
        logger.error("Could not create bucket %s: %s %s", bucket, resp.status_code, resp.text)
        raise StorageError("Image storage isn't set up yet. Please try again later.")


async def upload_public_file(path: str, data: bytes, content_type: str) -> str:
    """Upload ``data`` to ``<bucket>/<path>`` and return its public URL."""
    settings = get_settings()
    base = settings.supabase_url.rstrip("/")
    bucket = settings.supabase_storage_bucket
    url = f"{base}/storage/v1/object/{bucket}/{path}"

    async with _client() as client:
        try:
            resp = await client.post(url, headers=_headers(content_type), content=data)
            if resp.status_code in (400, 404) and "not found" in resp.text.lower():
                # Bucket doesn't exist yet: create it and try once more.
                await _create_bucket(client, base, bucket)
                resp = await client.post(url, headers=_headers(content_type), content=data)
        except httpx.RequestError as exc:
            logger.error("Supabase Storage request error: %s", exc)
            raise StorageError("Could not reach image storage. Please try again.") from exc

    if resp.status_code >= 400:
        logger.error("Supabase Storage upload failed: %s %s", resp.status_code, resp.text)
        raise StorageError("The image couldn't be saved. Please try again.")

    return f"{base}/storage/v1/object/public/{bucket}/{path}"