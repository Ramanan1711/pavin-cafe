const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const {
  getAllGroups, getActiveGroups, getGroupItems,
  createGroup, updateGroup, toggleGroup, deleteGroup,
  addItemToGroup, removeItemFromGroup, placeGroupPreorder,
} = require('../controllers/preorderGroupController');

// Public
router.get('/active', getActiveGroups);

// Customer
router.post('/place', auth, validate(schemas.placeGroupPreorder), placeGroupPreorder);

// Admin
router.get('/', auth, requireAdmin, getAllGroups);
router.get('/:id/items', auth, requireAdmin, validate(schemas.idParam), getGroupItems);
router.post('/', auth, requireAdmin, createGroup);
router.put('/:id', auth, requireAdmin, validate(schemas.idParam), updateGroup);
router.patch('/:id/toggle', auth, requireAdmin, validate(schemas.idParam), toggleGroup);
router.delete('/:id', auth, requireAdmin, validate(schemas.idParam), deleteGroup);
router.post('/:id/items', auth, requireAdmin, validate(schemas.idParam), addItemToGroup);
router.delete('/:id/items/:itemId', auth, requireAdmin, removeItemFromGroup);

module.exports = router;
