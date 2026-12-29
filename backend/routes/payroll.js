const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requirePageAccess } = require('../middleware/auth');
const payroll = require('../controllers/payrollController');

// All payroll routes require admin authentication + /payroll permission
router.use(auth, requirePageAccess('/payroll'));

// Staff master & printable ID card QR/barcode tokens
router.get('/employees', payroll.getEmployees);
router.post('/employees', payroll.createEmployee);
router.put('/employees/:id', payroll.updateEmployee);
router.post('/employees/:id/regenerate-qr', payroll.regenerateQr);
router.delete('/employees/:id', payroll.deleteEmployee);

// Attendance & break tracking (QR/barcode scan + manual adjustment)
router.get('/attendance', payroll.getAttendance);
router.post('/attendance/scan', payroll.scanAttendance);
router.post('/attendance/manual', payroll.upsertManualAttendance);

// Overtime approval (cross-verified with supervisor)
router.patch('/attendance/:id/ot-review', payroll.reviewOvertime);

// Advances & deductions
router.get('/advances', payroll.getAdvances);
router.post('/advances', payroll.createAdvance);
router.delete('/advances/:id', payroll.deleteAdvance);

// Monthly salary calculation (days_in_month = 30/31/28/29, exact LOP rule)
router.get('/monthly-summary', payroll.getMonthlySummary);

module.exports = router;
