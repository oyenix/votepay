"""Uploads router — organizers upload candidate photos."""

from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile, status

from app.dependencies import CurrentUser
from app.services.storage import StorageError, upload_public_file

router = APIRouter()

MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB

# Recognise real image files by their first bytes, not by the name or the
# browser-supplied content type (both can be faked).
_SIGNATURES: list[tuple[bytes, str, str]] = [
    (b"\xff\xd8\xff", "image/jpeg", "jpg"),
    (b"\x89PNG\r\n\x1a\n", "image/png", "png"),
    (b"GIF87a", "image/gif", "gif"),
    (b"GIF89a", "image/gif", "gif"),
]


def _detect_image(data: bytes) -> tuple[str, str] | None:
    for magic, mime, ext in _SIGNATURES:
        if data.startswith(magic):
            return mime, ext
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", "webp"
    return None


@router.post(
    "/image",
    status_code=status.HTTP_201_CREATED,
    summary="Upload a candidate photo (JPG, PNG, WebP or GIF, max 5 MB)",
)
async def upload_image(current_user: CurrentUser, file: UploadFile = File(...)) -> dict:
    data = await file.read(MAX_IMAGE_BYTES + 1)
    if not data:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="The file is empty.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="The image is too big. The limit is 5 MB.",
        )

    detected = _detect_image(data)
    if detected is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a JPG, PNG, WebP or GIF image.",
        )
    mime, ext = detected

    path = f"candidates/{uuid4().hex}.{ext}"
    try:
        url = await upload_public_file(path, data, mime)
    except StorageError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))
    return {"url": url}