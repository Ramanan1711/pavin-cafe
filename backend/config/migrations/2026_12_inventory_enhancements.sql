-- Inventory Management Enhancements:
-- 1. Daily Recipe Templates (multi-ingredient one-click deduction)
-- 2. Menu Item -> Inventory Item Links (automatic deduction on order completion)
-- 3. Order auto-deduction idempotency log

CREATE TABLE IF NOT EXISTS inventory_recipes (
  id SERIAL PRIMARY KEY,
  name VARCHAR(140) UNIQUE NOT NULL,
  meal_type VARCHAR(20) NOT NULL DEFAULT 'Lunch' CHECK (meal_type IN ('Breakfast', 'Lunch', 'Snacks', 'Dinner', 'General')),
  default_servings INTEGER NOT NULL DEFAULT 100 CHECK (default_servings > 0),
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_recipe_items (
  id SERIAL PRIMARY KEY,
  recipe_id INTEGER NOT NULL REFERENCES inventory_recipes(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  UNIQUE (recipe_id, item_id)
);

CREATE TABLE IF NOT EXISTS menu_item_ingredients (
  id SERIAL PRIMARY KEY,
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  qty_per_unit NUMERIC(12, 3) NOT NULL CHECK (qty_per_unit > 0),
  UNIQUE (menu_item_id, item_id)
);

CREATE TABLE IF NOT EXISTS inventory_auto_deductions (
  id SERIAL PRIMARY KEY,
  order_id INTEGER UNIQUE NOT NULL,
  deducted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS inventory_recipe_items_recipe_idx ON inventory_recipe_items(recipe_id);
CREATE INDEX IF NOT EXISTS menu_item_ingredients_menu_idx ON menu_item_ingredients(menu_item_id);
CREATE INDEX IF NOT EXISTS menu_item_ingredients_item_idx ON menu_item_ingredients(item_id);
