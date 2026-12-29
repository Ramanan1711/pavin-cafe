const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requirePageAccess } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const {
  getAllSlots, getSlotsByMealType,
  createSlot, updateSlot, deleteSlot,
} = require('../controllers/slotController');

// Public reads (customers pick a pickup slot)
router.get('/', getAllSlots);
router.get('/:meal_type', getSlotsByMealType);

// Admin writes
router.post('/', auth, requirePageAccess('/slots'), createSlot);
router.put('/:id', auth, requirePageAccess('/slots'), validate(schemas.idParam), updateSlot);
router.delete('/:id', auth, requirePageAccess('/slots'), validate(schemas.idParam), deleteSlot);

module.exports = router;
