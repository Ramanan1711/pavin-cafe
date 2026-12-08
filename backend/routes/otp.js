const express = require('express');
const router = express.Router();
const { sendOTP, verifyOTP } = require('../controllers/otpController');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const { otpSendLimiter, otpVerifyLimiter } = require('../middleware/rateLimit');

router.post('/send', otpSendLimiter, validate(schemas.otpSend), sendOTP);
router.post('/verify', otpVerifyLimiter, validate(schemas.otpVerify), verifyOTP);

module.exports = router;
