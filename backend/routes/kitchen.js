const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireStaff } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const { getPreorderGroupsTomorrow, getPreorderSummary } = require('../controllers/kitchenController');

router.use(auth, requireStaff);

router.get('/preorder-groups-today', getPreorderGroupsTomorrow);
router.get('/preorder-summary', validate(schemas.kitchenPreorderSummary), getPreorderSummary);

module.exports = router;
