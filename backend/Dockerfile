# File: backend/Dockerfile
# VotePay API — production image
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Install dependencies first (cached unless requirements.txt changes)
COPY requirements.txt .
RUN pip install -r requirements.txt

# App code + migrations (run automatically on startup)
COPY app ./app
COPY migrations ./migrations
COPY schema.sql check_db.py ./

# Run as a non-root user
RUN useradd --create-home appuser
USER appuser

EXPOSE 8000

# PORT lets hosts like Render/Railway/Fly choose the port; defaults to 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]