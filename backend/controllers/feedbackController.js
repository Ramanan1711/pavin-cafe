const pool = require('../config/db');

exports.submitFeedback = async (req, res) => {
  const { order_id, rating, comment } = req.body;
  const userId = req.user.id;

  try {
    // A customer can rate an order once it's actually been paid for — matches
    // how "did this order complete" is defined everywhere else in this app
    // (getMyOrders, the daily/weekly/monthly/item reports): payment_status IN
    // ('paid', 'paid_counter'), not just 'paid' alone, since a counter-paid
    // pickup is just as complete as an online-paid one and should be ratable.
    const orderRes = await pool.query(
      `SELECT id FROM orders WHERE id = $1 AND user_id = $2 AND payment_status IN ('paid', 'paid_counter')`,
      [order_id, userId]
    );
    if (orderRes.rows.length === 0) {
      return res.status(404).json({ message: 'Order not found, not yours, or not yet paid' });
    }

    const existing = await pool.query(
      'SELECT id FROM order_feedback WHERE order_id = $1 AND user_id = $2',
      [order_id, userId]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'Feedback already submitted for this order' });
    }

    const result = await pool.query(
      `INSERT INTO order_feedback (order_id, user_id, rating, comment)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [order_id, userId, rating, comment || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      // Lost a race with another request for the same order/user — same
      // outcome as the pre-check above finding it first.
      return res.status(409).json({ message: 'Feedback already submitted for this order' });
    }
    console.error('submitFeedback error:', err.message);
    res.status(500).json({ message: 'Could not submit feedback' });
  }
};

exports.getMyFeedback = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT f.*, o.bill_number, o.total_amount
       FROM order_feedback f
       JOIN orders o ON o.id = f.order_id
       WHERE f.user_id = $1
       ORDER BY f.created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getMyFeedback error:', err.message);
    res.status(500).json({ message: 'Could not load your feedback' });
  }
};

exports.getAllFeedback = async (req, res) => {
  const { rating, from, to } = req.query;
  const conditions = [];
  const params = [];

  if (rating) {
    params.push(rating);
    conditions.push(`f.rating = $${params.length}`);
  }
  if (from) {
    params.push(from);
    conditions.push(`DATE(f.created_at AT TIME ZONE 'Asia/Kolkata') >= $${params.length}`);
  }
  if (to) {
    params.push(to);
    conditions.push(`DATE(f.created_at AT TIME ZONE 'Asia/Kolkata') <= $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const result = await pool.query(
      `SELECT f.*, u.name AS customer_name, o.bill_number, o.total_amount,
              COALESCE(
                (SELECT json_agg(
                          json_build_object(
                            'id', oi.id,
                            'menu_item_id', oi.menu_item_id,
                            'name', COALESCE(mi.name, 'Deleted Item'),
                            'category', mi.category,
                            'quantity', oi.quantity,
                            'price', oi.price
                          ) ORDER BY oi.id
                        )
                 FROM order_items oi
                 LEFT JOIN menu_items mi ON mi.id = oi.menu_item_id
                 WHERE oi.order_id = f.order_id),
                '[]'::json
              ) AS items
       FROM order_feedback f
       JOIN users u ON u.id = f.user_id
       JOIN orders o ON o.id = f.order_id
       ${where}
       ORDER BY f.created_at DESC`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getAllFeedback error:', err.message);
    res.status(500).json({ message: 'Could not load feedback' });
  }
};

exports.getFeedbackSummary = async (_req, res) => {
  try {
    const overall = await pool.query(
      `SELECT COUNT(*) AS total_count, COALESCE(AVG(rating), 0) AS average_rating FROM order_feedback`
    );
    const byRating = await pool.query(
      `SELECT rating, COUNT(*) AS count FROM order_feedback GROUP BY rating ORDER BY rating DESC`
    );
    const recentComments = await pool.query(
      `SELECT f.id, f.rating, f.comment, f.created_at, u.name AS customer_name, o.bill_number
       FROM order_feedback f
       JOIN users u ON u.id = f.user_id
       JOIN orders o ON o.id = f.order_id
       WHERE f.comment IS NOT NULL AND f.comment <> ''
       ORDER BY f.created_at DESC
       LIMIT 5`
    );

    // Always return all five buckets (1-5), even ones with zero feedback, so
    // the admin UI can render a complete breakdown without filling gaps itself.
    const countByRating = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const row of byRating.rows) {
      countByRating[row.rating] = Number(row.count);
    }

    res.json({
      totalCount: Number(overall.rows[0].total_count),
      averageRating: Number(overall.rows[0].average_rating),
      countByRating,
      recentComments: recentComments.rows,
    });
  } catch (err) {
    console.error('getFeedbackSummary error:', err.message);
    res.status(500).json({ message: 'Could not load feedback summary' });
  }
};

function buildFeedbackFilters({ rating, from, to }) {
  const conditions = [];
  const params = [];
  if (rating) {
    params.push(rating);
    conditions.push(`f.rating = $${params.length}`);
  }
  if (from) {
    params.push(from);
    conditions.push(`DATE(f.created_at AT TIME ZONE 'Asia/Kolkata') >= $${params.length}`);
  }
  if (to) {
    params.push(to);
    conditions.push(`DATE(f.created_at AT TIME ZONE 'Asia/Kolkata') <= $${params.length}`);
  }
  return {
    where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

function buildRatingBuckets(rows) {
  const countByRating = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of rows) {
    countByRating[row.rating] = Number(row.count);
  }
  return countByRating;
}

exports.submitSubsidyFeedback = async (req, res) => {
  const { subscription_id, rating, comment } = req.body;
  const userId = req.user.id;
  try {
    let subId = subscription_id || null;
    if (subId) {
      const subRes = await pool.query(
        'SELECT id FROM meal_plan_subscriptions WHERE id = $1 AND user_id = $2',
        [subId, userId]
      );
      if (subRes.rows.length === 0) {
        return res.status(404).json({ message: 'Subscription not found' });
      }
    }
    const result = await pool.query(
      `INSERT INTO meal_plan_feedback (user_id, subscription_id, rating, comment)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [userId, subId, rating, comment || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('submitSubsidyFeedback error:', err.message);
    res.status(500).json({ message: 'Could not submit subsidy feedback' });
  }
};

exports.getMySubsidyFeedback = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT f.*, s.pis_id, mp.name AS plan_name
       FROM meal_plan_feedback f
       LEFT JOIN meal_plan_subscriptions s ON s.id = f.subscription_id
       LEFT JOIN meal_plans mp ON mp.id = s.meal_plan_id
       WHERE f.user_id = $1
       ORDER BY f.created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getMySubsidyFeedback error:', err.message);
    res.status(500).json({ message: 'Could not load your subsidy feedback' });
  }
};

exports.getAllSubsidyFeedback = async (req, res) => {
  const { where, params } = buildFeedbackFilters(req.query);
  try {
    const result = await pool.query(
      `SELECT f.*, u.name AS customer_name, s.pis_id, mp.name AS plan_name
       FROM meal_plan_feedback f
       JOIN users u ON u.id = f.user_id
       LEFT JOIN meal_plan_subscriptions s ON s.id = f.subscription_id
       LEFT JOIN meal_plans mp ON mp.id = s.meal_plan_id
       ${where}
       ORDER BY f.created_at DESC`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getAllSubsidyFeedback error:', err.message);
    res.status(500).json({ message: 'Could not load subsidy feedback' });
  }
};

exports.getSubsidyFeedbackSummary = async (_req, res) => {
  try {
    const overall = await pool.query(
      `SELECT COUNT(*) AS total_count, COALESCE(AVG(rating), 0) AS average_rating FROM meal_plan_feedback`
    );
    const byRating = await pool.query(
      `SELECT rating, COUNT(*) AS count FROM meal_plan_feedback GROUP BY rating ORDER BY rating DESC`
    );
    const recentComments = await pool.query(
      `SELECT f.id, f.rating, f.comment, f.created_at, u.name AS customer_name, s.pis_id, mp.name AS plan_name
       FROM meal_plan_feedback f
       JOIN users u ON u.id = f.user_id
       LEFT JOIN meal_plan_subscriptions s ON s.id = f.subscription_id
       LEFT JOIN meal_plans mp ON mp.id = s.meal_plan_id
       WHERE f.comment IS NOT NULL AND f.comment <> ''
       ORDER BY f.created_at DESC
       LIMIT 5`
    );
    res.json({
      totalCount: Number(overall.rows[0].total_count),
      averageRating: Number(overall.rows[0].average_rating),
      countByRating: buildRatingBuckets(byRating.rows),
      recentComments: recentComments.rows,
    });
  } catch (err) {
    console.error('getSubsidyFeedbackSummary error:', err.message);
    res.status(500).json({ message: 'Could not load subsidy feedback summary' });
  }
};
