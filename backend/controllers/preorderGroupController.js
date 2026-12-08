const pool = require('../config/db');

// Rejects inverted / malformed time windows. Returns an error string or null.
function validateWindows({ preorder_start, preorder_end, live_start, live_end }) {
  const pairs = [
    ['pre-order', preorder_start, preorder_end],
    ['live', live_start, live_end],
  ];
  for (const [label, start, end] of pairs) {
    if (!start && !end) continue;
    if (!start || !end) return `Both ${label} start and end are required`;
    if (new Date(start) >= new Date(end)) return `${label} end must be after ${label} start`;
  }
  return null;
}

exports.getAllGroups = async (req, res) => {
  try {
    const groups = await pool.query(`
      SELECT pg.*, COUNT(pgi.menu_item_id) as item_count
      FROM preorder_groups pg
      LEFT JOIN preorder_group_items pgi ON pg.id = pgi.group_id
      GROUP BY pg.id
      ORDER BY pg.day_of_week, pg.meal_slot
    `);
    res.json(groups.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.getActiveGroups = async (req, res) => {
  try {
    // Compare against IST wall-clock, consistent with checkLiveMenuTiming().
    // preorder_start / preorder_end are stored as naive IST timestamps.
    const groups = await pool.query(`
      SELECT pg.* FROM preorder_groups pg
      WHERE pg.is_active = true
      AND pg.preorder_start <= (now() AT TIME ZONE 'Asia/Kolkata')
      AND pg.preorder_end   >= (now() AT TIME ZONE 'Asia/Kolkata')
    `);

    const result = await Promise.all(groups.rows.map(async (group) => {
      const items = await pool.query(`
        SELECT mi.* FROM menu_items mi
        JOIN preorder_group_items pgi ON mi.id = pgi.menu_item_id
        WHERE pgi.group_id = $1
      `, [group.id]);
      return { ...group, items: items.rows };
    }));

    res.json(result);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.getGroupItems = async (req, res) => {
  const { id } = req.params;
  try {
    const items = await pool.query(`
      SELECT mi.* FROM menu_items mi
      JOIN preorder_group_items pgi ON mi.id = pgi.menu_item_id
      WHERE pgi.group_id = $1
    `, [id]);
    res.json(items.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.createGroup = async (req, res) => {
  const { name, day_of_week, meal_slot, preorder_start, preorder_end, pickup_date, pickup_slot, live_start, live_end } = req.body;
  const windowErr = validateWindows(req.body);
  if (windowErr) return res.status(400).json({ message: windowErr });
  try {
    const result = await pool.query(`
      INSERT INTO preorder_groups (name, day_of_week, meal_slot, preorder_start, preorder_end, pickup_date, pickup_slot, live_start, live_end)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *
    `, [name, day_of_week, meal_slot, preorder_start, preorder_end, pickup_date, pickup_slot, live_start || null, live_end || null]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.updateGroup = async (req, res) => {
  const { id } = req.params;
  const { name, day_of_week, meal_slot, preorder_start, preorder_end, pickup_date, pickup_slot, live_start, live_end } = req.body;
  const windowErr = validateWindows(req.body);
  if (windowErr) return res.status(400).json({ message: windowErr });
  try {
    const result = await pool.query(`
      UPDATE preorder_groups
      SET name=$1, day_of_week=$2, meal_slot=$3, preorder_start=$4,
          preorder_end=$5, pickup_date=$6, pickup_slot=$7, live_start=$8, live_end=$9
      WHERE id=$10 RETURNING *
    `, [name, day_of_week, meal_slot, preorder_start, preorder_end, pickup_date, pickup_slot, live_start || null, live_end || null, id]);
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.toggleGroup = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(`
      UPDATE preorder_groups SET is_active = NOT is_active WHERE id=$1 RETURNING *
    `, [id]);
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.deleteGroup = async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM preorder_groups WHERE id=$1', [id]);
    res.json({ message: 'Group deleted' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.addItemToGroup = async (req, res) => {
  const { id } = req.params;
  const { menu_item_id } = req.body;
  try {
    await pool.query(`
      INSERT INTO preorder_group_items (group_id, menu_item_id) VALUES ($1, $2)
      ON CONFLICT DO NOTHING
    `, [id, menu_item_id]);
    // A plain 'regular' item added to a live-managed group needs an item_type
    // the cron actually acts on. Default it to 'preorder' (fully cron-owned).
    // Never downgrade an item an admin has already set to 'both'.
    await pool.query(`
      UPDATE menu_items SET item_type = 'preorder' WHERE id = $1 AND item_type = 'regular'
    `, [menu_item_id]);
    res.json({ message: 'Item added to group' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.removeItemFromGroup = async (req, res) => {
  const { id, itemId } = req.params;
  try {
    await pool.query(`
      DELETE FROM preorder_group_items WHERE group_id=$1 AND menu_item_id=$2
    `, [id, itemId]);
    res.json({ message: 'Item removed from group' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.placeGroupPreorder = async (req, res) => {
  const { group_id, items, slot_id, slot_name } = req.body;
  const userId = req.user.id;

  try {
    const group = await pool.query('SELECT * FROM preorder_groups WHERE id=$1', [group_id]);
    if (group.rows.length === 0) return res.status(400).json({ message: 'Group not found' });

    const g = group.rows[0];
    let total = 0;

    for (const item of items) {
      const menuItem = await pool.query('SELECT * FROM menu_items WHERE id=$1', [item.menu_item_id]);
      if (menuItem.rows.length === 0) return res.status(400).json({ message: 'Item not found' });
      total += menuItem.rows[0].price * item.quantity;
    }

    const billNumber = `PRE-${require('crypto').randomBytes(4).toString('hex').toUpperCase()}`;
    const orderResult = await pool.query(`
      INSERT INTO orders (user_id, total_amount, bill_number, status, payment_status, order_type, pickup_date, pickup_slot, slot_id, slot_name, group_id)
      VALUES ($1, $2, $3, 'pending', 'pending', 'preorder', $4, $5, $6, $7, $8) RETURNING *
    `, [userId, total, billNumber, g.pickup_date, g.pickup_slot, slot_id || null, slot_name || null, g.id]);

    const order = orderResult.rows[0];

    for (const item of items) {
      const menuItem = await pool.query('SELECT price FROM menu_items WHERE id=$1', [item.menu_item_id]);
      await pool.query(`
        INSERT INTO order_items (order_id, menu_item_id, quantity, price) VALUES ($1, $2, $3, $4)
      `, [order.id, item.menu_item_id, item.quantity, menuItem.rows[0].price]);
    }

    const orderItems = await pool.query(`
      SELECT oi.*, mi.name FROM order_items oi
      JOIN menu_items mi ON oi.menu_item_id = mi.id
      WHERE oi.order_id = $1
    `, [order.id]);

    res.status(201).json({ order, items: orderItems.rows });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Called by the cron job every minute.
//
// Availability is decided in ONE coordinated pass so that an item shared by
// several groups is turned ON if *any* currently-live group wants it, and only
// turned OFF when *no* live-managed group wants it (fixes cross-group clobber).
//
// Groups are considered here if they are is_active = true OR still live_active
// (the latter so we can wind down a group that was just deactivated).
//
// Two further rules keep the cron from fighting the rest of the system:
//  - item_type = 'both' items are never force-CLOSED by the cron (they have
//    their own regular-menu availability); the cron may still switch them ON
//    as part of a live window. item_type = 'regular' items are ignored
//    entirely. Only item_type = 'preorder' items are fully cron-owned.
//  - manual_override on menu_items: set whenever staff explicitly toggles an
//    item (or does a bulk on/off), it tells the cron to leave that item's
//    is_available alone. It's cleared automatically the moment a group
//    containing the item next transitions into its live window, so staff
//    control only lasts until the next live cycle reclaims it.
exports.checkLiveMenuTiming = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: groups } = await client.query(`
      SELECT pg.*,
        (
          pg.is_active
          AND pg.live_start IS NOT NULL AND pg.live_end IS NOT NULL
          AND (now() AT TIME ZONE 'Asia/Kolkata') >= pg.live_start
          AND (now() AT TIME ZONE 'Asia/Kolkata') <= pg.live_end
        ) AS in_window
      FROM preorder_groups pg
      WHERE pg.is_active = true OR pg.live_active = true
      ORDER BY pg.id
    `);

    const wantOn = new Set();          // items at least one live group wants available
    const forceOffEligible = new Set(); // 'preorder'-only items a closed group may switch off
    const reclaim = new Set();          // items whose manual_override should be cleared now

    for (const g of groups) {
      const { rows: items } = await client.query(
        `SELECT pgi.menu_item_id, mi.item_type, mi.manual_override
         FROM preorder_group_items pgi
         JOIN menu_items mi ON mi.id = pgi.menu_item_id
         WHERE pgi.group_id = $1`,
        [g.id]
      );
      const justWentLive = g.in_window && !g.live_active;

      for (const item of items) {
        if (item.item_type === 'regular') continue; // not cron-managed

        // A fresh live cycle reclaims control from any earlier manual 86.
        if (justWentLive && item.manual_override) reclaim.add(item.menu_item_id);
        const overridden = item.manual_override && !justWentLive;
        if (overridden) continue;

        if (g.in_window) {
          wantOn.add(item.menu_item_id);
        } else if (item.item_type === 'preorder') {
          forceOffEligible.add(item.menu_item_id);
        }
        // item_type === 'both' + window closed: leave is_available as-is.
      }

      if (justWentLive) {
        await client.query('UPDATE preorder_groups SET live_active = true WHERE id = $1', [g.id]);
        console.log(`✅ Live menu ON for group: ${g.name}`);
      } else if (!g.in_window && g.live_active) {
        await client.query('UPDATE preorder_groups SET live_active = false WHERE id = $1', [g.id]);
        console.log(`🔴 Live menu OFF for group: ${g.name}`);
      }
    }

    if (reclaim.size) {
      await client.query(
        `UPDATE menu_items SET manual_override = false WHERE id = ANY($1::int[])`,
        [[...reclaim]]
      );
    }

    const onIds = [...wantOn];
    const offIds = [...forceOffEligible].filter((id) => !wantOn.has(id));

    if (onIds.length) {
      await client.query(
        `UPDATE menu_items SET is_available = true
         WHERE id = ANY($1::int[]) AND is_available IS DISTINCT FROM true`,
        [onIds]
      );
    }
    if (offIds.length) {
      await client.query(
        `UPDATE menu_items SET is_available = false
         WHERE id = ANY($1::int[]) AND is_available IS DISTINCT FROM false`,
        [offIds]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Live menu timing check failed:', err.message);
  } finally {
    client.release();
  }
};