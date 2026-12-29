const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireAdmin, requireSuperAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const {
  getAllCustomers,
  getAdminUsers,
  createAdminUser,
  updateAdminPermissions,
  deleteAdminUser,
} = require('../controllers/customerController');

router.get('/', auth, requireAdmin, getAllCustomers);
router.get('/admins', auth, requireSuperAdmin, getAdminUsers);
router.post('/admins', auth, requireSuperAdmin, validate(schemas.createAdminUser), createAdminUser);
router.patch('/admins/:id/pages', auth, requireSuperAdmin, validate(schemas.updateAdminPages), updateAdminPermissions);
router.delete('/admins/:id', auth, requireSuperAdmin, validate(schemas.idParam), deleteAdminUser);

module.exports = router;
