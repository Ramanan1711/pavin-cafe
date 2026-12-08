const pool = require('../config/db');

// Get all menu items with quantity info (admin)
exports.getMenuWithQuantity = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, name, category, price, is_available, 
             daily_quantity, remaining_quantity, is_unlimited
      FROM menu_items ORDER BY category, name
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Set quantity for an item
exports.setQuantity = async (req, res) => {
  const { id } = req.params;
  const { daily_quantity, is_unlimited } = req.body;
  try {
    let result;
    if (is_unlimited) {
      result = await pool.query(`
        UPDATE menu_items 
        SET is_unlimited = true, daily_quantity = NULL, remaining_quantity = NULL, is_available = true
        WHERE id = $1 RETURNING *
      `, [id]);
    } else {
      result = await pool.query(`
        UPDATE menu_items 
        SET is_unlimited = false, daily_quantity = $1, 
            remaining_quantity = $1,
            is_available = true
        WHERE id = $2 RETURNING *
      `, [daily_quantity, id]);
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Restock - add quantity
exports.restockItem = async (req, res) => {
  const { id } = req.params;
  const { quantity } = req.body;
  try {
    const result = await pool.query(`
      UPDATE menu_items 
      SET remaining_quantity = $1,
          is_available = true
      WHERE id = $2 RETURNING *
    `, [quantity, id]);
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// Midnight reset - called by cron job
exports.midnightReset = async () => {
  try {
    await pool.query(`
      UPDATE menu_items 
      SET remaining_quantity = daily_quantity
      WHERE is_unlimited = false AND daily_quantity IS NOT NULL
    `);
    console.log('Midnight quantity reset done');
  } catch (err) {
    console.error('Midnight reset failed:', err.message);
  }
};