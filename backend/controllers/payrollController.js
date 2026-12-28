const crypto = require('crypto');
const pool = require('../config/db');

const VALID_DEPARTMENTS = [
  'Chef',
  'Cooking Helper',
  'House Keeping',
  'Counter Staff',
  'Supervisor',
  'Cleaning Staff',
  'Delivery',
  'Store Keeper',
  'Other',
];

const isValidDateStr = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const isValidMonthStr = (s) => /^\d{4}-\d{2}$/.test(String(s || ''));

const todayIST = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  const d = parts.find((p) => p.type === 'day').value;
  return `${y}-${m}-${d}`;
};

const currentMonthIST = () => todayIST().slice(0, 7);

function daysInMonth(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

function makeQrToken(empCode) {
  const clean = String(empCode || 'EMP').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
  return `PVN-${clean}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function computeWorkMetrics(row, standardHoursPerDay) {
  const stdHours = Math.max(0.5, Number(standardHoursPerDay || 10));
  const checkIn = row.check_in_at ? new Date(row.check_in_at) : null;
  const breakOut = row.break_out_at ? new Date(row.break_out_at) : null;
  const breakIn = row.break_in_at ? new Date(row.break_in_at) : null;
  const checkOut = row.check_out_at ? new Date(row.check_out_at) : null;

  let breakMinutes = 0;
  if (breakOut && breakIn && breakIn > breakOut) {
    breakMinutes = Math.round((breakIn.getTime() - breakOut.getTime()) / 60000);
  }

  let workedMinutes = 0;
  let regularHours = 0;
  let otHours = 0;

  if (checkIn && checkOut && checkOut > checkIn) {
    const grossMinutes = Math.round((checkOut.getTime() - checkIn.getTime()) / 60000);
    workedMinutes = Math.max(0, grossMinutes - breakMinutes);
    const totalHours = workedMinutes / 60;
    regularHours = Number(Math.min(totalHours, stdHours).toFixed(2));
    otHours = Number(Math.max(0, totalHours - stdHours).toFixed(2));
  }

  return {
    workedMinutes,
    breakMinutes,
    regularHours,
    otHours,
  };
}

function toISTDateTime(dateStr, hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(String(hhmm).trim())) return null;
  return `${dateStr}T${String(hhmm).trim()}:00+05:30`;
}

// ── 1. Staff Master (Employees + QR/Barcode IDs) ────────────────────────────

exports.getEmployees = async (req, res) => {
  const includeInactive = req.query.include_inactive === 'true';
  try {
    const result = await pool.query(
      `SELECT id, emp_code, name, department, phone,
              working_hours_per_day, monthly_salary, ot_rate_per_hour,
              timing_mode,
              TO_CHAR(shift_start_time, 'HH24:MI') AS shift_start_time,
              TO_CHAR(shift_end_time, 'HH24:MI') AS shift_end_time,
              max_break_minutes,
              qr_token, is_active, created_at, updated_at
       FROM payroll_employees
       ${includeInactive ? '' : 'WHERE is_active = TRUE'}
       ORDER BY name ASC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('payroll getEmployees error:', err.message);
    res.status(500).json({ message: 'Could not load employees' });
  }
};

exports.createEmployee = async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 120);
  const department = String(req.body.department || 'Other').trim().slice(0, 60) || 'Other';
  const phone = req.body.phone ? String(req.body.phone).trim().slice(0, 20) : null;
  const workingHours = Number(req.body.working_hours_per_day ?? 10);
  const monthlySalary = Number(req.body.monthly_salary ?? 0);
  const otRate = Number(req.body.ot_rate_per_hour ?? 0);
  const timingMode = req.body.timing_mode === 'shift' ? 'shift' : 'clocking';
  const shiftStart = timingMode === 'shift' && /^\d{2}:\d{2}/.test(String(req.body.shift_start_time || ''))
    ? String(req.body.shift_start_time).slice(0, 5)
    : null;
  const shiftEnd = timingMode === 'shift' && /^\d{2}:\d{2}/.test(String(req.body.shift_end_time || ''))
    ? String(req.body.shift_end_time).slice(0, 5)
    : null;
  const rawBreak = parseInt(req.body.max_break_minutes, 10);
  const maxBreakMinutes = Number.isFinite(rawBreak) ? Math.max(0, Math.min(240, rawBreak)) : 60;
  let empCode = String(req.body.emp_code || '').trim().toUpperCase().slice(0, 40);

  if (!name) return res.status(400).json({ message: 'Employee name is required' });
  if (!Number.isFinite(workingHours) || workingHours <= 0 || workingHours > 24) {
    return res.status(400).json({ message: 'Working hours/day must be between 1 and 24' });
  }
  if (!Number.isFinite(monthlySalary) || monthlySalary < 0) {
    return res.status(400).json({ message: 'Monthly salary must be 0 or greater' });
  }
  if (!Number.isFinite(otRate) || otRate < 0) {
    return res.status(400).json({ message: 'OT amount/hr must be 0 or greater' });
  }
  if (timingMode === 'shift' && (!shiftStart || !shiftEnd)) {
    return res.status(400).json({ message: 'Enter both Shift Start and Shift End times for Shift Timing mode' });
  }

  try {
    if (!empCode) {
      const cntRes = await pool.query(`SELECT COALESCE(MAX(id), 0)::int AS max_id FROM payroll_employees`);
      empCode = `EMP-${String(cntRes.rows[0].max_id + 1).padStart(3, '0')}`;
    }
    const qrToken = makeQrToken(empCode);
    const result = await pool.query(
      `INSERT INTO payroll_employees
         (emp_code, name, department, phone, working_hours_per_day, monthly_salary, ot_rate_per_hour,
          timing_mode, shift_start_time, shift_end_time, max_break_minutes, qr_token)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::time, $10::time, $11, $12)
       RETURNING *, TO_CHAR(shift_start_time, 'HH24:MI') AS shift_start_time, TO_CHAR(shift_end_time, 'HH24:MI') AS shift_end_time`,
      [empCode, name, department, phone, workingHours, monthlySalary, otRate, timingMode, shiftStart, shiftEnd, maxBreakMinutes, qrToken]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: `Employee code "${empCode}" already exists` });
    }
    console.error('payroll createEmployee error:', err.message);
    res.status(500).json({ message: 'Could not create employee' });
  }
};

exports.updateEmployee = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid employee ID' });

  const name = String(req.body.name || '').trim().slice(0, 120);
  const department = String(req.body.department || 'Other').trim().slice(0, 60) || 'Other';
  const phone = req.body.phone ? String(req.body.phone).trim().slice(0, 20) : null;
  const workingHours = Number(req.body.working_hours_per_day ?? 10);
  const monthlySalary = Number(req.body.monthly_salary ?? 0);
  const otRate = Number(req.body.ot_rate_per_hour ?? 0);
  const timingMode = req.body.timing_mode === 'shift' ? 'shift' : 'clocking';
  const shiftStart = timingMode === 'shift' && /^\d{2}:\d{2}/.test(String(req.body.shift_start_time || ''))
    ? String(req.body.shift_start_time).slice(0, 5)
    : null;
  const shiftEnd = timingMode === 'shift' && /^\d{2}:\d{2}/.test(String(req.body.shift_end_time || ''))
    ? String(req.body.shift_end_time).slice(0, 5)
    : null;
  const rawBreak = parseInt(req.body.max_break_minutes, 10);
  const maxBreakMinutes = Number.isFinite(rawBreak) ? Math.max(0, Math.min(240, rawBreak)) : 60;
  const isActive = req.body.is_active !== undefined ? Boolean(req.body.is_active) : true;

  if (!name) return res.status(400).json({ message: 'Employee name is required' });
  if (!Number.isFinite(workingHours) || workingHours <= 0 || workingHours > 24) {
    return res.status(400).json({ message: 'Working hours/day must be between 1 and 24' });
  }
  if (!Number.isFinite(monthlySalary) || monthlySalary < 0) {
    return res.status(400).json({ message: 'Monthly salary must be 0 or greater' });
  }
  if (!Number.isFinite(otRate) || otRate < 0) {
    return res.status(400).json({ message: 'OT amount/hr must be 0 or greater' });
  }
  if (timingMode === 'shift' && (!shiftStart || !shiftEnd)) {
    return res.status(400).json({ message: 'Enter both Shift Start and Shift End times for Shift Timing mode' });
  }

  try {
    const result = await pool.query(
      `UPDATE payroll_employees
       SET name = $1, department = $2, phone = $3,
           working_hours_per_day = $4, monthly_salary = $5, ot_rate_per_hour = $6,
           timing_mode = $7, shift_start_time = $8::time, shift_end_time = $9::time, max_break_minutes = $10,
           is_active = $11, updated_at = NOW()
       WHERE id = $12
       RETURNING *, TO_CHAR(shift_start_time, 'HH24:MI') AS shift_start_time, TO_CHAR(shift_end_time, 'HH24:MI') AS shift_end_time`,
      [name, department, phone, workingHours, monthlySalary, otRate, timingMode, shiftStart, shiftEnd, maxBreakMinutes, isActive, id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Employee not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('payroll updateEmployee error:', err.message);
    res.status(500).json({ message: 'Could not update employee' });
  }
};

exports.regenerateQr = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid employee ID' });
  try {
    const cur = await pool.query(`SELECT emp_code FROM payroll_employees WHERE id = $1`, [id]);
    if (cur.rows.length === 0) return res.status(404).json({ message: 'Employee not found' });
    const token = makeQrToken(cur.rows[0].emp_code);
    const result = await pool.query(
      `UPDATE payroll_employees SET qr_token = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [token, id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error('payroll regenerateQr error:', err.message);
    res.status(500).json({ message: 'Could not regenerate QR code' });
  }
};

exports.deleteEmployee = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid employee ID' });
  try {
    const result = await pool.query(
      `UPDATE payroll_employees SET is_active = FALSE, updated_at = NOW() WHERE id = $1 RETURNING id`,
      [id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Employee not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('payroll deleteEmployee error:', err.message);
    res.status(500).json({ message: 'Could not deactivate employee' });
  }
};

// ── 2. QR / Barcode Attendance & Break Tracking ─────────────────────────────

async function recalculateAttendance(client, attendanceId, emp) {
  const stdHours = Math.max(0.5, Number(emp?.working_hours_per_day || 10));
  const maxBreakMinutes = Math.max(0, Number(emp?.max_break_minutes ?? 60));
  const timingMode = emp?.timing_mode === 'shift' ? 'shift' : 'clocking';
  const shiftStartStr = emp?.shift_start_time ? String(emp.shift_start_time).slice(0, 5) : null;
  const shiftEndStr = emp?.shift_end_time ? String(emp.shift_end_time).slice(0, 5) : null;

  const attRes = await client.query(
    `SELECT *, TO_CHAR(attendance_date, 'YYYY-MM-DD') AS att_date_str
     FROM payroll_attendance WHERE id = $1 FOR UPDATE`,
    [attendanceId]
  );
  const row = attRes.rows[0];
  if (!row) return null;

  const brkRes = await client.query(
    `SELECT id, break_out_at, break_in_at, duration_minutes
     FROM payroll_attendance_breaks
     WHERE attendance_id = $1
     ORDER BY break_out_at ASC, id ASC`,
    [attendanceId]
  );
  const breaks = brkRes.rows;

  let totalBreakMinutes = 0;
  for (const b of breaks) {
    if (b.break_out_at && b.break_in_at && new Date(b.break_in_at) > new Date(b.break_out_at)) {
      const mins = Math.round((new Date(b.break_in_at).getTime() - new Date(b.break_out_at).getTime()) / 60000);
      totalBreakMinutes += mins;
      if (mins !== Number(b.duration_minutes || 0)) {
        await client.query(
          `UPDATE payroll_attendance_breaks SET duration_minutes = $1 WHERE id = $2`,
          [mins, b.id]
        );
        b.duration_minutes = mins;
      }
    }
  }

  // Up to max_break_minutes (default 60 min / 1 hr) is paid inside the shift.
  // Only break time ABOVE the allowance is deducted as excess_break_minutes.
  const excessBreakMinutes = Math.max(0, totalBreakMinutes - maxBreakMinutes);

  let workedMinutes = 0;
  let regularHours = 0;
  let otHours = 0;
  if (row.check_in_at && row.check_out_at && new Date(row.check_out_at) > new Date(row.check_in_at)) {
    const grossMinutes = Math.round((new Date(row.check_out_at).getTime() - new Date(row.check_in_at).getTime()) / 60000);
    workedMinutes = Math.max(0, grossMinutes - excessBreakMinutes);
    const totalHours = workedMinutes / 60;
    regularHours = Number(Math.min(totalHours, stdHours).toFixed(2));
    otHours = Number(Math.max(0, totalHours - stdHours).toFixed(2));
  }

  // Late arrival / Early exit (only for Fixed Shift Timing mode, e.g. 06:00 - 16:00)
  let lateMinutes = 0;
  let earlyExitMinutes = 0;
  if (timingMode === 'shift' && shiftStartStr && shiftEndStr && row.att_date_str) {
    const shiftStartDt = new Date(`${row.att_date_str}T${shiftStartStr}:00+05:30`);
    const shiftEndDt = new Date(`${row.att_date_str}T${shiftEndStr}:00+05:30`);
    if (shiftEndDt <= shiftStartDt) {
      shiftEndDt.setDate(shiftEndDt.getDate() + 1); // overnight shift support
    }
    if (row.check_in_at && new Date(row.check_in_at) > shiftStartDt) {
      lateMinutes = Math.round((new Date(row.check_in_at).getTime() - shiftStartDt.getTime()) / 60000);
    }
    if (row.check_out_at && new Date(row.check_out_at) < shiftEndDt) {
      earlyExitMinutes = Math.round((shiftEndDt.getTime() - new Date(row.check_out_at).getTime()) / 60000);
    }
  }

  let otStatus = row.ot_status;
  let otApprovedHours = Number(row.ot_approved_hours || 0);
  if (otHours > 0 && row.ot_status === 'none') {
    otStatus = 'pending';
  } else if (otHours === 0) {
    otStatus = 'none';
    otApprovedHours = 0;
  }

  const firstBreakOut = breaks.length > 0 ? breaks[0].break_out_at : null;
  const completedBreaks = breaks.filter((b) => b.break_in_at);
  const lastBreakIn = completedBreaks.length > 0 ? completedBreaks[completedBreaks.length - 1].break_in_at : null;

  const upd = await client.query(
    `UPDATE payroll_attendance
     SET break_out_at = $1, break_in_at = $2,
         worked_minutes = $3, break_minutes = $4, excess_break_minutes = $5,
         late_minutes = $6, early_exit_minutes = $7,
         regular_hours = $8, ot_hours = $9,
         ot_status = $10, ot_approved_hours = $11,
         updated_at = NOW()
     WHERE id = $12
     RETURNING *, TO_CHAR(attendance_date, 'YYYY-MM-DD') AS attendance_date`,
    [
      firstBreakOut, lastBreakIn,
      workedMinutes, totalBreakMinutes, excessBreakMinutes,
      lateMinutes, earlyExitMinutes,
      regularHours, otHours, otStatus, otApprovedHours,
      attendanceId,
    ]
  );

  return { ...upd.rows[0], breaks };
}

exports.getAttendance = async (req, res) => {
  const date = isValidDateStr(req.query.date) ? req.query.date : todayIST();
  const otStatus = String(req.query.ot_status || '').trim();
  const month = isValidMonthStr(req.query.month) ? req.query.month : null;

  try {
    const params = [];
    const conditions = [];

    if (otStatus && ['pending', 'approved', 'rejected'].includes(otStatus)) {
      params.push(otStatus);
      conditions.push(`a.ot_status = $${params.length}`);
      if (month) {
        params.push(month);
        conditions.push(`TO_CHAR(a.attendance_date, 'YYYY-MM') = $${params.length}`);
      }
    } else if (month) {
      params.push(month);
      conditions.push(`TO_CHAR(a.attendance_date, 'YYYY-MM') = $${params.length}`);
    } else {
      params.push(date);
      conditions.push(`a.attendance_date = $${params.length}::date`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT a.*,
              TO_CHAR(a.attendance_date, 'YYYY-MM-DD') AS attendance_date,
              e.emp_code, e.name AS employee_name, e.department,
              e.working_hours_per_day, e.ot_rate_per_hour,
              e.timing_mode,
              TO_CHAR(e.shift_start_time, 'HH24:MI') AS shift_start_time,
              TO_CHAR(e.shift_end_time, 'HH24:MI') AS shift_end_time,
              e.max_break_minutes,
              u.name AS approved_by_name
       FROM payroll_attendance a
       JOIN payroll_employees e ON e.id = a.employee_id
       LEFT JOIN users u ON u.id = a.ot_approved_by
       ${where}
       ORDER BY a.attendance_date DESC, e.name ASC`,
      params
    );

    const rows = result.rows;
    if (rows.length > 0) {
      const ids = rows.map((r) => r.id);
      const brkRes = await pool.query(
        `SELECT id, attendance_id, break_out_at, break_in_at, duration_minutes
         FROM payroll_attendance_breaks
         WHERE attendance_id = ANY($1::int[])
         ORDER BY break_out_at ASC, id ASC`,
        [ids]
      );
      const byAtt = {};
      for (const b of brkRes.rows) {
        if (!byAtt[b.attendance_id]) byAtt[b.attendance_id] = [];
        byAtt[b.attendance_id].push(b);
      }
      for (const r of rows) {
        r.breaks = byAtt[r.id] || [];
      }
    }
    res.json(rows);
  } catch (err) {
    console.error('payroll getAttendance error:', err.message);
    res.status(500).json({ message: 'Could not load attendance logs' });
  }
};

exports.scanAttendance = async (req, res) => {
  const rawCode = String(req.body.code || req.body.qr_token || '').trim();
  const action = String(req.body.action || 'auto').trim(); // auto | check_in | break_out | break_in | check_out
  const date = isValidDateStr(req.body.date) ? req.body.date : todayIST();

  if (!rawCode) return res.status(400).json({ message: 'Please scan or enter a valid QR / Employee Code' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const empRes = await client.query(
      `SELECT * FROM payroll_employees
       WHERE (UPPER(qr_token) = UPPER($1) OR UPPER(emp_code) = UPPER($1))
         AND is_active = TRUE
       LIMIT 1`,
      [rawCode]
    );
    if (empRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: `No active employee found for "${rawCode}"` });
    }
    const emp = empRes.rows[0];

    const attRes = await client.query(
      `SELECT * FROM payroll_attendance WHERE employee_id = $1 AND attendance_date = $2::date FOR UPDATE`,
      [emp.id, date]
    );

    const now = new Date();
    const row = attRes.rows[0];
    let appliedAction = action;

    if (!row) {
      if (action !== 'auto' && action !== 'check_in') {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: `${emp.name} has not checked in yet today.` });
      }
      appliedAction = 'check_in';
      const ins = await client.query(
        `INSERT INTO payroll_attendance (employee_id, attendance_date, check_in_at, status)
         VALUES ($1, $2::date, $3, 'present')
         RETURNING *, TO_CHAR(attendance_date, 'YYYY-MM-DD') AS attendance_date`,
        [emp.id, date, now]
      );
      await client.query('COMMIT');
      return res.status(201).json({
        action: appliedAction,
        message: `${emp.name} checked in`,
        employee: emp,
        attendance: { ...ins.rows[0], breaks: [] },
      });
    }

    const openBrkRes = await client.query(
      `SELECT * FROM payroll_attendance_breaks
       WHERE attendance_id = $1 AND break_in_at IS NULL
       ORDER BY break_out_at DESC, id DESC
       LIMIT 1
       FOR UPDATE`,
      [row.id]
    );
    const openBreak = openBrkRes.rows[0] || null;

    if (action === 'auto') {
      if (!row.check_in_at) appliedAction = 'check_in';
      else if (openBreak) appliedAction = 'break_in';
      else if (!row.check_out_at) appliedAction = 'break_out';
      else {
        await client.query('ROLLBACK');
        return res.status(409).json({
          message: `${emp.name} has already checked out for ${date}.`,
        });
      }
    }

    if (appliedAction === 'check_in') {
      await client.query(
        `UPDATE payroll_attendance SET check_in_at = $1, status = 'present', updated_at = NOW() WHERE id = $2`,
        [now, row.id]
      );
    } else if (appliedAction === 'break_out') {
      if (row.check_out_at) {
        await client.query('ROLLBACK');
        return res.status(409).json({ message: `${emp.name} has already checked out for ${date}.` });
      }
      if (openBreak) {
        await client.query('ROLLBACK');
        return res.status(409).json({ message: `${emp.name} is already on a break. Punch Break In first.` });
      }
      await client.query(
        `INSERT INTO payroll_attendance_breaks (attendance_id, break_out_at) VALUES ($1, $2)`,
        [row.id, now]
      );
    } else if (appliedAction === 'break_in') {
      if (!openBreak) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: `${emp.name} has no active break to end.` });
      }
      const mins = Math.max(0, Math.round((now.getTime() - new Date(openBreak.break_out_at).getTime()) / 60000));
      await client.query(
        `UPDATE payroll_attendance_breaks SET break_in_at = $1, duration_minutes = $2 WHERE id = $3`,
        [now, mins, openBreak.id]
      );
    } else if (appliedAction === 'check_out') {
      // Auto-close any open break at checkout time so net worked hours remain accurate.
      if (openBreak) {
        const mins = Math.max(0, Math.round((now.getTime() - new Date(openBreak.break_out_at).getTime()) / 60000));
        await client.query(
          `UPDATE payroll_attendance_breaks SET break_in_at = $1, duration_minutes = $2 WHERE id = $3`,
          [now, mins, openBreak.id]
        );
      }
      await client.query(
        `UPDATE payroll_attendance SET check_out_at = $1, status = 'present', updated_at = NOW() WHERE id = $2`,
        [now, row.id]
      );
    } else {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'Invalid punch action' });
    }

    const finalAttendance = await recalculateAttendance(client, row.id, emp);
    await client.query('COMMIT');

    const breakCount = finalAttendance.breaks.length;
    const actionLabels = {
      check_in: 'checked in',
      break_out: `started break #${breakCount} (Break Out)`,
      break_in: `returned from break #${breakCount} (Break In)`,
      check_out: 'checked out',
    };
    res.json({
      action: appliedAction,
      message: `${emp.name} ${actionLabels[appliedAction] || appliedAction}`,
      employee: emp,
      attendance: finalAttendance,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('payroll scanAttendance error:', err.message);
    res.status(500).json({ message: 'Could not record attendance scan' });
  } finally {
    client.release();
  }
};

exports.upsertManualAttendance = async (req, res) => {
  const employeeId = Number(req.body.employee_id);
  const date = isValidDateStr(req.body.attendance_date) ? req.body.attendance_date : todayIST();
  const status = req.body.status === 'absent' ? 'absent' : 'present';
  const notes = req.body.notes ? String(req.body.notes).trim().slice(0, 400) : null;

  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return res.status(400).json({ message: 'Please select an employee' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const empRes = await client.query(`SELECT * FROM payroll_employees WHERE id = $1`, [employeeId]);
    if (empRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Employee not found' });
    }
    const emp = empRes.rows[0];

    const checkIn = status === 'present' ? toISTDateTime(date, req.body.check_in_time) : null;
    const checkOut = status === 'present' ? toISTDateTime(date, req.body.check_out_time) : null;

    const up = await client.query(
      `INSERT INTO payroll_attendance
         (employee_id, attendance_date, check_in_at, check_out_at, status, notes)
       VALUES ($1, $2::date, $3, $4, $5, $6)
       ON CONFLICT (employee_id, attendance_date) DO UPDATE SET
         check_in_at = EXCLUDED.check_in_at,
         check_out_at = EXCLUDED.check_out_at,
         status = EXCLUDED.status,
         notes = EXCLUDED.notes,
         updated_at = NOW()
       RETURNING id`,
      [employeeId, date, checkIn, checkOut, status, notes]
    );
    const attendanceId = up.rows[0].id;

    // Replace breaks with submitted array (or fallback single break_out_time/break_in_time)
    await client.query(`DELETE FROM payroll_attendance_breaks WHERE attendance_id = $1`, [attendanceId]);
    if (status === 'present') {
      const rawBreaks = Array.isArray(req.body.breaks)
        ? req.body.breaks
        : (req.body.break_out_time
            ? [{ break_out_time: req.body.break_out_time, break_in_time: req.body.break_in_time }]
            : []);
      for (const b of rawBreaks) {
        const bOut = toISTDateTime(date, b?.break_out_time);
        const bIn = toISTDateTime(date, b?.break_in_time);
        if (!bOut) continue;
        const mins = bIn && new Date(bIn) > new Date(bOut)
          ? Math.round((new Date(bIn).getTime() - new Date(bOut).getTime()) / 60000)
          : 0;
        await client.query(
          `INSERT INTO payroll_attendance_breaks (attendance_id, break_out_at, break_in_at, duration_minutes)
           VALUES ($1, $2, $3, $4)`,
          [attendanceId, bOut, bIn, mins]
        );
      }
    }

    const finalAttendance = await recalculateAttendance(client, attendanceId, emp);
    await client.query('COMMIT');
    res.json(finalAttendance);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('payroll upsertManualAttendance error:', err.message);
    res.status(500).json({ message: 'Could not save attendance entry' });
  } finally {
    client.release();
  }
};

// ── 3. OT Approval Workflow (Admin / Super Admin cross-verified with Supervisor)

exports.reviewOvertime = async (req, res) => {
  const id = Number(req.params.id);
  const decision = String(req.body.decision || '').trim(); // approved | rejected
  const note = req.body.supervisor_note ? String(req.body.supervisor_note).trim().slice(0, 400) : null;

  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid attendance ID' });
  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ message: 'Decision must be approved or rejected' });
  }

  try {
    const cur = await pool.query(`SELECT ot_hours FROM payroll_attendance WHERE id = $1`, [id]);
    if (cur.rows.length === 0) return res.status(404).json({ message: 'Attendance record not found' });

    const maxOt = Number(cur.rows[0].ot_hours || 0);
    const reqHours = req.body.approved_hours !== undefined && req.body.approved_hours !== ''
      ? Number(req.body.approved_hours)
      : maxOt;
    const approvedHours = decision === 'approved'
      ? Math.max(0, Math.min(maxOt, Number.isFinite(reqHours) ? reqHours : maxOt))
      : 0;

    const result = await pool.query(
      `UPDATE payroll_attendance
       SET ot_status = $1,
           ot_approved_hours = $2,
           ot_supervisor_note = $3,
           ot_approved_by = $4,
           ot_approved_at = NOW(),
           updated_at = NOW()
       WHERE id = $5
       RETURNING *, TO_CHAR(attendance_date, 'YYYY-MM-DD') AS attendance_date`,
      [decision, Number(approvedHours.toFixed(2)), note, req.user.id, id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error('payroll reviewOvertime error:', err.message);
    res.status(500).json({ message: 'Could not review overtime' });
  }
};

// ── 4. Advances & Deductions ────────────────────────────────────────────────

exports.getAdvances = async (req, res) => {
  const month = isValidMonthStr(req.query.month) ? req.query.month : currentMonthIST();
  try {
    const result = await pool.query(
      `SELECT adv.*,
              TO_CHAR(adv.entry_date, 'YYYY-MM-DD') AS entry_date,
              e.emp_code, e.name AS employee_name, e.department
       FROM payroll_advances adv
       JOIN payroll_employees e ON e.id = adv.employee_id
       WHERE adv.entry_month = $1
       ORDER BY adv.entry_date DESC, adv.id DESC`,
      [month]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('payroll getAdvances error:', err.message);
    res.status(500).json({ message: 'Could not load advances & deductions' });
  }
};

exports.createAdvance = async (req, res) => {
  const employeeId = Number(req.body.employee_id);
  const entryDate = isValidDateStr(req.body.entry_date) ? req.body.entry_date : todayIST();
  const entryMonth = isValidMonthStr(req.body.entry_month) ? req.body.entry_month : entryDate.slice(0, 7);
  const entryType = req.body.entry_type === 'deduction' ? 'deduction' : 'advance';
  const amount = Number(req.body.amount);
  const reason = req.body.reason ? String(req.body.reason).trim().slice(0, 400) : null;

  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return res.status(400).json({ message: 'Please select an employee' });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ message: 'Amount must be greater than 0' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO payroll_advances (employee_id, entry_date, entry_month, entry_type, amount, reason, created_by)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7)
       RETURNING *, TO_CHAR(entry_date, 'YYYY-MM-DD') AS entry_date`,
      [employeeId, entryDate, entryMonth, entryType, amount.toFixed(2), reason, req.user.id]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('payroll createAdvance error:', err.message);
    res.status(500).json({ message: 'Could not save entry' });
  }
};

exports.deleteAdvance = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid ID' });
  try {
    const result = await pool.query(`DELETE FROM payroll_advances WHERE id = $1 RETURNING id`, [id]);
    if (result.rows.length === 0) return res.status(404).json({ message: 'Entry not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('payroll deleteAdvance error:', err.message);
    res.status(500).json({ message: 'Could not delete entry' });
  }
};

// ── 5. Monthly Payroll Calculation (Exact Calendar-Day LOP — No Paid Leave) ──

exports.getMonthlySummary = async (req, res) => {
  const month = isValidMonthStr(req.query.month) ? req.query.month : currentMonthIST();
  const totalDaysInMonth = daysInMonth(month);

  try {
    const [empRes, attRes, advRes] = await Promise.all([
      pool.query(
        `SELECT * FROM payroll_employees WHERE is_active = TRUE ORDER BY department ASC, name ASC`
      ),
      pool.query(
        `SELECT employee_id,
                COUNT(*) FILTER (WHERE status = 'present')::int AS present_days,
                COALESCE(SUM(regular_hours), 0)::numeric(10,2) AS regular_hours,
                COALESCE(SUM(ot_hours), 0)::numeric(10,2) AS total_ot_hours,
                COALESCE(SUM(ot_approved_hours) FILTER (WHERE ot_status = 'approved'), 0)::numeric(10,2) AS approved_ot_hours,
                COALESCE(SUM(ot_hours) FILTER (WHERE ot_status = 'pending'), 0)::numeric(10,2) AS pending_ot_hours,
                COUNT(*) FILTER (WHERE ot_status = 'pending')::int AS pending_ot_count
         FROM payroll_attendance
         WHERE TO_CHAR(attendance_date, 'YYYY-MM') = $1
         GROUP BY employee_id`,
        [month]
      ),
      pool.query(
        `SELECT employee_id,
                COALESCE(SUM(amount) FILTER (WHERE entry_type = 'advance'), 0)::numeric(12,2) AS advances,
                COALESCE(SUM(amount) FILTER (WHERE entry_type = 'deduction'), 0)::numeric(12,2) AS deductions
         FROM payroll_advances
         WHERE entry_month = $1
         GROUP BY employee_id`,
        [month]
      ),
    ]);

    const attMap = {};
    for (const r of attRes.rows) attMap[r.employee_id] = r;
    const advMap = {};
    for (const r of advRes.rows) advMap[r.employee_id] = r;

    let totalMonthlyBase = 0;
    let totalLopDeduction = 0;
    let totalOtPay = 0;
    let totalAdvances = 0;
    let totalDeductions = 0;
    let totalNetPayable = 0;
    let totalPendingOtCount = 0;

    const employees = empRes.rows.map((e) => {
      const a = attMap[e.id] || {
        present_days: 0,
        regular_hours: 0,
        total_ot_hours: 0,
        approved_ot_hours: 0,
        pending_ot_hours: 0,
        pending_ot_count: 0,
      };
      const adv = advMap[e.id] || { advances: 0, deductions: 0 };

      const monthlySalary = Number(e.monthly_salary || 0);
      const otRate = Number(e.ot_rate_per_hour || 0);
      const perDaySalary = monthlySalary / totalDaysInMonth;
      const presentDays = Number(a.present_days || 0);
      const lopDays = Math.max(0, totalDaysInMonth - presentDays);
      const lopDeduction = Number((lopDays * perDaySalary).toFixed(2));
      const earnedBase = Number((presentDays * perDaySalary).toFixed(2));
      const approvedOtHours = Number(a.approved_ot_hours || 0);
      const pendingOtHours = Number(a.pending_ot_hours || 0);
      const otPay = Number((approvedOtHours * otRate).toFixed(2));
      const advancesAmt = Number(adv.advances || 0);
      const deductionsAmt = Number(adv.deductions || 0);
      const netSalary = Number(Math.max(0, earnedBase + otPay - advancesAmt - deductionsAmt).toFixed(2));

      totalMonthlyBase += monthlySalary;
      totalLopDeduction += lopDeduction;
      totalOtPay += otPay;
      totalAdvances += advancesAmt;
      totalDeductions += deductionsAmt;
      totalNetPayable += netSalary;
      totalPendingOtCount += Number(a.pending_ot_count || 0);

      return {
        employee_id: e.id,
        emp_code: e.emp_code,
        name: e.name,
        department: e.department,
        working_hours_per_day: Number(e.working_hours_per_day),
        monthly_salary: monthlySalary,
        days_in_month: totalDaysInMonth,
        per_day_salary: Number(perDaySalary.toFixed(2)),
        present_days: presentDays,
        lop_days: lopDays,
        lop_deduction: lopDeduction,
        earned_base_salary: earnedBase,
        regular_hours: Number(a.regular_hours || 0),
        total_ot_hours: Number(a.total_ot_hours || 0),
        approved_ot_hours: approvedOtHours,
        pending_ot_hours: pendingOtHours,
        pending_ot_count: Number(a.pending_ot_count || 0),
        ot_rate_per_hour: otRate,
        ot_pay: otPay,
        advances: advancesAmt,
        deductions: deductionsAmt,
        net_salary: netSalary,
      };
    });

    res.json({
      month,
      days_in_month: totalDaysInMonth,
      departments: VALID_DEPARTMENTS,
      totals: {
        staff_count: employees.length,
        monthly_base: Number(totalMonthlyBase.toFixed(2)),
        lop_deduction: Number(totalLopDeduction.toFixed(2)),
        ot_pay: Number(totalOtPay.toFixed(2)),
        advances: Number(totalAdvances.toFixed(2)),
        deductions: Number(totalDeductions.toFixed(2)),
        net_payable: Number(totalNetPayable.toFixed(2)),
        pending_ot_count: totalPendingOtCount,
      },
      employees,
    });
  } catch (err) {
    console.error('payroll getMonthlySummary error:', err.message);
    res.status(500).json({ message: 'Could not calculate monthly payroll' });
  }
};
