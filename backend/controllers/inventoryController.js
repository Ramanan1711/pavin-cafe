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

// ── Multi-Item Bulk Purchase Entry ───────────────────────────────────────────

exports.createBulkPurchase = async (req, res) => {
  const purchaseDate = isValidDateStr(req.body.purchase_date) ? req.body.purchase_date : todayIST();
  const weekStart = getWeekStart(purchaseDate);
  const supplier = req.body.supplier ? String(req.body.supplier).trim().slice(0, 120) : null;
  const billRef = req.body.bill_ref ? String(req.body.bill_ref).trim().slice(0, 80) : null;
  const notes = req.body.notes ? String(req.body.notes).trim().slice(0, 500) : null;
  const rows = Array.isArray(req.body.items) ? req.body.items : [];

  if (rows.length === 0) {
    return res.status(400).json({ message: 'Please add at least one item to the bulk purchase' });
  }
  if (rows.length > 100) {
    return res.status(400).json({ message: 'Maximum 100 items allowed per bulk purchase' });
  }

  const normalized = [];
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i] || {};
    const itemId = Number(r.item_id);
    const qty = toNum(r.quantity);
    const rawUnit = r.unit_cost !== undefined && r.unit_cost !== '' ? toNum(r.unit_cost) : NaN;
    const rawTotal = r.total_expense !== undefined && r.total_expense !== '' ? toNum(r.total_expense) : NaN;

    if (!Number.isInteger(itemId) || itemId <= 0) {
      return res.status(400).json({ message: `Row ${i + 1}: please select a valid stock item` });
    }
    if (Number.isNaN(qty) || qty <= 0) {
      return res.status(400).json({ message: `Row ${i + 1}: quantity must be greater than 0` });
    }
    let totalExpense;
    let unitCost;
    if (!Number.isNaN(rawTotal) && rawTotal >= 0) {
      totalExpense = Number(rawTotal.toFixed(2));
      unitCost = !Number.isNaN(rawUnit) && rawUnit >= 0
        ? Number(rawUnit.toFixed(2))
        : Number((totalExpense / qty).toFixed(2));
    } else if (!Number.isNaN(rawUnit) && rawUnit >= 0) {
      unitCost = Number(rawUnit.toFixed(2));
      totalExpense = Number((qty * unitCost).toFixed(2));
    } else {
      return res.status(400).json({ message: `Row ${i + 1}: enter cost per unit or total expense` });
    }
    normalized.push({ itemId, qty, unitCost, totalExpense });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = [];
    let grandTotal = 0;

    for (const entry of normalized) {
      const itemRes = await client.query(
        `SELECT id, name, category, current_qty, avg_unit_cost
         FROM inventory_items
         WHERE id = $1 AND is_active = TRUE
         FOR UPDATE`,
        [entry.itemId]
      );
      if (itemRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: `Stock item ID ${entry.itemId} not found` });
      }
      const item = itemRes.rows[0];
      const prevQty = Number(item.current_qty || 0);
      const prevCost = Number(item.avg_unit_cost || 0);
      const newQty = Number((prevQty + entry.qty).toFixed(3));
      const weightedAvg = newQty > 0
        ? Number((((prevQty * prevCost) + entry.totalExpense) / newQty).toFixed(2))
        : entry.unitCost;

      const pRes = await client.query(
        `INSERT INTO inventory_purchases
           (item_id, purchase_date, week_start, category, quantity, unit_cost, total_expense, supplier, bill_ref, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *, TO_CHAR(purchase_date, 'YYYY-MM-DD') AS purchase_date, TO_CHAR(week_start, 'YYYY-MM-DD') AS week_start`,
        [entry.itemId, purchaseDate, weekStart, item.category, entry.qty, entry.unitCost, entry.totalExpense, supplier, billRef, notes, req.user.id]
      );
      await client.query(
        `UPDATE inventory_items SET current_qty = $1, avg_unit_cost = $2, updated_at = NOW() WHERE id = $3`,
        [newQty, weightedAvg, entry.itemId]
      );
      inserted.push(pRes.rows[0]);
      grandTotal += entry.totalExpense;
    }

    await client.query('COMMIT');
    res.status(201).json({
      count: inserted.length,
      total_expense: Number(grandTotal.toFixed(2)),
      purchases: inserted,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('inventory createBulkPurchase error:', err.message);
    res.status(500).json({ message: 'Could not save bulk purchase' });
  } finally {
    client.release();
  }
};

// ── Daily Recipe Templates ───────────────────────────────────────────────────

exports.getRecipes = async (_req, res) => {
  try {
    const recipesRes = await pool.query(`
      SELECT id, name, meal_type, default_servings, notes, created_at, updated_at
      FROM inventory_recipes
      WHERE is_active = TRUE
      ORDER BY name ASC
    `);
    const itemsRes = await pool.query(`
      SELECT ri.id, ri.recipe_id, ri.item_id, ri.quantity,
             i.name AS item_name, i.category AS item_category, i.unit AS item_unit, i.current_qty
      FROM inventory_recipe_items ri
      JOIN inventory_items i ON i.id = ri.item_id
      WHERE i.is_active = TRUE
      ORDER BY i.name ASC
    `);
    const byRecipe = {};
    for (const row of itemsRes.rows) {
      if (!byRecipe[row.recipe_id]) byRecipe[row.recipe_id] = [];
      byRecipe[row.recipe_id].push(row);
    }
    res.json(recipesRes.rows.map((r) => ({ ...r, items: byRecipe[r.id] || [] })));
  } catch (err) {
    console.error('inventory getRecipes error:', err.message);
    res.status(500).json({ message: 'Could not load recipe templates' });
  }
};

function sanitizeRecipeItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: 'Please add at least one ingredient' };
  }
  const seen = new Set();
  const list = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const itemId = Number(rawItems[i]?.item_id);
    const qty = toNum(rawItems[i]?.quantity);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return { error: `Ingredient ${i + 1}: select a valid stock item` };
    }
    if (seen.has(itemId)) {
      return { error: `Duplicate ingredient in row ${i + 1}` };
    }
    if (Number.isNaN(qty) || qty <= 0) {
      return { error: `Ingredient ${i + 1}: quantity must be greater than 0` };
    }
    seen.add(itemId);
    list.push({ itemId, qty: Number(qty.toFixed(3)) });
  }
  return { list };
}

exports.createRecipe = async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 140);
  const mealType = VALID_MEAL_TYPES.includes(req.body.meal_type) ? req.body.meal_type : 'Lunch';
  const defaultServings = Math.max(1, parseInt(req.body.default_servings, 10) || 100);
  const notes = req.body.notes ? String(req.body.notes).trim().slice(0, 500) : null;
  if (!name) return res.status(400).json({ message: 'Please enter a recipe template name' });

  const { list, error } = sanitizeRecipeItems(req.body.items);
  if (error) return res.status(400).json({ message: error });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const rRes = await client.query(
      `INSERT INTO inventory_recipes (name, meal_type, default_servings, notes, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [name, mealType, defaultServings, notes, req.user.id]
    );
    const recipe = rRes.rows[0];
    for (const ing of list) {
      await client.query(
        `INSERT INTO inventory_recipe_items (recipe_id, item_id, quantity) VALUES ($1, $2, $3)`,
        [recipe.id, ing.itemId, ing.qty]
      );
    }
    await client.query('COMMIT');
    res.status(201).json(recipe);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      return res.status(409).json({ message: `Recipe "${name}" already exists` });
    }
    console.error('inventory createRecipe error:', err.message);
    res.status(500).json({ message: 'Could not create recipe template' });
  } finally {
    client.release();
  }
};

exports.updateRecipe = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid recipe ID' });

  const name = String(req.body.name || '').trim().slice(0, 140);
  const mealType = VALID_MEAL_TYPES.includes(req.body.meal_type) ? req.body.meal_type : 'Lunch';
  const defaultServings = Math.max(1, parseInt(req.body.default_servings, 10) || 100);
  const notes = req.body.notes ? String(req.body.notes).trim().slice(0, 500) : null;
  if (!name) return res.status(400).json({ message: 'Please enter a recipe template name' });

  const { list, error } = sanitizeRecipeItems(req.body.items);
  if (error) return res.status(400).json({ message: error });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const rRes = await client.query(
      `UPDATE inventory_recipes
       SET name = $1, meal_type = $2, default_servings = $3, notes = $4, updated_at = NOW()
       WHERE id = $5 AND is_active = TRUE
       RETURNING *`,
      [name, mealType, defaultServings, notes, id]
    );
    if (rRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Recipe template not found' });
    }
    await client.query(`DELETE FROM inventory_recipe_items WHERE recipe_id = $1`, [id]);
    for (const ing of list) {
      await client.query(
        `INSERT INTO inventory_recipe_items (recipe_id, item_id, quantity) VALUES ($1, $2, $3)`,
        [id, ing.itemId, ing.qty]
      );
    }
    await client.query('COMMIT');
    res.json(rRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      return res.status(409).json({ message: `Another recipe named "${name}" already exists` });
    }
    console.error('inventory updateRecipe error:', err.message);
    res.status(500).json({ message: 'Could not update recipe template' });
  } finally {
    client.release();
  }
};

exports.deleteRecipe = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid recipe ID' });
  try {
    const result = await pool.query(
      `UPDATE inventory_recipes SET is_active = FALSE, updated_at = NOW() WHERE id = $1 RETURNING id`,
      [id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Recipe template not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('inventory deleteRecipe error:', err.message);
    res.status(500).json({ message: 'Could not delete recipe template' });
  }
};

exports.applyRecipe = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid recipe ID' });

  const usageDate = isValidDateStr(req.body.usage_date) ? req.body.usage_date : todayIST();
  const multiplier = toNum(req.body.multiplier ?? 1);
  if (Number.isNaN(multiplier) || multiplier <= 0 || multiplier > 100) {
    return res.status(400).json({ message: 'Multiplier must be between 0.01 and 100' });
  }
  const extraNotes = req.body.notes ? String(req.body.notes).trim().slice(0, 400) : '';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const rRes = await client.query(
      `SELECT * FROM inventory_recipes WHERE id = $1 AND is_active = TRUE`,
      [id]
    );
    if (rRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Recipe template not found' });
    }
    const recipe = rRes.rows[0];
    const mealType = VALID_MEAL_TYPES.includes(req.body.meal_type) ? req.body.meal_type : recipe.meal_type;

    const ingRes = await client.query(
      `SELECT ri.item_id, ri.quantity, i.name, i.unit, i.current_qty
       FROM inventory_recipe_items ri
       JOIN inventory_items i ON i.id = ri.item_id
       WHERE ri.recipe_id = $1 AND i.is_active = TRUE
       FOR UPDATE OF i`,
      [id]
    );
    if (ingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'This recipe has no active ingredients to deduct' });
    }

    // Check sufficiency across all ingredients before deducting any.
    for (const ing of ingRes.rows) {
      const needed = Number((Number(ing.quantity) * multiplier).toFixed(3));
      const avail = Number(ing.current_qty || 0);
      if (needed > avail) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          message: `Insufficient stock for ${ing.name}: need ${needed} ${ing.unit}, available ${avail} ${ing.unit}`,
        });
      }
    }

    const label = multiplier === 1 ? recipe.name : `${recipe.name} (${multiplier}×)`;
    const noteText = extraNotes ? `Recipe: ${label} — ${extraNotes}` : `Recipe: ${label}`;
    let count = 0;

    for (const ing of ingRes.rows) {
      const used = Number((Number(ing.quantity) * multiplier).toFixed(3));
      await client.query(
        `INSERT INTO inventory_usage
           (item_id, usage_date, meal_type, dish_name, quantity_used, usage_type, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, 'prep', $6, $7)`,
        [ing.item_id, usageDate, mealType, label, used, noteText, req.user.id]
      );
      await client.query(
        `UPDATE inventory_items SET current_qty = current_qty - $1, updated_at = NOW() WHERE id = $2`,
        [used, ing.item_id]
      );
      count += 1;
    }

    await client.query('COMMIT');
    res.status(201).json({ ok: true, recipe_name: recipe.name, deducted_count: count, multiplier });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('inventory applyRecipe error:', err.message);
    res.status(500).json({ message: 'Could not apply recipe template' });
  } finally {
    client.release();
  }
};

// ── Menu Item -> Inventory Item Links & Auto-Deduction ───────────────────────

exports.getMenuLinks = async (_req, res) => {
  try {
    const menuRes = await pool.query(`
      SELECT id, name, category, price, is_available
      FROM menu_items
      ORDER BY category ASC, name ASC
    `);
    const linkRes = await pool.query(`
      SELECT ml.id, ml.menu_item_id, ml.item_id, ml.qty_per_unit,
             i.name AS item_name, i.category AS item_category, i.unit AS item_unit, i.current_qty
      FROM menu_item_ingredients ml
      JOIN inventory_items i ON i.id = ml.item_id
      WHERE i.is_active = TRUE
      ORDER BY i.name ASC
    `);
    const byMenu = {};
    for (const row of linkRes.rows) {
      if (!byMenu[row.menu_item_id]) byMenu[row.menu_item_id] = [];
      byMenu[row.menu_item_id].push(row);
    }
    res.json(menuRes.rows.map((m) => ({ ...m, ingredients: byMenu[m.id] || [] })));
  } catch (err) {
    console.error('inventory getMenuLinks error:', err.message);
    res.status(500).json({ message: 'Could not load menu item links' });
  }
};

exports.saveMenuLinks = async (req, res) => {
  const menuItemId = Number(req.params.menuItemId);
  if (!Number.isInteger(menuItemId) || menuItemId <= 0) {
    return res.status(400).json({ message: 'Invalid menu item ID' });
  }
  const raw = Array.isArray(req.body.ingredients) ? req.body.ingredients : [];
  const seen = new Set();
  const list = [];
  for (let i = 0; i < raw.length; i += 1) {
    const itemId = Number(raw[i]?.item_id);
    const qty = toNum(raw[i]?.qty_per_unit);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return res.status(400).json({ message: `Row ${i + 1}: select a valid stock item` });
    }
    if (seen.has(itemId)) {
      return res.status(400).json({ message: `Duplicate stock item in row ${i + 1}` });
    }
    if (Number.isNaN(qty) || qty <= 0) {
      return res.status(400).json({ message: `Row ${i + 1}: quantity per unit must be > 0` });
    }
    seen.add(itemId);
    list.push({ itemId, qty: Number(qty.toFixed(3)) });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const mRes = await client.query(`SELECT id FROM menu_items WHERE id = $1`, [menuItemId]);
    if (mRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Menu item not found' });
    }
    await client.query(`DELETE FROM menu_item_ingredients WHERE menu_item_id = $1`, [menuItemId]);
    for (const ing of list) {
      await client.query(
        `INSERT INTO menu_item_ingredients (menu_item_id, item_id, qty_per_unit) VALUES ($1, $2, $3)`,
        [menuItemId, ing.itemId, ing.qty]
      );
    }
    await client.query('COMMIT');
    res.json({ ok: true, count: list.length });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('inventory saveMenuLinks error:', err.message);
    res.status(500).json({ message: 'Could not save menu item links' });
  } finally {
    client.release();
  }
};

// Safely auto-deducts linked inventory ingredients when an order is completed/delivered.
// Never throws — logs failures and clamps at 0 so customer handover is never blocked.
exports.deductInventoryForOrder = async (orderId, userId = null) => {
  const oid = Number(orderId);
  if (!Number.isInteger(oid) || oid <= 0) return;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Idempotency guard: only deduct each order once.
    const guardRes = await client.query(
      `INSERT INTO inventory_auto_deductions (order_id) VALUES ($1) ON CONFLICT (order_id) DO NOTHING RETURNING id`,
      [oid]
    );
    if (guardRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return;
    }

    const orderRes = await client.query(`SELECT bill_number FROM orders WHERE id = $1`, [oid]);
    const billNo = orderRes.rows[0]?.bill_number || `Order #${oid}`;

    const neededRes = await client.query(
      `SELECT ml.item_id,
              SUM(oi.quantity * ml.qty_per_unit)::numeric(12,3) AS total_used,
              STRING_AGG(DISTINCT mi.name, ', ') AS dishes,
              MAX(mi.category) AS category
       FROM order_items oi
       JOIN menu_item_ingredients ml ON ml.menu_item_id = oi.menu_item_id
       JOIN menu_items mi ON mi.id = oi.menu_item_id
       JOIN inventory_items ii ON ii.id = ml.item_id AND ii.is_active = TRUE
       WHERE oi.order_id = $1
       GROUP BY ml.item_id`,
      [oid]
    );

    if (neededRes.rows.length === 0) {
      await client.query('COMMIT');
      return;
    }

    const today = todayIST();
    for (const row of neededRes.rows) {
      const used = Number(row.total_used || 0);
      if (used <= 0) continue;
      const mealType = VALID_MEAL_TYPES.includes(row.category) ? row.category : 'General';
      await client.query(
        `UPDATE inventory_items
         SET current_qty = GREATEST(0, current_qty - $1), updated_at = NOW()
         WHERE id = $2`,
        [used, row.item_id]
      );
      await client.query(
        `INSERT INTO inventory_usage
           (item_id, usage_date, meal_type, dish_name, quantity_used, usage_type, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, 'prep', $6, $7)`,
        [row.item_id, today, mealType, `Auto: ${row.dishes}`, used, `Auto-deducted for ${billNo}`, userId]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('deductInventoryForOrder error:', err.message);
  } finally {
    client.release();
  }
};

// ── Profit & Loss, Dish-Level Costing & Waste Cost Insights ─────────────────

exports.getInsights = async (req, res) => {
  const today = todayIST();
  const defaultFrom = getWeekStart(today);
  const startDate = isValidDateStr(req.query.from) ? req.query.from : defaultFrom;
  const endDate = isValidDateStr(req.query.to) ? req.query.to : today;

  try {
    const [
      ordersRevRes,
      adminRevRes,
      mealPlanRevRes,
      purchaseExpRes,
      wasteSummaryRes,
      wasteByItemRes,
      wasteByDayRes,
      dishCostRes,
      weeklyOrdersRes,
      weeklyAdminRes,
      weeklyMealRes,
      weeklyExpRes,
    ] = await Promise.all([
      // 1a. Regular & pre-order revenue (paid, non-cancelled)
      pool.query(
        `SELECT COALESCE(SUM(total_amount), 0)::numeric(14,2) AS revenue,
                COUNT(*)::int AS count
         FROM orders
         WHERE payment_status IN ('paid', 'paid_counter')
           AND status <> 'cancelled'
           AND (created_at AT TIME ZONE 'Asia/Kolkata')::date >= $1::date
           AND (created_at AT TIME ZONE 'Asia/Kolkata')::date <= $2::date`,
        [startDate, endDate]
      ),
      // 1b. Admin bulk order revenue (non-cancelled)
      pool.query(
        `SELECT COALESCE(SUM(total_amount), 0)::numeric(14,2) AS revenue,
                COUNT(*)::int AS count
         FROM admin_orders
         WHERE status <> 'cancelled'
           AND order_date >= $1::date
           AND order_date <= $2::date`,
        [startDate, endDate]
      ),
      // 1c. Meal Plan earned revenue (collected meals in range)
      pool.query(
        `SELECT COALESCE(SUM(mp.customer_price_per_day), 0)::numeric(14,2) AS customer_revenue,
                COALESCE(SUM(mp.employee_subsidy_per_day), 0)::numeric(14,2) AS subsidy_revenue,
                COALESCE(SUM(mp.customer_price_per_day + mp.employee_subsidy_per_day), 0)::numeric(14,2) AS total_revenue,
                COUNT(*)::int AS count
         FROM meal_plan_days d
         JOIN meal_plans mp ON mp.id = d.meal_plan_id
         WHERE d.status = 'collected'
           AND d.date >= $1::date
           AND d.date <= $2::date`,
        [startDate, endDate]
      ),
      // 2. Inventory purchase expenses in range
      pool.query(
        `SELECT COALESCE(SUM(total_expense), 0)::numeric(14,2) AS total_expense,
                COALESCE(SUM(total_expense) FILTER (WHERE category = 'Meat'), 0)::numeric(14,2) AS meat_expense,
                COALESCE(SUM(total_expense) FILTER (WHERE category = 'Grocery'), 0)::numeric(14,2) AS grocery_expense
         FROM inventory_purchases
         WHERE purchase_date >= $1::date
           AND purchase_date <= $2::date`,
        [startDate, endDate]
      ),
      // 3a. Total waste cost lost in range
      pool.query(
        `SELECT COALESCE(SUM(u.quantity_used * i.avg_unit_cost), 0)::numeric(14,2) AS total_loss,
                COUNT(*)::int AS entries
         FROM inventory_usage u
         JOIN inventory_items i ON i.id = u.item_id
         WHERE u.usage_type = 'waste'
           AND u.usage_date >= $1::date
           AND u.usage_date <= $2::date`,
        [startDate, endDate]
      ),
      // 3b. Waste cost by ingredient
      pool.query(
        `SELECT i.id AS item_id,
                i.name AS item_name,
                i.category,
                i.unit,
                COALESCE(SUM(u.quantity_used), 0)::numeric(12,3) AS qty_wasted,
                COALESCE(SUM(u.quantity_used * i.avg_unit_cost), 0)::numeric(14,2) AS cost_lost,
                COUNT(*)::int AS entries
         FROM inventory_usage u
         JOIN inventory_items i ON i.id = u.item_id
         WHERE u.usage_type = 'waste'
           AND u.usage_date >= $1::date
           AND u.usage_date <= $2::date
         GROUP BY i.id, i.name, i.category, i.unit
         ORDER BY cost_lost DESC
         LIMIT 20`,
        [startDate, endDate]
      ),
      // 3c. Waste cost by day
      pool.query(
        `SELECT TO_CHAR(u.usage_date, 'YYYY-MM-DD') AS usage_date,
                COALESCE(SUM(u.quantity_used * i.avg_unit_cost), 0)::numeric(14,2) AS cost_lost,
                COUNT(*)::int AS entries
         FROM inventory_usage u
         JOIN inventory_items i ON i.id = u.item_id
         WHERE u.usage_type = 'waste'
           AND u.usage_date >= $1::date
           AND u.usage_date <= $2::date
         GROUP BY u.usage_date
         ORDER BY u.usage_date DESC
         LIMIT 30`,
        [startDate, endDate]
      ),
      // 4. Dish-level costing from Menu Links
      pool.query(
        `SELECT m.id AS menu_item_id,
                m.name,
                m.category,
                m.price::numeric(12,2) AS selling_price,
                COUNT(ml.id)::int AS ingredient_count,
                COALESCE(SUM(ml.qty_per_unit * i.avg_unit_cost), 0)::numeric(12,2) AS plate_cost
         FROM menu_items m
         JOIN menu_item_ingredients ml ON ml.menu_item_id = m.id
         JOIN inventory_items i ON i.id = ml.item_id AND i.is_active = TRUE
         GROUP BY m.id, m.name, m.category, m.price
         ORDER BY m.category ASC, m.name ASC`
      ),
      // 5. Weekly trend (last 12 weeks)
      pool.query(
        `SELECT TO_CHAR(DATE_TRUNC('week', (created_at AT TIME ZONE 'Asia/Kolkata')::date)::date, 'YYYY-MM-DD') AS week_start,
                COALESCE(SUM(total_amount), 0)::numeric(14,2) AS revenue
         FROM orders
         WHERE payment_status IN ('paid', 'paid_counter')
           AND status <> 'cancelled'
           AND (created_at AT TIME ZONE 'Asia/Kolkata')::date >= CURRENT_DATE - INTERVAL '84 days'
         GROUP BY 1`
      ),
      pool.query(
        `SELECT TO_CHAR(DATE_TRUNC('week', order_date)::date, 'YYYY-MM-DD') AS week_start,
                COALESCE(SUM(total_amount), 0)::numeric(14,2) AS revenue
         FROM admin_orders
         WHERE status <> 'cancelled'
           AND order_date >= CURRENT_DATE - INTERVAL '84 days'
         GROUP BY 1`
      ),
      pool.query(
        `SELECT TO_CHAR(DATE_TRUNC('week', d.date)::date, 'YYYY-MM-DD') AS week_start,
                COALESCE(SUM(mp.customer_price_per_day + mp.employee_subsidy_per_day), 0)::numeric(14,2) AS revenue
         FROM meal_plan_days d
         JOIN meal_plans mp ON mp.id = d.meal_plan_id
         WHERE d.status = 'collected'
           AND d.date >= CURRENT_DATE - INTERVAL '84 days'
         GROUP BY 1`
      ),
      pool.query(
        `SELECT TO_CHAR(week_start, 'YYYY-MM-DD') AS week_start,
                COALESCE(SUM(total_expense), 0)::numeric(14,2) AS expense
         FROM inventory_purchases
         WHERE week_start >= CURRENT_DATE - INTERVAL '84 days'
         GROUP BY 1`
      ),
    ]);

    const ordersRev = Number(ordersRevRes.rows[0]?.revenue || 0);
    const adminRev = Number(adminRevRes.rows[0]?.revenue || 0);
    const mealCustomerRev = Number(mealPlanRevRes.rows[0]?.customer_revenue || 0);
    const mealSubsidyRev = Number(mealPlanRevRes.rows[0]?.subsidy_revenue || 0);
    const mealTotalRev = Number(mealPlanRevRes.rows[0]?.total_revenue || 0);
    const totalRevenue = Number((ordersRev + adminRev + mealTotalRev).toFixed(2));

    const totalExpense = Number(purchaseExpRes.rows[0]?.total_expense || 0);
    const meatExpense = Number(purchaseExpRes.rows[0]?.meat_expense || 0);
    const groceryExpense = Number(purchaseExpRes.rows[0]?.grocery_expense || 0);
    const netProfit = Number((totalRevenue - totalExpense).toFixed(2));
    const foodCostPct = totalRevenue > 0 ? Number(((totalExpense / totalRevenue) * 100).toFixed(1)) : 0;
    const netMarginPct = totalRevenue > 0 ? Number(((netProfit / totalRevenue) * 100).toFixed(1)) : 0;

    const wasteLoss = Number(wasteSummaryRes.rows[0]?.total_loss || 0);
    const wasteEntries = Number(wasteSummaryRes.rows[0]?.entries || 0);
    const wastePctOfExp = totalExpense > 0 ? Number(((wasteLoss / totalExpense) * 100).toFixed(1)) : 0;

    const dishCosting = dishCostRes.rows.map((d) => {
      const selling = Number(d.selling_price || 0);
      const cost = Number(d.plate_cost || 0);
      const profit = Number((selling - cost).toFixed(2));
      const marginPct = selling > 0 ? Number(((profit / selling) * 100).toFixed(1)) : 0;
      const dishFoodCostPct = selling > 0 ? Number(((cost / selling) * 100).toFixed(1)) : 0;
      return {
        ...d,
        selling_price: selling,
        plate_cost: cost,
        profit_per_plate: profit,
        margin_pct: marginPct,
        food_cost_pct: dishFoodCostPct,
      };
    });

    // Merge weekly P&L series
    const weekMap = {};
    const ensureWeek = (ws) => {
      if (!weekMap[ws]) {
        weekMap[ws] = { week_start: ws, orders_rev: 0, admin_rev: 0, meal_rev: 0, expense: 0 };
      }
      return weekMap[ws];
    };
    for (const r of weeklyOrdersRes.rows) ensureWeek(r.week_start).orders_rev = Number(r.revenue || 0);
    for (const r of weeklyAdminRes.rows) ensureWeek(r.week_start).admin_rev = Number(r.revenue || 0);
    for (const r of weeklyMealRes.rows) ensureWeek(r.week_start).meal_rev = Number(r.revenue || 0);
    for (const r of weeklyExpRes.rows) ensureWeek(r.week_start).expense = Number(r.expense || 0);

    const weeklyPnl = Object.values(weekMap)
      .sort((a, b) => (a.week_start < b.week_start ? 1 : -1))
      .slice(0, 12)
      .map((w) => {
        const rev = Number((w.orders_rev + w.admin_rev + w.meal_rev).toFixed(2));
        const profit = Number((rev - w.expense).toFixed(2));
        const fcPct = rev > 0 ? Number(((w.expense / rev) * 100).toFixed(1)) : 0;
        return {
          ...w,
          total_revenue: rev,
          net_profit: profit,
          food_cost_pct: fcPct,
        };
      });

    res.json({
      range: { from: startDate, to: endDate },
      pnl: {
        orders_revenue: ordersRev,
        orders_count: Number(ordersRevRes.rows[0]?.count || 0),
        admin_revenue: adminRev,
        admin_count: Number(adminRevRes.rows[0]?.count || 0),
        meal_customer_revenue: mealCustomerRev,
        meal_subsidy_revenue: mealSubsidyRev,
        meal_revenue: mealTotalRev,
        meal_count: Number(mealPlanRevRes.rows[0]?.count || 0),
        total_revenue: totalRevenue,
        total_expense: totalExpense,
        meat_expense: meatExpense,
        grocery_expense: groceryExpense,
        net_profit: netProfit,
        food_cost_pct: foodCostPct,
        net_margin_pct: netMarginPct,
      },
      waste: {
        total_loss: wasteLoss,
        entries: wasteEntries,
        pct_of_expense: wastePctOfExp,
        by_item: wasteByItemRes.rows,
        by_day: wasteByDayRes.rows,
      },
      dish_costing: dishCosting,
      weekly_pnl: weeklyPnl,
    });
  } catch (err) {
    console.error('inventory getInsights error:', err.message);
    res.status(500).json({ message: 'Could not load profit & expense insights' });
  }
};
