const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { sendOtpSms } = require('../services/sms');
const { signAuthToken } = require('../utils/token');

const EXPIRY_MIN = Number(process.env.MSG91_OTP_EXPIRY_MINUTES || 10);
const MAX_VERIFY_ATTEMPTS = 5;
const MAX_SENDS_PER_WINDOW = 5;      // per phone per rolling hour
const RESEND_COOLDOWN_SEC = 45;

const genOtp = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
const normalize = (phone) => phone.trim();

exports.sendOTP = async (req, res) => {
  const phone = normalize(req.body.phone);
  try {
    const existing = await pool.query('SELECT * FROM otp_sessions WHERE phone = $1', [phone]);
    const row = existing.rows[0];
    const now = Date.now();

    if (row) {
      const sinceLast = (now - new Date(row.last_sent_at).getTime()) / 1000;
      if (sinceLast < RESEND_COOLDOWN_SEC) {
        return res.status(429).json({ message: `Please wait ${Math.ceil(RESEND_COOLDOWN_SEC - sinceLast)}s before requesting another code` });
      }
      const windowStart = now - 60 * 60 * 1000;
      const withinWindow = new Date(row.last_sent_at).getTime() > windowStart;
      if (withinWindow && row.send_count >= MAX_SENDS_PER_WINDOW) {
        return res.status(429).json({ message: 'Too many code requests. Try again later.' });
      }
    }

    const otp = genOtp();
    const otpHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(now + EXPIRY_MIN * 60 * 1000);

    await pool.query(
      `INSERT INTO otp_sessions (phone, otp_hash, expires_at, attempts, last_sent_at, send_count, verified_at)
       VALUES ($1, $2, $3, 0, now(), 1, NULL)
       ON CONFLICT (phone) DO UPDATE SET
         otp_hash = EXCLUDED.otp_hash,
         expires_at = EXCLUDED.expires_at,
         attempts = 0,
         last_sent_at = now(),
         send_count = CASE
           WHEN otp_sessions.last_sent_at > now() - interval '1 hour'
           THEN otp_sessions.send_count + 1 ELSE 1 END,
         verified_at = NULL`,
      [phone, otpHash, expiresAt]
    );

    await sendOtpSms(phone, otp);
    res.json({ message: 'OTP sent', expiresInSeconds: EXPIRY_MIN * 60 });
  } catch (err) {
    console.error('sendOTP error:', err.message);
    res.status(502).json({ message: 'Could not send OTP. Please try again.' });
  }
};

exports.verifyOTP = async (req, res) => {
  const phone = normalize(req.body.phone);
  const { otp, name } = req.body;

  try {
    const result = await pool.query('SELECT * FROM otp_sessions WHERE phone = $1', [phone]);
    const session = result.rows[0];

    if (!session || new Date(session.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ message: 'Code expired. Request a new one.' });
    }
    if (session.attempts >= MAX_VERIFY_ATTEMPTS) {
      return res.status(429).json({ message: 'Too many incorrect attempts. Request a new code.' });
    }

    const ok = await bcrypt.compare(String(otp), session.otp_hash);
    if (!ok) {
      await pool.query('UPDATE otp_sessions SET attempts = attempts + 1 WHERE phone = $1', [phone]);
      return res.status(400).json({ message: 'Incorrect code' });
    }

    // Consume the session so the code cannot be replayed.
    await pool.query('DELETE FROM otp_sessions WHERE phone = $1', [phone]);

    let userRes = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
    let user = userRes.rows[0];
    if (!user) {
      const safeName = (name || `User ${phone.slice(-4)}`).toString().slice(0, 100);
      const insert = await pool.query(
        `INSERT INTO users (name, phone, role) VALUES ($1, $2, 'customer') RETURNING *`,
        [safeName, phone]
      );
      user = insert.rows[0];
    }

    const token = signAuthToken(user);
    res.json({
      token,
      user: { id: user.id, name: user.name, phone: user.phone, role: user.role },
    });
  } catch (err) {
    console.error('verifyOTP error:', err.message);
    res.status(500).json({ message: 'Verification failed. Please try again.' });
  }
};
