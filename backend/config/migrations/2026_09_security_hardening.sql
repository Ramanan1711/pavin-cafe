-- Security hardening migration. Idempotent - safe to run more than once.
-- Run: psql "$DATABASE_URL" -f config/migrations/2026_09_security_hardening.sql

BEGIN;

-- ── Users ────────────────────────────────────────────────────────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(20) UNIQUE;
-- Constrain roles to a known set.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_role_check') THEN
    ALTER TABLE users ADD CONSTRAINT users_role_check
      CHECK (role IN ('customer', 'kitchen', 'admin'));
  END IF;
END $$;

-- ── Orders: unguessable public handle + Razorpay binding ──────────────────
ALTER TABLE orders ADD COLUMN IF NOT EXISTS public_token UUID NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS orders_public_token_idx ON orders (public_token);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(120);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(120);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(10,2);
CREATE INDEX IF NOT EXISTS orders_user_id_idx ON orders (user_id);

-- ── OTP sessions (phone login) ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS otp_sessions (
  phone        VARCHAR(20) PRIMARY KEY,
  otp_hash     VARCHAR(255) NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  attempts     INTEGER NOT NULL DEFAULT 0,
  last_sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  send_count   INTEGER NOT NULL DEFAULT 1,
  verified_at  TIMESTAMPTZ
);

COMMIT;

-- gen_random_uuid() needs pgcrypto on older Postgres:
-- CREATE EXTENSION IF NOT EXISTS pgcrypto;
