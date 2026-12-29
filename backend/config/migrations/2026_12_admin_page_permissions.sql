-- Per-page access provisioning for non-Super Admin accounts.
-- Super Admins (is_super_admin = TRUE) always have full access to every page.
-- Regular Admins default to ['/admin-orders'] and can be granted or revoked
-- any page dynamically from /roles (Role Management).

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS allowed_pages TEXT[] DEFAULT ARRAY['/admin-orders']::text[];

UPDATE users
SET allowed_pages = ARRAY['/admin-orders']::text[]
WHERE role = 'admin'
  AND COALESCE(is_super_admin, FALSE) = FALSE
  AND allowed_pages IS NULL;
