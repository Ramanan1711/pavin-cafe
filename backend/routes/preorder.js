const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const {
  getPreorderMenu,
  getPreorderMenuAdmin,
  setPreorderWindow,
  togglePreorder,
  placePreorder,
  getAllPreorders,
  getMyPreorders,
} = require('../controllers/preorderController');

// Public
router.get('/menu', getPreorderMenu);

// Customer
router.post('/place', auth, validate(schemas.placePreorder), placePreorder);
router.get('/my', auth, getMyPreorders);

// Admin
router.get('/menu/admin', auth, requireAdmin, getPreorderMenuAdmin);
router.get('/all', auth, requireAdmin, getAllPreorders);
router.patch('/menu/:id/window', auth, requireAdmin, validate(schemas.idParam), setPreorderWindow);
router.patch('/menu/:id/toggle', auth, requireAdmin, validate(schemas.idParam), togglePreorder);

module.exports = router;
