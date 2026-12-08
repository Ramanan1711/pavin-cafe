// Read-only audit of preorder_groups timestamp columns.
//
// Background: preorder_start / preorder_end / live_start / live_end are naive
// `timestamp` columns that MUST hold IST wall-clock — the live-menu cron and
// getActiveGroups() compare them against `now() AT TIME ZONE 'Asia/Kolkata'`.
// A client bug (web PreorderGroups.js `toUTC`, old mobile Intl `toISTInput`)
// could have written values shifted -5:30, which makes windows open early.
//
// This script only SELECTs. It prints every group's stored wall-clock values,
// flags rows that look shifted, and prints the UPDATE you would run to add the
// 5.5h back. It never writes. Run against production:
//   node scripts/check-preorder-timezones.js
//
// Add --sql to also print ready-to-run correction statements for flagged rows.

require('dotenv').config();
const pool = require('../config/db');

const PRINT_SQL = process.argv.includes('--sql');

// Parse a meal-slot label like "Lunch (12PM - 2PM)" -> { startHour, endHour } in
// 24h. Returns null if it can't be parsed.
const parseSlotHours = (label) => {
  if (!label) return null;
  const m = label.match(/\((\d{1,2})\s*([AP]M)\s*-\s*(\d{1,2})\s*([AP]M)\)/i);
  if (!m) return null;
  const to24 = (h, ap) => {
    h = Number(h) % 12;
    return ap.toUpperCase() === 'PM' ? h + 12 : h;
  };
  return { startHour: to24(m[1], m[2]), endHour: to24(m[3], m[4]) };
};

const COLS = ['preorder_start', 'preorder_end', 'live_start', 'live_end'];

(async () => {
  const { rows } = await pool.query(`
    SELECT
      id, name, day_of_week, meal_slot, pickup_slot,
      to_char(preorder_start, 'YYYY-MM-DD"T"HH24:MI') AS preorder_start,
      to_char(preorder_end,   'YYYY-MM-DD"T"HH24:MI') AS preorder_end,
      to_char(live_start,     'YYYY-MM-DD"T"HH24:MI') AS live_start,
      to_char(live_end,       'YYYY-MM-DD"T"HH24:MI') AS live_end,
      to_char(pickup_date,    'YYYY-MM-DD')           AS pickup_date,
      is_active, live_active,
      to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS ist_now
    FROM preorder_groups
    ORDER BY id
  `);

  if (!rows.length) {
    console.log('No preorder_groups rows.');
    process.exit(0);
  }

  console.log(`IST now: ${rows[0].ist_now}`);
  console.log(`${rows.length} group(s).\n`);

  const flagged = [];

  for (const g of rows) {
    const slot = parseSlotHours(g.meal_slot) || parseSlotHours(g.pickup_slot);
    const reasons = [];

    for (const col of COLS) {
      const val = g[col];
      if (!val) continue;
      const hh = Number(val.slice(11, 13));
      const mm = Number(val.slice(14, 16));
      const minutes = hh * 60 + mm;

      // (a) any window edge before 05:30 is unusual for a cafeteria.
      if (minutes < 5 * 60 + 30) {
        reasons.push(`${col}=${val.slice(11)} is before 05:30`);
      }

      // (b) a *_start that lands well before the meal slot's opening hour is the
      // signature of a -5:30 shift (e.g. Lunch 12:00 stored as 06:30).
      if (col.endsWith('_start') && slot) {
        const shiftedBack = ((hh + 5) % 24) * 60 + (mm + 30);
        const looksShifted =
          hh < slot.startHour - 2 &&
          Math.floor(shiftedBack / 60) >= slot.startHour - 1 &&
          Math.floor(shiftedBack / 60) <= slot.endHour + 1;
        if (looksShifted) {
          reasons.push(
            `${col}=${val.slice(11)} is >2h before the "${g.meal_slot}" window; ` +
            `+5:30 => ${String(Math.floor(shiftedBack / 60)).padStart(2, '0')}:` +
            `${String(shiftedBack % 60).padStart(2, '0')} (plausible)`
          );
        }
      }
    }

    const line =
      `#${g.id} ${g.name}  [${g.day_of_week} · ${g.meal_slot}]` +
      `${g.is_active ? '' : ' (inactive)'}${g.live_active ? ' 🟢LIVE' : ''}`;
    console.log(line);
    for (const col of COLS) {
      if (g[col]) console.log(`    ${col.padEnd(15)} ${g[col]}`);
    }
    if (g.pickup_date) console.log(`    ${'pickup_date'.padEnd(15)} ${g.pickup_date}`);

    if (reasons.length) {
      flagged.push(g);
      console.log('  ⚠️  SUSPECT:');
      reasons.forEach((r) => console.log(`      - ${r}`));
    }
    console.log('');
  }

  console.log('─'.repeat(60));
  if (!flagged.length) {
    console.log('No rows look shifted. Nothing to correct.');
  } else {
    console.log(`${flagged.length} group(s) look shifted — REVIEW MANUALLY before changing anything.`);
    console.log('A group whose times were entered on the affected web/mobile build is');
    console.log('stored 5.5h early. Confirm the intended wall-clock with whoever created');
    console.log('it, then add 5.5h. Correction statements (run only after confirming):\n');
    for (const g of flagged) {
      const sets = COLS
        .filter((c) => g[c])
        .map((c) => `${c} = ${c} + interval '5 hours 30 minutes'`)
        .join(', ');
      console.log(`  -- #${g.id} ${g.name}`);
      console.log(`  UPDATE preorder_groups SET ${sets} WHERE id = ${g.id};`);
    }
    if (!PRINT_SQL) {
      console.log('\n(Above is also what --sql prints; this script never executes it.)');
    }
  }

  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
