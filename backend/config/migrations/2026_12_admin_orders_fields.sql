ALTER TABLE admin_orders
  DROP CONSTRAINT IF EXISTS admin_orders_bill_number_key,
  ALTER COLUMN member_name DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS order_category VARCHAR(30) NOT NULL DEFAULT 'Client',
  ADD COLUMN IF NOT EXISTS food_type VARCHAR(50) NOT NULL DEFAULT 'Lunch',
  ADD COLUMN IF NOT EXISTS quantity_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS admin_name VARCHAR(150),
  ADD COLUMN IF NOT EXISTS admin_pis VARCHAR(100),
  ADD COLUMN IF NOT EXISTS admin_phone VARCHAR(20),
  ADD COLUMN IF NOT EXISTS batch_id UUID;

CREATE INDEX IF NOT EXISTS admin_orders_batch_idx ON admin_orders(batch_id);
CREATE INDEX IF NOT EXISTS admin_orders_bill_idx ON admin_orders(bill_number);
