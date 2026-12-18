const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const {
  getAllCustomers,
  getAdminUsers,
  createAdminUser,
  deleteAdminUser,
} = require('../controllers/customerController');

router.get('/', auth, requireAdmin, getAllCustomers);
router.get('/admins', auth, requireAdmin, getAdminUsers);
router.post('/admins', auth, requireAdmin, validate(schemas.createAdminUser), createAdminUser);
router.delete('/admins/:id', auth, requireAdmin, validate(schemas.idParam), deleteAdminUser);

module.exports = router;
