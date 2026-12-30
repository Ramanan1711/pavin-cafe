const crypto = require('crypto');
const pool = require('../config/db');
// Reused rather than duplicated — picks the live-vs-test Razorpay key pair
// by request origin exactly the way regular food orders already do (see
// paymentController.js); subscription payments need to key off the same
// discriminator or the mobile app and the live web checkout would drift.
const { getRazorpayInstance } = require('./paymentController');

const timingSafeEqual = (a, b) => {
  const ba = Buffer.from(a || '', 'utf8');
  const bb = Buffer.from(b || '', 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

async function getObligatedBalance(db, userId) {
  const today = todayIST();
  const result = await db.query(
    `SELECT COALESCE(SUM(mp.customer_price_per_day * cnt.remaining), 0) AS obligated
     FROM (
       SELECT s.id, s.meal_plan_id, COUNT(d.id) AS remaining
       FROM meal_plan_subscriptions s
       JOIN meal_plan_days d ON d.subscription_id = s.id
       WHERE s.user_id = $1 AND s.status = 'active' AND s.payment_status = 'paid'
         AND d.date >= $2::date
         AND d.status NOT IN ('collected', 'opted_out', 'no_show')
       GROUP BY s.id, s.meal_plan_id
     ) cnt
     JOIN meal_plans mp ON mp.id = cnt.meal_plan_id`,
    [userId, today]
  );
  return Number(result.rows[0].obligated);
}

// Phase 1: admin-only plan management + a read-only view of the wallet
// ledger. Nothing here lets a customer actually subscribe yet — the
// subscription/payment/QR-collection flow is a later phase; the tables for
// it already exist (see the migration) so this phase's data model doesn't
// need to change out from under it.

// node-postgres parses a bare DATE column into a JS Date at local-midnight,
// which then serializes through res.json() as a UTC instant — off by a day
// from the stored calendar date whenever the server's TZ isn't UTC (it's
// IST here). Casting to text sidesteps that entirely; TIME and TIMESTAMPTZ
// columns don't have this problem and are left alone.
const PLAN_COLUMNS = `
  id, name, meal_type,
  start_date::text AS start_date,
  end_date::text AS end_date,
  meal_days::text[] AS meal_days,
  total_days, customer_price_per_day, employee_subsidy_per_day, penalty_amount,
  cutoff_time, description, is_active, created_at,
  subscription_start, subscription_end
`;
const PLAN_COLUMNS_MP = `
  mp.id, mp.name, mp.meal_type,
  mp.start_date::text AS start_date,
  mp.end_date::text AS end_date,
  mp.meal_days::text[] AS meal_days,
  mp.total_days, mp.customer_price_per_day, mp.employee_subsidy_per_day, mp.penalty_amount,
  mp.cutoff_time, mp.description, mp.is_active, mp.created_at,
  mp.subscription_start, mp.subscription_end
`;

exports.createMealPlan = async (req, res) => {
  const {
    name, meal_type = 'lunch', start_date, end_date, meal_days,
    customer_price_per_day, employee_subsidy_per_day,
    penalty_amount, cutoff_time, description,
    subscription_start, subscription_end,
  } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO meal_plans
         (name, meal_type, start_date, end_date, meal_days, total_days,
          customer_price_per_day, employee_subsidy_per_day, penalty_amount, cutoff_time, description,
          subscription_start, subscription_end)
       VALUES ($1, $2, $3, $4, $5::date[], $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING ${PLAN_COLUMNS}`,
      [
        name, meal_type, start_date, end_date, meal_days, meal_days.length,
        customer_price_per_day, employee_subsidy_per_day, penalty_amount, cutoff_time, description,
        subscription_start ?? null, subscription_end ?? null,
      ]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('createMealPlan error:', err.message);
    res.status(500).json({ message: 'Could not create meal plan' });
  }
};

exports.getAllMealPlans = async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${PLAN_COLUMNS_MP}, COUNT(s.id)::int AS subscriber_count
       FROM meal_plans mp
       LEFT JOIN meal_plan_subscriptions s ON s.meal_plan_id = mp.id
       GROUP BY mp.id
       ORDER BY mp.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getAllMealPlans error:', err.message);
    res.status(500).json({ message: 'Could not load meal plans' });
  }
};

exports.getMealPlan = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `SELECT ${PLAN_COLUMNS_MP}, COUNT(s.id)::int AS subscriber_count
       FROM meal_plans mp
       LEFT JOIN meal_plan_subscriptions s ON s.meal_plan_id = mp.id
       WHERE mp.id = $1
       GROUP BY mp.id`,
      [id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Meal plan not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('getMealPlan error:', err.message);
    res.status(500).json({ message: 'Could not load meal plan' });
  }
};

exports.updateMealPlan = async (req, res) => {
  const { id } = req.params;
  const {
    name, meal_type = 'lunch', start_date, end_date, meal_days,
    customer_price_per_day, employee_subsidy_per_day,
    penalty_amount, cutoff_time, description,
    subscription_start, subscription_end,
  } = req.body;
  try {
    const subCount = await pool.query(
      'SELECT COUNT(*)::int AS n FROM meal_plan_subscriptions WHERE meal_plan_id = $1',
      [id]
    );
    if (subCount.rows[0].n > 0) {
      return res.status(409).json({ message: 'Cannot edit a plan that already has subscribers' });
    }

    const result = await pool.query(
      `UPDATE meal_plans
       SET name = $1, meal_type = $2, start_date = $3, end_date = $4, meal_days = $5::date[], total_days = $6,
           customer_price_per_day = $7, employee_subsidy_per_day = $8, penalty_amount = $9,
           cutoff_time = $10, description = $11, subscription_start = $12, subscription_end = $13
       WHERE id = $14
       RETURNING ${PLAN_COLUMNS}`,
      [
        name, meal_type, start_date, end_date, meal_days, meal_days.length,
        customer_price_per_day, employee_subsidy_per_day, penalty_amount, cutoff_time, description,
        subscription_start ?? null, subscription_end ?? null,
        id,
      ]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Meal plan not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('updateMealPlan error:', err.message);
    res.status(500).json({ message: 'Could not update meal plan' });
  }
};

exports.toggleMealPlan = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE meal_plans SET is_active = NOT is_active WHERE id = $1 RETURNING ${PLAN_COLUMNS}`,
      [id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Meal plan not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('toggleMealPlan error:', err.message);
    res.status(500).json({ message: 'Could not update meal plan' });
  }
};

exports.deleteMealPlan = async (req, res) => {
  const { id } = req.params;
  try {
    const subCount = await pool.query(
      'SELECT COUNT(*)::int AS n FROM meal_plan_subscriptions WHERE meal_plan_id = $1',
      [id]
    );
    if (subCount.rows[0].n > 0) {
      return res.status(409).json({ message: 'Cannot delete a plan that already has subscribers' });
    }

    const result = await pool.query('DELETE FROM meal_plans WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) return res.status(404).json({ message: 'Meal plan not found' });
    res.json({ message: 'Meal plan deleted' });
  } catch (err) {
    console.error('deleteMealPlan error:', err.message);
    res.status(500).json({ message: 'Could not delete meal plan' });
  }
};

exports.getPlanSubscriptions = async (req, res) => {
  const { id } = req.params;
  try {
    const planRes = await pool.query(`SELECT ${PLAN_COLUMNS} FROM meal_plans WHERE id = $1`, [id]);
    if (planRes.rows.length === 0) return res.status(404).json({ message: 'Meal plan not found' });

    const subsRes = await pool.query(
      `SELECT s.*, u.name AS customer_name, u.email AS customer_email,
              COALESCE(w.balance, 0) AS wallet_balance
       FROM meal_plan_subscriptions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN meal_plan_wallet w ON w.user_id = s.user_id
       WHERE s.meal_plan_id = $1
       ORDER BY s.created_at DESC`,
      [id]
    );

    const plan = planRes.rows[0];
    const totals = subsRes.rows.reduce(
      (acc, s) => {
        acc.total_revenue += Number(s.amount_paid);
        // The employer's share per subscriber = employee_subsidy_per_day * that subscriber's total_days.
        acc.total_subsidy += Number(plan.employee_subsidy_per_day) * s.total_days;
        return acc;
      },
      { total_revenue: 0, total_subsidy: 0 }
    );

    res.json({
      plan,
      subscriptions: subsRes.rows,
      summary: {
        total_subscribers: subsRes.rows.length,
        total_revenue: totals.total_revenue,
        total_employee_subsidy: totals.total_subsidy,
      },
    });
  } catch (err) {
    console.error('getPlanSubscriptions error:', err.message);
    res.status(500).json({ message: 'Could not load subscribers' });
  }
};

// POST /api/meal-plans/:planId/manual-subscribe — admin only. Backfills a
// subscription for a payment collected outside the normal Razorpay flow
// (cash, bank transfer, or correcting a lost payment) with whatever day
// statuses already happened, rather than forcing the admin to reconstruct
// it by hand in psql the way every one of these has been fixed up to now.
exports.manualAddSubscriber = async (req, res) => {
  const { planId } = req.params;
  const { email, pis_id, phase, floor, department, collected_dates, opted_out_dates, no_show_dates } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const planRes = await client.query(`SELECT ${PLAN_COLUMNS} FROM meal_plans WHERE id = $1`, [planId]);
    const plan = planRes.rows[0];
    if (!plan) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Meal plan not found' });
    }

    const userRes = await client.query('SELECT id, name, email, phone FROM users WHERE email = $1', [email]);
    const user = userRes.rows[0];
    if (!user) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'No user found with that email' });
    }

    const existing = await client.query(
      `SELECT id FROM meal_plan_subscriptions WHERE meal_plan_id = $1 AND user_id = $2 AND status = 'active'`,
      [planId, user.id]
    );
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'This user already has an active subscription on this plan' });
    }

    const pricePerDay = Number(plan.customer_price_per_day);
    const totalDays = plan.total_days;
    const totalAmount = pricePerDay * totalDays;

    const subRes = await client.query(
      `INSERT INTO meal_plan_subscriptions
         (user_id, meal_plan_id, pis_id, floor, department, phase,
          subscriber_name, email, phone,
          total_days, total_amount, amount_paid, payment_status, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'paid','active')
       RETURNING id`,
      [
        user.id, planId, pis_id, floor, department, phase,
        user.name, user.email, user.phone,
        totalDays, totalAmount.toFixed(2), totalAmount.toFixed(2),
      ]
    );
    const subscriptionId = subRes.rows[0].id;

    // Only dates that are actually part of this plan count - a stray date
    // from the request can't create a day row with nothing to attach it to.
    const planDaySet = new Set(plan.meal_days);
    const collectedInPlan = collected_dates.filter((d) => planDaySet.has(d));
    const optedOutInPlan = opted_out_dates.filter((d) => planDaySet.has(d));
    const noShowInPlan = no_show_dates.filter((d) => planDaySet.has(d));
    const specialSet = new Set([...collectedInPlan, ...optedOutInPlan, ...noShowInPlan]);
    const remainingDates = plan.meal_days.filter((d) => !specialSet.has(d));
    // A remaining date already in the past (or today) is confirmed outright -
    // the cron will never reach it. A future date follows the same lifecycle
    // as a normal subscribe: pending now, confirmed by the daily cron once
    // its date actually arrives (matters for opt-out eligibility and QR
    // token exposure, both gated on status === 'pending' until that point).
    const today = todayIST();
    const confirmedDates = remainingDates.filter((d) => d <= today);
    const pendingDates = remainingDates.filter((d) => d > today);

    if (collectedInPlan.length) {
      await client.query(
        `INSERT INTO meal_plan_days (subscription_id, user_id, meal_plan_id, date, status, collected_at)
         SELECT $1, $2, $3, d, 'collected', NOW() FROM unnest($4::date[]) AS d`,
        [subscriptionId, user.id, planId, collectedInPlan]
      );
    }
    if (optedOutInPlan.length) {
      await client.query(
        `INSERT INTO meal_plan_days (subscription_id, user_id, meal_plan_id, date, status, opted_out_at)
         SELECT $1, $2, $3, d, 'opted_out', NOW() FROM unnest($4::date[]) AS d`,
        [subscriptionId, user.id, planId, optedOutInPlan]
      );
    }
    if (noShowInPlan.length) {
      await client.query(
        `INSERT INTO meal_plan_days (subscription_id, user_id, meal_plan_id, date, status)
         SELECT $1, $2, $3, d, 'no_show' FROM unnest($4::date[]) AS d`,
        [subscriptionId, user.id, planId, noShowInPlan]
      );
    }
    if (confirmedDates.length) {
      await client.query(
        `INSERT INTO meal_plan_days (subscription_id, user_id, meal_plan_id, date, status)
         SELECT $1, $2, $3, d, 'confirmed' FROM unnest($4::date[]) AS d`,
        [subscriptionId, user.id, planId, confirmedDates]
      );
    }
    if (pendingDates.length) {
      await client.query(
        `INSERT INTO meal_plan_days (subscription_id, user_id, meal_plan_id, date, status)
         SELECT $1, $2, $3, d, 'pending' FROM unnest($4::date[]) AS d`,
        [subscriptionId, user.id, planId, pendingDates]
      );
    }

    const walletCredit = Number((remainingDates.length * pricePerDay).toFixed(2));
    await client.query('SELECT pg_advisory_xact_lock($1)', [user.id]);
    await client.query(
      'INSERT INTO meal_plan_wallet (user_id, balance) VALUES ($1, 0) ON CONFLICT (user_id) DO NOTHING',
      [user.id]
    );
    const walletUpdateRes = await client.query(
      'UPDATE meal_plan_wallet SET balance = balance + $1, updated_at = NOW() WHERE user_id = $2 RETURNING balance',
      [walletCredit, user.id]
    );
    if (walletCredit > 0) {
      await client.query(
        `INSERT INTO meal_plan_wallet_transactions (user_id, amount, type, reason, subscription_id)
         VALUES ($1, $2, 'credit_subscription', $3, $4)`,
        [user.id, walletCredit, `Meal plan subscription #${subscriptionId} (manual)`, subscriptionId]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({
      subscription_id: subscriptionId,
      user_name: user.name,
      wallet_balance: Number(walletUpdateRes.rows[0].balance),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('manualAddSubscriber error:', err.message);
    res.status(500).json({ message: 'Could not add subscriber' });
  } finally {
    client.release();
  }
};

// GET /api/meal-plans/users/lookup?email= — admin only. Backs the manual-add
// form's on-blur name lookup, without pulling the whole customer list (and
// its per-order aggregates) just to find one email.
exports.lookupUserByEmail = async (req, res) => {
  const { email } = req.query;
  try {
    const result = await pool.query('SELECT id, name, email FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) return res.status(404).json({ message: 'No user found with that email' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('lookupUserByEmail error:', err.message);
    res.status(500).json({ message: 'Could not look up user' });
  }
};

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

exports.getReportSummary = async (req, res) => {
  const { id } = req.params;
  try {
    const planRes = await pool.query(
      'SELECT name, customer_price_per_day, employee_subsidy_per_day, total_days FROM meal_plans WHERE id = $1',
      [id]
    );
    if (planRes.rows.length === 0) return res.status(404).json({ message: 'Meal plan not found' });
    const plan = planRes.rows[0];

    const subsRes = await pool.query(
      `SELECT COUNT(*)::int AS total_subscribers, COALESCE(SUM(amount_paid), 0) AS total_paid
       FROM meal_plan_subscriptions
       WHERE meal_plan_id = $1 AND status != 'cancelled' AND payment_status = 'paid'`,
      [id]
    );
    const { total_subscribers, total_paid } = subsRes.rows[0];

    const pricePerDay = Number(plan.customer_price_per_day);
    const subsidyPerDay = Number(plan.employee_subsidy_per_day);
    const totalDays = plan.total_days;

    res.json({
      plan_name: plan.name,
      total_subscribers,
      total_amount_per_head: pricePerDay * totalDays,
      employer_contribution_per_head: subsidyPerDay * totalDays,
      employee_payable_per_day: pricePerDay,
      total_paid_by_employer: subsidyPerDay * totalDays * total_subscribers,
      total_paid_by_all_users: Number(total_paid),
    });
  } catch (err) {
    console.error('getReportSummary error:', err.message);
    res.status(500).json({ message: 'Could not load summary report' });
  }
};

exports.getReportEmployeeWise = async (req, res) => {
  const { id } = req.params;
  try {
    const planRes = await pool.query(
      'SELECT name, meal_days::text[] AS meal_days FROM meal_plans WHERE id = $1',
      [id]
    );
    if (planRes.rows.length === 0) return res.status(404).json({ message: 'Meal plan not found' });
    const plan = planRes.rows[0];

    const subsRes = await pool.query(
      `SELECT s.id AS subscription_id, s.pis_id, u.name AS employee_name,
              COALESCE(w.balance, 0) AS wallet_balance
       FROM meal_plan_subscriptions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN meal_plan_wallet w ON w.user_id = s.user_id
       WHERE s.meal_plan_id = $1 AND s.status != 'cancelled' AND s.payment_status = 'paid'
       ORDER BY u.name ASC`,
      [id]
    );

    const daysRes = await pool.query(
      `SELECT subscription_id, date::text AS date, status
       FROM meal_plan_days
       WHERE meal_plan_id = $1`,
      [id]
    );
    const statusBySub = {};
    daysRes.rows.forEach((d) => {
      if (!statusBySub[d.subscription_id]) statusBySub[d.subscription_id] = {};
      statusBySub[d.subscription_id][d.date] = d.status;
    });

    const employees = subsRes.rows.map((s) => {
      const days = {};
      plan.meal_days.forEach((date) => {
        days[date] = statusBySub[s.subscription_id]?.[date] || null;
      });
      return {
        name: s.employee_name,
        employee_id: s.pis_id,
        wallet_balance: Number(s.wallet_balance || 0),
        days,
      };
    });

    res.json({ plan_name: plan.name, meal_days: plan.meal_days, employees });
  } catch (err) {
    console.error('getReportEmployeeWise error:', err.message);
    res.status(500).json({ message: 'Could not load employee-wise report' });
  }
};

exports.getReportDayWise = async (req, res) => {
  const { id } = req.params;
  try {
    const planRes = await pool.query(
      'SELECT name, meal_days::text[] AS meal_days, employee_subsidy_per_day FROM meal_plans WHERE id = $1',
      [id]
    );
    if (planRes.rows.length === 0) return res.status(404).json({ message: 'Meal plan not found' });
    const plan = planRes.rows[0];

    const countsRes = await pool.query(
      `SELECT d.date::text AS date,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE d.status = 'collected')::int AS collected,
              COUNT(*) FILTER (WHERE d.status = 'opted_out')::int AS opted_out,
              COUNT(*) FILTER (WHERE d.status = 'no_show')::int AS no_show,
              COUNT(*) FILTER (WHERE COALESCE(w.balance, 0) < 0)::int AS negative_balance
       FROM meal_plan_days d
       JOIN meal_plan_subscriptions s ON s.id = d.subscription_id AND s.status != 'cancelled' AND s.payment_status = 'paid'
       LEFT JOIN meal_plan_wallet w ON w.user_id = d.user_id
       WHERE d.meal_plan_id = $1
       GROUP BY d.date`,
      [id]
    );
    const countsByDate = {};
    countsRes.rows.forEach((r) => { countsByDate[r.date] = r; });

    const subsidyPerDay = Number(plan.employee_subsidy_per_day);
    const days = plan.meal_days.map((date) => {
      const c = countsByDate[date] || { total: 0, collected: 0, opted_out: 0, no_show: 0, negative_balance: 0 };
      return {
        date,
        total: c.total,
        collected: c.collected,
        opted_out: c.opted_out,
        no_show: c.no_show,
        negative_balance: c.negative_balance,
        employer_amount: subsidyPerDay * c.collected,
      };
    });

    res.json({ plan_name: plan.name, employee_subsidy_per_day: plan.employee_subsidy_per_day, days });
  } catch (err) {
    console.error('getReportDayWise error:', err.message);
    res.status(500).json({ message: 'Could not load day-wise report' });
  }
};

const MONTH_PARAM_RE = /^\d{4}-\d{2}$/;
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const formatMonthLabel = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES[m - 1] || ym} ${y} — Month Plan`;
};

// GET /api/meal-plans/reports/all/summary — admin. Grand totals across every
// plan (or all plans starting in ?month=YYYY-MM), plus a per-plan breakdown.
exports.getReportSummaryAll = async (req, res) => {
  const month = MONTH_PARAM_RE.test(req.query.month || '') ? req.query.month : null;
  try {
    const params = month ? [month] : [];
    const result = await pool.query(
      `SELECT mp.id, mp.name, mp.customer_price_per_day, mp.employee_subsidy_per_day, mp.total_days,
              COUNT(s.id)::int AS total_subscribers,
              COALESCE(SUM(s.amount_paid), 0) AS total_paid
       FROM meal_plans mp
       LEFT JOIN meal_plan_subscriptions s ON s.meal_plan_id = mp.id AND s.status != 'cancelled' AND s.payment_status = 'paid'
       ${month ? "WHERE to_char(mp.start_date, 'YYYY-MM') = $1" : ''}
       GROUP BY mp.id, mp.name, mp.customer_price_per_day, mp.employee_subsidy_per_day, mp.total_days
       ORDER BY mp.created_at DESC`,
      params
    );

    const plans = result.rows.map((p) => {
      const subsidyPerDay = Number(p.employee_subsidy_per_day);
      const pricePerDay = Number(p.customer_price_per_day);
      return {
        plan_id: p.id,
        plan_name: p.name,
        total_subscribers: p.total_subscribers,
        total_amount_per_head: pricePerDay * p.total_days,
        employer_contribution_per_head: subsidyPerDay * p.total_days,
        employee_payable_per_day: pricePerDay,
        total_paid_by_employer: subsidyPerDay * p.total_days * p.total_subscribers,
        total_paid_by_all_users: Number(p.total_paid),
      };
    });

    const grandTotals = plans.reduce(
      (acc, p) => {
        acc.total_subscribers += p.total_subscribers;
        acc.total_paid_by_employer += p.total_paid_by_employer;
        acc.total_paid_by_all_users += p.total_paid_by_all_users;
        return acc;
      },
      { total_subscribers: 0, total_paid_by_employer: 0, total_paid_by_all_users: 0 }
    );

    res.json({
      plan_name: month ? formatMonthLabel(month) : 'All Plans',
      plans,
      grand_totals: grandTotals,
    });
  } catch (err) {
    console.error('getReportSummaryAll error:', err.message);
    res.status(500).json({ message: 'Could not load combined summary report' });
  }
};

// GET /api/meal-plans/reports/all/employee-wise — admin. Different plans run
// different date ranges, so a unified day-by-day grid doesn't make sense
// across plans - one row per subscriber with totals instead.
exports.getReportEmployeeWiseAll = async (req, res) => {
  const month = MONTH_PARAM_RE.test(req.query.month || '') ? req.query.month : null;
  try {
    const params = month ? [month] : [];
    const result = await pool.query(
      `SELECT s.id AS subscription_id, s.pis_id, u.name AS employee_name, mp.name AS plan_name,
              COALESCE(w.balance, 0) AS wallet_balance,
              COUNT(*) FILTER (WHERE d.status = 'collected')::int AS collected,
              COUNT(*) FILTER (WHERE d.status = 'opted_out')::int AS opted_out,
              COUNT(*) FILTER (WHERE d.status = 'no_show')::int AS no_show,
              COUNT(*) FILTER (WHERE d.status IN ('pending', 'confirmed'))::int AS pending
       FROM meal_plan_subscriptions s
       JOIN users u ON u.id = s.user_id
       JOIN meal_plans mp ON mp.id = s.meal_plan_id
       LEFT JOIN meal_plan_wallet w ON w.user_id = s.user_id
       LEFT JOIN meal_plan_days d ON d.subscription_id = s.id
       WHERE s.status != 'cancelled' AND s.payment_status = 'paid'
         ${month ? "AND to_char(mp.start_date, 'YYYY-MM') = $1" : ''}
       GROUP BY s.id, s.pis_id, u.name, mp.name, w.balance
       ORDER BY u.name ASC`,
      params
    );
    res.json({
      plan_name: month ? formatMonthLabel(month) : 'All Plans',
      employees: result.rows,
    });
  } catch (err) {
    console.error('getReportEmployeeWiseAll error:', err.message);
    res.status(500).json({ message: 'Could not load combined employee-wise report' });
  }
};

// GET /api/meal-plans/reports/all/day-wise — admin. Grouped by calendar date
// across every plan at once (or all plans starting in ?month=YYYY-MM).
exports.getReportDayWiseAll = async (req, res) => {
  const month = MONTH_PARAM_RE.test(req.query.month || '') ? req.query.month : null;
  try {
    const params = month ? [month] : [];
    const result = await pool.query(
      `SELECT d.date::text AS date,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE d.status = 'collected')::int AS collected,
              COUNT(*) FILTER (WHERE d.status = 'opted_out')::int AS opted_out,
              COUNT(*) FILTER (WHERE d.status = 'no_show')::int AS no_show,
              COUNT(*) FILTER (WHERE COALESCE(w.balance, 0) < 0)::int AS negative_balance,
              COALESCE(SUM(mp.employee_subsidy_per_day) FILTER (WHERE d.status = 'collected'), 0) AS employer_amount
       FROM meal_plan_days d
       JOIN meal_plan_subscriptions s ON s.id = d.subscription_id AND s.status != 'cancelled' AND s.payment_status = 'paid'
       JOIN meal_plans mp ON mp.id = d.meal_plan_id
       LEFT JOIN meal_plan_wallet w ON w.user_id = d.user_id
       ${month ? "WHERE to_char(mp.start_date, 'YYYY-MM') = $1" : ''}
       GROUP BY d.date
       ORDER BY d.date ASC`,
      params
    );
    res.json({
      plan_name: month ? formatMonthLabel(month) : 'All Plans',
      days: result.rows,
    });
  } catch (err) {
    console.error('getReportDayWiseAll error:', err.message);
    res.status(500).json({ message: 'Could not load combined day-wise report' });
  }
};

exports.getWalletOverview = async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT w.user_id, u.name AS customer_name, u.email AS customer_email,
              sub.pis_id, w.balance, w.updated_at
       FROM meal_plan_wallet w
       JOIN users u ON u.id = w.user_id
       LEFT JOIN LATERAL (
         SELECT s.pis_id
         FROM meal_plan_subscriptions s
         WHERE s.user_id = w.user_id AND s.pis_id IS NOT NULL
         ORDER BY s.created_at DESC
         LIMIT 1
       ) sub ON true
       ORDER BY w.balance ASC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getWalletOverview error:', err.message);
    res.status(500).json({ message: 'Could not load wallet overview' });
  }
};

// POST /api/meal-plans/admin/wallet-adjust — admin only.
exports.adjustUserWallet = async (req, res) => {
  const userId = Number(req.body.user_id);
  const mode = String(req.body.mode || '').trim();
  const amount = Number(req.body.amount);
  const reason = String(req.body.reason || '').trim();

  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ message: 'Valid user_id is required' });
  }
  if (!['add', 'deduct', 'set'].includes(mode)) {
    return res.status(400).json({ message: 'mode must be add, deduct, or set' });
  }
  if (!Number.isFinite(amount) || (mode === 'set' ? false : amount <= 0)) {
    return res.status(400).json({ message: 'Enter a valid amount' });
  }
  if (!reason) {
    return res.status(400).json({ message: 'Reason is required for audit trail' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [userId]);
    await client.query(
      'INSERT INTO meal_plan_wallet (user_id, balance) VALUES ($1, 0) ON CONFLICT (user_id) DO NOTHING',
      [userId]
    );
    const curRes = await client.query(
      'SELECT balance FROM meal_plan_wallet WHERE user_id = $1 FOR UPDATE',
      [userId]
    );
    const previousBalance = Number(curRes.rows[0].balance);

    let delta = 0;
    if (mode === 'add') delta = amount;
    else if (mode === 'deduct') delta = -amount;
    else delta = amount - previousBalance;
    delta = Number(delta.toFixed(2));

    const updRes = await client.query(
      'UPDATE meal_plan_wallet SET balance = balance + $1, updated_at = NOW() WHERE user_id = $2 RETURNING balance',
      [delta, userId]
    );
    const newBalance = Number(updRes.rows[0].balance);

    const txType = delta >= 0 ? 'credit_adjustment' : 'debit_adjustment';
    await client.query(
      `INSERT INTO meal_plan_wallet_transactions (user_id, amount, type, reason)
       VALUES ($1, $2, $3, $4)`,
      [userId, delta, txType, `Admin adjustment: ${reason}`]
    );

    await client.query('COMMIT');
    res.json({ user_id: userId, previous_balance: previousBalance, balance: newBalance, delta });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('adjustUserWallet error:', err.message);
    res.status(500).json({ message: 'Could not adjust wallet balance' });
  } finally {
    client.release();
  }
};

// GET /api/meal-plans/admin/subscriptions/:subId/days — admin only.
exports.getSubscriptionDaysAdmin = async (req, res) => {
  const subId = Number(req.params.subId);
  if (!Number.isInteger(subId) || subId <= 0) {
    return res.status(400).json({ message: 'Invalid subscription ID' });
  }
  try {
    const result = await pool.query(
      `SELECT id, date::text AS date, status, collected_at, opted_out_at
       FROM meal_plan_days
       WHERE subscription_id = $1
       ORDER BY date ASC`,
      [subId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getSubscriptionDaysAdmin error:', err.message);
    res.status(500).json({ message: 'Could not load subscription days' });
  }
};

// PATCH /api/meal-plans/admin/days/:dayId/status — admin only.
exports.overrideMealDayStatus = async (req, res) => {
  const dayId = Number(req.params.dayId);
  const status = String(req.body.status || '').trim();
  const allowed = ['pending', 'confirmed', 'collected', 'opted_out', 'no_show'];

  if (!Number.isInteger(dayId) || dayId <= 0) {
    return res.status(400).json({ message: 'Invalid day ID' });
  }
  if (!allowed.includes(status)) {
    return res.status(400).json({ message: `status must be one of: ${allowed.join(', ')}` });
  }

  try {
    const result = await pool.query(
      `UPDATE meal_plan_days
       SET status = $1,
           collected_at = CASE WHEN $1 = 'collected' THEN COALESCE(collected_at, NOW()) ELSE NULL END,
           opted_out_at = CASE WHEN $1 = 'opted_out' THEN COALESCE(opted_out_at, NOW()) ELSE NULL END
       WHERE id = $2
       RETURNING id, date::text AS date, status, collected_at, opted_out_at`,
      [status, dayId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Meal day not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('overrideMealDayStatus error:', err.message);
    res.status(500).json({ message: 'Could not update meal day status' });
  }
};

// ---------------------------------------------------------------------------
// Phase 2: customer-facing subscribe/pay/track flow.
// ---------------------------------------------------------------------------

// GET /api/meal-plans/available — auth, any role.
exports.getAvailablePlans = async (req, res) => {
  const userId = req.user.id;
  try {
    const result = await pool.query(
      `SELECT ${PLAN_COLUMNS_MP},
              sub.id AS my_subscription_id,
              sub.status AS my_subscription_status,
              sub.payment_status AS my_subscription_payment_status
       FROM meal_plans mp
       LEFT JOIN meal_plan_subscriptions sub
         ON sub.meal_plan_id = mp.id AND sub.user_id = $1 AND sub.payment_status = 'paid'
       WHERE mp.is_active = true
         AND (mp.subscription_start IS NULL OR NOW() >= mp.subscription_start)
         AND (mp.subscription_end IS NULL OR NOW() <= mp.subscription_end)
       ORDER BY mp.start_date ASC`,
      [userId]
    );
    res.json(result.rows.map((r) => ({
      ...r,
      cutoff_label: formatCutoff12h(r.cutoff_time),
    })));
  } catch (err) {
    console.error('getAvailablePlans error:', err.message);
    res.status(500).json({ message: 'Could not load available meal plans' });
  }
};

// POST /api/meal-plans/:id/subscribe — auth, customer.
exports.subscribeMealPlan = async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;
  const { name, email, phone, phase, pis_id, building, floor, department, wallet_used } = req.body;
  const requestedWalletUse = Number(wallet_used || 0);
  if (!Number.isFinite(requestedWalletUse) || requestedWalletUse < 0) {
    return res.status(400).json({ message: 'Invalid wallet_used amount' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Same reason as placeOrder: closes the double-tap/double-submit window
    // a customer clicking Subscribe twice could otherwise race through.
    await client.query('SELECT pg_advisory_xact_lock($1)', [userId]);

    const planRes = await client.query('SELECT * FROM meal_plans WHERE id = $1 AND is_active = true FOR UPDATE', [id]);
    const plan = planRes.rows[0];
    if (!plan) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Meal plan not found or inactive' });
    }

    const now = new Date();
    if (plan.subscription_start && now < new Date(plan.subscription_start)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'The subscription window for this plan has not opened yet' });
    }
    if (plan.subscription_end && now > new Date(plan.subscription_end)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'The subscription window for this plan has closed' });
    }

    const existing = await client.query(
      'SELECT id, payment_status, razorpay_order_id FROM meal_plan_subscriptions WHERE meal_plan_id = $1 AND user_id = $2',
      [id, userId]
    );
    if (existing.rows.length > 0) {
      if (existing.rows[0].payment_status === 'paid') {
        await client.query('ROLLBACK');
        return res.status(409).json({ message: 'You are already subscribed to this plan' });
      }
      // A prior attempt never completed payment (abandoned/failed Razorpay
      // checkout) - normally safe to clear and let them retry, same as
      // cancelAbandonedOrders does for regular orders. But Razorpay can
      // capture a payment moments before the client fails to deliver the
      // verify-payment call (dropped network, app closed right after the
      // success screen) - deleting that row would orphan a real payment
      // with nothing in our system to show for it. Check with Razorpay
      // before trusting "not paid" in our own DB.
      const priorOrderId = existing.rows[0].razorpay_order_id;
      if (priorOrderId) {
        const rzpCheck = getRazorpayInstance(req);
        const priorPayments = await rzpCheck.instance.orders.fetchPayments(priorOrderId);
        const wasCaptured = priorPayments.items.some((p) => p.status === 'captured');
        if (wasCaptured) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            message: 'A previous payment for this plan was received but not applied to your account. Please contact support to resolve this before subscribing again.',
          });
        }
      }
      await client.query('DELETE FROM meal_plan_days WHERE subscription_id = $1', [existing.rows[0].id]);
      await client.query('DELETE FROM meal_plan_subscriptions WHERE id = $1', [existing.rows[0].id]);
    }

    // Block subscription if customer already has an active plan overlapping these dates
    const planDays = plan.meal_days; // array of date strings
    const firstDay = planDays[0];
    const lastDay = planDays[planDays.length - 1];
    const overlapCheck = await client.query(
      `SELECT s.id FROM meal_plan_subscriptions s
       JOIN meal_plan_days d ON d.subscription_id = s.id
       WHERE s.user_id = $1
         AND s.status = 'active'
         AND s.payment_status = 'paid'
         AND d.date BETWEEN $2 AND $3
       LIMIT 1`,
      [userId, firstDay, lastDay]
    );
    if (overlapCheck.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'You already have an active meal plan for these dates' });
    }

    const totalAmount = Number(plan.customer_price_per_day) * plan.total_days;

    const walletRes = await client.query('SELECT balance FROM meal_plan_wallet WHERE user_id = $1 FOR UPDATE', [userId]);
    const walletBalance = walletRes.rows.length ? Number(walletRes.rows[0].balance) : 0;

    // If wallet is negative (debt from penalties), customer must pay the debt
    // on top of the plan cost. E.g. wallet = -45, plan = 700 → must pay 745.
    const debt = walletBalance < 0 ? Math.abs(walletBalance) : 0;
    const effectivePlanCost = totalAmount + debt;

    // The wallet is one shared pool per user, not one per subscription - a
    // customer can be active on multiple non-overlapping plans at once, each
    // still owed its own remaining (uncollected, non-opted-out) days out of
    // that same balance. Money already obligated to another active plan
    // can't also be handed to this one, or the pool runs short later for
    // whichever plan's day comes up once it's drained.
    const obligatedToOtherPlans = await getObligatedBalance(client, userId);
    const availableWalletBalance = Math.max(walletBalance - obligatedToOtherPlans, 0);

    if (requestedWalletUse > availableWalletBalance) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'wallet_used exceeds your available wallet balance' });
    }
    if (requestedWalletUse > totalAmount) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'wallet_used cannot exceed the plan cost' });
    }

    // Amount customer must pay = plan cost + any debt - wallet used
    const amountPaid = Number((effectivePlanCost - requestedWalletUse).toFixed(2));
    const fullyCoveredByWallet = amountPaid === 0;

    const subRes = await client.query(
      `INSERT INTO meal_plan_subscriptions
         (user_id, meal_plan_id, pis_id, building, floor, department,
          subscriber_name, email, phone, phase,
          total_days, total_amount, wallet_used, amount_paid, payment_status, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING *`,
      [
        userId, id, pis_id, building || null, floor, department || null,
        name, email, phone, phase,
        plan.total_days, totalAmount.toFixed(2), requestedWalletUse.toFixed(2), amountPaid.toFixed(2),
        fullyCoveredByWallet ? 'paid' : 'pending',
        fullyCoveredByWallet ? 'active' : 'pending',
      ]
    );
    const subscription = subRes.rows[0];

    // Reserve the calendar — same spirit as stock reservation on a regular
    // order: happens at creation, not after payment confirms. One bulk
    // insert via unnest instead of a round trip per day.
    await client.query(
      `INSERT INTO meal_plan_days (subscription_id, user_id, meal_plan_id, date)
       SELECT $1, $2, $3, d FROM unnest($4::date[]) AS d`,
      [subscription.id, userId, id, plan.meal_days]
    );

    let razorpay = null;
    if (fullyCoveredByWallet) {
      // No wallet mutation here: the existing balance already covers the
      // cost and is spent down naturally by scanMealDay as each meal is
      // collected. Debiting it again here would double-charge the customer.
    } else {
      const rzp = getRazorpayInstance(req);
      const rzpOrder = await rzp.instance.orders.create({
        amount: Math.round(amountPaid * 100),
        currency: 'INR',
        receipt: `mealplan_sub_${subscription.id}`,
        notes: { subscription_id: String(subscription.id), user_id: String(userId) },
      });
      await client.query('UPDATE meal_plan_subscriptions SET razorpay_order_id = $1 WHERE id = $2', [rzpOrder.id, subscription.id]);
      razorpay = { razorpay_order_id: rzpOrder.id, amount: rzpOrder.amount, currency: rzpOrder.currency, key_id: rzp.keyId };
    }

    await client.query('COMMIT');
    res.status(201).json({
      subscription: { ...subscription, total_amount: totalAmount.toFixed(2), amount_paid: amountPaid.toFixed(2) },
      razorpay,
      activated: fullyCoveredByWallet,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('subscribeMealPlan error:', err.message);
    res.status(500).json({ message: 'Could not subscribe to meal plan' });
  } finally {
    client.release();
  }
};

// POST /api/meal-plans/subscriptions/:id/verify-payment — auth, customer.
exports.verifyMealPlanPayment = async (req, res) => {
  const { id } = req.params;
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  const userId = req.user.id;
  const rzp = getRazorpayInstance(req);

  try {
    const subRes = await pool.query(
      'SELECT * FROM meal_plan_subscriptions WHERE id = $1 AND user_id = $2',
      [id, userId]
    );
    const subscription = subRes.rows[0];
    if (!subscription) return res.status(404).json({ message: 'Subscription not found' });

    if (subscription.razorpay_order_id !== razorpay_order_id) {
      return res.status(400).json({ message: 'Payment does not match this subscription' });
    }

    const expected = crypto
      .createHmac('sha256', rzp.keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');
    if (!timingSafeEqual(expected, razorpay_signature)) {
      return res.status(400).json({ message: 'Payment verification failed' });
    }

    const rzpOrder = await rzp.instance.orders.fetch(razorpay_order_id);
    const expectedPaise = Math.round(Number(subscription.amount_paid) * 100);
    if (rzpOrder.amount_paid < expectedPaise || rzpOrder.status !== 'paid') {
      return res.status(400).json({ message: 'Payment not completed' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query(
        `UPDATE meal_plan_subscriptions
         SET payment_status = 'paid', status = 'active', razorpay_payment_id = $1
         WHERE id = $2 AND payment_status <> 'paid'
         RETURNING id`,
        [razorpay_payment_id, id]
      );
      // Only credit on the transition into 'paid' — a retried/duplicate verify
      // call on an already-paid subscription must not credit the wallet twice.
      if (updated.rows.length > 0 && Number(subscription.amount_paid) > 0) {
        await client.query(
          'INSERT INTO meal_plan_wallet (user_id, balance) VALUES ($1, 0) ON CONFLICT (user_id) DO NOTHING',
          [userId]
        );
        await client.query(
          'UPDATE meal_plan_wallet SET balance = balance + $1, updated_at = NOW() WHERE user_id = $2',
          [subscription.amount_paid, userId]
        );
        await client.query(
          `INSERT INTO meal_plan_wallet_transactions (user_id, amount, type, reason, subscription_id)
           VALUES ($1, $2, 'credit_subscription', $3, $4)`,
          [userId, Number(subscription.amount_paid), `Meal plan subscription #${id}`, id]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    res.json({ success: true, message: 'Payment verified' });
  } catch (err) {
    console.error('verifyMealPlanPayment error:', err.message);
    res.status(500).json({ message: 'Payment verification failed' });
  }
};

// GET /api/meal-plans/my-subscriptions — auth, customer.
exports.getMySubscriptions = async (req, res) => {
  const userId = req.user.id;
  try {
    const subsRes = await pool.query(
      `SELECT
         s.id, s.pis_id, s.building, s.floor, s.department,
         s.total_days AS subscribed_days, s.total_amount, s.wallet_used, s.amount_paid,
         s.payment_status, s.status, s.created_at AS subscribed_at,
         mp.id AS meal_plan_id, mp.name AS plan_name, mp.meal_type,
         mp.start_date::text AS start_date,
         mp.end_date::text AS end_date,
         mp.customer_price_per_day, mp.employee_subsidy_per_day
       FROM meal_plan_subscriptions s
       JOIN meal_plans mp ON mp.id = s.meal_plan_id
       WHERE s.user_id = $1 AND s.payment_status = 'paid'
       ORDER BY s.created_at DESC`,
      [userId]
    );

    const subIds = subsRes.rows.map((s) => s.id);
    const daysRes = subIds.length
      ? await pool.query(
          `SELECT id, subscription_id, date::text AS date, status, qr_token
           FROM meal_plan_days WHERE subscription_id = ANY($1::int[]) ORDER BY date ASC`,
          [subIds]
        )
      : { rows: [] };

    const walletRes = await pool.query('SELECT balance FROM meal_plan_wallet WHERE user_id = $1', [userId]);
    const walletBalance = walletRes.rows.length ? Number(walletRes.rows[0].balance) : 0;

    const subscriptions = subsRes.rows.map((s) => {
      const hasSufficientBalance = walletBalance >= Number(s.customer_price_per_day);
      const days = daysRes.rows
        .filter((d) => d.subscription_id === s.id)
        .map((d) => {
          const allowQr =
            d.status === 'collected' ||
            (d.status === 'confirmed' && s.status === 'active' && hasSufficientBalance);
          return {
            ...d,
            qr_token: allowQr ? d.qr_token : null,
          };
        });
      return {
        ...s,
        days,
        days_remaining: days.filter((d) => d.status === 'pending' || d.status === 'confirmed').length,
        days_completed: days.filter((d) => d.status === 'collected').length,
        days_opted_out: days.filter((d) => d.status === 'opted_out').length,
      };
    });

    res.json({
      subscriptions,
      wallet_balance: walletRes.rows.length ? Number(walletRes.rows[0].balance) : 0,
    });
  } catch (err) {
    console.error('getMySubscriptions error:', err.message);
    res.status(500).json({ message: 'Could not load your subscriptions' });
  }
};

exports.getObligatedBalance = getObligatedBalance;

// GET /api/meal-plans/my-wallet — auth, customer.
exports.getMyWallet = async (req, res) => {
  const userId = req.user.id;
  try {
    const walletRes = await pool.query('SELECT balance, updated_at FROM meal_plan_wallet WHERE user_id = $1', [userId]);
    const txRes = await pool.query(
      `SELECT id, amount, type, reason, created_at FROM meal_plan_wallet_transactions WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    );
    const balance = walletRes.rows.length ? Number(walletRes.rows[0].balance) : 0;
    const obligated = await getObligatedBalance(pool, userId);
    res.json({
      balance,
      available_balance: Math.max(balance - obligated, 0),
      transactions: txRes.rows,
    });
  } catch (err) {
    console.error('getMyWallet error:', err.message);
    res.status(500).json({ message: 'Could not load your wallet' });
  }
};

// POST /api/meal-plans/my-wallet/recharge — auth, customer (disabled).
exports.rechargeWallet = async (_req, res) => {
  return res.status(403).json({
    message: 'Wallet recharge is currently disabled. Please subscribe to a meal plan under Available Plans.',
  });
};

exports._disabledRechargeWalletBody = async (req, res) => {
  const userId = req.user.id;
  const amount = Number(Number(req.body.amount).toFixed(2));
  try {
    const rzp = getRazorpayInstance(req);
    const rzpOrder = await rzp.instance.orders.create({
      amount: Math.round(amount * 100),
      currency: 'INR',
      receipt: `wallet_topup_${userId}_${Date.now()}`,
      notes: { user_id: String(userId), type: 'wallet_recharge' },
    });
    res.status(201).json({
      razorpay_order_id: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      key_id: rzp.keyId,
    });
  } catch (err) {
    console.error('rechargeWallet error:', err.message);
    res.status(500).json({ message: 'Could not initiate wallet recharge' });
  }
};

// POST /api/meal-plans/my-wallet/verify-recharge — auth, customer.
exports.verifyWalletRecharge = async (req, res) => {
  const userId = req.user.id;
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  const rzp = getRazorpayInstance(req);
  try {
    const expected = crypto
      .createHmac('sha256', rzp.keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');
    if (!timingSafeEqual(expected, razorpay_signature)) {
      return res.status(400).json({ message: 'Payment verification failed' });
    }

    const rzpOrder = await rzp.instance.orders.fetch(razorpay_order_id);
    if (rzpOrder.status !== 'paid' || rzpOrder.amount_paid <= 0) {
      return res.status(400).json({ message: 'Payment not completed' });
    }
    if (rzpOrder.notes?.type !== 'wallet_recharge' || rzpOrder.notes?.user_id !== String(userId)) {
      return res.status(400).json({ message: 'Payment does not match this user' });
    }

    const creditAmount = Number((rzpOrder.amount_paid / 100).toFixed(2));
    const reason = `Wallet recharge (${razorpay_order_id})`;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [userId]);

      const dupCheck = await client.query(
        `SELECT id FROM meal_plan_wallet_transactions WHERE user_id = $1 AND type = 'credit_recharge' AND reason = $2`,
        [userId, reason]
      );
      if (dupCheck.rows.length === 0) {
        await client.query(
          'INSERT INTO meal_plan_wallet (user_id, balance) VALUES ($1, 0) ON CONFLICT (user_id) DO NOTHING',
          [userId]
        );
        await client.query('SELECT balance FROM meal_plan_wallet WHERE user_id = $1 FOR UPDATE', [userId]);
        await client.query(
          'UPDATE meal_plan_wallet SET balance = balance + $1, updated_at = NOW() WHERE user_id = $2',
          [creditAmount, userId]
        );
        await client.query(
          `INSERT INTO meal_plan_wallet_transactions (user_id, amount, type, reason)
           VALUES ($1, $2, 'credit_recharge', $3)`,
          [userId, creditAmount, reason]
        );
      }
      const walletRes = await client.query('SELECT balance FROM meal_plan_wallet WHERE user_id = $1', [userId]);
      const balance = walletRes.rows.length ? Number(walletRes.rows[0].balance) : 0;
      const obligated = await getObligatedBalance(client, userId);
      await client.query('COMMIT');
      res.json({
        success: true,
        balance,
        available_balance: Math.max(balance - obligated, 0),
      });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('verifyWalletRecharge error:', err.message);
    res.status(500).json({ message: 'Could not verify wallet recharge' });
  }
};

// ---------------------------------------------------------------------------
// Phase 3: daily opt-out, QR collection, and the cron jobs that drive the
// pending -> confirmed -> collected/no_show lifecycle. IST calendar dates
// throughout, computed the same way the rest of this app already does (see
// reportController.js's todayIST) — never via toISOString() directly on
// "now", which silently shifts a day once the server isn't on UTC.
// ---------------------------------------------------------------------------

const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const addDaysIST = (dateStr, n) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
};
const nowHHMM_IST = () =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
const normalizeCutoffHHMM = (raw) => {
  const m = String(raw || '').trim().match(/^(\d{2}:\d{2})/);
  return m ? m[1] : null;
};

const formatCutoff12h = (hhmm) => {
  const clean = normalizeCutoffHHMM(hhmm);
  if (!clean) return 'cutoff';
  const [hStr, mStr] = clean.split(':');
  const h = Number(hStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
};

// Full IST wall-clock as a zero-padded "YYYY-MM-DDTHH:MM:SS" string - lets a
// window spanning midnight (today 12:00 -> tomorrow <plan cutoff_time>) be
// checked with a plain lexicographic compare, same trick nowHHMM_IST uses.
const nowDateTimeIST = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`;
};
const TOMORROW_OPT_OUT_OPEN = '12:00';
// Opt-out for `dayDate` opens at 12:00 IST the day before and closes at that
// plan's own `cutoff_time` IST on `dayDate` itself (no hardcoded cutoff).
const inTomorrowOptOutWindow = (dayDate, cutoffHHMM) => {
  const cutoff = normalizeCutoffHHMM(cutoffHHMM);
  if (!cutoff) return false;
  const now = nowDateTimeIST();
  const windowStart = `${addDaysIST(dayDate, -1)}T${TOMORROW_OPT_OUT_OPEN}:00`;
  const windowEnd = `${dayDate}T${cutoff}:00`;
  return now >= windowStart && now < windowEnd;
};

// GET /api/meal-plans/today-meal — auth, customer.
exports.getTodayMeal = async (req, res) => {
  const userId = req.user.id;
  try {
    const today = todayIST();
    const tomorrow = addDaysIST(today, 1);

    const [result, penaltyRes] = await Promise.all([
      pool.query(
        `SELECT d.id, d.date::text AS date, d.status, d.qr_token,
                d.subscription_id, mp.name AS plan_name, mp.meal_type,
                mp.cutoff_time::text AS cutoff_time,
                mp.penalty_amount,
                mp.customer_price_per_day,
                COALESCE(w.balance, 0) AS wallet_balance
         FROM meal_plan_days d
         JOIN meal_plan_subscriptions s ON s.id = d.subscription_id
         JOIN meal_plans mp ON mp.id = d.meal_plan_id
         LEFT JOIN meal_plan_wallet w ON w.user_id = d.user_id
         WHERE d.user_id = $1
           AND d.date IN ($2::date, $3::date)
           AND s.payment_status = 'paid'
           AND s.status = 'active'
         ORDER BY d.date ASC, mp.meal_type DESC`,
        [userId, today, tomorrow]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS no_show_count,
                COALESCE(SUM(ABS(amount)), 0)::numeric(12,2) AS no_show_total
         FROM meal_plan_wallet_transactions
         WHERE user_id = $1 AND type = 'debit_penalty'`,
        [userId]
      ),
    ]);

    const noShowCount = Number(penaltyRes.rows[0]?.no_show_count || 0);
    const noShowTotal = Number(penaltyRes.rows[0]?.no_show_total || 0);
    const nowHHMM = nowHHMM_IST();
    const shape = (row) => {
      if (!row) return null;
      const mealPrice = Number(row.customer_price_per_day);
      const penaltyAmount = Number(row.penalty_amount || 0);
      const walletBalance = Number(row.wallet_balance || 0);
      const hasSufficientBalance = walletBalance >= mealPrice;
      const allowQr = row.status === 'collected' || (row.status === 'confirmed' && hasSufficientBalance);
      const cutoffHHMM = normalizeCutoffHHMM(row.cutoff_time);
      const beforeCutoff = Boolean(cutoffHHMM && nowHHMM < cutoffHHMM);
      return {
        id: row.id,
        date: row.date,
        status: row.status,
        plan_name: row.plan_name,
        meal_type: row.meal_type || 'lunch',
        subscription_id: row.subscription_id,
        cutoff_time: cutoffHHMM,
        cutoff_label: formatCutoff12h(cutoffHHMM),
        penalty_amount: penaltyAmount,
        low_wallet_for_penalty: penaltyAmount > 0 && walletBalance < penaltyAmount,
        no_show_count: noShowCount,
        no_show_total: noShowTotal,
        meal_price: mealPrice,
        wallet_balance: walletBalance,
        insufficient_balance: !hasSufficientBalance,
        // Never hand out qr_token if wallet balance is negative or below meal price.
        qr_token: allowQr ? row.qr_token : null,
        can_opt_out:
          row.status === 'pending' &&
          (row.date === today ? beforeCutoff : row.date === tomorrow && inTomorrowOptOutWindow(row.date, cutoffHHMM)),
      };
    };

    const todayMeals = result.rows.filter((r) => r.date === today).map(shape);
    const tomorrowMeals = result.rows.filter((r) => r.date === tomorrow).map(shape);
    res.json({
      today: todayMeals[0] || null,
      tomorrow: tomorrowMeals[0] || null,
      today_meals: todayMeals,
      tomorrow_meals: tomorrowMeals,
      no_show_count: noShowCount,
      no_show_total: noShowTotal,
    });
  } catch (err) {
    console.error('getTodayMeal error:', err.message);
    res.status(500).json({ message: "Could not load today's meal" });
  }
};

// POST /api/meal-plans/days/:id/opt-out — auth, customer.
exports.optOutMealDay = async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [userId]);

    const dayRes = await client.query(
      `SELECT d.id, d.date::text AS date, d.status, mp.customer_price_per_day,
              mp.cutoff_time::text AS cutoff_time
       FROM meal_plan_days d
       JOIN meal_plans mp ON mp.id = d.meal_plan_id
       WHERE d.id = $1 AND d.user_id = $2
       FOR UPDATE OF d`,
      [id, userId]
    );
    const day = dayRes.rows[0];
    if (!day) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Meal day not found' });
    }

    const cutoffHHMM = normalizeCutoffHHMM(day.cutoff_time);
    const cutoffLabel = formatCutoff12h(cutoffHHMM);
    const today = todayIST();
    const tomorrow = addDaysIST(today, 1);

    if (!cutoffHHMM) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'Cutoff time is not configured for this meal plan' });
    }

    if (day.date === today) {
      if (nowHHMM_IST() >= cutoffHHMM) {
        await client.query('ROLLBACK');
        return res.status(409).json({ message: `Opt-out closes at ${cutoffLabel} IST` });
      }
    } else if (day.date === tomorrow) {
      if (!inTomorrowOptOutWindow(day.date, cutoffHHMM)) {
        await client.query('ROLLBACK');
        return res.status(409).json({ message: `Opt-out for tomorrow's meal is open from 12:00 PM to ${cutoffLabel} IST` });
      }
    } else {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: `You can only opt out of today's meal before ${cutoffLabel} IST, or tomorrow's meal between 12:00 PM and ${cutoffLabel} IST` });
    }
    if (day.status !== 'pending') {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'This meal day cannot be opted out of' });
    }

    const updated = await client.query(
      `UPDATE meal_plan_days SET status = 'opted_out', opted_out_at = NOW()
       WHERE id = $1 RETURNING id, date::text AS date, status`,
      [id]
    );

    // No wallet change on opt-out.
    const walletRes = await client.query('SELECT balance FROM meal_plan_wallet WHERE user_id = $1', [userId]);
    await client.query('COMMIT');

    res.json({ day: updated.rows[0], wallet_balance: Number(walletRes.rows[0]?.balance || 0) });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('optOutMealDay error:', err.message);
    res.status(500).json({ message: 'Could not opt out of this meal' });
  } finally {
    client.release();
  }
};

// GET /api/meal-plans/days/:id/qr — auth, customer.
exports.getMealDayQR = async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;
  try {
    const result = await pool.query(
      `SELECT d.id, d.date::text AS date, d.status, d.qr_token, d.subscription_id,
              u.name AS customer_name, mp.customer_price_per_day,
              COALESCE(w.balance, 0) AS wallet_balance
       FROM meal_plan_days d
       JOIN users u ON u.id = d.user_id
       JOIN meal_plan_subscriptions s ON s.id = d.subscription_id
       JOIN meal_plans mp ON mp.id = d.meal_plan_id
       LEFT JOIN meal_plan_wallet w ON w.user_id = d.user_id
       WHERE d.id = $1 AND d.user_id = $2
         AND s.payment_status = 'paid'
         AND s.status = 'active'`,
      [id, userId]
    );
    const day = result.rows[0];
    if (!day) return res.status(404).json({ message: 'Meal day not found' });
    if (day.status !== 'confirmed' && day.status !== 'collected') {
      return res.status(409).json({ message: 'QR code is only available for a confirmed meal' });
    }
    if (day.status === 'confirmed' && Number(day.wallet_balance) < Number(day.customer_price_per_day)) {
      return res.status(402).json({ message: 'Insufficient wallet balance to generate QR code' });
    }
    res.json({
      token: day.qr_token,
      subscription_id: day.subscription_id,
      date: day.date,
      customer_name: day.customer_name,
    });
  } catch (err) {
    console.error('getMealDayQR error:', err.message);
    res.status(500).json({ message: 'Could not load QR code' });
  }
};

// POST /api/meal-plans/scan/:token — auth, kitchen/admin.
exports.scanMealDay = async (req, res) => {
  const { token } = req.params;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      `SELECT d.id, d.date::text AS date, d.status, d.user_id,
              u.name AS customer_name, mp.name AS plan_name, mp.customer_price_per_day
       FROM meal_plan_days d
       JOIN users u ON u.id = d.user_id
       JOIN meal_plan_subscriptions s ON s.id = d.subscription_id
       JOIN meal_plans mp ON mp.id = d.meal_plan_id
       WHERE d.qr_token = $1
         AND s.payment_status = 'paid'
         AND s.status = 'active'
       FOR UPDATE OF d`,
      [token]
    );
    const day = result.rows[0];
    if (!day) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'QR code not recognized' });
    }

    if (day.date !== todayIST()) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'This meal is not scheduled for today' });
    }
    if (day.status !== 'confirmed') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        message: day.status === 'collected' ? 'This meal has already been collected' : `This meal cannot be collected (status: ${day.status})`,
      });
    }

    // Ensure wallet row exists and lock it before checking balance to prevent concurrent overdrafts
    await client.query(
      'INSERT INTO meal_plan_wallet (user_id, balance) VALUES ($1, 0) ON CONFLICT (user_id) DO NOTHING',
      [day.user_id]
    );
    const walletCheck = await client.query(
      'SELECT balance FROM meal_plan_wallet WHERE user_id = $1 FOR UPDATE',
      [day.user_id]
    );
    const currentBalance = walletCheck.rows.length ? Number(walletCheck.rows[0].balance) : 0;
    if (currentBalance < Number(day.customer_price_per_day)) {
      await client.query('ROLLBACK');
      return res.status(402).json({ message: 'Insufficient wallet balance to collect meal' });
    }

    await client.query(`UPDATE meal_plan_days SET status = 'collected', collected_at = NOW() WHERE id = $1`, [day.id]);

    const deductAmount = Number(day.customer_price_per_day);
    await client.query(
      'UPDATE meal_plan_wallet SET balance = balance - $1, updated_at = NOW() WHERE user_id = $2',
      [deductAmount, day.user_id]
    );
    await client.query(
      `INSERT INTO meal_plan_wallet_transactions (user_id, amount, type, reason, meal_plan_day_id)
       VALUES ($1, $2, 'debit_meal', $3, $4)`,
      [day.user_id, -deductAmount, `Meal collected for ${day.date}`, day.id]
    );

    await client.query('COMMIT');
    res.json({ customer_name: day.customer_name, plan_name: day.plan_name, date: day.date });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('scanMealDay error:', err.message);
    res.status(500).json({ message: 'Could not process scan' });
  } finally {
    client.release();
  }
};

// GET /api/meal-plans/today-stats — auth, kitchen/admin.
exports.getTodayMealStats = async (req, res) => {
  try {
    const today = todayIST();
    const result = await pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE d.status = 'collected') AS collected_today,
        COUNT(*) FILTER (WHERE d.status = 'confirmed') AS confirmed_today,
        COUNT(*) FILTER (WHERE d.status != 'opted_out') AS total_today
      FROM meal_plan_days d
      JOIN meal_plan_subscriptions s ON s.id = d.subscription_id
      WHERE d.date = $1::date
        AND s.payment_status = 'paid'
        AND s.status != 'cancelled'`,
     [today]
);
    const row = result.rows[0];
    res.json({
      collected_today: Number(row.collected_today),
      confirmed_today: Number(row.confirmed_today),
      total_today: Number(row.total_today),
    });
  } catch (err) {
    console.error('getTodayMealStats error:', err.message);
    res.status(500).json({ message: "Could not load today's stats" });
  }
};

// --- Cron jobs (wired up in server.js) ---

// Runs every minute in server.js — dynamically confirms each plan's TODAY
// pending days right after that plan's own `cutoff_time` (IST) has passed.
exports.confirmTomorrowMeals = async () => {
  try {
    const today = todayIST();
    const nowTime = `${nowHHMM_IST()}:00`;
    const result = await pool.query(
      `UPDATE meal_plan_days d
       SET status = 'confirmed'
       FROM meal_plan_subscriptions s
       JOIN meal_plans mp ON mp.id = s.meal_plan_id
       LEFT JOIN meal_plan_wallet w ON w.user_id = s.user_id
       WHERE d.subscription_id = s.id
         AND d.date = $1::date
         AND d.status = 'pending'
         AND s.payment_status = 'paid'
         AND s.status = 'active'
         AND mp.cutoff_time IS NOT NULL
         AND mp.cutoff_time <= $2::time
         AND COALESCE(w.balance, 0) >= mp.customer_price_per_day
       RETURNING d.id`,
      [today, nowTime]
    );
    if (result.rowCount > 0) {
      console.log(`Confirmed ${result.rowCount} meals for today (cutoff <= ${nowTime} IST)`);
    }
  } catch (err) {
    console.error('confirmTomorrowMeals error:', err.message);
  }
};

// Daily 23:59 IST.
exports.applyNoShowPenalties = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const today = todayIST();

    // Close out any unconfirmed pending days up through today (e.g. skipped due to low wallet)
    // as opted_out ONLY for paid, active subscriptions — never touch unpaid/abandoned checkouts.
    await client.query(
      `UPDATE meal_plan_days d
       SET status = 'opted_out', opted_out_at = NOW()
       FROM meal_plan_subscriptions s
       WHERE s.id = d.subscription_id
         AND s.payment_status = 'paid'
         AND s.status = 'active'
         AND d.date <= $1::date
         AND d.status = 'pending'`,
      [today]
    );

    const rows = await client.query(
      `SELECT d.id, d.user_id, d.date::text AS date, mp.penalty_amount, mp.customer_price_per_day
       FROM meal_plan_days d
       JOIN meal_plan_subscriptions s ON s.id = d.subscription_id
       JOIN meal_plans mp ON mp.id = d.meal_plan_id
       WHERE d.date <= $1::date
         AND d.status = 'confirmed'
         AND s.payment_status = 'paid'
         AND s.status = 'active'
       FOR UPDATE OF d`,
      [today]
    );

    let penalizedCount = 0;
    for (const row of rows.rows) {
      // Lock and read the live wallet balance per row so multiple confirmed days for the
      // same user cannot use a stale pre-loop balance.
      const walletRes = await client.query(
        'SELECT balance FROM meal_plan_wallet WHERE user_id = $1 FOR UPDATE',
        [row.user_id]
      );
      const currentBalance = walletRes.rows.length ? Number(walletRes.rows[0].balance) : 0;

      // Do not charge a no-show penalty if wallet balance was already below the meal price
      // (the customer was blocked from collecting).
      if (currentBalance < Number(row.customer_price_per_day)) {
        await client.query(`UPDATE meal_plan_days SET status = 'opted_out', opted_out_at = NOW() WHERE id = $1`, [row.id]);
        continue;
      }
      await client.query(`UPDATE meal_plan_days SET status = 'no_show' WHERE id = $1`, [row.id]);
      const penalty = Number(row.penalty_amount);
      if (penalty > 0) {
        await client.query(
          'INSERT INTO meal_plan_wallet (user_id, balance) VALUES ($1, 0) ON CONFLICT (user_id) DO NOTHING',
          [row.user_id]
        );
        await client.query(
          'UPDATE meal_plan_wallet SET balance = balance - $1, updated_at = NOW() WHERE user_id = $2',
          [penalty, row.user_id]
        );
        await client.query(
          `INSERT INTO meal_plan_wallet_transactions (user_id, amount, type, reason, meal_plan_day_id)
           VALUES ($1, $2, 'debit_penalty', $3, $4)`,
          [row.user_id, -penalty, `No-show penalty for ${row.date}`, row.id]
        );
      }
      penalizedCount++;
    }

    await client.query('COMMIT');
    console.log(`Applied penalty to ${penalizedCount} no-shows`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('applyNoShowPenalties error:', err.message);
  } finally {
    client.release();
  }
};

// Daily 00:01 IST.
exports.completeFinishedSubscriptions = async () => {
  try {
    const result = await pool.query(
      `UPDATE meal_plan_subscriptions s
       SET status = 'completed'
       WHERE s.status = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM meal_plan_days d
           WHERE d.subscription_id = s.id AND d.status NOT IN ('collected', 'opted_out', 'no_show')
         )
       RETURNING s.id`
    );
    console.log(`Completed ${result.rowCount} subscriptions`);
  } catch (err) {
    console.error('completeFinishedSubscriptions error:', err.message);
  }
};

// ---------------------------------------------------------------------------
// Admin-managed floor options for the subscribe-form dropdown. A subscription
// stores the floor as a plain string (meal_plan_subscriptions.floor, same as
// building/department) rather than a foreign key, so "in use" is checked by
// name match, not by id.
// ---------------------------------------------------------------------------

// GET /api/meal-plans/floors — public.
exports.getActiveFloors = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, sort_order FROM meal_plan_floors WHERE is_active = true ORDER BY sort_order ASC, name ASC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getActiveFloors error:', err.message);
    res.status(500).json({ message: 'Could not load floors' });
  }
};

// GET /api/meal-plans/floors/all — admin.
exports.getAllFloors = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT f.id, f.name, f.is_active, f.sort_order, f.created_at,
              EXISTS (SELECT 1 FROM meal_plan_subscriptions s WHERE s.floor = f.name) AS in_use
       FROM meal_plan_floors f
       ORDER BY f.sort_order ASC, f.name ASC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getAllFloors error:', err.message);
    res.status(500).json({ message: 'Could not load floors' });
  }
};

// POST /api/meal-plans/floors — admin.
exports.createFloor = async (req, res) => {
  const { name, sort_order } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO meal_plan_floors (name, sort_order) VALUES ($1, $2) RETURNING *`,
      [name, sort_order || 0]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('createFloor error:', err.message);
    res.status(500).json({ message: 'Could not create floor' });
  }
};

// PUT /api/meal-plans/floors/:id — admin.
exports.updateFloor = async (req, res) => {
  const { id } = req.params;
  const { name, is_active, sort_order } = req.body;
  try {
    const result = await pool.query(
      `UPDATE meal_plan_floors SET name = $1, is_active = $2, sort_order = $3 WHERE id = $4 RETURNING *`,
      [name, is_active, sort_order || 0, id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Floor not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('updateFloor error:', err.message);
    res.status(500).json({ message: 'Could not update floor' });
  }
};

// DELETE /api/meal-plans/floors/:id — admin.
exports.deleteFloor = async (req, res) => {
  const { id } = req.params;
  try {
    const floor = await pool.query('SELECT name FROM meal_plan_floors WHERE id = $1', [id]);
    if (floor.rows.length === 0) return res.status(404).json({ message: 'Floor not found' });

    const inUse = await pool.query('SELECT 1 FROM meal_plan_subscriptions WHERE floor = $1 LIMIT 1', [floor.rows[0].name]);
    if (inUse.rows.length > 0) {
      return res.status(409).json({ message: 'Cannot delete a floor that has subscriptions' });
    }

    await pool.query('DELETE FROM meal_plan_floors WHERE id = $1', [id]);
    res.json({ message: 'Floor deleted' });
  } catch (err) {
    console.error('deleteFloor error:', err.message);
    res.status(500).json({ message: 'Could not delete floor' });
  }
};
