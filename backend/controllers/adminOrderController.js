const crypto = require('crypto');
const pool = require('../config/db');

const todayIST = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

// POST /api/orders/admin-orders — admin only.
exports.createAdminOrder = async (req, res) => {
  const {
    order_category = 'Client',
    client_name,
    member_name,
    member_phone,
    food_type = 'Lunch',
    quantity_count = 1,
    admin_name,
    admin_pis,
    admin_phone,
    order_date,
    end_date,
    order_dates,
    order_time,
    notes,
    items,
  } = req.body;
  const adminId = req.user.id;
  const qtyCount = Math.max(1, Number(quantity_count) || 1);

  // Build list of dates (explicit order_dates array, sequential range, or single date).
  let dates = [];
  if (Array.isArray(order_dates) && order_dates.length > 0) {
    dates = [...new Set(order_dates)].sort();
  } else if (end_date && end_date !== order_date) {
    if (end_date < order_date) {
      return res.status(400).json({ message: 'End Date must be on or after Start Date' });
    }
    const cur = new Date(`${order_date}T00:00:00Z`);
    const last = new Date(`${end_date}T00:00:00Z`);
    while (cur <= last) {
      dates.push(cur.toISOString().slice(0, 10));
      cur.setUTCDate(cur.getUTCDate() + 1);
      if (dates.length > 60) {
        return res.status(400).json({ message: 'Sequential order range cannot exceed 60 days' });
      }
    }
  } else {
    dates.push(order_date);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const itemIds = items.map((i) => i.menu_item_id);
    const menuRes = await client.query(
      'SELECT id, name, price FROM menu_items WHERE id = ANY($1::int[])',
      [itemIds]
    );
    const menuMap = new Map(menuRes.rows.map((m) => [m.id, m]));

    let perSetAmount = 0;
    const resolvedItems = [];
    for (const reqItem of items) {
      const menu = menuMap.get(reqItem.menu_item_id);
      if (!menu) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: `Menu item #${reqItem.menu_item_id} not found` });
      }
      const price = Number(menu.price);
      perSetAmount += price * reqItem.quantity;
      resolvedItems.push({
        menu_item_id: menu.id,
        item_name: menu.name,
        quantity: reqItem.quantity,
        price,
      });
    }

    const totalAmount = perSetAmount;
    const year = new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 4);
    const batchId = dates.length > 1 ? crypto.randomUUID() : null;
    const createdOrders = [];
    let sharedBillNumber = null;

    for (let idx = 0; idx < dates.length; idx++) {
      const targetDate = dates[idx];
      const tempBill = `AO-TMP-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`;
      const orderRes = await client.query(
        `INSERT INTO admin_orders
           (bill_number, batch_id, order_category, client_name, member_name, member_phone, food_type, quantity_count, admin_name, admin_pis, admin_phone, order_date, order_time, notes, total_amount, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::date, $13, $14, $15, $16)
         RETURNING id, bill_number, batch_id, order_category, client_name, member_name, member_phone,
                   food_type, quantity_count, admin_name, admin_pis, admin_phone,
                   order_date::text AS order_date, order_time, notes,
                   total_amount, qr_token, status, collected_at,
                   COALESCE(invoice_generated, FALSE) AS invoice_generated,
                   invoice_approved, invoice_approved_at, invoice_approved_by,
                   COALESCE(discount_type, 'none') AS discount_type,
                   COALESCE(discount_value, 0) AS discount_value,
                   COALESCE(discount_amount, 0) AS discount_amount,
                   created_at`,
        [
          tempBill,
          batchId,
          order_category,
          client_name,
          member_name || null,
          member_phone || null,
          food_type,
          qtyCount,
          admin_name,
          admin_pis,
          admin_phone,
          targetDate,
          order_time,
          notes || null,
          totalAmount.toFixed(2),
          adminId,
        ]
      );
      const order = orderRes.rows[0];
      if (!sharedBillNumber) {
        sharedBillNumber = `AO${year}-${String(order.id).padStart(4, '0')}`;
      }
      await client.query('UPDATE admin_orders SET bill_number = $1 WHERE id = $2', [sharedBillNumber, order.id]);
      order.bill_number = sharedBillNumber;

      const insertedItems = [];
      for (const item of resolvedItems) {
        const itRes = await client.query(
          `INSERT INTO admin_order_items (admin_order_id, menu_item_id, item_name, quantity, price)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`,
          [order.id, item.menu_item_id, item.item_name, item.quantity, item.price.toFixed(2)]
        );
        insertedItems.push(itRes.rows[0]);
      }
      createdOrders.push({ ...order, items: insertedItems });
    }

    await client.query('COMMIT');
    res.status(201).json({
      order: createdOrders[0],
      items: createdOrders[0].items,
      orders: createdOrders,
      count: createdOrders.length,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('createAdminOrder error:', err.message);
    res.status(500).json({ message: 'Could not create admin order' });
  } finally {
    client.release();
  }
};

// GET /api/orders/admin-orders — admin only.
exports.listAdminOrders = async (req, res) => {
  const { status, from, to } = req.query;
  const conditions = [];
  const params = [];

  if (status && ['pending', 'collected', 'cancelled'].includes(status)) {
    params.push(status);
    conditions.push(`o.status = $${params.length}`);
  }
  if (from) {
    params.push(from);
    conditions.push(`o.order_date >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    conditions.push(`o.order_date <= $${params.length}::date`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT o.id, o.bill_number, o.batch_id, o.order_category, o.client_name, o.member_name, o.member_phone,
              o.food_type, o.quantity_count, o.admin_name, o.admin_pis, o.admin_phone,
              o.order_date::text AS order_date, o.order_time, o.notes, o.total_amount,
              o.qr_token, o.status, o.collected_at,
              COALESCE(o.invoice_generated, FALSE) AS invoice_generated,
              COALESCE(o.invoice_approved, FALSE) AS invoice_approved,
              o.invoice_approved_at, o.invoice_approved_by,
              COALESCE(o.discount_type, 'none') AS discount_type,
              COALESCE(o.discount_value, 0) AS discount_value,
              COALESCE(o.discount_amount, 0) AS discount_amount,
              o.created_at,
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', oi.id,
                    'menu_item_id', oi.menu_item_id,
                    'item_name', oi.item_name,
                    'quantity', oi.quantity,
                    'price', oi.price
                  ) ORDER BY oi.id
                ) FILTER (WHERE oi.id IS NOT NULL),
                '[]'
              ) AS items
       FROM admin_orders o
       LEFT JOIN admin_order_items oi ON oi.admin_order_id = o.id
       ${where}
       GROUP BY o.id
       ORDER BY o.order_date DESC, o.created_at DESC`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error('listAdminOrders error:', err.message);
    res.status(500).json({ message: 'Could not load admin orders' });
  }
};

// GET /api/orders/admin-orders/scan/:token — staff (kitchen/admin).
exports.scanAdminOrder = async (req, res) => {
  const { token } = req.params;
  try {
    const orderRes = await pool.query(
      `SELECT id, bill_number, batch_id, order_category, client_name, member_name, member_phone,
              food_type, quantity_count, admin_name, admin_pis, admin_phone,
              order_date::text AS order_date, order_time, notes, total_amount,
              qr_token, status, collected_at,
              COALESCE(invoice_generated, FALSE) AS invoice_generated,
              COALESCE(invoice_approved, FALSE) AS invoice_approved,
              invoice_approved_at, invoice_approved_by,
              COALESCE(discount_type, 'none') AS discount_type,
              COALESCE(discount_value, 0) AS discount_value,
              COALESCE(discount_amount, 0) AS discount_amount,
              created_at
       FROM admin_orders
       WHERE qr_token = $1`,
      [token]
    );
    if (orderRes.rows.length === 0) {
      return res.status(404).json({ message: 'Admin order QR not found' });
    }
    const order = orderRes.rows[0];
    const today = todayIST();
    if (order.order_date !== today) {
      return res.status(409).json({
        message: `This order is scheduled for ${order.order_date}, not today (${today})`,
        order,
      });
    }

    const itemsRes = await pool.query(
      'SELECT * FROM admin_order_items WHERE admin_order_id = $1 ORDER BY id',
      [order.id]
    );
    res.json({
      order,
      items: itemsRes.rows,
      already_collected: order.status === 'collected',
    });
  } catch (err) {
    console.error('scanAdminOrder error:', err.message);
    res.status(500).json({ message: 'Could not scan admin order' });
  }
};

// POST /api/orders/admin-orders/:id/collect — staff (kitchen/admin).
exports.collectAdminOrder = async (req, res) => {
  const { id } = req.params;
  try {
    const existing = await pool.query(
      'SELECT id, order_date::text AS order_date, status FROM admin_orders WHERE id = $1',
      [id]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ message: 'Admin order not found' });
    }
    const row = existing.rows[0];
    const today = todayIST();
    if (row.order_date !== today) {
      return res.status(409).json({
        message: `Cannot collect: order is scheduled for ${row.order_date}, not today (${today})`,
      });
    }
    if (row.status === 'collected') {
      return res.status(409).json({ message: 'Order already collected' });
    }
    if (row.status === 'cancelled') {
      return res.status(409).json({ message: 'Order was cancelled' });
    }

    const updated = await pool.query(
      `UPDATE admin_orders
       SET status = 'collected', collected_at = NOW()
       WHERE id = $1 AND status IN ('pending', 'preparing', 'ready')
       RETURNING id, bill_number, batch_id, order_category, client_name, member_name, member_phone,
                 food_type, quantity_count, admin_name, admin_pis, admin_phone,
                 order_date::text AS order_date, order_time, notes, total_amount,
                 qr_token, status, collected_at,
                 COALESCE(invoice_generated, FALSE) AS invoice_generated,
                 COALESCE(invoice_approved, FALSE) AS invoice_approved,
                 invoice_approved_at, invoice_approved_by,
                 COALESCE(discount_type, 'none') AS discount_type,
                 COALESCE(discount_value, 0) AS discount_value,
                 COALESCE(discount_amount, 0) AS discount_amount,
                 created_at`,
      [id]
    );
    const itemsRes = await pool.query(
      'SELECT * FROM admin_order_items WHERE admin_order_id = $1 ORDER BY id',
      [id]
    );
    res.json({ order: updated.rows[0], items: itemsRes.rows });
  } catch (err) {
    console.error('collectAdminOrder error:', err.message);
    res.status(500).json({ message: 'Could not collect admin order' });
  }
};

// POST /api/orders/admin-orders/:id/generate-invoice — Super Admin only.
exports.generateAdminOrderInvoice = async (req, res) => {
  const { id } = req.params;
  const rawType = req.body?.discount_type || 'none';
  const discountType = ['none', 'percent', 'amount'].includes(rawType) ? rawType : 'none';
  const rawVal = Number(req.body?.discount_value || 0);
  const safeVal = Number.isFinite(rawVal) && rawVal > 0 ? rawVal : 0;

  try {
    const existing = await pool.query(
      'SELECT id, bill_number, batch_id FROM admin_orders WHERE id = $1',
      [id]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ message: 'Admin order not found' });
    }
    const row = existing.rows[0];

    const sumRes = row.batch_id
      ? await pool.query(
          `SELECT COALESCE(SUM(oi.price * oi.quantity), 0) AS subtotal
           FROM admin_order_items oi
           JOIN admin_orders o ON o.id = oi.admin_order_id
           WHERE o.batch_id = $1`,
          [row.batch_id]
        )
      : await pool.query(
          `SELECT COALESCE(SUM(price * quantity), 0) AS subtotal
           FROM admin_order_items
           WHERE admin_order_id = $1`,
          [id]
        );
    const subtotal = Number(sumRes.rows[0]?.subtotal || 0);

    let discountValue = 0;
    let discountAmount = 0;
    if (discountType === 'percent') {
      discountValue = Math.min(100, safeVal);
      discountAmount = Number(((subtotal * discountValue) / 100).toFixed(2));
    } else if (discountType === 'amount') {
      discountValue = Math.min(subtotal, safeVal);
      discountAmount = Number(discountValue.toFixed(2));
    }

    if (row.batch_id) {
      await pool.query(
        `UPDATE admin_orders
         SET invoice_generated = TRUE,
             discount_type = $1,
             discount_value = $2,
             discount_amount = $3
         WHERE batch_id = $4`,
        [discountType, discountValue.toFixed(2), discountAmount.toFixed(2), row.batch_id]
      );
    } else {
      await pool.query(
        `UPDATE admin_orders
         SET invoice_generated = TRUE,
             discount_type = $1,
             discount_value = $2,
             discount_amount = $3
         WHERE id = $4`,
        [discountType, discountValue.toFixed(2), discountAmount.toFixed(2), id]
      );
    }
    res.json({
      success: true,
      id: row.id,
      bill_number: row.bill_number,
      batch_id: row.batch_id,
      invoice_generated: true,
      discount_type: discountType,
      discount_value: discountValue,
      discount_amount: discountAmount,
      grand_total: Number((subtotal - discountAmount).toFixed(2)),
    });
  } catch (err) {
    console.error('generateAdminOrderInvoice error:', err.message);
    res.status(500).json({ message: 'Could not generate invoice' });
  }
};

// POST /api/orders/admin-orders/:id/approve-invoice — Super Admin only.
exports.approveAdminOrderInvoice = async (req, res) => {
  const { id } = req.params;
  try {
    const existing = await pool.query(
      'SELECT id, bill_number, batch_id, COALESCE(invoice_generated, FALSE) AS invoice_generated FROM admin_orders WHERE id = $1',
      [id]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ message: 'Admin order not found' });
    }
    const row = existing.rows[0];
    if (row.batch_id) {
      await pool.query(
        `UPDATE admin_orders
         SET invoice_generated = TRUE,
             invoice_approved = TRUE,
             invoice_approved_at = NOW(),
             invoice_approved_by = $1
         WHERE batch_id = $2`,
        [req.user.id, row.batch_id]
      );
    } else {
      await pool.query(
        `UPDATE admin_orders
         SET invoice_generated = TRUE,
             invoice_approved = TRUE,
             invoice_approved_at = NOW(),
             invoice_approved_by = $1
         WHERE id = $2`,
        [req.user.id, id]
      );
    }
    res.json({
      success: true,
      id: row.id,
      bill_number: row.bill_number,
      batch_id: row.batch_id,
      invoice_generated: true,
      invoice_approved: true,
    });
  } catch (err) {
    console.error('approveAdminOrderInvoice error:', err.message);
    res.status(500).json({ message: 'Could not approve invoice' });
  }
};

// PATCH /api/orders/admin-orders/:id/status — staff (kitchen/admin).
exports.updateAdminOrderStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  if (!['pending', 'preparing', 'ready'].includes(status)) {
    return res.status(400).json({ message: 'Invalid KOT status for admin order' });
  }
  try {
    const result = await pool.query(
      `UPDATE admin_orders SET status = $1
       WHERE id = $2 AND status IN ('pending', 'preparing', 'ready')
       RETURNING *`,
      [status, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Active admin order not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('updateAdminOrderStatus error:', err.message);
    res.status(500).json({ message: 'Could not update admin order status' });
  }
};
