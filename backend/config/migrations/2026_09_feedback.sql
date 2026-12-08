CREATE TABLE order_feedback (
  id SERIAL PRIMARY KEY,
  order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(order_id, user_id)
);
CREATE INDEX ON order_feedback(order_id);
CREATE INDEX ON order_feedback(user_id);
GRANT ALL ON order_feedback TO cafeteria_user;
GRANT ALL ON order_feedback_id_seq TO cafeteria_user;
