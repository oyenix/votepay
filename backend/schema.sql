-- VotePay PostgreSQL Schema
-- Run this against your Supabase project via the SQL editor or psql

-- ─────────────────────────────────────────────────────────────────────────────
-- Extensions
-- ─────────────────────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ─────────────────────────────────────────────────────────────────────────────
-- Enum types
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TYPE campaign_status AS ENUM ('draft', 'active', 'paused', 'ended');
CREATE TYPE transaction_status AS ENUM ('pending', 'successful', 'failed', 'refunded');
CREATE TYPE withdrawal_status AS ENUM ('pending', 'processing', 'completed', 'failed');

-- ─────────────────────────────────────────────────────────────────────────────
-- users
-- Stores app-level profile data; authentication is handled by Supabase Auth.
-- The id here mirrors auth.users.id so foreign keys work seamlessly.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email           TEXT NOT NULL UNIQUE,
    full_name       TEXT NOT NULL,
    phone           TEXT,
    hashed_password TEXT NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_email ON users (email);

-- ─────────────────────────────────────────────────────────────────────────────
-- campaigns
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE campaigns (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organizer_id        UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title               TEXT NOT NULL,
    description         TEXT,
    vote_price_kobo     BIGINT NOT NULL CHECK (vote_price_kobo > 0),
                        -- Stored in kobo (1 NGN = 100 kobo) to avoid float arithmetic
    status              campaign_status NOT NULL DEFAULT 'draft',
    starts_at           TIMESTAMPTZ,
    ends_at             TIMESTAMPTZ,
    -- Earnings tracking
    total_collected_kobo    BIGINT NOT NULL DEFAULT 0,
    platform_earned_kobo    BIGINT NOT NULL DEFAULT 0,
    organizer_earned_kobo   BIGINT NOT NULL DEFAULT 0,
    organizer_withdrawn_kobo BIGINT NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_campaigns_organizer ON campaigns (organizer_id);
CREATE INDEX idx_campaigns_status    ON campaigns (status);

-- ─────────────────────────────────────────────────────────────────────────────
-- posts  (positions within a campaign, e.g. "School President")
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE posts (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id UUID NOT NULL REFERENCES campaigns (id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    description TEXT,
    sort_order  INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_posts_campaign ON posts (campaign_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- candidates
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE candidates (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id     UUID NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    campaign_id UUID NOT NULL REFERENCES campaigns (id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    bio         TEXT,
    image_url   TEXT,
    vote_count  BIGINT NOT NULL DEFAULT 0,  -- cached; authoritative source is votes table
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_candidates_post     ON candidates (post_id);
CREATE INDEX idx_candidates_campaign ON candidates (campaign_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- vote_transactions
-- One row per payment initiation. Votes credited only after webhook confirms.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE vote_transactions (
    id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tx_ref                  TEXT NOT NULL UNIQUE,   -- sent to Bachs as the checkout reference; used for idempotency
    flw_transaction_id      TEXT,                   -- Bachs charge id (column name kept from the Bachs days)
    campaign_id             UUID NOT NULL REFERENCES campaigns (id) ON DELETE RESTRICT,
    candidate_id            UUID NOT NULL REFERENCES candidates (id) ON DELETE RESTRICT,
    voter_email             TEXT NOT NULL,
    voter_name              TEXT NOT NULL,
    voter_phone             TEXT,
    vote_quantity           INT NOT NULL DEFAULT 1 CHECK (vote_quantity > 0),
    amount_kobo             BIGINT NOT NULL,        -- total charged (vote_price_kobo * vote_quantity)
    platform_fee_kobo       BIGINT NOT NULL,        -- 10% of amount_kobo, server-calculated
    organizer_amount_kobo   BIGINT NOT NULL,        -- 90% of amount_kobo, server-calculated
    status                  transaction_status NOT NULL DEFAULT 'pending',
    webhook_received_at     TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_vote_tx_tx_ref       ON vote_transactions (tx_ref);
CREATE INDEX idx_vote_tx_flw_id       ON vote_transactions (flw_transaction_id);
CREATE INDEX idx_vote_tx_campaign     ON vote_transactions (campaign_id);
CREATE INDEX idx_vote_tx_candidate    ON vote_transactions (candidate_id);
CREATE INDEX idx_vote_tx_status       ON vote_transactions (status);

-- ─────────────────────────────────────────────────────────────────────────────
-- withdrawals
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE withdrawals (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id         UUID NOT NULL REFERENCES campaigns (id) ON DELETE RESTRICT,
    organizer_id        UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    amount_kobo         BIGINT NOT NULL CHECK (amount_kobo > 0),
    bank_code           TEXT NOT NULL,
    account_number      TEXT NOT NULL,
    account_name        TEXT NOT NULL,
    flw_transfer_id     TEXT,
    status              withdrawal_status NOT NULL DEFAULT 'pending',
    failure_reason      TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_withdrawals_campaign   ON withdrawals (campaign_id);
CREATE INDEX idx_withdrawals_organizer  ON withdrawals (organizer_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Triggers: updated_at auto-maintenance
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_campaigns_updated_at
    BEFORE UPDATE ON campaigns
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_posts_updated_at
    BEFORE UPDATE ON posts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_candidates_updated_at
    BEFORE UPDATE ON candidates
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_vote_tx_updated_at
    BEFORE UPDATE ON vote_transactions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_withdrawals_updated_at
    BEFORE UPDATE ON withdrawals
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- Trigger: sync campaign earnings when a vote_transaction becomes 'successful'
-- This keeps campaign totals consistent without requiring application-layer joins.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION sync_campaign_earnings()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    -- Only fire when status transitions TO 'successful'
    IF NEW.status = 'successful' AND (OLD.status IS DISTINCT FROM 'successful') THEN
        UPDATE campaigns
        SET
            total_collected_kobo  = total_collected_kobo  + NEW.amount_kobo,
            platform_earned_kobo  = platform_earned_kobo  + NEW.platform_fee_kobo,
            organizer_earned_kobo = organizer_earned_kobo + NEW.organizer_amount_kobo
        WHERE id = NEW.campaign_id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_campaign_earnings
    AFTER UPDATE ON vote_transactions
    FOR EACH ROW EXECUTE FUNCTION sync_campaign_earnings();

-- ─────────────────────────────────────────────────────────────────────────────
-- Trigger: sync candidate vote_count when a vote_transaction becomes 'successful'
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION sync_candidate_vote_count()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status = 'successful' AND (OLD.status IS DISTINCT FROM 'successful') THEN
        UPDATE candidates
        SET vote_count = vote_count + NEW.vote_quantity
        WHERE id = NEW.candidate_id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_candidate_votes
    AFTER UPDATE ON vote_transactions
    FOR EACH ROW EXECUTE FUNCTION sync_candidate_vote_count();
