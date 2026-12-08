-- Soft-delete support for the "delete my account" flow (App Store / Play Store
-- compliance). Idempotent.
-- Run: psql "$DATABASE_URL" -f config/migrations/2026_09_account_deletion.sql

BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS users_is_active_idx ON users (is_active);

COMMIT;
