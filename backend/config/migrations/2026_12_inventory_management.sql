-- Inventory & Stock Management: items, purchases (expenses), food prep usage, and stock ledger
CREATE TABLE IF NOT EXISTS inventory_items (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(40) NOT NULL CHECK (category IN ('Meat', 'Grocery', 'Vegetables', 'Dairy', 'Spices', 'Beverages', 'Packaging', 'Other')),
  unit VARCHAR(20) NOT NULL CHECK (unit IN ('kg', 'g', 'L', 'ml', 'pcs', 'pkt', 'box', 'bag')),
  current_qty NUMERIC(12, 3) NOT NULL DEFAULT 0 CHECK (current_qty >= 0),
  min_stock_level NUMERIC(12, 3) NOT NULL DEFAULT 0 CHECK (min_stock_level >= 0),
  avg_unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (avg_unit_cost >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (name, unit)
);

CREATE TABLE IF NOT EXISTS inventory_purchases (
  id SERIAL PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,
  week_start DATE NOT NULL,
  category VARCHAR(40) NOT NULL,
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  total_expense NUMERIC(12, 2) NOT NULL CHECK (total_expense >= 0),
  supplier VARCHAR(120),
  bill_ref VARCHAR(80),
  notes TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_usage (
  id SERIAL PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
  meal_type VARCHAR(20) NOT NULL DEFAULT 'Lunch' CHECK (meal_type IN ('Breakfast', 'Lunch', 'Snacks', 'Dinner', 'General')),
  dish_name VARCHAR(140) NOT NULL,
  quantity_used NUMERIC(12, 3) NOT NULL CHECK (quantity_used > 0),
  usage_type VARCHAR(20) NOT NULL DEFAULT 'prep' CHECK (usage_type IN ('prep', 'waste', 'adjustment')),
  notes TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS inventory_items_category_idx ON inventory_items(category);
CREATE INDEX IF NOT EXISTS inventory_purchases_date_idx ON inventory_purchases(purchase_date DESC);
CREATE INDEX IF NOT EXISTS inventory_purchases_week_idx ON inventory_purchases(week_start DESC);
CREATE INDEX IF NOT EXISTS inventory_purchases_item_idx ON inventory_purchases(item_id);
CREATE INDEX IF NOT EXISTS inventory_usage_date_idx ON inventory_usage(usage_date DESC);
CREATE INDEX IF NOT EXISTS inventory_usage_item_idx ON inventory_usage(item_id);
