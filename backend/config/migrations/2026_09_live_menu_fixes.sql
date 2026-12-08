-- Fixes for live-menu cron bugs #3 (item_type='both' items force-closed) and
-- #4 (cron clobbers manual staff toggles). Idempotent - safe to run more than once.
-- Run: psql "$DATABASE_URL" -f config/migrations/2026_09_live_menu_fixes.sql

BEGIN;

-- When true, checkLiveMenuTiming() leaves this item's is_available alone
-- (staff has taken manual control). Cleared automatically the next time a
-- group containing this item transitions into its live window.
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS manual_override BOOLEAN NOT NULL DEFAULT false;

-- Backfill: every item currently sitting in a preorder group is 'regular' by
-- default (item_type was never actually set by the admin UI). Promote those
-- to 'preorder' so the cron keeps managing them exactly as it does today -
-- otherwise the item_type-based rule below would silently stop controlling
-- them. Items that should behave as "always on the regular menu AND part of
-- a live group" can be set to 'both' explicitly afterwards; the cron will
-- then only ever turn them ON, never force them OFF.
UPDATE menu_items mi
SET item_type = 'preorder'
WHERE mi.item_type = 'regular'
AND EXISTS (
  SELECT 1 FROM preorder_group_items pgi WHERE pgi.menu_item_id = mi.id
);

COMMIT;
