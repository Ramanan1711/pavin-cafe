CREATE TABLE IF NOT EXISTS admin_orders (
  id SERIAL PRIMARY KEY,
  bill_number VARCHAR(30) UNIQUE NOT NULL,
  client_name VARCHAR(150) NOT NULL,
  member_name VARCHAR(150) NOT NULL,
  member_phone VARCHAR(20),
  order_date DATE NOT NULL,
  order_time VARCHAR(50) NOT NULL,
  notes TEXT,
  total_amount DECIMAL(10,2) NOT NULL,
  qr_token UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  collected_at TIMESTAMPTZ,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_order_items (
  id SERIAL PRIMARY KEY,
  admin_order_id INTEGER NOT NULL REFERENCES admin_orders(id) ON DELETE CASCADE,
  menu_item_id INTEGER REFERENCES menu_items(id) ON DELETE SET NULL,
  item_name VARCHAR(150) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  price DECIMAL(10,2) NOT NULL
);

CREATE INDEX IF NOT EXISTS admin_orders_date_idx ON admin_orders(order_date);
CREATE INDEX IF NOT EXISTS admin_orders_token_idx ON admin_orders(qr_token);
CREATE INDEX IF NOT EXISTS admin_order_items_order_idx ON admin_order_items(admin_order_id);
