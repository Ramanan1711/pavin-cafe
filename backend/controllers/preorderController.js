const pool = require('../config/db');

// Get available preorder items (for customers)
exports.getPreorderMenu = async (req, res) => {
  try {
    // preorder_start / preorder_end are naive IST timestamps; compare against IST wall-clock.
    const result = await pool.query(`
      SELECT * FROM menu_items
      WHERE (item_type = 'preorder' OR item_type = 'both')
      AND preorder_available = true
      AND preorder_start <= (now() AT TIME ZONE 'Asia/Kolkata')
      AND preorder_end   >= (now() AT TIME ZONE 'Asia/Kolkata')
      ORDER BY category, name
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Get all preorder items for admin
exports.getPreorderMenuAdmin = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT * FROM menu_items 
      WHERE item_type = 'preorder' OR item_type = 'both'
      ORDER BY category, name
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Set preorder window for a menu item
exports.setPreorderWindow = async (req, res) => {
  const { id } = req.params;
  const { preorder_start, preorder_end, pickup_date, pickup_slot, preorder_available, item_type } = req.body;
  try {
    const result = await pool.query(`
      UPDATE menu_items 
      SET preorder_start = $1::timestamp, 
          preorder_end = $2::timestamp, 
          pickup_date = $3::date, 
          pickup_slot = $4, 
          preorder_available = $5, 
          item_type = $6
      WHERE id = $7 RETURNING *
    `, [
      preorder_start || null, 
      preorder_end || null, 
      pickup_date || null, 
      pickup_slot || null, 
      preorder_available, 
      item_type, 
      id
    ]);
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error saving preorder window:', err);
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Toggle preorder availability
exports.togglePreorder = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(`
      UPDATE menu_items SET preorder_available = NOT preorder_available 
      WHERE id = $1 RETURNING *
    `, [id]);
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Place a preorder
exports.placePreorder = async (req, res) => {
  const { items, pickup_date, pickup_slot } = req.body;
  const userId = req.user.id;

  try {
    let total = 0;
    for (const item of items) {
      const menuItem = await pool.query(
        'SELECT * FROM menu_items WHERE id = $1 AND preorder_available = true', [item.menu_item_id]
      );
      if (menuItem.rows.length === 0)
        return res.status(400).json({ message: `Item ${item.menu_item_id} is not available for preorder` });
      total += menuItem.rows[0].price * item.quantity;
    }

    const year = new Date().getFullYear();
    const prefix = `SG${year}-PRE`;
    // Sequence, not COUNT(*)+1 — see 2026_09_bill_number_sequence.sql for why
    // the count-based version can reissue a number that's still in use.
    const seqRes = await pool.query(`SELECT nextval('preorder_bill_number_seq') AS n`);
    const billNumber = `${prefix}-${String(seqRes.rows[0].n).padStart(4, '0')}`;
    const orderResult = await pool.query(`
      INSERT INTO orders (user_id, total_amount, bill_number, status, payment_status, order_type, pickup_date, pickup_slot)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *
    `, [userId, total, billNumber, 'pending', 'pending', 'preorder', pickup_date, pickup_slot]);

    const order = orderResult.rows[0];

    for (const item of items) {
      const menuItem = await pool.query('SELECT price FROM menu_items WHERE id = $1', [item.menu_item_id]);
      await pool.query(
        'INSERT INTO order_items (order_id, menu_item_id, quantity, price) VALUES ($1, $2, $3, $4)',
        [order.id, item.menu_item_id, item.quantity, menuItem.rows[0].price]
      );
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

// Get all preorders for admin
exports.getAllPreorders = async (req, res) => {
  try {
    const orders = await pool.query(`
      SELECT o.*, u.name as customer_name, u.email as customer_email
      FROM orders o JOIN users u ON o.user_id = u.id
      WHERE o.order_type = 'preorder'
      ORDER BY o.pickup_date ASC, o.created_at DESC
    `);
    res.json(orders.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Get my preorders
exports.getMyPreorders = async (req, res) => {
  const userId = req.user.id;
  try {
    const orders = await pool.query(`
      SELECT * FROM orders
      WHERE user_id = $1 AND order_type = 'preorder'
        AND payment_status IN ('paid', 'paid_counter')
      ORDER BY created_at DESC
    `, [userId]);
    res.json(orders.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};