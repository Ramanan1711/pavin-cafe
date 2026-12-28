-- Allow unlimited Break Out / Break In intervals per employee attendance day.

CREATE TABLE IF NOT EXISTS payroll_attendance_breaks (
  id SERIAL PRIMARY KEY,
  attendance_id INTEGER NOT NULL REFERENCES payroll_attendance(id) ON DELETE CASCADE,
  break_out_at TIMESTAMPTZ NOT NULL,
  break_in_at TIMESTAMPTZ,
  duration_minutes INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS payroll_att_breaks_att_idx
  ON payroll_attendance_breaks(attendance_id);

-- Backfill any existing single break stored on payroll_attendance.
INSERT INTO payroll_attendance_breaks (attendance_id, break_out_at, break_in_at, duration_minutes)
SELECT a.id,
       a.break_out_at,
       a.break_in_at,
       CASE
         WHEN a.break_in_at IS NOT NULL AND a.break_in_at > a.break_out_at
           THEN ROUND(EXTRACT(EPOCH FROM (a.break_in_at - a.break_out_at)) / 60)::int
         ELSE 0
       END
FROM payroll_attendance a
WHERE a.break_out_at IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM payroll_attendance_breaks b WHERE b.attendance_id = a.id
  );
