-- Add timing_mode (clocking vs shift), fixed shift start/end times, max break allowance,
-- and attendance tracking columns for excess break, late arrival, and early exit.

ALTER TABLE payroll_employees
  ADD COLUMN IF NOT EXISTS timing_mode VARCHAR(20) NOT NULL DEFAULT 'clocking'
    CHECK (timing_mode IN ('clocking', 'shift')),
  ADD COLUMN IF NOT EXISTS shift_start_time TIME,
  ADD COLUMN IF NOT EXISTS shift_end_time TIME,
  ADD COLUMN IF NOT EXISTS max_break_minutes INTEGER NOT NULL DEFAULT 60
    CHECK (max_break_minutes >= 0);

ALTER TABLE payroll_attendance
  ADD COLUMN IF NOT EXISTS excess_break_minutes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_minutes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS early_exit_minutes INTEGER NOT NULL DEFAULT 0;
