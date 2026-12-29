const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requirePageAccess } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const { getMenuWithQuantity, setQuantity, restockItem } = require('../controllers/quantityController');

router.use(auth, requirePageAccess('/quantity-control'));

router.get('/', getMenuWithQuantity);
router.patch('/:id/set', validate(schemas.setQuantity), setQuantity);
router.patch('/:id/restock', validate(schemas.restock), restockItem);

module.exports = router;
