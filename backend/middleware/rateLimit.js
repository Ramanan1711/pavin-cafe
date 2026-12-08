const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');

const byPhoneOrIp = (req) =>
  req.body?.phone ? `p:${String(req.body.phone).trim()}` : ipKeyGenerator(req.ip);

const json = (req, res) =>
  res.status(429).json({ message: 'Too many requests. Please slow down.' });

// Broad limiter for the whole API.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3000,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json,
});

// Auth limiter for login/signup.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json,
});

// OTP send: keyed by phone number when present, else IP.
const otpSendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: byPhoneOrIp,
  handler: json,
});

// OTP verify: brute-force guard on top of the per-session attempt cap.
const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: byPhoneOrIp,
  handler: json,
});

// Signup-OTP send: keyed by email.
const signupOtpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.body?.email ? `e:${String(req.body.email).trim().toLowerCase()}` : ipKeyGenerator(req.ip)),
  handler: json,
});

// Password-reset OTP send: keyed by email.
const resetOtpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.body?.email ? `e:${String(req.body.email).trim().toLowerCase()}` : ipKeyGenerator(req.ip)),
  handler: json,
});

// Payment endpoints.
const paymentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json,
});

module.exports = {
  apiLimiter,
  authLimiter,
  otpSendLimiter,
  otpVerifyLimiter,
  signupOtpLimiter,
  resetOtpLimiter,
  paymentLimiter,
};