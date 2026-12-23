const pool = require('../config/db');

const VALID_CATEGORIES = ['Meat', 'Grocery', 'Vegetables', 'Dairy', 'Spices', 'Beverages', 'Packaging', 'Other'];
const VALID_UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'pkt', 'box', 'bag'];
const VALID_MEAL_TYPES = ['Breakfast', 'Lunch', 'Snacks', 'Dinner', 'General'];
const VALID_USAGE_TYPES = ['prep', 'waste', 'adjustment'];

function todayIST() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  const d = parts.find((p) => p.type === 'day').value;
  return `${y}-${m}-${d}`;
}

// Compute Monday of the week for a YYYY-MM-DD date string (UTC-safe arithmetic).
function getWeekStart(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return todayIST();
  const day = d.getUTCDay(); // 0=Sun, 1=Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

function isValidDateStr(str) {
  return typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
}

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

// ── Stock Items & Quantity Remaining ─────────────────────────────────────────

exports.getItems = async (req, res) => {
  const { category, search, status } = req.query;
  const conditions = ['is_active = TRUE'];
  const params = [];

  if (category && category !== 'all' && VALID_CATEGORIES.includes(category)) {
    params.push(category);
    conditions.push(`category = $${params.length}`);
  }
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    conditions.push(`name ILIKE $${params.length}`);
  }
  if (status === 'low') {
    conditions.push('current_qty > 0 AND current_qty <= min_stock_level');
  } else if (status === 'out') {
    conditions.push('current_qty <= 0');
  } else if (status === 'ok') {
    conditions.push('current_qty > min_stock_level');
  }

  try {
    const result = await pool.query(
      `SELECT id, name, category, unit, current_qty, min_stock_level, avg_unit_cost,
              is_active, created_at, updated_at
       FROM inventory_items
       WHERE ${conditions.join(' AND ')}
       ORDER BY
         CASE
           WHEN current_qty <= 0 THEN 0
           WHEN current_qty <= min_stock_level THEN 1
           ELSE 2
         END,
         category ASC,
         name ASC`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error('inventory getItems error:', err.message);
    res.status(500).json({ message: 'Could not load inventory items' });
  }
};

exports.createItem = async (req, res) => {
  const name = String(req.body.name || '').trim();
  const category = String(req.body.category || '').trim();
  const unit = String(req.body.unit || '').trim();
  const minStock = toNum(req.body.min_stock_level ?? 0);
  const openingQty = toNum(req.body.opening_qty ?? 0);
  const unitCost = toNum(req.body.avg_unit_cost ?? 0);

  if (!name || name.length > 120) {
    return res.status(400).json({ message: 'Please enter a valid item name' });
  }
  if (!VALID_CATEGORIES.includes(category)) {
    return res.status(400).json({ message: 'Please select a valid category' });
  }
  if (!VALID_UNITS.includes(unit)) {
    return res.status(400).json({ message: 'Please select a valid unit' });
  }
  if (Number.isNaN(minStock) || minStock < 0) {
    return res.status(400).json({ message: 'Minimum stock level must be 0 or greater' });
  }
  if (Number.isNaN(openingQty) || openingQty < 0) {
    return res.status(400).json({ message: 'Opening quantity must be 0 or greater' });
  }
  if (Number.isNaN(unitCost) || unitCost < 0) {
    return res.status(400).json({ message: 'Unit cost must be 0 or greater' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO inventory_items (name, category, unit, current_qty, min_stock_level, avg_unit_cost)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [name, category, unit, openingQty, minStock, unitCost]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: `Item "${name}" (${unit}) already exists` });
    }
    console.error('inventory createItem error:', err.message);
    res.status(500).json({ message: 'Could not create inventory item' });
  }
};

exports.updateItem = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'Invalid item ID' });
  }
  const name = String(req.body.name || '').trim();
  const category = String(req.body.category || '').trim();
  const unit = String(req.body.unit || '').trim();
  const minStock = toNum(req.body.min_stock_level ?? 0);

  if (!name || name.length > 120) {
    return res.status(400).json({ message: 'Please enter a valid item name' });
  }
  if (!VALID_CATEGORIES.includes(category)) {
    return res.status(400).json({ message: 'Please select a valid category' });
  }
  if (!VALID_UNITS.includes(unit)) {
    return res.status(400).json({ message: 'Please select a valid unit' });
  }
  if (Number.isNaN(minStock) || minStock < 0) {
    return res.status(400).json({ message: 'Minimum stock level must be 0 or greater' });
  }

  try {
    const result = await pool.query(
      `UPDATE inventory_items
       SET name = $1, category = $2, unit = $3, min_stock_level = $4, updated_at = NOW()
       WHERE id = $5 AND is_active = TRUE
       RETURNING *`,
      [name, category, unit, minStock, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: `Another item named "${name}" (${unit}) already exists` });
    }
    console.error('inventory updateItem error:', err.message);
    res.status(500).json({ message: 'Could not update inventory item' });
  }
};

exports.deleteItem = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'Invalid item ID' });
  }
  try {
    const result = await pool.query(
      `UPDATE inventory_items SET is_active = FALSE, updated_at = NOW() WHERE id = $1 RETURNING id`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Inventory item not found' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('inventory deleteItem error:', err.message);
    res.status(500).json({ message: 'Could not delete inventory item' });
  }
};

// ── Weekly Purchases & Expenses ──────────────────────────────────────────────

exports.getPurchases = async (req, res) => {
  const { category, from, to, week_start } = req.query;
  const conditions = [];
  const params = [];

  if (category && category !== 'all' && VALID_CATEGORIES.includes(category)) {
    params.push(category);
    conditions.push(`p.category = $${params.length}`);
  }
  if (isValidDateStr(from)) {
    params.push(from);
    conditions.push(`p.purchase_date >= $${params.length}`);
  }
  if (isValidDateStr(to)) {
    params.push(to);
    conditions.push(`p.purchase_date <= $${params.length}`);
  }
  if (isValidDateStr(week_start)) {
    params.push(week_start);
    conditions.push(`p.week_start = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT p.*,
              TO_CHAR(p.purchase_date, 'YYYY-MM-DD') AS purchase_date,
              TO_CHAR(p.week_start, 'YYYY-MM-DD') AS week_start,
              i.name AS item_name, i.unit AS item_unit, i.current_qty,
              u.name AS created_by_name
       FROM inventory_purchases p
       JOIN inventory_items i ON i.id = p.item_id
       LEFT JOIN users u ON u.id = p.created_by
       ${where}
       ORDER BY p.purchase_date DESC, p.id DESC
       LIMIT 300`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error('inventory getPurchases error:', err.message);
    res.status(500).json({ message: 'Could not load purchases' });
  }
};

exports.createPurchase = async (req, res) => {
  const itemId = Number(req.body.item_id);
  const purchaseDate = isValidDateStr(req.body.purchase_date) ? req.body.purchase_date : todayIST();
  const weekStart = getWeekStart(purchaseDate);
  const qty = toNum(req.body.quantity);
  const rawUnitCost = req.body.unit_cost !== undefined && req.body.unit_cost !== '' ? toNum(req.body.unit_cost) : NaN;
  const rawTotal = req.body.total_expense !== undefined && req.body.total_expense !== '' ? toNum(req.body.total_expense) : NaN;
  const supplier = req.body.supplier ? String(req.body.supplier).trim().slice(0, 120) : null;
  const billRef = req.body.bill_ref ? String(req.body.bill_ref).trim().slice(0, 80) : null;
  const notes = req.body.notes ? String(req.body.notes).trim().slice(0, 500) : null;

  if (!Number.isInteger(itemId) || itemId <= 0) {
    return res.status(400).json({ message: 'Please select a valid stock item' });
  }
  if (Number.isNaN(qty) || qty <= 0) {
    return res.status(400).json({ message: 'Purchase quantity must be greater than 0' });
  }

  let totalExpense;
  let unitCost;
  if (!Number.isNaN(rawTotal) && rawTotal >= 0) {
    totalExpense = Number(rawTotal.toFixed(2));
    unitCost = !Number.isNaN(rawUnitCost) && rawUnitCost >= 0
      ? Number(rawUnitCost.toFixed(2))
      : Number((totalExpense / qty).toFixed(2));
  } else if (!Number.isNaN(rawUnitCost) && rawUnitCost >= 0) {
    unitCost = Number(rawUnitCost.toFixed(2));
    totalExpense = Number((qty * unitCost).toFixed(2));
  } else {
    return res.status(400).json({ message: 'Please enter unit cost or total expense' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const itemRes = await client.query(
      `SELECT id, category, current_qty, avg_unit_cost FROM inventory_items WHERE id = $1 AND is_active = TRUE FOR UPDATE`,
      [itemId]
    );
    if (itemRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Selected stock item not found' });
    }
    const item = itemRes.rows[0];
    const prevQty = Number(item.current_qty || 0);
    const prevCost = Number(item.avg_unit_cost || 0);
    const newQty = Number((prevQty + qty).toFixed(3));
    const weightedAvgCost = newQty > 0
      ? Number((((prevQty * prevCost) + totalExpense) / newQty).toFixed(2))
      : unitCost;

    const pRes = await client.query(
      `INSERT INTO inventory_purchases
         (item_id, purchase_date, week_start, category, quantity, unit_cost, total_expense, supplier, bill_ref, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [itemId, purchaseDate, weekStart, item.category, qty, unitCost, totalExpense, supplier, billRef, notes, req.user.id]
    );

    const updatedItemRes = await client.query(
      `UPDATE inventory_items
       SET current_qty = $1, avg_unit_cost = $2, updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [newQty, weightedAvgCost, itemId]
    );

    await client.query('COMMIT');
    res.status(201).json({ purchase: pRes.rows[0], item: updatedItemRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('inventory createPurchase error:', err.message);
    res.status(500).json({ message: 'Could not record purchase' });
  } finally {
    client.release();
  }
};

exports.deletePurchase = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'Invalid purchase ID' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const pRes = await client.query(`SELECT * FROM inventory_purchases WHERE id = $1 FOR UPDATE`, [id]);
    if (pRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Purchase entry not found' });
    }
    const p = pRes.rows[0];
    const itemRes = await client.query(`SELECT current_qty FROM inventory_items WHERE id = $1 FOR UPDATE`, [p.item_id]);
    const currentQty = Number(itemRes.rows[0]?.current_qty || 0);
    const nextQty = Number((currentQty - Number(p.quantity)).toFixed(3));
    if (nextQty < 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'Cannot delete purchase: stock has already been consumed below this quantity' });
    }
    await client.query(`DELETE FROM inventory_purchases WHERE id = $1`, [id]);
    await client.query(`UPDATE inventory_items SET current_qty = $1, updated_at = NOW() WHERE id = $2`, [nextQty, p.item_id]);
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('inventory deletePurchase error:', err.message);
    res.status(500).json({ message: 'Could not delete purchase' });
  } finally {
    client.release();
  }
};

// ── Food Preparing / Kitchen Usage ───────────────────────────────────────────

exports.getUsage = async (req, res) => {
  const { from, to, meal_type, usage_type } = req.query;
  const conditions = [];
  const params = [];

  if (isValidDateStr(from)) {
    params.push(from);
    conditions.push(`u.usage_date >= $${params.length}`);
  }
  if (isValidDateStr(to)) {
    params.push(to);
    conditions.push(`u.usage_date <= $${params.length}`);
  }
  if (meal_type && meal_type !== 'all' && VALID_MEAL_TYPES.includes(meal_type)) {
    params.push(meal_type);
    conditions.push(`u.meal_type = $${params.length}`);
  }
  if (usage_type && usage_type !== 'all' && VALID_USAGE_TYPES.includes(usage_type)) {
    params.push(usage_type);
    conditions.push(`u.usage_type = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT u.*,
              TO_CHAR(u.usage_date, 'YYYY-MM-DD') AS usage_date,
              i.name AS item_name, i.category AS item_category, i.unit AS item_unit,
              i.current_qty, usr.name AS created_by_name
       FROM inventory_usage u
       JOIN inventory_items i ON i.id = u.item_id
       LEFT JOIN users usr ON usr.id = u.created_by
       ${where}
       ORDER BY u.usage_date DESC, u.id DESC
       LIMIT 300`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error('inventory getUsage error:', err.message);
    res.status(500).json({ message: 'Could not load food prep usage logs' });
  }
};

exports.createUsage = async (req, res) => {
  const itemId = Number(req.body.item_id);
  const usageDate = isValidDateStr(req.body.usage_date) ? req.body.usage_date : todayIST();
  const mealType = VALID_MEAL_TYPES.includes(req.body.meal_type) ? req.body.meal_type : 'Lunch';
  const usageType = VALID_USAGE_TYPES.includes(req.body.usage_type) ? req.body.usage_type : 'prep';
  const dishName = String(req.body.dish_name || '').trim().slice(0, 140);
  const qtyUsed = toNum(req.body.quantity_used);
  const notes = req.body.notes ? String(req.body.notes).trim().slice(0, 500) : null;

  if (!Number.isInteger(itemId) || itemId <= 0) {
    return res.status(400).json({ message: 'Please select a valid stock item' });
  }
  if (!dishName) {
    return res.status(400).json({ message: 'Please enter the dish / food prepared or reason' });
  }
  if (Number.isNaN(qtyUsed) || qtyUsed <= 0) {
    return res.status(400).json({ message: 'Quantity used must be greater than 0' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const itemRes = await client.query(
      `SELECT id, name, unit, current_qty FROM inventory_items WHERE id = $1 AND is_active = TRUE FOR UPDATE`,
      [itemId]
    );
    if (itemRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Selected stock item not found' });
    }
    const item = itemRes.rows[0];
    const currentQty = Number(item.current_qty || 0);
    if (qtyUsed > currentQty) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        message: `Insufficient stock for ${item.name}. Available: ${currentQty} ${item.unit}`,
      });
    }

    const nextQty = Number((currentQty - qtyUsed).toFixed(3));
    const uRes = await client.query(
      `INSERT INTO inventory_usage
         (item_id, usage_date, meal_type, dish_name, quantity_used, usage_type, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [itemId, usageDate, mealType, dishName, qtyUsed, usageType, notes, req.user.id]
    );
    const updatedItemRes = await client.query(
      `UPDATE inventory_items SET current_qty = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [nextQty, itemId]
    );

    await client.query('COMMIT');
    res.status(201).json({ usage: uRes.rows[0], item: updatedItemRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('inventory createUsage error:', err.message);
    res.status(500).json({ message: 'Could not log food preparation usage' });
  } finally {
    client.release();
  }
};

exports.deleteUsage = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'Invalid usage ID' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const uRes = await client.query(`SELECT * FROM inventory_usage WHERE id = $1 FOR UPDATE`, [id]);
    if (uRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Usage entry not found' });
    }
    const u = uRes.rows[0];
    await client.query(`DELETE FROM inventory_usage WHERE id = $1`, [id]);
    await client.query(
      `UPDATE inventory_items SET current_qty = current_qty + $1, updated_at = NOW() WHERE id = $2`,
      [Number(u.quantity_used), u.item_id]
    );
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('inventory deleteUsage error:', err.message);
    res.status(500).json({ message: 'Could not delete usage entry' });
  } finally {
    client.release();
  }
};

// ── Summary & Expense Analytics (Meat / Grocery / Weekly) ────────────────────

exports.getSummary = async (req, res) => {
  const today = todayIST();
  const currentWeekStart = getWeekStart(today);
  const { from, to } = req.query;
  const startDate = isValidDateStr(from) ? from : currentWeekStart;
  const endDate = isValidDateStr(to) ? to : today;

  try {
    const [stockStats, categoryExpenses, weeklyExpenses, usageStats] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total_items,
          COUNT(*) FILTER (WHERE current_qty <= 0)::int AS out_of_stock_count,
          COUNT(*) FILTER (WHERE current_qty > 0 AND current_qty <= min_stock_level)::int AS low_stock_count,
          COALESCE(SUM(current_qty * avg_unit_cost), 0)::numeric(14,2) AS stock_value
        FROM inventory_items
        WHERE is_active = TRUE
      `),
      pool.query(`
        SELECT
          category,
          COALESCE(SUM(total_expense), 0)::numeric(14,2) AS total_expense,
          COUNT(*)::int AS purchase_count
        FROM inventory_purchases
        WHERE purchase_date >= $1 AND purchase_date <= $2
        GROUP BY category
        ORDER BY total_expense DESC
      `, [startDate, endDate]),
      pool.query(`
        SELECT
          TO_CHAR(week_start, 'YYYY-MM-DD') AS week_start,
          COALESCE(SUM(total_expense), 0)::numeric(14,2) AS total_expense,
          COALESCE(SUM(total_expense) FILTER (WHERE category = 'Meat'), 0)::numeric(14,2) AS meat_expense,
          COALESCE(SUM(total_expense) FILTER (WHERE category = 'Grocery'), 0)::numeric(14,2) AS grocery_expense,
          COALESCE(SUM(total_expense) FILTER (WHERE category NOT IN ('Meat', 'Grocery')), 0)::numeric(14,2) AS other_expense,
          COUNT(*)::int AS entries
        FROM inventory_purchases
        GROUP BY week_start
        ORDER BY week_start DESC
        LIMIT 12
      `),
      pool.query(`
        SELECT COUNT(*)::int AS usage_entries
        FROM inventory_usage
        WHERE usage_date >= $1 AND usage_date <= $2
      `, [startDate, endDate]),
    ]);

    const catMap = {};
    let totalRangeExpense = 0;
    for (const row of categoryExpenses.rows) {
      const val = Number(row.total_expense || 0);
      catMap[row.category] = val;
      totalRangeExpense += val;
    }

    res.json({
      range: { from: startDate, to: endDate, current_week_start: currentWeekStart },
      stock: stockStats.rows[0],
      expenses: {
        total: Number(totalRangeExpense.toFixed(2)),
        meat: Number((catMap.Meat || 0).toFixed(2)),
        grocery: Number((catMap.Grocery || 0).toFixed(2)),
        vegetables: Number((catMap.Vegetables || 0).toFixed(2)),
        dairy: Number((catMap.Dairy || 0).toFixed(2)),
        other: Number(
          (
            totalRangeExpense -
            (catMap.Meat || 0) -
            (catMap.Grocery || 0) -
            (catMap.Vegetables || 0) -
            (catMap.Dairy || 0)
          ).toFixed(2)
        ),
        by_category: categoryExpenses.rows,
      },
      weekly: weeklyExpenses.rows,
      usage_entries: usageStats.rows[0]?.usage_entries || 0,
    });
  } catch (err) {
    console.error('inventory getSummary error:', err.message);
    res.status(500).json({ message: 'Could not load inventory summary' });
  }
};
