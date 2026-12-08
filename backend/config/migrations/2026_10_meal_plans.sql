CREATE TABLE meal_plans (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  meal_days DATE[] NOT NULL,  -- array of selected dates (excludes weekends/holidays)
  total_days INTEGER NOT NULL,
  customer_price_per_day DECIMAL(10,2) NOT NULL,
  pinnacle_price_per_day DECIMAL(10,2) NOT NULL,
  penalty_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  cutoff_time TIME NOT NULL DEFAULT '21:00:00',  -- daily opt-out/confirm cutoff
  description TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE meal_plan_subscriptions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  meal_plan_id INTEGER REFERENCES meal_plans(id),
  employee_id VARCHAR(100),
  building VARCHAR(100),
  floor VARCHAR(100),
  department VARCHAR(100),
  total_days INTEGER NOT NULL,
  total_amount DECIMAL(10,2) NOT NULL,
  wallet_used DECIMAL(10,2) DEFAULT 0,
  amount_paid DECIMAL(10,2) NOT NULL,
  payment_status VARCHAR(20) DEFAULT 'pending',
  razorpay_order_id VARCHAR(255),
  razorpay_payment_id VARCHAR(255),
  status VARCHAR(20) DEFAULT 'active',  -- active, completed, cancelled
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE meal_plan_days (
  id SERIAL PRIMARY KEY,
  subscription_id INTEGER REFERENCES meal_plan_subscriptions(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id),
  meal_plan_id INTEGER REFERENCES meal_plans(id),
  date DATE NOT NULL,
  qr_token UUID DEFAULT gen_random_uuid(),
  status VARCHAR(20) DEFAULT 'pending',  -- pending, confirmed, opted_out, collected, no_show
  confirmed_at TIMESTAMPTZ,
  collected_at TIMESTAMPTZ,
  opted_out_at TIMESTAMPTZ
);

CREATE TABLE meal_plan_wallet (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE UNIQUE,
  balance DECIMAL(10,2) DEFAULT 0,  -- can be negative
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE meal_plan_wallet_transactions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  amount DECIMAL(10,2) NOT NULL,  -- positive = credit, negative = debit
  type VARCHAR(20) NOT NULL,  -- credit_optout, credit_noaction, debit_penalty, debit_subscription, credit_subscription_refund
  reason TEXT,
  subscription_id INTEGER REFERENCES meal_plan_subscriptions(id),
  meal_plan_day_id INTEGER REFERENCES meal_plan_days(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX ON meal_plan_days(subscription_id);
CREATE INDEX ON meal_plan_days(date);
CREATE INDEX ON meal_plan_days(user_id, date);
CREATE INDEX ON meal_plan_wallet_transactions(user_id);

GRANT ALL ON meal_plans, meal_plan_subscriptions, meal_plan_days, meal_plan_wallet, meal_plan_wallet_transactions TO cafeteria_user;
GRANT ALL ON meal_plans_id_seq, meal_plan_subscriptions_id_seq, meal_plan_days_id_seq, meal_plan_wallet_id_seq, meal_plan_wallet_transactions_id_seq TO cafeteria_user;
