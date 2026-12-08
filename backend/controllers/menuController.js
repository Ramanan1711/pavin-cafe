const pool = require('../config/db');

exports.getMenu = async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM menu_items ORDER BY category, name');
    res.json(result.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// For a given meal slot (matched via ILIKE against preorder_groups.meal_slot,
// e.g. "Lunch" also matches "Lunch (12PM - 2PM)"), picks the one active group
// that best represents "now": a currently-live one first, else the soonest
// upcoming one, else the most recently-ended one. live_start/live_end are
// naive IST wall-clock timestamps (same convention as checkLiveMenuTiming in
// preorderGroupController.js) - cast to ::text so the frontend can read the
// HH:MM substring directly instead of re-parsing through a JS Date, which
// would reinterpret them as UTC and shift the displayed time.
const getMealSlotStatus = async (pattern) => {
  const result = await pool.query(
    `SELECT group_name, live_start, live_end, is_live FROM (
       SELECT
         name AS group_name,
         live_start::text AS live_start,
         live_end::text AS live_end,
         live_start AS raw_start,
         live_end AS raw_end,
         ((now() AT TIME ZONE 'Asia/Kolkata') >= live_start AND (now() AT TIME ZONE 'Asia/Kolkata') <= live_end) AS is_live,
         CASE
           WHEN (now() AT TIME ZONE 'Asia/Kolkata') >= live_start AND (now() AT TIME ZONE 'Asia/Kolkata') <= live_end THEN 0
           WHEN live_start > (now() AT TIME ZONE 'Asia/Kolkata') THEN 1
           ELSE 2
         END AS priority
       FROM preorder_groups
       WHERE meal_slot ILIKE $1
         AND is_active = true
         AND live_start IS NOT NULL
         AND live_end IS NOT NULL
     ) t
     ORDER BY priority ASC,
       CASE WHEN priority = 1 THEN raw_start END ASC,
       CASE WHEN priority = 2 THEN raw_end END DESC
     LIMIT 1`,
    [`%${pattern}%`]
  );
  const row = result.rows[0];
  if (!row) return { is_live: false, live_start: null, live_end: null, group_name: null };
  return { is_live: row.is_live, live_start: row.live_start, live_end: row.live_end, group_name: row.group_name };
};

exports.getMealStatus = async (req, res) => {
  try {
    const [breakfast, lunch, dinner] = await Promise.all([
      getMealSlotStatus('breakfast'),
      getMealSlotStatus('lunch'),
      getMealSlotStatus('dinner'),
    ]);
    res.json({ breakfast, lunch, dinner });
  } catch (err) {
    console.error('getMealStatus error:', err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.getAllMenuAdmin = async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM menu_items ORDER BY category, name');
    res.json(result.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.addMenuItem = async (req, res) => {
  const { name, description, price, category, image_url } = req.body;
  try {
    const result = await pool.query(
      'INSERT INTO menu_items (name, description, price, category, image_url) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [name, description, price, category, image_url]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Edits name/description/price/category only — image_url, availability and
// stock fields are untouched here and managed by their own endpoints.
exports.updateMenuItem = async (req, res) => {
  const { id } = req.params;
  const { name, description, price, category } = req.body;
  try {
    const result = await pool.query(
      'UPDATE menu_items SET name = $1, description = $2, price = $3, category = $4 WHERE id = $5 RETURNING *',
      [name, description, price, category, id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Item not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Staff explicitly flipping an item wins over the live-menu cron: mark it as
// manually overridden so checkLiveMenuTiming() leaves it alone. The override
// is cleared automatically the next time a group containing this item starts
// a fresh live window (see checkLiveMenuTiming), or via resetToAuto below.
exports.toggleMenuItem = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      'UPDATE menu_items SET is_available = NOT is_available, manual_override = true WHERE id = $1 RETURNING *',
      [id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Item not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Hands control of an item's availability back to the live-menu cron.
exports.resetToAuto = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      'UPDATE menu_items SET manual_override = false WHERE id = $1 RETURNING *',
      [id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Item not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.deleteMenuItem = async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM menu_items WHERE id = $1', [id]);
    res.json({ message: 'Item deleted' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.turnOnAllMenu = async (req, res) => {
  try {
    await pool.query('UPDATE menu_items SET is_available = true, manual_override = true');
    res.json({ message: 'All menu items turned on' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.turnOffAllMenu = async (req, res) => {
  try {
    await pool.query('UPDATE menu_items SET is_available = false, manual_override = true');
    res.json({ message: 'All menu items turned off' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};