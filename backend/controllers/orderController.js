const crypto = require('crypto');
const pool = require('../config/db');
const { getObligatedBalance } = require('./mealPlanController');
const { deductInventoryForOrder } = require('./inventoryController');

const generateBillNumber = async (client) => {
  const year = new Date().getFullYear();
  const prefix = `SG${year}`;
  // A sequence, not COUNT(*)+1 — the latter reissues an already-used number
  // the moment any row with that pattern has been deleted (a cancelled test
  // order, a manual cleanup), since COUNT() drops but the highest number
  // already issued doesn't.
  const seq = await client.query(`SELECT nextval('bill_number_seq') AS n`);
  return `${prefix}-${String(seq.rows[0].n).padStart(4, '0')}`;
};

exports.placeOrder = async (req, res) => {
  const { items, slot_id, slot_name, use_wallet } = req.body;
  const userId = req.user.id;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Serialize concurrent order placement for this user — closes the race a
    // fast double-tap (or a retried request) could otherwise slip through,
    // where two placeOrder calls both pass the stock check before either has
    // committed. Auto-released on COMMIT/ROLLBACK.
    await client.query('SELECT pg_advisory_xact_lock($1)', [userId]);

    // If this exact cart was already submitted by this user in the last few
    // seconds, it's a duplicate submission (not a second, deliberate order) —
    // hand back the existing order instead of creating another one and
    // reserving stock twice.
    const signature = JSON.stringify(
      items.map((i) => [i.menu_item_id, i.quantity]).sort((a, b) => a[0] - b[0])
    );
    const recent = await client.query(
      `SELECT id FROM orders
       WHERE user_id = $1 AND payment_status = 'pending'
         AND created_at > now() - interval '10 seconds'
       ORDER BY created_at DESC LIMIT 5`,
      [userId]
    );
    for (const cand of recent.rows) {
      const candItems = await client.query(
        'SELECT menu_item_id, quantity FROM order_items WHERE order_id = $1',
        [cand.id]
      );
      const candSignature = JSON.stringify(
        candItems.rows.map((r) => [r.menu_item_id, r.quantity]).sort((a, b) => a[0] - b[0])
      );
      if (candSignature === signature) {
        await client.query('ROLLBACK');
        const dupOrder = (await pool.query('SELECT * FROM orders WHERE id = $1', [cand.id])).rows[0];
        const dupItems = await pool.query(
          `SELECT oi.*, mi.name FROM order_items oi
           JOIN menu_items mi ON oi.menu_item_id = mi.id WHERE oi.order_id = $1`,
          [cand.id]
        );
        return res.status(200).json({ order: dupOrder, items: dupItems.rows, deduped: true });
      }
    }

    // Lock the menu rows we're about to sell.
    const ids = [...new Set(items.map((i) => i.menu_item_id))];
    const menuRes = await client.query(
      'SELECT * FROM menu_items WHERE id = ANY($1::int[]) FOR UPDATE',
      [ids]
    );
    const menu = new Map(menuRes.rows.map((r) => [r.id, r]));

    let total = 0;
    for (const item of items) {
      const mi = menu.get(item.menu_item_id);
      if (!mi || !mi.is_available) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: `Item ${item.menu_item_id} is not available` });
      }
      if (!mi.is_unlimited && mi.remaining_quantity !== null && mi.remaining_quantity < item.quantity) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: `Only ${mi.remaining_quantity} ${mi.name} available` });
      }
      total += Number(mi.price) * item.quantity;
    }

    const billNumber = await generateBillNumber(client);
    let paidByWallet = false;
    if (use_wallet) {
      await client.query(
        'INSERT INTO meal_plan_wallet (user_id, balance) VALUES ($1, 0) ON CONFLICT (user_id) DO NOTHING',
        [userId]
      );
      const walletRes = await client.query(
        'SELECT balance FROM meal_plan_wallet WHERE user_id = $1 FOR UPDATE',
        [userId]
      );
      const walletBalance = walletRes.rows.length ? Number(walletRes.rows[0].balance) : 0;
      const obligated = await getObligatedBalance(client, userId);
      const availableBalance = Math.max(walletBalance - obligated, 0);
      if (availableBalance < total) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          message: `Insufficient available wallet balance (₹${availableBalance.toFixed(2)} available, ₹${total.toFixed(2)} required)`,
        });
      }
      await client.query(
        'UPDATE meal_plan_wallet SET balance = balance - $1, updated_at = NOW() WHERE user_id = $2',
        [total.toFixed(2), userId]
      );
      await client.query(
        `INSERT INTO meal_plan_wallet_transactions (user_id, amount, type, reason)
         VALUES ($1, $2, 'debit_order', $3)`,
        [userId, (-total).toFixed(2), `Meal order ${billNumber}`]
      );
      paidByWallet = true;
    }

    const orderRes = await client.query(
      `INSERT INTO orders (user_id, total_amount, bill_number, status, payment_status, payment_id, slot_id, slot_name)
       VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7)
       RETURNING *`,
      [userId, total.toFixed(2), billNumber, paidByWallet ? 'paid' : 'pending', paidByWallet ? 'wallet' : null, slot_id ?? null, slot_name ?? null]
    );
    const order = orderRes.rows[0];

    for (const item of items) {
      const mi = menu.get(item.menu_item_id);
      await client.query(
        `INSERT INTO order_items (order_id, menu_item_id, quantity, price) VALUES ($1, $2, $3, $4)`,
        [order.id, item.menu_item_id, item.quantity, mi.price]
      );
      if (!mi.is_unlimited && mi.remaining_quantity !== null) {
        const newQty = mi.remaining_quantity - item.quantity;
        await client.query(
          'UPDATE menu_items SET remaining_quantity = $1, is_available = $2 WHERE id = $3',
          [newQty, newQty > 0, item.menu_item_id]
        );
      }
    }

    const orderItems = await client.query(
      `SELECT oi.*, mi.name FROM order_items oi
       JOIN menu_items mi ON oi.menu_item_id = mi.id WHERE oi.order_id = $1`,
      [order.id]
    );

    await client.query('COMMIT');
    res.status(201).json({ order, items: orderItems.rows, paid_by_wallet: paidByWallet });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('placeOrder error:', err.message);
    res.status(500).json({ message: 'Could not place order' });
  } finally {
    client.release();
  }
};

exports.getMyOrders = async (req, res) => {
  try {
    const orders = await pool.query(
      "SELECT * FROM orders WHERE user_id = $1 AND payment_status IN ('paid', 'paid_counter') ORDER BY created_at DESC",
      [req.user.id]
    );
    res.json(orders.rows);
  } catch (err) {
    console.error('getMyOrders error:', err.message);
    res.status(500).json({ message: 'Could not load orders' });
  }
};

// Customer-initiated cancel of their own UNPAID order (e.g. they dismissed the
// Razorpay sheet without paying). Stock reserved by a regular order at placement
// time is returned; pre-orders reserve no stock so nothing is restored.
exports.cancelOrder = async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const orderRes = await client.query(
      'SELECT * FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [id, userId]
    );
    const order = orderRes.rows[0];
    if (!order) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Order not found' });
    }
    if (order.payment_status !== 'pending') {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'This order can no longer be cancelled' });
    }

    if ((order.order_type || 'regular') !== 'preorder') {
      const itemsRes = await client.query(
        'SELECT menu_item_id, quantity FROM order_items WHERE order_id = $1',
        [id]
      );
      for (const it of itemsRes.rows) {
        await client.query(
          `UPDATE menu_items
             SET remaining_quantity = COALESCE(remaining_quantity, 0) + $1,
                 is_available = CASE WHEN manual_override THEN is_available ELSE true END
           WHERE id = $2 AND is_unlimited = false AND remaining_quantity IS NOT NULL`,
          [it.quantity, it.menu_item_id]
        );
      }
    }

    await client.query(
      `UPDATE orders SET status = 'cancelled', payment_status = 'cancelled' WHERE id = $1`,
      [id]
    );

    await client.query('COMMIT');
    res.json({ success: true, message: 'Order cancelled' });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('cancelOrder error:', err.message);
    res.status(500).json({ message: 'Could not cancel order' });
  } finally {
    client.release();
  }
};

// Cron entry point (see server.js) — sweeps orders left in 'pending' payment
// too long (tab closed mid-checkout, app killed before the Razorpay sheet
// resolved either way, etc.) and cancels them, restoring stock the same way
// a customer-initiated cancelOrder() above would. Returns how many orders
// were cancelled, for the caller to log.
exports.cancelAbandonedOrders = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock the candidate rows up front. SKIP LOCKED (rather than blocking)
    // means an order a customer or the payment webhook is actively touching
    // right now is just left for the next run instead of contending with it
    // or racing it — this is a background sweep, not a user-facing request.
    const abandonedRes = await client.query(
      `SELECT id FROM orders
       WHERE payment_status = 'pending' AND created_at < NOW() - INTERVAL '30 minutes'
       FOR UPDATE SKIP LOCKED`
    );
    const ids = abandonedRes.rows.map((r) => r.id);
    if (ids.length === 0) {
      await client.query('COMMIT');
      return 0;
    }

    // Restore stock for regular (non-preorder) orders only, exactly like
    // cancelOrder — set-based and summed per item, so two abandoned orders
    // for the same item in this batch don't clobber each other.
    await client.query(
      `UPDATE menu_items mi
       SET remaining_quantity = COALESCE(mi.remaining_quantity, 0) + agg.qty,
           is_available = CASE WHEN mi.manual_override THEN mi.is_available ELSE true END
       FROM (
         SELECT oi.menu_item_id, SUM(oi.quantity) AS qty
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE o.id = ANY($1::int[]) AND COALESCE(o.order_type, 'regular') <> 'preorder'
         GROUP BY oi.menu_item_id
       ) agg
       WHERE mi.id = agg.menu_item_id
         AND mi.is_unlimited = false
         AND mi.remaining_quantity IS NOT NULL`,
      [ids]
    );

    const result = await client.query(
      `UPDATE orders SET status = 'cancelled', payment_status = 'cancelled' WHERE id = ANY($1::int[])`,
      [ids]
    );

    await client.query('COMMIT');
    return result.rowCount;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('cancelAbandonedOrders error:', err.message);
    return 0;
  } finally {
    client.release();
  }
};

exports.getAllOrders = async (_req, res) => {
  try {
    const orders = await pool.query(
      `SELECT DISTINCT o.*, u.name AS customer_name, u.email AS customer_email
       FROM orders o JOIN users u ON o.user_id = u.id
       ORDER BY o.created_at DESC LIMIT 500`
    );
    res.json(orders.rows);
  } catch (err) {
    console.error('getAllOrders error:', err.message);
    res.status(500).json({ message: 'Could not load orders' });
  }
};

exports.getKOT = async (req, res) => {
  const { meal_type } = req.query;
  try {
    // orders.slot_name is a free-text snapshot like "Slot 2 (1:00 PM - 1:20
    // PM)" - it never contains the meal name, so matching it against
    // "Breakfast"/"Lunch"/"Dinner" directly would never work. slot_id is the
    // real FK into meal_slots, which does carry meal_type.
    const params = [];
    let mealJoin = '';
    let mealWhere = '';
    if (meal_type && meal_type !== 'all') {
      mealJoin = 'JOIN meal_slots ms ON ms.id = o.slot_id';
      params.push(meal_type);
      mealWhere = `AND ms.meal_type = $${params.length}`;
    }
    const orders = await pool.query(
      `SELECT o.*, u.name AS customer_name FROM orders o
       JOIN users u ON o.user_id = u.id
       ${mealJoin}
       WHERE o.status IN ('pending', 'preparing') AND o.payment_status = 'paid'
       ${mealWhere}
       ORDER BY o.slot_name ASC NULLS LAST, o.created_at ASC`,
      params
    );
    const kot = await Promise.all(
      orders.rows.map(async (order) => {
        const items = await pool.query(
          `SELECT oi.*, mi.name FROM order_items oi
           JOIN menu_items mi ON oi.menu_item_id = mi.id WHERE oi.order_id = $1`,
          [order.id]
        );
        return { ...order, items: items.rows };
      })
    );

    // Include today's active Admin Orders (Client / Project) in Kitchen KOT.
    const todayIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const aoParams = [todayIST];
    let aoMealWhere = '';
    if (meal_type && meal_type !== 'all') {
      aoParams.push(meal_type);
      aoMealWhere = `AND LOWER(food_type) = LOWER($${aoParams.length})`;
    }
    const adminOrdersRes = await pool.query(
      `SELECT id, bill_number, order_category, client_name, food_type, quantity_count,
              admin_name, admin_pis, admin_phone, order_date::text AS order_date,
              order_time, notes, total_amount, status, created_at
       FROM admin_orders
       WHERE order_date = $1::date
         AND status IN ('pending', 'preparing')
         ${aoMealWhere}
       ORDER BY order_time ASC, created_at ASC`,
      aoParams
    );

    const adminKot = await Promise.all(
      adminOrdersRes.rows.map(async (ao) => {
        const aoItems = await pool.query(
          'SELECT id, menu_item_id, item_name, quantity, price FROM admin_order_items WHERE admin_order_id = $1 ORDER BY id',
          [ao.id]
        );
        const qtyCount = Math.max(1, Number(ao.quantity_count || 1));
        return {
          id: ao.id,
          is_admin_order: true,
          order_type: 'admin_order',
          bill_number: ao.bill_number,
          customer_name: `[${ao.order_category || 'Client'}] ${ao.client_name}`,
          slot_name: `${ao.food_type || 'Admin Order'} · ${ao.order_time}${qtyCount > 1 ? ` (Count: ${qtyCount})` : ''}`,
          order_category: ao.order_category,
          food_type: ao.food_type,
          quantity_count: qtyCount,
          admin_name: ao.admin_name,
          admin_pis: ao.admin_pis,
          admin_phone: ao.admin_phone,
          notes: ao.notes,
          status: ao.status,
          created_at: ao.created_at,
          items: aoItems.rows.map((it) => ({
            ...it,
            name: it.item_name,
            quantity: Number(it.quantity),
          })),
        };
      })
    );

    res.json([...kot, ...adminKot]);
  } catch (err) {
    console.error('getKOT error:', err.message);
    res.status(500).json({ message: 'Could not load kitchen orders' });
  }
};

exports.clearKOT = async (req, res) => {
  try {
    await pool.query("UPDATE orders SET status = 'completed' WHERE status IN ('pending', 'preparing', 'ready')");
    res.json({ success: true });
  } catch (err) {
    console.error('clearKOT error:', err.message);
    res.status(500).json({ message: 'Could not clear KOTs' });
  }
};

exports.updateOrderStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  try {
    const result = await pool.query(
      'UPDATE orders SET status = $1 WHERE id = $2 RETURNING *',
      [status, id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Order not found' });
    // Auto-deduct linked inventory ingredients only when status reaches 'completed'
    if (result.rows[0].status === 'completed') {
      deductInventoryForOrder(result.rows[0].id, req.user?.id || null).catch(() => {});
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('updateOrderStatus error:', err.message);
    res.status(500).json({ message: 'Could not update order' });
  }
};

exports.getOrderDetails = async (req, res) => {
  const { id } = req.params;
  try {
    const order = await pool.query('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [
      id,
      req.user.id,
    ]);
    if (order.rows.length === 0) return res.status(404).json({ message: 'Order not found' });

    const items = await pool.query(
      `SELECT oi.*, mi.name, mi.category FROM order_items oi
       JOIN menu_items mi ON oi.menu_item_id = mi.id WHERE oi.order_id = $1`,
      [id]
    );
    res.json({ order: order.rows[0], items: items.rows });
  } catch (err) {
    console.error('getOrderDetails error:', err.message);
    res.status(500).json({ message: 'Could not load order' });
  }
};

// Staff-only: look up an order by its unguessable public token (QR payload).
exports.scanOrder = async (req, res) => {
  const { token } = req.params;
  try {
    const order = await pool.query(
      `SELECT o.*, u.name AS customer_name FROM orders o
       JOIN users u ON o.user_id = u.id WHERE o.public_token = $1`,
      [token]
    );
    if (order.rows.length === 0) return res.status(404).json({ message: 'Order not found' });

    const items = await pool.query(
      `SELECT oi.*, mi.name, mi.category FROM order_items oi
       JOIN menu_items mi ON oi.menu_item_id = mi.id WHERE oi.order_id = $1`,
      [order.rows[0].id]
    );
    res.json({ order: order.rows[0], items: items.rows });
  } catch (err) {
    console.error('scanOrder error:', err.message);
    res.status(500).json({ message: 'Could not load order' });
  }
};

// Staff-only: confirm handover at the counter.
exports.markDelivered = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE orders
       SET status = 'completed',
           payment_status = CASE WHEN payment_status = 'paid' THEN 'paid' ELSE 'paid_counter' END
       WHERE id = $1 RETURNING *`,
      [id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Order not found' });
    // Auto-deduct linked inventory ingredients for completed order (idempotent, never blocks handover)
    deductInventoryForOrder(result.rows[0].id, req.user?.id || null).catch(() => {});
    res.json(result.rows[0]);
  } catch (err) {
    console.error('markDelivered error:', err.message);
    res.status(500).json({ message: 'Could not update order' });
  }
};
