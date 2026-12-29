-- Custom Role Labels for Role & Admin Provisioning (type + dropdown).
-- Keeps users.role = 'admin' intact so all backend auth middleware continues to work,
-- while storing the human-readable role title (Admin, Manager, Employee, Chef, etc.).

CREATE TABLE IF NOT EXISTS admin_roles (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_roles_name_lower
  ON admin_roles (LOWER(name));

INSERT INTO admin_roles (name)
VALUES ('Admin'), ('Manager'), ('Employee'), ('Chef')
ON CONFLICT DO NOTHING;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS role_label TEXT DEFAULT 'Admin';

UPDATE users
SET role_label = 'Admin'
WHERE role = 'admin'
  AND role_label IS NULL;
