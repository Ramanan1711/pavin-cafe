const pool = require('../config/db');

exports.getSalesummary = async (req, res) => {
  try {
    const today = await pool.query(`
      SELECT COUNT(*) as orders, COALESCE(SUM(total_amount), 0) as revenue
      FROM orders 
      WHERE DATE(created_at AT TIME ZONE 'Asia/Kolkata') = CURRENT_DATE AT TIME ZONE 'Asia/Kolkata'
      AND payment_status IN ('paid', 'paid_counter')
    `);

    const thisMonth = await pool.query(`
      SELECT COUNT(*) as orders, COALESCE(SUM(total_amount), 0) as revenue
      FROM orders 
      WHERE DATE_TRUNC('month', created_at AT TIME ZONE 'Asia/Kolkata') = DATE_TRUNC('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')
      AND payment_status IN ('paid', 'paid_counter')
    `);

    const total = await pool.query(`
      SELECT COUNT(*) as orders, COALESCE(SUM(total_amount), 0) as revenue
      FROM orders
      WHERE payment_status IN ('paid', 'paid_counter')
    `);

    const recent = await pool.query(`
      SELECT o.*, u.name as customer_name FROM orders o
      JOIN users u ON o.user_id = u.id
      WHERE o.payment_status IN ('paid', 'paid_counter')
      ORDER BY o.created_at DESC LIMIT 10
    `);

    res.json({
      today: today.rows[0],
      thisMonth: thisMonth.rows[0],
      total: total.rows[0],
      recentOrders: recent.rows
    });
  } catch (err) {
    console.error('getSalesSummary error:', err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.getItemsSummary = async (req, res) => {
  try {
    const items = await pool.query(`
      SELECT mi.name, mi.category, mi.price,
        SUM(oi.quantity) as total_sold,
        SUM(oi.quantity * oi.price::numeric) as total_revenue
      FROM order_items oi
      JOIN menu_items mi ON oi.menu_item_id = mi.id
      JOIN orders o ON oi.order_id = o.id
      WHERE o.payment_status IN ('paid', 'paid_counter')
      GROUP BY mi.id, mi.name, mi.category, mi.price
      ORDER BY total_sold DESC
    `);

    res.json(items.rows);
  } catch (err) {
    console.error('getItemsSummary error:', err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.getPeakTime = async (req, res) => {
  try {
    const peakTime = await pool.query(`
      SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE 'Asia/Kolkata') as hour,
        COUNT(*) as order_count,
        COALESCE(SUM(total_amount), 0) as revenue
      FROM orders
      WHERE payment_status IN ('paid', 'paid_counter')
      GROUP BY hour
      ORDER BY hour ASC
    `);

    res.json(peakTime.rows);
  } catch (err) {
    console.error('getPeakTime error:', err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.getPaymentSummary = async (req, res) => {
  try {
    const payments = await pool.query(`
      SELECT
        COALESCE(payment_mode, 'app') as payment_mode,
        COUNT(*) as order_count,
        COALESCE(SUM(total_amount), 0) as revenue
      FROM orders
      WHERE payment_status IN ('paid', 'paid_counter')
      GROUP BY payment_mode
      ORDER BY revenue DESC
    `);

    res.json(payments.rows);
  } catch (err) {
    console.error('getPaymentSummary error:', err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// ---------------------------------------------------------------------------
// Admin > Reports tab: daily/weekly/monthly/item-wise sales reports.
// Unlike the summaries above, these are scoped to paid orders only and treat
// all report windows as IST calendar days/weeks/months, matching how the
// rest of the app (preorder windows, live-menu timing) already handles time.
// ---------------------------------------------------------------------------

const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

const addDays = (dateStr, n) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
};

// Monday of the ISO week containing dateStr.
const mondayOf = (dateStr) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0 = Sunday
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
};

// GET /api/orders/reports/daily?date=YYYY-MM-DD
exports.dailyReport = async (req, res) => {
  const date = req.query.date || todayIST();
  try {
    const result = await pool.query(
      `SELECT o.id, o.bill_number, u.name, o.total_amount, o.created_at, o.status, o.order_type,
              json_agg(json_build_object('name', mi.name, 'qty', oi.quantity, 'price', oi.price)) AS items
       FROM orders o
       JOIN users u ON o.user_id = u.id
       JOIN order_items oi ON oi.order_id = o.id
       JOIN menu_items mi ON mi.id = oi.menu_item_id
       WHERE DATE(o.created_at AT TIME ZONE 'Asia/Kolkata') = $1
         AND o.payment_status IN ('paid', 'paid_counter')
       GROUP BY o.id, u.name
       ORDER BY o.created_at DESC`,
      [date]
    );
    const orders = result.rows;
    const totalOrders = orders.length;
    const totalRevenue = orders.reduce((sum, o) => sum + Number(o.total_amount), 0);
    const avgOrderValue = totalOrders ? totalRevenue / totalOrders : 0;
    res.json({ date, summary: { totalOrders, totalRevenue, avgOrderValue }, orders });
  } catch (err) {
    console.error('dailyReport error:', err.message);
    res.status(500).json({ message: 'Could not load daily report' });
  }
};

// GET /api/orders/reports/weekly?start=YYYY-MM-DD (start is snapped to that week's Monday)
exports.weeklyReport = async (req, res) => {
  const start = mondayOf(req.query.start || todayIST());
  const end = addDays(start, 6);
  try {
    const result = await pool.query(
      `SELECT DATE(o.created_at AT TIME ZONE 'Asia/Kolkata')::text AS day,
              COUNT(DISTINCT o.id) AS orders_count,
              COALESCE(SUM(o.total_amount), 0) AS revenue
       FROM orders o
       WHERE DATE(o.created_at AT TIME ZONE 'Asia/Kolkata') BETWEEN $1 AND $2
         AND o.payment_status IN ('paid', 'paid_counter')
       GROUP BY day`,
      [start, end]
    );
    const byDay = new Map(result.rows.map((r) => [r.day, r]));
    const days = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(start, i);
      const row = byDay.get(day);
      return {
        date: day,
        orders_count: row ? Number(row.orders_count) : 0,
        revenue: row ? Number(row.revenue) : 0,
      };
    });
    const totalOrders = days.reduce((sum, d) => sum + d.orders_count, 0);
    const totalRevenue = days.reduce((sum, d) => sum + d.revenue, 0);
    res.json({ start, end, summary: { totalOrders, totalRevenue }, days });
  } catch (err) {
    console.error('weeklyReport error:', err.message);
    res.status(500).json({ message: 'Could not load weekly report' });
  }
};

// GET /api/orders/reports/monthly?year=YYYY&month=MM
exports.monthlyReport = async (req, res) => {
  const [defaultYear, defaultMonth] = todayIST().split('-').map(Number);
  const year = req.query.year ? Number(req.query.year) : defaultYear;
  const month = req.query.month ? Number(req.query.month) : defaultMonth;
  try {
    const result = await pool.query(
      `SELECT date_trunc('week', DATE(o.created_at AT TIME ZONE 'Asia/Kolkata'))::date::text AS week_start,
              COUNT(DISTINCT o.id) AS orders_count,
              COALESCE(SUM(o.total_amount), 0) AS revenue
       FROM orders o
       WHERE EXTRACT(YEAR FROM o.created_at AT TIME ZONE 'Asia/Kolkata') = $1
         AND EXTRACT(MONTH FROM o.created_at AT TIME ZONE 'Asia/Kolkata') = $2
         AND o.payment_status IN ('paid', 'paid_counter')
       GROUP BY week_start
       ORDER BY week_start`,
      [year, month]
    );
    const weeks = result.rows.map((r, i) => ({
      week_start: r.week_start,
      label: `Week ${i + 1} (${r.week_start})`,
      orders_count: Number(r.orders_count),
      revenue: Number(r.revenue),
    }));
    const totalOrders = weeks.reduce((sum, w) => sum + w.orders_count, 0);
    const totalRevenue = weeks.reduce((sum, w) => sum + w.revenue, 0);
    res.json({ year, month, summary: { totalOrders, totalRevenue }, weeks });
  } catch (err) {
    console.error('monthlyReport error:', err.message);
    res.status(500).json({ message: 'Could not load monthly report' });
  }
};

// GET /api/orders/reports/meal-plans?from=YYYY-MM-DD&to=YYYY-MM-DD (default: month-to-date)
// Day-scoped numbers (daily_collection, optout_summary, the collected/opted_out/
// no_show/pending counts in per_plan_breakdown) are filtered to meal_plan_days
// whose date falls in [from, to]. Subscriber-level numbers (subscriber_count,
// total_revenue, total_employee_subsidy, and the global subscription_summary)
// cover a plan's full subscription base rather than being re-filtered by that
// same day range - a subscription doesn't have a single "day", so there is no
// date-filtered meaning to attach to "how many people subscribed" here.
// wallet_overview is a snapshot of current balances, not a historical report,
// so it ignores the date range entirely.
exports.getMealPlanReport = async (req, res) => {
  const to = req.query.to || todayIST();
  const from = req.query.from || `${to.slice(0, 7)}-01`;
  try {
    const [subSummaryRes, dailyRes, optoutRes, perPlanRes, walletRes] = await Promise.all([
      pool.query(
        `SELECT
           COUNT(*) AS total_subscriptions,
           COALESCE(SUM(s.amount_paid), 0) AS total_revenue,
           COALESCE(SUM(s.wallet_used), 0) AS total_wallet_used,
           COALESCE(SUM(mp.employee_subsidy_per_day * s.total_days), 0) AS total_employee_subsidy,
           COUNT(*) FILTER (WHERE s.status = 'active') AS active_subscriptions,
           COUNT(*) FILTER (WHERE s.status = 'completed') AS completed_subscriptions
         FROM meal_plan_subscriptions s
         JOIN meal_plans mp ON mp.id = s.meal_plan_id
         WHERE s.payment_status = 'paid'
           AND s.status != 'cancelled'
           AND DATE(s.created_at AT TIME ZONE 'Asia/Kolkata') BETWEEN $1 AND $2`,
        [from, to]
      ),
      pool.query(
        `SELECT
           d.date::text AS date,
           COUNT(*) FILTER (WHERE d.status = 'confirmed') AS confirmed_count,
           COUNT(*) FILTER (WHERE d.status = 'collected') AS collected_count,
           COUNT(*) FILTER (WHERE d.status = 'opted_out') AS opted_out_count,
           COUNT(*) FILTER (WHERE d.status = 'no_show') AS no_show_count,
           COUNT(*) FILTER (WHERE d.status = 'pending') AS pending_count
         FROM meal_plan_days d
         JOIN meal_plan_subscriptions s ON s.id = d.subscription_id
         WHERE d.date BETWEEN $1::date AND $2::date
           AND s.payment_status = 'paid'
           AND s.status != 'cancelled'
         GROUP BY d.date
         ORDER BY d.date DESC`,
        [from, to]
      ),
      // customer_price_per_day/penalty_amount live on meal_plans, not on
      // meal_plan_subscriptions - meal_plan_days already carries a direct
      // meal_plan_id FK, so that's joined straight to meal_plans rather than
      // via meal_plan_subscriptions (the same column-location mistake was
      // caught and fixed in mealPlanController.js's optOutMealDay earlier).
      pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE d.status = 'opted_out') AS total_optouts,
           COALESCE(SUM(mp.customer_price_per_day) FILTER (WHERE d.status = 'opted_out'), 0) AS total_wallet_credited,
           COUNT(*) FILTER (WHERE d.status = 'no_show') AS total_noshow,
           COALESCE(SUM(mp.penalty_amount) FILTER (WHERE d.status = 'no_show'), 0) AS total_penalty_charged
         FROM meal_plan_days d
         JOIN meal_plan_subscriptions s ON s.id = d.subscription_id
         JOIN meal_plans mp ON mp.id = d.meal_plan_id
         WHERE d.date BETWEEN $1::date AND $2::date
           AND s.payment_status = 'paid'
           AND s.status != 'cancelled'`,
        [from, to]
      ),
      pool.query(
        `WITH sub_agg AS (
           SELECT s.meal_plan_id,
             COUNT(*) AS subscriber_count,
             COALESCE(SUM(s.amount_paid), 0) AS total_revenue,
             COALESCE(SUM(mp2.employee_subsidy_per_day * s.total_days), 0) AS total_employee_subsidy
           FROM meal_plan_subscriptions s
           JOIN meal_plans mp2 ON mp2.id = s.meal_plan_id
           WHERE s.payment_status = 'paid' AND s.status != 'cancelled'
           GROUP BY s.meal_plan_id
         ),
         day_agg AS (
           SELECT d.meal_plan_id,
             COUNT(*) FILTER (WHERE d.status = 'collected') AS collected_count,
             COUNT(*) FILTER (WHERE d.status = 'opted_out') AS opted_out_count,
             COUNT(*) FILTER (WHERE d.status = 'no_show') AS no_show_count,
             COUNT(*) FILTER (WHERE d.status = 'pending') AS pending_count
           FROM meal_plan_days d
           JOIN meal_plan_subscriptions s ON s.id = d.subscription_id
           WHERE d.date BETWEEN $1::date AND $2::date
             AND s.payment_status = 'paid'
             AND s.status != 'cancelled'
           GROUP BY d.meal_plan_id
         )
         SELECT
           mp.id AS plan_id,
           mp.name AS plan_name,
           mp.start_date::text AS start_date,
           mp.end_date::text AS end_date,
           COALESCE(sa.subscriber_count, 0) AS subscriber_count,
           COALESCE(sa.total_revenue, 0) AS total_revenue,
           COALESCE(sa.total_employee_subsidy, 0) AS total_employee_subsidy,
           COALESCE(da.collected_count, 0) AS collected_count,
           COALESCE(da.opted_out_count, 0) AS opted_out_count,
           COALESCE(da.no_show_count, 0) AS no_show_count,
           COALESCE(da.pending_count, 0) AS pending_count
         FROM meal_plans mp
         LEFT JOIN sub_agg sa ON sa.meal_plan_id = mp.id
         LEFT JOIN day_agg da ON da.meal_plan_id = mp.id
         ORDER BY mp.id DESC`,
        [from, to]
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(balance) FILTER (WHERE balance > 0), 0) AS total_positive_balances,
           COALESCE(SUM(balance) FILTER (WHERE balance < 0), 0) AS total_negative_balances,
           COUNT(*) FILTER (WHERE balance < 0) AS users_with_negative
         FROM meal_plan_wallet`
      ),
    ]);

    const s = subSummaryRes.rows[0];
    const o = optoutRes.rows[0];
    const w = walletRes.rows[0];

    res.json({
      from,
      to,
      subscription_summary: {
        total_subscriptions: Number(s.total_subscriptions),
        total_revenue: Number(s.total_revenue),
        total_wallet_used: Number(s.total_wallet_used),
        total_employee_subsidy: Number(s.total_employee_subsidy),
        active_subscriptions: Number(s.active_subscriptions),
        completed_subscriptions: Number(s.completed_subscriptions),
      },
      daily_collection: dailyRes.rows.map((r) => ({
        date: r.date,
        confirmed_count: Number(r.confirmed_count),
        collected_count: Number(r.collected_count),
        opted_out_count: Number(r.opted_out_count),
        no_show_count: Number(r.no_show_count),
        pending_count: Number(r.pending_count),
      })),
      optout_summary: {
        total_optouts: Number(o.total_optouts),
        total_wallet_credited: Number(o.total_wallet_credited),
        total_noshow: Number(o.total_noshow),
        total_penalty_charged: Number(o.total_penalty_charged),
      },
      per_plan_breakdown: perPlanRes.rows.map((r) => {
        const collected = Number(r.collected_count);
        const noShow = Number(r.no_show_count);
        const denom = collected + noShow;
        return {
          plan_id: r.plan_id,
          plan_name: r.plan_name,
          start_date: r.start_date,
          end_date: r.end_date,
          subscriber_count: Number(r.subscriber_count),
          total_revenue: Number(r.total_revenue),
          total_employee_subsidy: Number(r.total_employee_subsidy),
          collected_count: collected,
          opted_out_count: Number(r.opted_out_count),
          no_show_count: noShow,
          pending_count: Number(r.pending_count),
          collection_rate: denom ? Number(((collected / denom) * 100).toFixed(1)) : 0,
        };
      }),
      wallet_overview: {
        total_positive_balances: Number(w.total_positive_balances),
        total_negative_balances: Number(w.total_negative_balances),
        users_with_negative: Number(w.users_with_negative),
      },
    });
  } catch (err) {
    console.error('getMealPlanReport error:', err.message);
    res.status(500).json({ message: 'Could not load meal plan report' });
  }
};

// GET /api/orders/reports/items?from=YYYY-MM-DD&to=YYYY-MM-DD (default: month-to-date)
exports.itemsReport = async (req, res) => {
  const to = req.query.to || todayIST();
  const from = req.query.from || `${to.slice(0, 7)}-01`;
  try {
    const result = await pool.query(
      `SELECT mi.name, mi.category,
              SUM(oi.quantity) AS total_qty,
              SUM(oi.quantity * oi.price::numeric) AS total_revenue,
              AVG(oi.price::numeric) AS avg_price
       FROM order_items oi
       JOIN menu_items mi ON mi.id = oi.menu_item_id
       JOIN orders o ON o.id = oi.order_id
       WHERE o.payment_status IN ('paid', 'paid_counter')
         AND DATE(o.created_at AT TIME ZONE 'Asia/Kolkata') BETWEEN $1 AND $2
       GROUP BY mi.id, mi.name, mi.category
       ORDER BY total_qty DESC`,
      [from, to]
    );
    const items = result.rows.map((r) => ({
      name: r.name,
      category: r.category,
      total_qty: Number(r.total_qty),
      total_revenue: Number(r.total_revenue),
      avg_price: Number(r.avg_price),
    }));
    const totalQty = items.reduce((sum, i) => sum + i.total_qty, 0);
    const totalRevenue = items.reduce((sum, i) => sum + i.total_revenue, 0);
    res.json({ from, to, summary: { totalQty, totalRevenue }, items });
  } catch (err) {
    console.error('itemsReport error:', err.message);
    res.status(500).json({ message: 'Could not load item-wise report' });
  }
};