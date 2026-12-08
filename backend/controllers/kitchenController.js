const pool = require('../config/db');

// Groups whose pre-order window is for tomorrow's service - i.e. the kitchen
// needs a prep summary for them today.
exports.getPreorderGroupsTomorrow = async (req, res) => {
  const { meal_type } = req.query;
  try {
    // meal_slot is a descriptive string like "Lunch (12PM - 2PM)", so an
    // ILIKE substring match against the meal name works directly here -
    // unlike orders.slot_name, which needs a join instead (see getKOT).
    const params = [];
    let mealWhere = '';
    if (meal_type && meal_type !== 'all') {
      params.push(`%${meal_type}%`);
      mealWhere = `AND meal_slot ILIKE $${params.length}`;
    }
    const result = await pool.query(`
      SELECT id, name, day_of_week, meal_slot, pickup_date, pickup_slot
      FROM preorder_groups
      WHERE pickup_date >= CURRENT_DATE AND pickup_date <= CURRENT_DATE + 2
      ${mealWhere}
      ORDER BY meal_slot, name
    `, params);
    res.json(result.rows);
  } catch (err) {
    console.error('getPreorderGroupsTomorrow error:', err.message);
    res.status(500).json({ message: 'Could not load tomorrow\'s preorder groups' });
  }
};

// Item totals + individual orders for one preorder group, for kitchen prep
// and the PDF/Excel exports. Cancelled orders are excluded from every total.
exports.getPreorderSummary = async (req, res) => {
  const groupId = req.query.group_id;

  try {
    const groupRes = await pool.query(
      'SELECT id, name, pickup_date, meal_slot, pickup_slot FROM preorder_groups WHERE id = $1',
      [groupId]
    );
    if (groupRes.rows.length === 0) {
      return res.status(404).json({ message: 'Group not found' });
    }
    const group = groupRes.rows[0];

    const itemsRes = await pool.query(
      `SELECT mi.id,
              mi.name AS item_name,
              SUM(oi.quantity)::int AS total_quantity,
              ROUND(SUM(oi.quantity * oi.price) / NULLIF(SUM(oi.quantity), 0), 2) AS unit_price,
              SUM(oi.quantity * oi.price) AS total_value
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN menu_items mi ON mi.id = oi.menu_item_id
       WHERE o.group_id = $1 AND o.status <> 'cancelled' AND o.payment_status = 'paid'
       GROUP BY mi.id, mi.name
       ORDER BY total_quantity DESC`,
      [groupId]
    );

    const ordersRes = await pool.query(
      `SELECT o.id, o.bill_number, u.name AS customer_name, o.slot_name, o.status, o.payment_status
       FROM orders o
       JOIN users u ON u.id = o.user_id
       WHERE o.group_id = $1 AND o.status <> 'cancelled' AND o.payment_status = 'paid'
       ORDER BY o.slot_name ASC NULLS LAST, o.created_at ASC`,
      [groupId]
    );

    const orderIds = ordersRes.rows.map((o) => o.id);
    const itemsByOrder = new Map();
    if (orderIds.length) {
      const orderItemsRes = await pool.query(
        `SELECT oi.order_id, mi.name, oi.quantity
         FROM order_items oi
         JOIN menu_items mi ON mi.id = oi.menu_item_id
         WHERE oi.order_id = ANY($1::int[])
         ORDER BY mi.name`,
        [orderIds]
      );
      for (const row of orderItemsRes.rows) {
        if (!itemsByOrder.has(row.order_id)) itemsByOrder.set(row.order_id, []);
        itemsByOrder.get(row.order_id).push({ name: row.name, quantity: row.quantity });
      }
    }

    const orders = ordersRes.rows.map((o) => ({
      bill_number: o.bill_number,
      customer_name: o.customer_name,
      slot_name: o.slot_name,
      status: o.status,
      payment_status: o.payment_status,
      items: itemsByOrder.get(o.id) || [],
    }));

    const totals = {
      total_orders: orders.length,
      total_items: itemsRes.rows.reduce((sum, i) => sum + i.total_quantity, 0),
      total_revenue: itemsRes.rows.reduce((sum, i) => sum + Number(i.total_value), 0),
    };

    res.json({
      group: {
        id: group.id,
        name: group.name,
        pickup_date: group.pickup_date,
        meal_slot: group.meal_slot,
        pickup_slot: group.pickup_slot,
      },
      items: itemsRes.rows,
      orders,
      totals,
    });
  } catch (err) {
    console.error('getPreorderSummary error:', err.message);
    res.status(500).json({ message: 'Could not load preorder summary' });
  }
};
