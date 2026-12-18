const pool = require('../config/db');

// Live order-status board for the kitchen TV. Shows only:
//  - today's orders (IST calendar day)
//  - regular (walk-up) orders, not pre-orders
//  - paid orders
//  - that are ready for pickup: status = 'ready'
// Oldest first, so the TV reads top-to-bottom in the order food was requested.
exports.getTvOrders = async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT o.id,
             o.bill_number,
             u.name AS customer_name,
             o.status,
             o.created_at,
             o.slot_name
      FROM orders o
      JOIN users u ON u.id = o.user_id
      WHERE COALESCE(o.order_type, 'regular') = 'regular'
        AND o.payment_status = 'paid'
        AND o.status = 'ready'
        AND o.created_at::timestamptz >=
            (date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')
      ORDER BY o.slot_name ASC NULLS LAST, o.created_at ASC
    `);
    const orders = await Promise.all(
      result.rows.map(async (order) => {
        const items = await pool.query(
          `SELECT oi.*, mi.name FROM order_items oi
           JOIN menu_items mi ON oi.menu_item_id = mi.id WHERE oi.order_id = $1`,
          [order.id]
        );
        return { ...order, items: items.rows };
      })
    );

    const todayIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const aoRes = await pool.query(
      `SELECT id, bill_number, order_category, client_name, food_type, quantity_count,
              order_time, status, created_at
       FROM admin_orders
       WHERE order_date = $1::date
         AND status = 'ready'
       ORDER BY order_time ASC, created_at ASC`,
      [todayIST]
    );
    const adminOrders = await Promise.all(
      aoRes.rows.map(async (ao) => {
        const aoItems = await pool.query(
          'SELECT id, item_name, quantity FROM admin_order_items WHERE admin_order_id = $1 ORDER BY id',
          [ao.id]
        );
        const qtyCount = Math.max(1, Number(ao.quantity_count || 1));
        return {
          id: ao.id,
          is_admin_order: true,
          bill_number: ao.bill_number,
          customer_name: `[${ao.order_category || 'Client'}] ${ao.client_name}`,
          status: ao.status,
          created_at: ao.created_at,
          slot_name: `${ao.food_type || 'Admin Order'} · ${ao.order_time}${qtyCount > 1 ? ` (Count: ${qtyCount})` : ''}`,
          items: aoItems.rows.map((it) => ({
            ...it,
            name: it.item_name,
            quantity: Number(it.quantity),
          })),
        };
      })
    );

    res.json([...orders, ...adminOrders]);
  } catch (err) {
    console.error('getTvOrders error:', err.message);
    res.status(500).json({ message: 'Could not load order board' });
  }
};
