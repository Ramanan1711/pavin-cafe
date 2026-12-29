const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requirePageAccess } = require('../middleware/auth');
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
router.get('/', auth, requirePageAccess('/preorder-groups'), getAllGroups);
router.get('/:id/items', auth, requirePageAccess('/preorder-groups'), validate(schemas.idParam), getGroupItems);
router.post('/', auth, requirePageAccess('/preorder-groups'), createGroup);
router.put('/:id', auth, requirePageAccess('/preorder-groups'), validate(schemas.idParam), updateGroup);
router.patch('/:id/toggle', auth, requirePageAccess('/preorder-groups'), validate(schemas.idParam), toggleGroup);
router.delete('/:id', auth, requirePageAccess('/preorder-groups'), validate(schemas.idParam), deleteGroup);
router.post('/:id/items', auth, requirePageAccess('/preorder-groups'), validate(schemas.idParam), addItemToGroup);
router.delete('/:id/items/:itemId', auth, requirePageAccess('/preorder-groups'), removeItemFromGroup);

module.exports = router;
