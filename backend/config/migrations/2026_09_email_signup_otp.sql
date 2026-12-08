-- Email-OTP signup reuses the existing otp_sessions table (phone login already
-- uses it), but its `phone` column is VARCHAR(20) - too narrow for most email
-- addresses. Widen it. Idempotent.
-- Run: psql "$DATABASE_URL" -f config/migrations/2026_09_email_signup_otp.sql

BEGIN;

ALTER TABLE otp_sessions ALTER COLUMN phone TYPE VARCHAR(255);

COMMIT;
