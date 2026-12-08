// Creates (or resets) the App Store / Play Store review demo customer account.
// Usage: node scripts/create-demo-user.js
// Idempotent - safe to re-run. Run this on every environment reviewers hit
// (i.e. production).
require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('../config/db');

const EMAIL = 'demo@pavincafeteria.com';
const PASSWORD = 'Demo@1234';

(async () => {
  const hash = await bcrypt.hash(PASSWORD, 12);
  await pool.query(
    `INSERT INTO users (name, email, password, role, is_active)
     VALUES ('Demo Reviewer', $1, $2, 'customer', true)
     ON CONFLICT (email) DO UPDATE
       SET password = EXCLUDED.password, name = EXCLUDED.name, role = 'customer', is_active = true`,
    [EMAIL, hash]
  );
  console.log(`Demo customer ready: ${EMAIL} / ${PASSWORD}`);
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
