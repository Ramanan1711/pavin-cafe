const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET is missing or too short (need >= 32 chars). Refusing to start.');
}

// Verifies a bearer token and attaches req.user = { id, role }.
function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Authentication required' });

  try {
    req.user = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    if (!req.user?.id) return res.status(401).json({ message: 'Invalid token' });
    next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

// Restricts a route to the given roles. Must be used after `auth`.
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Authentication required' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    next();
  };
}

// Staff = admin or kitchen. Used for KOT / scan / delivery flows.
const requireStaff = requireRole('admin', 'kitchen');
const requireAdmin = requireRole('admin');

async function requireSuperAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ message: 'Authentication required' });
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Forbidden' });
  try {
    const result = await pool.query('SELECT is_super_admin FROM users WHERE id = $1', [req.user.id]);
    if (!result.rows[0]?.is_super_admin) {
      return res.status(403).json({ message: 'Super Admin access required' });
    }
    next();
  } catch {
    res.status(500).json({ message: 'Could not verify admin privileges' });
  }
}

function hasPagePermission(userRow, requiredPages) {
  if (!userRow) return false;
  if (userRow.is_super_admin) return true;
  const granted = Array.isArray(userRow.allowed_pages) && userRow.allowed_pages.length > 0
    ? userRow.allowed_pages
    : ['/admin-orders'];
  if (granted.includes('*')) return true;
  return requiredPages.some((reqPage) => {
    if (granted.includes(reqPage)) return true;
    const parent = reqPage.split(':')[0];
    if (granted.includes(parent)) return true;
    if (!reqPage.includes(':') && granted.some((g) => String(g).startsWith(`${reqPage}:`))) {
      return true;
    }
    return false;
  });
}

// Enforces per-page / sub-page permissions stored in users.allowed_pages directly on the backend.
// Always queries the DB so revoked permissions take effect immediately without requiring re-login.
function requirePageAccess(...pages) {
  return async (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Authentication required' });
    if (req.user.role !== 'admin') return res.status(403).json({ message: 'Forbidden' });
    try {
      const result = await pool.query(
        'SELECT is_super_admin, allowed_pages, is_active FROM users WHERE id = $1',
        [req.user.id]
      );
      const row = result.rows[0];
      if (!row || row.is_active === false) {
        return res.status(401).json({ message: 'Account not found or inactive' });
      }
      if (!hasPagePermission(row, pages)) {
        return res.status(403).json({ message: 'You do not have permission to access this module' });
      }
      next();
    } catch {
      res.status(500).json({ message: 'Could not verify page permissions' });
    }
  };
}

module.exports = auth;
module.exports.auth = auth;
module.exports.requireRole = requireRole;
module.exports.requireStaff = requireStaff;
module.exports.requireAdmin = requireAdmin;
module.exports.requireSuperAdmin = requireSuperAdmin;
module.exports.requirePageAccess = requirePageAccess;
