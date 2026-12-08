-- Adds the 'tv' role (read-only kitchen order-status board) to the users
-- role CHECK constraint. Idempotent - safe to run more than once.
-- Run: psql "$DATABASE_URL" -f config/migrations/2026_09_tv_role.sql
--
-- The tv@pavincafeteria.com account itself is created by:
--   node scripts/create-tv-user.js
-- (kept in a script, like the demo/admin/kitchen accounts, so no bcrypt hash
--  is committed and the password can be rotated without a migration.)

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_role_check') THEN
    ALTER TABLE users DROP CONSTRAINT users_role_check;
  END IF;
  ALTER TABLE users ADD CONSTRAINT users_role_check
    CHECK (role IN ('customer', 'kitchen', 'admin', 'tv'));
END $$;

COMMIT;
