const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireRole } = require('../middleware/auth');
const { getTvOrders } = require('../controllers/tvController');

// The dedicated 'tv' account drives the kitchen board; kitchen/admin can also
// open it (e.g. to check it on their own screen).
router.use(auth, requireRole('tv', 'kitchen', 'admin'));

router.get('/orders', getTvOrders);

module.exports = router;
