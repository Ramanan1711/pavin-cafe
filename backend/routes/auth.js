const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const authController = require('../controllers/authController');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const { authLimiter, signupOtpLimiter, resetOtpLimiter } = require('../middleware/rateLimit');

router.post('/send-signup-otp', signupOtpLimiter, validate(schemas.sendSignupOtp), authController.sendSignupOTP);
router.post('/signup', authLimiter, validate(schemas.signup), authController.signup);
router.post('/login', authLimiter, validate(schemas.login), authController.login);

router.post('/send-reset-otp', resetOtpLimiter, validate(schemas.sendResetOtp), authController.sendPasswordResetOTP);
router.post('/reset-password', authLimiter, validate(schemas.resetPassword), authController.resetPassword);

// Live profile / permission sync (allows revoked pages to apply without re-login).
router.get('/me', auth, authController.getMe);

// Account deletion (App Store / Play Store requirement).
router.delete('/account', auth, authController.deleteAccount);
// phone/OTP login lives under /api/otp (send + verify).

module.exports = router;
