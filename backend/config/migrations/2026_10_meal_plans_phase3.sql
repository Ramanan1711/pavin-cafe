-- Rename column
ALTER TABLE meal_plans RENAME COLUMN pinnacle_price_per_day TO employee_subsidy_per_day;

-- QR token on meal_plan_days already exists (UUID DEFAULT gen_random_uuid(),
-- set at subscription time in subscribeMealPlan) — nothing to add here.
