const crypto = require('crypto');
const pool = require('../config/db');
const bcrypt = require('bcryptjs');
const { signAuthToken } = require('../utils/token');
const { sendOTPEmail, sendPasswordResetEmail } = require('../services/email');

const BCRYPT_ROUNDS = 10;
const OTP_EXPIRY_MIN = 10;
const MAX_OTP_ATTEMPTS = 5;
const RESEND_COOLDOWN_SEC = 30;

const genOtp = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

// Step 1 of signup: e-mail a verification code. Does not create the account -
// that only happens once the code is verified in signup() below.
exports.sendSignupOTP = async (req, res) => {
  const { name, email } = req.body;
  try {
    const existing = await pool.query('SELECT 1 FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'Email already registered' });
    }

    const sessionRes = await pool.query('SELECT * FROM otp_sessions WHERE phone = $1', [email]);
    const row = sessionRes.rows[0];
    const now = Date.now();
    if (row) {
      const sinceLast = (now - new Date(row.last_sent_at).getTime()) / 1000;
      if (sinceLast < RESEND_COOLDOWN_SEC) {
        return res.status(429).json({
          message: `Please wait ${Math.ceil(RESEND_COOLDOWN_SEC - sinceLast)}s before requesting another code`,
        });
      }
    }

    const otp = genOtp();
    const otpHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(now + OTP_EXPIRY_MIN * 60 * 1000);

    // `phone` column doubles as the OTP-session key (email here, phone number
    // for the phone-login flow in otpController.js).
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
      [email, otpHash, expiresAt]
    );

    await sendOTPEmail(email, otp, name);
    res.json({ message: 'OTP sent to your email', expiresInSeconds: OTP_EXPIRY_MIN * 60 });
  } catch (err) {
    console.error('sendSignupOTP error:', err.message);
    res.status(502).json({ message: 'Could not send verification email. Please try again.' });
  }
};

exports.signup = async (req, res) => {
  const { name, email, password, otp } = req.body;
  try {
    const existing = await pool.query('SELECT 1 FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'Email already registered' });
    }

    const sessionRes = await pool.query('SELECT * FROM otp_sessions WHERE phone = $1', [email]);
    const session = sessionRes.rows[0];
    if (!session || new Date(session.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ message: 'Verification code expired. Please request a new one.' });
    }
    if (session.attempts >= MAX_OTP_ATTEMPTS) {
      return res.status(429).json({ message: 'Too many incorrect attempts. Request a new code.' });
    }

    const ok = await bcrypt.compare(String(otp), session.otp_hash);
    if (!ok) {
      await pool.query('UPDATE otp_sessions SET attempts = attempts + 1 WHERE phone = $1', [email]);
      return res.status(400).json({ message: 'Incorrect verification code' });
    }

    // Consume the session so the code cannot be replayed.
    await pool.query('DELETE FROM otp_sessions WHERE phone = $1', [email]);

    const hashed = await bcrypt.hash(password, BCRYPT_ROUNDS);
    // role is intentionally NOT taken from the request body.
    const result = await pool.query(
      `INSERT INTO users (name, email, password, role)
       VALUES ($1, $2, $3, 'customer')
       RETURNING id, name, email, role`,
      [name, email, hashed]
    );
    const user = result.rows[0];
    res.status(201).json({ token: signAuthToken(user), user });
  } catch (err) {
    console.error('signup error:', err.message);
    res.status(500).json({ message: 'Could not create account' });
  }
};

// Step 1 of "forgot password": e-mail a reset code, keyed as "reset:<email>"
// in otp_sessions so it can never collide with a pending signup OTP for the
// same address. Always responds with the same message whether or not the
// email is registered - only sends/writes anything when it actually is.
exports.sendPasswordResetOTP = async (req, res) => {
  const { email } = req.body;
  const GENERIC_OK = { message: 'If that email is registered, a reset code has been sent.' };
  try {
    const userRes = await pool.query('SELECT id, name FROM users WHERE email = $1', [email]);
    const user = userRes.rows[0];
    if (!user) {
      return res.json(GENERIC_OK);
    }

    const key = `reset:${email}`;
    const sessionRes = await pool.query('SELECT * FROM otp_sessions WHERE phone = $1', [key]);
    const row = sessionRes.rows[0];
    const now = Date.now();
    if (row) {
      const sinceLast = (now - new Date(row.last_sent_at).getTime()) / 1000;
      if (sinceLast < RESEND_COOLDOWN_SEC) {
        return res.status(429).json({
          message: `Please wait ${Math.ceil(RESEND_COOLDOWN_SEC - sinceLast)}s before requesting another code`,
        });
      }
    }

    const otp = genOtp();
    const otpHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(now + OTP_EXPIRY_MIN * 60 * 1000);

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
      [key, otpHash, expiresAt]
    );

    await sendPasswordResetEmail(email, otp, user.name);
    res.json(GENERIC_OK);
  } catch (err) {
    console.error('sendPasswordResetOTP error:', err.message);
    // Still don't reveal anything - just report a generic delivery failure.
    res.status(502).json({ message: 'Could not send reset email. Please try again.' });
  }
};

exports.resetPassword = async (req, res) => {
  const { email, otp, new_password } = req.body;
  const key = `reset:${email}`;
  try {
    const sessionRes = await pool.query('SELECT * FROM otp_sessions WHERE phone = $1', [key]);
    const session = sessionRes.rows[0];
    if (!session || new Date(session.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ message: 'Reset code expired. Please request a new one.' });
    }
    if (session.attempts >= MAX_OTP_ATTEMPTS) {
      return res.status(429).json({ message: 'Too many incorrect attempts. Request a new code.' });
    }

    const ok = await bcrypt.compare(String(otp), session.otp_hash);
    if (!ok) {
      await pool.query('UPDATE otp_sessions SET attempts = attempts + 1 WHERE phone = $1', [key]);
      return res.status(400).json({ message: 'Incorrect reset code' });
    }

    const hashed = await bcrypt.hash(new_password, BCRYPT_ROUNDS);
    const result = await pool.query(
      'UPDATE users SET password = $1 WHERE email = $2 RETURNING id',
      [hashed, email]
    );
    if (result.rows.length === 0) {
      // Account was deleted between OTP send and verify - don't leak that either.
      return res.status(400).json({ message: 'Reset code expired. Please request a new one.' });
    }

    // Consume the session so the code cannot be replayed.
    await pool.query('DELETE FROM otp_sessions WHERE phone = $1', [key]);

    res.json({ message: 'Password updated. Please log in with your new password.' });
  } catch (err) {
    console.error('resetPassword error:', err.message);
    res.status(500).json({ message: 'Could not reset password' });
  }
};

exports.login = async (req, res) => {
  const { email, password } = req.body;
  try {
    const result = await pool.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [email]);
    const user = result.rows[0];

    // Always run a bcrypt compare to keep timing uniform for unknown emails.
    const hash = user?.password || '$2a$12$0000000000000000000000000000000000000000000000000000a';
    const match = await bcrypt.compare(password, hash);

    if (!user || !user.password || !match || user.is_active === false) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    res.json({
      token: signAuthToken(user),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        role_label: user.role_label || (user.is_super_admin ? 'Super Admin' : 'Admin'),
        is_super_admin: Boolean(user.is_super_admin),
        allowed_pages: Boolean(user.is_super_admin)
          ? ['*']
          : (Array.isArray(user.allowed_pages) && user.allowed_pages.length > 0
              ? user.allowed_pages
              : ['/admin-orders']),
      },
    });
  } catch (err) {
    console.error('login error:', err.message);
    res.status(500).json({ message: 'Login failed' });
  }
};

exports.getMe = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, role,
              COALESCE(role_label, CASE WHEN COALESCE(is_super_admin, FALSE) THEN 'Super Admin' ELSE 'Admin' END) AS role_label,
              COALESCE(is_super_admin, FALSE) AS is_super_admin,
              COALESCE(allowed_pages, ARRAY['/admin-orders']::text[]) AS allowed_pages,
              COALESCE(is_active, TRUE) AS is_active
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    const user = result.rows[0];
    if (!user || user.is_active === false) {
      return res.status(401).json({ message: 'Account not found or inactive' });
    }
    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      role_label: user.role_label,
      is_super_admin: Boolean(user.is_super_admin),
      allowed_pages: Boolean(user.is_super_admin)
        ? ['*']
        : (Array.isArray(user.allowed_pages) && user.allowed_pages.length > 0
            ? user.allowed_pages
            : ['/admin-orders']),
    });
  } catch (err) {
    console.error('getMe error:', err.message);
    res.status(500).json({ message: 'Could not load current profile' });
  }
};

// App Store / Play Store compliance: users who create an account must be able
// to delete it from inside the app. Soft delete - the row is kept (so past
// orders stay linked for accounting) but every piece of personal data is
// scrubbed and the account can no longer be used.
exports.deleteAccount = async (req, res) => {
  const userId = req.user.id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const userRes = await client.query(
      'SELECT id, email, phone FROM users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    const user = userRes.rows[0];
    if (!user) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Account not found' });
    }

    // Cancel anything not already completed/cancelled.
    await client.query(
      `UPDATE orders SET status = 'cancelled'
       WHERE user_id = $1 AND status IN ('pending', 'preparing', 'ready')`,
      [userId]
    );

    // Drop any pending OTP sessions tied to this account (signup, reset, phone).
    const keys = [user.email, `reset:${user.email}`, user.phone].filter(Boolean);
    if (keys.length) {
      await client.query('DELETE FROM otp_sessions WHERE phone = ANY($1::varchar[])', [keys]);
    }

    // Anonymise. email is NOT NULL + UNIQUE, so replace with a unique sentinel
    // (this also frees the real address for a fresh sign-up later).
    await client.query(
      `UPDATE users
       SET name = 'Deleted User',
           email = 'deleted-' || id || '@deleted.invalid',
           phone = NULL,
           password = '',
           is_active = false,
           deleted_at = now()
       WHERE id = $1`,
      [userId]
    );

    await client.query('COMMIT');
    res.json({ message: 'Your account and personal data have been deleted.' });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('deleteAccount error:', err.message);
    res.status(500).json({ message: 'Could not delete account' });
  } finally {
    client.release();
  }
};
