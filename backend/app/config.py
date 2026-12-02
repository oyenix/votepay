# File: backend/app/config.py
"""Application configuration loaded from environment variables."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # ── Database ──────────────────────────────────────────────────────────────
    database_url: str

    # ── Supabase ──────────────────────────────────────────────────────────────
    supabase_url: str
    supabase_service_role_key: str  # the "secret" key (sb_secret_...) or legacy service_role key
    supabase_storage_bucket: str = "candidate-photos"

    # ── JWT ───────────────────────────────────────────────────────────────────
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    # ── Bachs (payments + payouts) ────────────────────────────────────────────
    bachs_secret_key: str            # sk_sandbox_... for testing, live key in production
    bachs_webhook_secret: str        # signing secret of your webhook endpoint (Bachs dashboard → Webhooks)
    bachs_api_url: str = ""          # optional override; picked from the key prefix when empty

    # ── App ───────────────────────────────────────────────────────────────────
    app_env: str = "development"
    base_url: str = "http://localhost:8000"
    frontend_url: str = "http://localhost:3000"

    # ── Business rules ────────────────────────────────────────────────────────
    platform_fee_percent: int = 10  # Percentage VotePay keeps from each payment
    # Bachs' processing fee on each payment. It is paid out of VotePay's share,
    # so it is subtracted before the platform owner can withdraw.
    payment_fee_percent: float = 1.5
    # Who can see the Platform page and withdraw VotePay's earnings
    # (comma-separated emails, e.g. "you@gmail.com,partner@gmail.com").
    platform_admin_emails: str = ""

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def platform_admins(self) -> set[str]:
        return {e.strip().lower() for e in self.platform_admin_emails.split(",") if e.strip()}

    @property
    def allowed_origins(self) -> list[str]:
        # FRONTEND_URL may hold several sites separated by commas
        # (e.g. "https://votepay.vercel.app,https://votepay.ng"). A trailing "/"
        # would never match the browser's Origin header, so it is stripped.
        origins = [u.strip().rstrip("/") for u in self.frontend_url.split(",") if u.strip()]
        if not self.is_production:
            origins += ["http://localhost:3000", "http://127.0.0.1:3000"]
        return origins


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance. Safe to call from anywhere."""
    return Settings()  # type: ignore[call-arg]