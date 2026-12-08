const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/auth');
const {
  getSalesummary,
  getItemsSummary,
  getPeakTime,
  getPaymentSummary,
} = require('../controllers/reportController');

router.use(auth, requireAdmin);

router.get('/sales', getSalesummary);
router.get('/items', getItemsSummary);
router.get('/peak-time', getPeakTime);
router.get('/payments', getPaymentSummary);

module.exports = router;
