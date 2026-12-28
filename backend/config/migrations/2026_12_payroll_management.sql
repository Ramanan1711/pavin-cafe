-- Payroll & Staff Attendance Management
-- Tracks employees, printable ID card QR/barcode tokens, check-in/out + break times,
-- overtime (OT) approval workflow, advances/deductions, and exact calendar-day LOP payroll.

CREATE TABLE IF NOT EXISTS payroll_employees (
  id SERIAL PRIMARY KEY,
  emp_code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  department VARCHAR(60) NOT NULL DEFAULT 'Other',
  phone VARCHAR(20),
  working_hours_per_day DECIMAL(4,2) NOT NULL DEFAULT 10.00 CHECK (working_hours_per_day > 0),
  monthly_salary DECIMAL(12,2) NOT NULL DEFAULT 0.00 CHECK (monthly_salary >= 0),
  ot_rate_per_hour DECIMAL(10,2) NOT NULL DEFAULT 0.00 CHECK (ot_rate_per_hour >= 0),
  qr_token VARCHAR(80) UNIQUE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payroll_attendance (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES payroll_employees(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  check_in_at TIMESTAMPTZ,
  break_out_at TIMESTAMPTZ,
  break_in_at TIMESTAMPTZ,
  check_out_at TIMESTAMPTZ,
  worked_minutes INTEGER NOT NULL DEFAULT 0,
  break_minutes INTEGER NOT NULL DEFAULT 0,
  regular_hours DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  ot_hours DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  ot_status VARCHAR(20) NOT NULL DEFAULT 'none'
    CHECK (ot_status IN ('none', 'pending', 'approved', 'rejected')),
  ot_approved_hours DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  ot_supervisor_note TEXT,
  ot_approved_by INTEGER REFERENCES users(id),
  ot_approved_at TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'present'
    CHECK (status IN ('present', 'absent')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS payroll_advances (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES payroll_employees(id) ON DELETE CASCADE,
  entry_date DATE NOT NULL,
  entry_month VARCHAR(7) NOT NULL,
  entry_type VARCHAR(20) NOT NULL DEFAULT 'advance'
    CHECK (entry_type IN ('advance', 'deduction')),
  amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
  reason TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS payroll_employees_dept_idx ON payroll_employees(department);
CREATE INDEX IF NOT EXISTS payroll_attendance_date_idx ON payroll_attendance(attendance_date DESC);
CREATE INDEX IF NOT EXISTS payroll_attendance_emp_idx ON payroll_attendance(employee_id);
CREATE INDEX IF NOT EXISTS payroll_attendance_ot_status_idx ON payroll_attendance(ot_status);
CREATE INDEX IF NOT EXISTS payroll_advances_month_idx ON payroll_advances(entry_month);
CREATE INDEX IF NOT EXISTS payroll_advances_emp_idx ON payroll_advances(employee_id);
