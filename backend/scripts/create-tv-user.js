// Creates (or resets) the kitchen TV order-status board account.
// Usage: node scripts/create-tv-user.js
// Idempotent - safe to re-run. Run on every environment that has a TV board.
//
// Requires the 'tv' role to be allowed first:
//   psql "$DATABASE_URL" -f config/migrations/2026_09_tv_role.sql
require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('../config/db');

const EMAIL = 'tv@pavincafeteria.com';
const PASSWORD = 'Tv@1234';

(async () => {
  const hash = await bcrypt.hash(PASSWORD, 12);
  await pool.query(
    `INSERT INTO users (name, email, password, role, is_active)
     VALUES ('TV Display', $1, $2, 'tv', true)
     ON CONFLICT (email) DO UPDATE
       SET password = EXCLUDED.password, name = EXCLUDED.name, role = 'tv', is_active = true`,
    [EMAIL, hash]
  );
  console.log(`TV display account ready: ${EMAIL} / ${PASSWORD}`);
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
