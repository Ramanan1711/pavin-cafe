CREATE TABLE IF NOT EXISTS meal_plan_floors (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  is_active BOOLEAN DEFAULT true,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
GRANT ALL ON meal_plan_floors TO cafeteria_user;
GRANT ALL ON meal_plan_floors_id_seq TO cafeteria_user;

-- Insert some default floors
INSERT INTO meal_plan_floors (name, sort_order) VALUES
  ('Ground Floor', 1),
  ('1st Floor', 2),
  ('2nd Floor', 3),
  ('3rd Floor', 4),
  ('4th Floor', 5);
