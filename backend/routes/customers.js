const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requirePageAccess, requireSuperAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const {
  getAllCustomers,
  getAdminRoles,
  createAdminRole,
  getAdminUsers,
  createAdminUser,
  updateAdminPermissions,
  resetAdminPassword,
  deleteAdminUser,
} = require('../controllers/customerController');

router.get('/', auth, requirePageAccess('/customers'), getAllCustomers);
router.get('/admin-roles', auth, requireSuperAdmin, getAdminRoles);
router.post('/admin-roles', auth, requireSuperAdmin, validate(schemas.createAdminRole), createAdminRole);
router.get('/admins', auth, requireSuperAdmin, getAdminUsers);
router.post('/admins', auth, requireSuperAdmin, validate(schemas.createAdminUser), createAdminUser);
router.patch('/admins/:id/pages', auth, requireSuperAdmin, validate(schemas.updateAdminPages), updateAdminPermissions);
router.patch('/admins/:id/password', auth, requireSuperAdmin, validate(schemas.resetAdminPassword), resetAdminPassword);
router.delete('/admins/:id', auth, requireSuperAdmin, validate(schemas.idParam), deleteAdminUser);

module.exports = router;
