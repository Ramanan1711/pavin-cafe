// Usage: node scripts/create-admin.js "Full Name" email@example.com [role]
// role defaults to 'admin'; also accepts 'kitchen'. Prompts for a password
// (no echo) and creates the user, or promotes/re-passwords an existing one.
require('dotenv').config();
const readline = require('readline');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const onData = (char) => {
      char = char.toString();
      if (['\n', '\r', ''].includes(char)) process.stdin.removeListener('data', onData);
      else process.stdout.write('\x1B[2K\x1B[200D' + question + '*'.repeat(rl.line.length));
    };
    process.stdin.on('data', onData);
    rl.question(question, (value) => {
      rl.close();
      process.stdout.write('\n');
      resolve(value);
    });
  });
}

const ALLOWED_ROLES = ['admin', 'kitchen'];

(async () => {
  const [name, email, roleArg] = process.argv.slice(2);
  const role = (roleArg || 'admin').toLowerCase();
  if (!name || !email) {
    console.error('Usage: node scripts/create-admin.js "Full Name" email@example.com [admin|kitchen]');
    process.exit(1);
  }
  if (!ALLOWED_ROLES.includes(role)) {
    console.error(`Role must be one of: ${ALLOWED_ROLES.join(', ')}`);
    process.exit(1);
  }
  const password = await askHidden('Password (min 12 chars): ');
  if (!password || password.length < 12) {
    console.error('Password too short.');
    process.exit(1);
  }
  const hash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO users (name, email, password, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, password = EXCLUDED.password, name = EXCLUDED.name`,
    [name, email.toLowerCase(), hash, role]
  );
  console.log(`${role} user ready: ${email}`);
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
