-- Users table
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  role VARCHAR(20) DEFAULT 'customer',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Menu items table
CREATE TABLE IF NOT EXISTS menu_items (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  price DECIMAL(10,2) NOT NULL,
  category VARCHAR(50),
  image_url TEXT,
  is_available BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Orders table
CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  total_amount DECIMAL(10,2) NOT NULL,
  status VARCHAR(50) DEFAULT 'pending',
  bill_number VARCHAR(20) UNIQUE,
  payment_id VARCHAR(100),
  payment_status VARCHAR(20) DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Order items table
CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER REFERENCES orders(id),
  menu_item_id INTEGER REFERENCES menu_items(id),
  quantity INTEGER NOT NULL,
  price DECIMAL(10,2) NOT NULL
);

-- NOTE: no default admin is seeded. Create the first admin out-of-band, e.g.:
--   node scripts/create-admin.js "Name" admin@example.com
-- (see backend/scripts/create-admin.js)

-- Insert some sample menu items
INSERT INTO menu_items (name, description, price, category) VALUES
('Masala Dosa', 'Crispy dosa with potato filling', 60.00, 'Breakfast'),
('Idli Sambar', '3 idlis with sambar and chutney', 40.00, 'Breakfast'),
('Veg Fried Rice', 'Rice with mixed vegetables', 80.00, 'Lunch'),
('Chicken Biryani', 'Fragrant rice with chicken', 150.00, 'Lunch'),
('Veg Burger', 'Crispy veggie patty burger', 70.00, 'Snacks'),
('Cold Coffee', 'Chilled coffee with milk', 50.00, 'Beverages'),
('Fresh Lime Soda', 'Sweet or salted lime soda', 30.00, 'Beverages'),
('Chocolate Brownie', 'Warm chocolate brownie', 60.00, 'Desserts')
ON CONFLICT DO NOTHING;