const pool = require('../config/db');

// Live order-status board for the kitchen TV. Shows only:
//  - today's orders (IST calendar day)
//  - regular (walk-up) orders, not pre-orders
//  - paid orders
//  - that are still in the kitchen: pending / preparing / ready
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
        AND o.status IN ('pending', 'preparing', 'ready')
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
    res.json(orders);
  } catch (err) {
    console.error('getTvOrders error:', err.message);
    res.status(500).json({ message: 'Could not load order board' });
  }
};
