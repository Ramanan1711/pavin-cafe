const pool = require('../config/db');
const bcrypt = require('bcryptjs');

exports.getAllCustomers = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        u.id,
        u.name,
        u.email,
        u.phone,
        u.created_at as registered_at,
        COUNT(o.id) as total_orders,
        COALESCE(SUM(o.total_amount), 0) as total_spent,
        MAX(o.created_at) as last_order_date
      FROM users u
      LEFT JOIN orders o ON u.id = o.user_id
      WHERE u.role = 'customer'
      GROUP BY u.id, u.name, u.email, u.phone, u.created_at
      ORDER BY u.created_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

const ASSIGNABLE_ADMIN_PAGES = new Set([
  '/admin',
  '/admin:menu',
  '/admin:orders',
  '/admin:add',
  '/admin:reports',
  '/admin:feedback',
  '/admin-orders',
  '/billing',
  '/meal-plans',
  '/meal-plans:active',
  '/meal-plans:create',
  '/meal-plans:subscribers',
  '/meal-plans:wallet',
  '/meal-plans:floors',
  '/meal-plans:reports',
  '/preorder-groups',
  '/slots',
  '/kitchen',
  '/meal-plan-kitchen',
  '/tv',
  '/quantity-control',
  '/inventory',
  '/inventory:stock',
  '/inventory:purchases',
  '/inventory:usage',
  '/inventory:recipes',
  '/inventory:links',
  '/inventory:summary',
  '/inventory:insights',
  '/payroll',
  '/payroll:employees',
  '/payroll:attendance',
  '/payroll:ot',
  '/payroll:advances',
  '/payroll:salary',
  '/customers',
  '/admin-tickets',
]);

function sanitizeAllowedPages(pages) {
  if (!Array.isArray(pages)) return ['/admin-orders'];
  const clean = [...new Set(pages.map((p) => String(p || '').trim()).filter((p) => ASSIGNABLE_ADMIN_PAGES.has(p)))];
  return clean.length > 0 ? clean : ['/admin-orders'];
}

exports.getAdminRoles = async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, created_at
       FROM admin_roles
       ORDER BY CASE WHEN LOWER(name) = 'admin' THEN 0 ELSE 1 END, LOWER(name) ASC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getAdminRoles error:', err.message);
    res.status(500).json({ message: 'Could not load roles' });
  }
};

exports.createAdminRole = async (req, res) => {
  const cleanName = String(req.body.name || '').trim().slice(0, 60);
  if (!cleanName) return res.status(400).json({ message: 'Role name is required' });
  try {
    const existing = await pool.query(
      `SELECT id, name, created_at FROM admin_roles WHERE LOWER(name) = LOWER($1) LIMIT 1`,
      [cleanName]
    );
    if (existing.rows.length > 0) {
      return res.json(existing.rows[0]);
    }
    const result = await pool.query(
      `INSERT INTO admin_roles (name) VALUES ($1) RETURNING id, name, created_at`,
      [cleanName]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('createAdminRole error:', err.message);
    res.status(500).json({ message: 'Could not save role' });
  }
};

exports.deleteAdminRole = async (req, res) => {
  const { id } = req.params;
  try {
    const cur = await pool.query('SELECT id, name FROM admin_roles WHERE id = $1', [id]);
    if (cur.rows.length === 0) {
      return res.status(404).json({ message: 'Role not found' });
    }
    if (String(cur.rows[0].name).toLowerCase() === 'admin') {
      return res.status(400).json({ message: 'The default "Admin" role cannot be deleted' });
    }
    await pool.query('DELETE FROM admin_roles WHERE id = $1', [id]);
    res.json({ success: true, deleted: cur.rows[0] });
  } catch (err) {
    console.error('deleteAdminRole error:', err.message);
    res.status(500).json({ message: 'Could not delete role' });
  }
};

exports.getAdminUsers = async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, phone, role,
              COALESCE(role_label, 'Admin') AS role_label,
              COALESCE(is_super_admin, FALSE) AS is_super_admin,
              COALESCE(allowed_pages, ARRAY['/admin-orders']::text[]) AS allowed_pages,
              created_at
       FROM users
       WHERE role = 'admin'
       ORDER BY is_super_admin DESC, created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getAdminUsers error:', err.message);
    res.status(500).json({ message: 'Could not load admin users' });
  }
};

exports.createAdminUser = async (req, res) => {
  const { name, email, phone, password, role = 'admin', allowed_pages } = req.body;
  const rawRoleLabel = String(req.body.role_label || 'Admin').trim().slice(0, 60) || 'Admin';
  const pages = sanitizeAllowedPages(allowed_pages);
  try {
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    // Auto-save custom role title into admin_roles for future dropdown use
    await pool.query(
      `INSERT INTO admin_roles (name) VALUES ($1) ON CONFLICT DO NOTHING`,
      [rawRoleLabel]
    );
    const hashed = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO users (name, email, phone, password, role, role_label, allowed_pages)
       VALUES ($1, $2, $3, $4, $5, $6, $7::text[])
       RETURNING id, name, email, phone, role, role_label, COALESCE(is_super_admin, FALSE) AS is_super_admin, allowed_pages, created_at`,
      [name, email.toLowerCase(), phone || null, hashed, role, rawRoleLabel, pages]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('createAdminUser error:', err.message);
    res.status(500).json({ message: 'Could not create admin user' });
  }
};

exports.updateAdminPermissions = async (req, res) => {
  const { id } = req.params;
  const { allowed_pages, role_label } = req.body;
  if (!Array.isArray(allowed_pages) || allowed_pages.filter((p) => ASSIGNABLE_ADMIN_PAGES.has(String(p || '').trim())).length === 0) {
    return res.status(400).json({ message: 'Select at least one valid page for this admin' });
  }
  const pages = sanitizeAllowedPages(allowed_pages);
  const cleanRoleLabel = role_label !== undefined
    ? (String(role_label || '').trim().slice(0, 60) || 'Admin')
    : null;
  try {
    if (cleanRoleLabel) {
      await pool.query(
        `INSERT INTO admin_roles (name) VALUES ($1) ON CONFLICT DO NOTHING`,
        [cleanRoleLabel]
      );
    }
    const result = await pool.query(
      `UPDATE users
       SET allowed_pages = $1::text[],
           role_label = COALESCE($2, role_label)
       WHERE id = $3 AND role = 'admin' AND COALESCE(is_super_admin, FALSE) = FALSE
       RETURNING id, name, email, phone, role,
                 COALESCE(role_label, 'Admin') AS role_label,
                 COALESCE(is_super_admin, FALSE) AS is_super_admin,
                 allowed_pages, created_at`,
      [pages, cleanRoleLabel, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Admin user not found or is a Super Admin' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('updateAdminPermissions error:', err.message);
    res.status(500).json({ message: 'Could not update page permissions' });
  }
};

exports.resetAdminPassword = async (req, res) => {
  const { id } = req.params;
  const { new_password } = req.body;
  try {
    const hashed = await bcrypt.hash(new_password, 10);
    const result = await pool.query(
      `UPDATE users
       SET password = $1
       WHERE id = $2 AND role = 'admin'
       RETURNING id, name, email`,
      [hashed, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Admin account not found' });
    }
    res.json({ success: true, user: result.rows[0] });
  } catch (err) {
    console.error('resetAdminPassword error:', err.message);
    res.status(500).json({ message: 'Could not update password' });
  }
};

exports.deleteAdminUser = async (req, res) => {
  const { id } = req.params;
  if (Number(id) === req.user.id) {
    return res.status(400).json({ message: 'You cannot delete your own account' });
  }
  try {
    const result = await pool.query(
      `DELETE FROM users
       WHERE id = $1 AND role = 'admin' AND COALESCE(is_super_admin, FALSE) = FALSE
       RETURNING id`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Admin user not found or is a Super Admin' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('deleteAdminUser error:', err.message);
    res.status(500).json({ message: 'Could not remove user' });
  }
};