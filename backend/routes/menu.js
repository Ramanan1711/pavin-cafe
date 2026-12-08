const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const menuController = require('../controllers/menuController');

// Public
router.get('/', menuController.getMenu);
router.get('/meal-status', menuController.getMealStatus);

// Admin
router.get('/admin', auth, requireAdmin, menuController.getAllMenuAdmin);
router.post('/', auth, requireAdmin, validate(schemas.menuItem), menuController.addMenuItem);
router.put('/:id', auth, requireAdmin, validate(schemas.updateMenuItem), menuController.updateMenuItem);
router.post('/turnon-all', auth, requireAdmin, menuController.turnOnAllMenu);
router.post('/turnoff-all', auth, requireAdmin, menuController.turnOffAllMenu);
router.patch('/:id/toggle', auth, requireAdmin, validate(schemas.idParam), menuController.toggleMenuItem);
router.patch('/:id/auto', auth, requireAdmin, validate(schemas.idParam), menuController.resetToAuto);
router.delete('/:id', auth, requireAdmin, validate(schemas.idParam), menuController.deleteMenuItem);

module.exports = router;
