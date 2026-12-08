-- Password-reset OTP reuses otp_sessions with key "reset:<email>" so it can't
-- collide with a signup OTP for the same address. That prefix adds ~6 chars
-- on top of the email, so widen phone a bit further for headroom. Idempotent.
-- Run: psql "$DATABASE_URL" -f config/migrations/2026_09_password_reset_otp.sql

BEGIN;

ALTER TABLE otp_sessions ALTER COLUMN phone TYPE VARCHAR(300);

COMMIT;
