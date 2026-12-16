CREATE TABLE IF NOT EXISTS meal_plan_feedback (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  subscription_id INTEGER REFERENCES meal_plan_subscriptions(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS meal_plan_feedback_user_idx ON meal_plan_feedback(user_id);
CREATE INDEX IF NOT EXISTS meal_plan_feedback_sub_idx ON meal_plan_feedback(subscription_id);
