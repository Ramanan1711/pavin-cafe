const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const { paymentLimiter } = require('../middleware/rateLimit');
const { createOrder, verifyPayment } = require('../controllers/paymentController');

router.post('/create-order', auth, paymentLimiter, validate(schemas.paymentCreate), createOrder);
router.post('/verify', auth, paymentLimiter, validate(schemas.paymentVerify), verifyPayment);
// NOTE: POST /api/payment/webhook is mounted in server.js (needs the raw body).

module.exports = router;
