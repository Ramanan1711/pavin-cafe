-- Adds a real link from an order to the preorder_group it was placed through,
-- so the kitchen preorder-summary view can aggregate reliably instead of
-- guessing from pickup_date/pickup_slot text. Idempotent.
-- Run: psql "$DATABASE_URL" -f config/migrations/2026_09_kitchen_preorder_summary.sql

BEGIN;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS group_id INTEGER REFERENCES preorder_groups(id);
CREATE INDEX IF NOT EXISTS orders_group_id_idx ON orders (group_id);

COMMIT;

-- NOTE: orders placed via group preorder BEFORE this migration have no
-- group_id and will not appear in /api/kitchen/preorder-summary.
