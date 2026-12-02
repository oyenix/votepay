-- File: backend/migrations/003_invites_and_notifications.sql
-- VotePay migration 003: admin invites must be accepted + activity notifications
-- Run once in the Supabase SQL Editor (after 001 and 002). Safe to run again.

-- People already added before this change keep their access ('accepted').
ALTER TABLE campaign_admins ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'accepted';
ALTER TABLE campaign_admins ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ;
DO $$ BEGIN
    ALTER TABLE campaign_admins ADD CONSTRAINT campaign_admins_status_check
        CHECK (status IN ('pending', 'accepted', 'declined'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- From now on, new invites start as 'pending' until the person accepts.
ALTER TABLE campaign_admins ALTER COLUMN status SET DEFAULT 'pending';

-- Activity notifications: one row per thing that happened on a campaign.
CREATE TABLE IF NOT EXISTS campaign_activity (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id  UUID NOT NULL REFERENCES campaigns (id) ON DELETE CASCADE,
    kind         TEXT NOT NULL,
    message      TEXT NOT NULL,
    amount_kobo  BIGINT,
    owner_only   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_campaign_activity_campaign ON campaign_activity (campaign_id, created_at DESC);

-- When each user last opened their notifications (for the unread count).
ALTER TABLE users ADD COLUMN IF NOT EXISTS notifications_seen_at TIMESTAMPTZ;
