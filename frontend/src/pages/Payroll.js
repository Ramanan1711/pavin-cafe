import React, { useState, useEffect, useCallback, useRef } from 'react';
import toast from 'react-hot-toast';
import { QRCodeSVG } from 'qrcode.react';
import { Html5Qrcode } from 'html5-qrcode';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import API from '../api';
import AdminShell, { canAccessSubPage, firstAllowedSubPage, getStoredAdminUser } from '../components/AdminShell';
import AppIcon from '../components/AppIcon';
import './Payroll.css';

const DEPARTMENTS = [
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

const fmtCurrency = (v) =>
  `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtTimeIST = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const toHHMM = (val) => {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const h = parts.find((p) => p.type === 'hour').value;
  const m = parts.find((p) => p.type === 'minute').value;
  return `${h}:${m}`;
};

export default function Payroll() {
  const currentAdmin = getStoredAdminUser();
  const canTab = (id) => canAccessSubPage(currentAdmin, '/payroll', id);
  const [tab, setTab] = useState(() => firstAllowedSubPage(currentAdmin, '/payroll', 'employees'));
  const [month, setMonth] = useState(currentMonthIST());
  const [attDate, setAttDate] = useState(todayIST());
  const [loading, setLoading] = useState(true);

  const [employees, setEmployees] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [pendingOt, setPendingOt] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [summary, setSummary] = useState(null);

  // Scanner state
  const [scanCode, setScanCode] = useState('');
  const [scanAction, setScanAction] = useState('auto');
  const [cameraOpen, setCameraOpen] = useState(false);
  const scannerRef = useRef(null);

  // Modals
  const [submitting, setSubmitting] = useState(false);
  const [empModal, setEmpModal] = useState(null); // { mode: 'create'|'edit', emp? }
  const [empForm, setEmpForm] = useState({
    emp_code: '', name: '', department: 'Chef', phone: '',
    working_hours_per_day: '10', monthly_salary: '', ot_rate_per_hour: '0',
  });
  const [qrEmp, setQrEmp] = useState(null);
  const [openMenu, setOpenMenu] = useState(null); // { emp, top, left, openUp }
  const menuRef = useRef(null);

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      if (e.target.closest && e.target.closest('.pay-kebab-btn')) return;
      setOpenMenu(null);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpenMenu(null); };
    const onScroll = () => setOpenMenu(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [openMenu]);

  const toggleMenu = (e, emp) => {
    if (openMenu?.emp?.id === emp.id) {
      setOpenMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuW = 270;
    const left = Math.max(12, Math.min(window.innerWidth - menuW - 12, rect.right - menuW));
    const openUp = window.innerHeight - rect.bottom < 270;
    const top = openUp ? rect.top - 6 : rect.bottom + 6;
    setOpenMenu({ emp, top, left, openUp });
  };

  const [manualModal, setManualModal] = useState(false);
  const [manualForm, setManualForm] = useState({
    employee_id: '', attendance_date: todayIST(), status: 'present',
    check_in_time: '08:00', check_out_time: '18:00', breaks: [], notes: '',
  });

  const [otModal, setOtModal] = useState(null);
  const [otForm, setOtForm] = useState({ decision: 'approved', approved_hours: '', supervisor_note: '' });

  const [advModal, setAdvModal] = useState(false);
  const [advForm, setAdvForm] = useState({
    employee_id: '', entry_date: todayIST(), entry_type: 'advance', amount: '', reason: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [eRes, aRes, otRes, advRes, sRes] = await Promise.all([
        API.get('/payroll/employees'),
        API.get('/payroll/attendance', { params: { date: attDate } }),
        API.get('/payroll/attendance', { params: { ot_status: 'pending', month } }),
        API.get('/payroll/advances', { params: { month } }),
        API.get('/payroll/monthly-summary', { params: { month } }),
      ]);
      setEmployees(eRes.data || []);
      setAttendance(aRes.data || []);
      setPendingOt(otRes.data || []);
      setAdvances(advRes.data || []);
      setSummary(sRes.data || null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not load payroll data');
    } finally {
      setLoading(false);
    }
  }, [attDate, month]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Camera QR Scanner lifecycle
  const stopCamera = useCallback(async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {}
      scannerRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => () => { stopCamera(); }, [stopCamera]);

  const submitScan = useCallback(async (codeValue) => {
    const clean = String(codeValue || '').trim();
    if (!clean) return;
    try {
      const res = await API.post('/payroll/attendance/scan', {
        code: clean,
        action: scanAction,
        date: attDate,
      });
      toast.success(res.data?.message || 'Attendance recorded');
      setScanCode('');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Scan failed');
    }
  }, [scanAction, attDate, loadAll]);

  const startCamera = async () => {
    setCameraOpen(true);
    setTimeout(async () => {
      try {
        const html5 = new Html5Qrcode('payroll-qr-reader');
        scannerRef.current = html5;
        await html5.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 230, height: 230 } },
          async (decoded) => {
            await stopCamera();
            await submitScan(decoded);
          },
          () => {}
        );
      } catch {
        toast.error('Could not start camera scanner. Use USB scanner or enter code.');
        setCameraOpen(false);
      }
    }, 150);
  };

  // ── Employee Handlers ──
  const openCreateEmp = () => {
    setEmpForm({
      emp_code: '', name: '', department: 'Chef', phone: '',
      working_hours_per_day: '10', monthly_salary: '', ot_rate_per_hour: '0',
      timing_mode: 'clocking', shift_start_time: '06:00', shift_end_time: '16:00', max_break_minutes: '60',
    });
    setEmpModal({ mode: 'create' });
  };

  const openEditEmp = (emp) => {
    setEmpForm({
      emp_code: emp.emp_code || '',
      name: emp.name || '',
      department: emp.department || 'Other',
      phone: emp.phone || '',
      working_hours_per_day: String(emp.working_hours_per_day ?? 10),
      monthly_salary: String(emp.monthly_salary ?? ''),
      ot_rate_per_hour: String(emp.ot_rate_per_hour ?? 0),
      timing_mode: emp.timing_mode === 'shift' ? 'shift' : 'clocking',
      shift_start_time: emp.shift_start_time ? String(emp.shift_start_time).slice(0, 5) : '06:00',
      shift_end_time: emp.shift_end_time ? String(emp.shift_end_time).slice(0, 5) : '16:00',
      max_break_minutes: String(emp.max_break_minutes ?? 60),
    });
    setEmpModal({ mode: 'edit', emp });
  };

  const saveEmployee = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        emp_code: empForm.emp_code.trim() || undefined,
        name: empForm.name.trim(),
        department: empForm.department,
        phone: empForm.phone.trim() || null,
        working_hours_per_day: Number(empForm.working_hours_per_day || 10),
        monthly_salary: Number(empForm.monthly_salary || 0),
        ot_rate_per_hour: Number(empForm.ot_rate_per_hour || 0),
        timing_mode: empForm.timing_mode || 'clocking',
        shift_start_time: empForm.timing_mode === 'shift' ? empForm.shift_start_time : null,
        shift_end_time: empForm.timing_mode === 'shift' ? empForm.shift_end_time : null,
        max_break_minutes: Number(empForm.max_break_minutes ?? 60),
      };
      if (empModal.mode === 'edit') {
        await API.put(`/payroll/employees/${empModal.emp.id}`, payload);
        toast.success('Employee updated');
      } else {
        const res = await API.post('/payroll/employees', payload);
        toast.success(`Added ${res.data.name} (${res.data.emp_code})`);
        setQrEmp(res.data);
      }
      setEmpModal(null);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save employee');
    } finally {
      setSubmitting(false);
    }
  };

  const deactivateEmp = async (emp) => {
    if (!window.confirm(`Remove "${emp.name}" (${emp.emp_code}) from active payroll?`)) return;
    try {
      await API.delete(`/payroll/employees/${emp.id}`);
      toast.success(`Removed ${emp.name}`);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not remove employee');
    }
  };

  const handleRegenerateQr = async (emp) => {
    if (!window.confirm(`Generate a brand-new QR code for ${emp.name}? The old ID card QR will stop working.`)) return;
    try {
      const res = await API.post(`/payroll/employees/${emp.id}/regenerate-qr`);
      setQrEmp(res.data);
      toast.success('New QR code generated');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not regenerate QR');
    }
  };

  // ── Manual Attendance (Unlimited Breaks) ──
  const openManualFor = (row = null) => {
    if (row) {
      const existingBreaks = Array.isArray(row.breaks) && row.breaks.length > 0
        ? row.breaks.map((b) => ({
            break_out_time: toHHMM(b.break_out_at),
            break_in_time: toHHMM(b.break_in_at),
          }))
        : (row.break_out_at
            ? [{ break_out_time: toHHMM(row.break_out_at), break_in_time: toHHMM(row.break_in_at) }]
            : []);
      setManualForm({
        employee_id: String(row.employee_id),
        attendance_date: row.attendance_date,
        status: row.status || 'present',
        check_in_time: toHHMM(row.check_in_at),
        check_out_time: toHHMM(row.check_out_at),
        breaks: existingBreaks,
        notes: row.notes || '',
      });
    } else {
      setManualForm({
        employee_id: employees[0]?.id ? String(employees[0].id) : '',
        attendance_date: attDate,
        status: 'present',
        check_in_time: '08:00',
        check_out_time: '18:00',
        breaks: [],
        notes: '',
      });
    }
    setManualModal(true);
  };

  const addManualBreak = () => {
    setManualForm((prev) => ({
      ...prev,
      breaks: [...prev.breaks, { break_out_time: '', break_in_time: '' }],
    }));
  };

  const updateManualBreak = (idx, key, val) => {
    setManualForm((prev) => ({
      ...prev,
      breaks: prev.breaks.map((b, i) => (i === idx ? { ...b, [key]: val } : b)),
    }));
  };

  const removeManualBreak = (idx) => {
    setManualForm((prev) => ({
      ...prev,
      breaks: prev.breaks.filter((_, i) => i !== idx),
    }));
  };

  const saveManual = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await API.post('/payroll/attendance/manual', {
        ...manualForm,
        employee_id: Number(manualForm.employee_id),
        breaks: manualForm.breaks.filter((b) => b.break_out_time),
      });
      toast.success('Attendance saved');
      setManualModal(false);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save attendance');
    } finally {
      setSubmitting(false);
    }
  };

  // ── OT Review ──
  const openOtReview = (row, decision = 'approved') => {
    setOtModal(row);
    setOtForm({
      decision,
      approved_hours: String(row.ot_hours || ''),
      supervisor_note: row.ot_supervisor_note || '',
    });
  };

  const saveOtReview = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await API.patch(`/payroll/attendance/${otModal.id}/ot-review`, {
        decision: otForm.decision,
        approved_hours: otForm.decision === 'approved' ? Number(otForm.approved_hours || 0) : 0,
        supervisor_note: otForm.supervisor_note.trim() || null,
      });
      toast.success(otForm.decision === 'approved' ? 'Overtime approved' : 'Overtime rejected');
      setOtModal(null);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update OT decision');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Advances / Deductions ──
  const saveAdvance = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await API.post('/payroll/advances', {
        ...advForm,
        employee_id: Number(advForm.employee_id),
        entry_month: month,
        amount: Number(advForm.amount),
      });
      toast.success('Entry recorded');
      setAdvModal(false);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save entry');
    } finally {
      setSubmitting(false);
    }
  };

  const deleteAdvance = async (id) => {
    if (!window.confirm('Delete this advance / deduction entry?')) return;
    try {
      await API.delete(`/payroll/advances/${id}`);
      toast.success('Deleted');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete');
    }
  };

  // ── Exports ──
  const exportPayrollExcel = () => {
    if (!summary?.employees?.length) return;
    const rows = summary.employees.map((e) => ({
      'Emp Code': e.emp_code,
      Name: e.name,
      Department: e.department,
      'Days in Month': e.days_in_month,
      'Monthly Salary': e.monthly_salary,
      'Per Day Rate': e.per_day_salary,
      'Present Days': e.present_days,
      'LOP Days': e.lop_days,
      'LOP Deduction': e.lop_deduction,
      'Earned Base': e.earned_base_salary,
      'Approved OT Hrs': e.approved_ot_hours,
      'OT Rate/Hr': e.ot_rate_per_hour,
      'OT Pay': e.ot_pay,
      Advances: e.advances,
      Deductions: e.deductions,
      'Net Payable': e.net_salary,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Payroll ${month}`);
    XLSX.writeFile(wb, `Pavin_Payroll_${month}.xlsx`);
  };

  const downloadPayslipPdf = (emp) => {
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.setTextColor(14, 59, 67);
    doc.text('Pavin Cafeteria (Sorgavasal) — Payslip', 14, 18);
    doc.setFontSize(10.5);
    doc.setTextColor(84, 117, 124);
    doc.text(`Month: ${month} (${emp.days_in_month} calendar days) · No Paid Leave / Exact LOP`, 14, 25);

    autoTable(doc, {
      startY: 32,
      head: [['Employee Details', 'Value']],
      body: [
        ['Employee Name', emp.name],
        ['Employee Code', emp.emp_code],
        ['Department / Role', emp.department],
        ['Shift Hours / Day', `${emp.working_hours_per_day} hrs`],
        ['Monthly Base Salary', `Rs ${emp.monthly_salary.toFixed(2)}`],
        ['Per Day Rate (÷ ' + emp.days_in_month + ')', `Rs ${emp.per_day_salary.toFixed(2)}`],
      ],
      headStyles: { fillColor: [21, 77, 85] },
    });

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 8,
      head: [['Earnings / Deductions', 'Details', 'Amount (Rs)']],
      body: [
        ['Earned Base Salary', `${emp.present_days} present day(s)`, emp.earned_base_salary.toFixed(2)],
        ['Loss of Pay (LOP)', `${emp.lop_days} absent day(s)`, `-${emp.lop_deduction.toFixed(2)}`],
        ['Approved Overtime Pay', `${emp.approved_ot_hours} hrs × Rs ${emp.ot_rate_per_hour}/hr`, emp.ot_pay.toFixed(2)],
        ['Pending OT (Not Paid Yet)', `${emp.pending_ot_hours} hrs awaiting approval`, '0.00'],
        ['Salary Advances', 'Month advances', `-${emp.advances.toFixed(2)}`],
        ['Other Deductions', 'Deductions', `-${emp.deductions.toFixed(2)}`],
      ],
      foot: [['NET PAYABLE SALARY', '', `Rs ${emp.net_salary.toFixed(2)}`]],
      headStyles: { fillColor: [21, 77, 85] },
      footStyles: { fillColor: [230, 243, 245], textColor: [14, 59, 67], fontStyle: 'bold' },
    });

    doc.save(`Payslip_${emp.emp_code}_${month}.pdf`);
  };

  const totals = summary?.totals || {
    staff_count: employees.length, monthly_base: 0, lop_deduction: 0,
    ot_pay: 0, advances: 0, deductions: 0, net_payable: 0, pending_ot_count: 0,
  };

  return (
    <AdminShell
      title="Payroll Management"
      subtitle="Staff Attendance, QR ID Cards, OT Approvals & Monthly Payslips"
      headerRight={
        <button type="button" className="pay-btn pay-btn-secondary" onClick={loadAll}>
          <AppIcon name="refresh" size={14} /> Refresh
        </button>
      }
    >
      <div className="pay-page">
        {/* KPI Row */}
        <section className="pay-kpi-grid">
          <div className="pay-kpi-card is-accent">
            <span className="pay-kpi-label"><AppIcon name="shield" size={13} />Net Payable ({month})</span>
            <span className="pay-kpi-value">{fmtCurrency(totals.net_payable)}</span>
            <span className="pay-kpi-sub">{summary?.days_in_month || 30} days in month · No paid leave</span>
          </div>
          <div className="pay-kpi-card">
            <span className="pay-kpi-label"><AppIcon name="users" size={13} />Active Staff</span>
            <span className="pay-kpi-value">{totals.staff_count}</span>
            <span className="pay-kpi-sub">Base: {fmtCurrency(totals.monthly_base)}</span>
          </div>
          <div className="pay-kpi-card">
            <span className="pay-kpi-label"><AppIcon name="wallet" size={13} />Actual to Pay</span>
            <span className="pay-kpi-value">{fmtCurrency((totals.monthly_base || 0) + (totals.ot_pay || 0))}</span>
            <span className="pay-kpi-sub">Base + OT (before LOP &amp; Adv)</span>
          </div>
          <div className="pay-kpi-card">
            <span className="pay-kpi-label"><AppIcon name="clock" size={13} />Approved OT Pay</span>
            <span className="pay-kpi-value pay-text-good">{fmtCurrency(totals.ot_pay)}</span>
            <span className="pay-kpi-sub">{pendingOt.length} OT awaiting approval</span>
          </div>
          <div className="pay-kpi-card">
            <span className="pay-kpi-label"><AppIcon name="alert" size={13} />LOP &amp; Advances</span>
            <span className="pay-kpi-value pay-text-bad">{fmtCurrency(totals.lop_deduction + totals.advances + totals.deductions)}</span>
            <span className="pay-kpi-sub">LOP {fmtCurrency(totals.lop_deduction)} · Adv {fmtCurrency(totals.advances)}</span>
          </div>
        </section>

        {/* Tabs Toolbar */}
        <div className="pay-toolbar">
          <div className="pay-tabs">
            {canTab('employees') && (
              <button type="button" className={`pay-tab ${tab === 'employees' ? 'is-active' : ''}`} onClick={() => setTab('employees')}>
                <AppIcon name="users" size={15} /> Staff &amp; ID QR
              </button>
            )}
            {canTab('attendance') && (
              <button type="button" className={`pay-tab ${tab === 'attendance' ? 'is-active' : ''}`} onClick={() => setTab('attendance')}>
                <AppIcon name="camera" size={15} /> Attendance &amp; Scanner
              </button>
            )}
            {canTab('ot') && (
              <button type="button" className={`pay-tab ${tab === 'ot' ? 'is-active' : ''}`} onClick={() => setTab('ot')}>
                <AppIcon name="clock" size={15} /> OT Approvals
                {pendingOt.length > 0 && <span className="pay-badge-count">{pendingOt.length}</span>}
              </button>
            )}
            {canTab('advances') && (
              <button type="button" className={`pay-tab ${tab === 'advances' ? 'is-active' : ''}`} onClick={() => setTab('advances')}>
                <AppIcon name="receipt" size={15} /> Advances
              </button>
            )}
            {canTab('salary') && (
              <button type="button" className={`pay-tab ${tab === 'salary' ? 'is-active' : ''}`} onClick={() => setTab('salary')}>
                <AppIcon name="bar-chart" size={15} /> Salary &amp; Payslips
              </button>
            )}
          </div>

          <div className="pay-action-group">
            <input type="month" className="pay-input" value={month} onChange={(e) => setMonth(e.target.value)} title="Payroll Month" />
            {tab === 'employees' && (
              <button type="button" className="pay-btn pay-btn-primary" onClick={openCreateEmp}>
                <AppIcon name="plus" size={14} /> Add Employee
              </button>
            )}
            {tab === 'attendance' && (
              <button type="button" className="pay-btn pay-btn-secondary" disabled={employees.length === 0} onClick={() => openManualFor(null)}>
                <AppIcon name="plus" size={14} /> Manual Entry
              </button>
            )}
            {tab === 'advances' && (
              <button
                type="button"
                className="pay-btn pay-btn-primary"
                disabled={employees.length === 0}
                onClick={() => {
                  setAdvForm({
                    employee_id: employees[0]?.id ? String(employees[0].id) : '',
                    entry_date: todayIST(), entry_type: 'advance', amount: '', reason: '',
                  });
                  setAdvModal(true);
                }}
              >
                <AppIcon name="plus" size={14} /> Add Advance / Deduction
              </button>
            )}
            {tab === 'salary' && (
              <button type="button" className="pay-btn pay-btn-secondary" onClick={exportPayrollExcel}>
                <AppIcon name="file-text" size={14} /> Export Excel
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="pay-empty">Loading payroll data…</div>
        ) : (
          <>
            {/* ── TAB 1: Staff & Printable ID QR Cards ── */}
            {tab === 'employees' && (
              employees.length === 0 ? (
                <div className="pay-empty">No employees added yet. Click <strong>Add Employee</strong> to create your first staff profile &amp; ID QR code.</div>
              ) : (
                <div className="pay-table-wrap">
                  <table className="pay-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Employee Name</th>
                        <th>Department / Type</th>
                        <th>Shift Hrs</th>
                        <th>Monthly Salary</th>
                        <th>OT Rate / Hr</th>
                        <th>ID Card QR</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {employees.map((emp) => (
                        <tr key={emp.id}>
                          <td><strong>{emp.emp_code}</strong></td>
                          <td>
                            <strong>{emp.name}</strong>
                            {emp.phone && <div style={{ fontSize: 11.5, color: '#5f8087' }}>{emp.phone}</div>}
                          </td>
                          <td><span className="pay-pill pay-pill-dept">{emp.department}</span></td>
                          <td>
                            <strong>
                              {emp.timing_mode === 'shift' && emp.shift_start_time && emp.shift_end_time
                                ? `${emp.shift_start_time} – ${emp.shift_end_time}`
                                : `Clocking · ${Number(emp.working_hours_per_day)} hrs`}
                            </strong>
                            <div style={{ fontSize: 11, color: '#5f8087' }}>
                              {emp.timing_mode === 'shift' ? 'Fixed Shift' : 'Flexible Entry'} · Break cap {emp.max_break_minutes ?? 60}m
                            </div>
                          </td>
                          <td><strong>{fmtCurrency(emp.monthly_salary)}</strong></td>
                          <td>{fmtCurrency(emp.ot_rate_per_hour)}/hr</td>
                          <td>
                            <button type="button" className="pay-mini-btn" onClick={() => setQrEmp(emp)}>
                              <AppIcon name="camera" size={13} /> Print ID QR
                            </button>
                          </td>
                          <td>
                            <button
                              type="button"
                              className={`pay-kebab-btn ${openMenu?.emp?.id === emp.id ? 'is-open' : ''}`}
                              aria-label={`Actions for ${emp.name}`}
                              aria-haspopup="menu"
                              aria-expanded={openMenu?.emp?.id === emp.id}
                              onClick={(e) => toggleMenu(e, emp)}
                            >
                              ⋮
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* ── TAB 2: Attendance & QR/Barcode Scanner ── */}
            {tab === 'attendance' && (
              <>
                <div className="pay-scanner-card">
                  <form
                    className="pay-scanner-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitScan(scanCode);
                    }}
                  >
                    <input type="date" className="pay-input" value={attDate} onChange={(e) => setAttDate(e.target.value)} />
                    <select className="pay-select" value={scanAction} onChange={(e) => setScanAction(e.target.value)}>
                      <option value="auto">Auto Next (In → Break Out ↔ Break In)</option>
                      <option value="check_in">Check In</option>
                      <option value="break_out">Break Out (Start Break)</option>
                      <option value="break_in">Break In (End Break)</option>
                      <option value="check_out">Check Out (End Shift)</option>
                    </select>
                    <input
                      className="pay-input pay-scanner-input"
                      placeholder="Scan Barcode / QR or type EMP-001..."
                      value={scanCode}
                      onChange={(e) => setScanCode(e.target.value)}
                    />
                    <button type="submit" className="pay-btn pay-btn-primary">Record Punch</button>
                    <button type="button" className="pay-btn pay-btn-secondary" onClick={cameraOpen ? stopCamera : startCamera}>
                      <AppIcon name="camera" size={14} /> {cameraOpen ? 'Stop Camera' : 'Camera Scan'}
                    </button>
                  </form>
                  {cameraOpen && <div id="payroll-qr-reader" className="pay-cam-box" />}
                </div>

                {attendance.length === 0 ? (
                  <div className="pay-empty">No attendance punches recorded for {attDate}.</div>
                ) : (
                  <div className="pay-table-wrap">
                    <table className="pay-table">
                      <thead>
                        <tr>
                          <th>Employee</th>
                          <th>Check In</th>
                          <th>Breaks (Unlimited)</th>
                          <th>Check Out</th>
                          <th>Worked</th>
                          <th>OT Hrs</th>
                          <th>OT Status</th>
                          <th>Edit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {attendance.map((row) => {
                          const breaksList = Array.isArray(row.breaks) ? row.breaks : [];
                          return (
                          <tr key={row.id}>
                            <td>
                              <strong>{row.employee_name}</strong>
                              <div style={{ fontSize: 11.5, color: '#5f8087' }}>{row.emp_code} · {row.department}</div>
                            </td>
                            <td>
                              {fmtTimeIST(row.check_in_at)}
                              {Number(row.late_minutes || 0) > 0 && (
                                <div style={{ fontSize: 11, color: '#b45309', fontWeight: 700 }}>
                                  Late: {row.late_minutes}m
                                </div>
                              )}
                            </td>
                            <td style={{ whiteSpace: 'normal', minWidth: 190 }}>
                              {breaksList.length === 0 ? (
                                <span style={{ color: '#6b8f96' }}>—</span>
                              ) : (
                                <div className="pay-break-list">
                                  {breaksList.map((b, idx) => (
                                    <span key={b.id || idx} className={`pay-break-chip ${!b.break_in_at ? 'is-open' : ''}`}>
                                      #{idx + 1} {fmtTimeIST(b.break_out_at)}–{b.break_in_at ? fmtTimeIST(b.break_in_at) : 'Active'}
                                      {b.break_in_at ? ` (${b.duration_minutes || 0}m)` : ''}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td>
                              {fmtTimeIST(row.check_out_at)}
                              {Number(row.early_exit_minutes || 0) > 0 && (
                                <div style={{ fontSize: 11, color: '#b91c1c', fontWeight: 700 }}>
                                  Early: {row.early_exit_minutes}m
                                </div>
                              )}
                            </td>
                            <td>
                              <strong>{(Number(row.worked_minutes || 0) / 60).toFixed(2)} hrs</strong>
                              {row.break_minutes > 0 && (
                                <div style={{ fontSize: 11, color: '#5f8087' }}>
                                  Break: {row.break_minutes}m / {row.max_break_minutes ?? 60}m ({breaksList.length})
                                </div>
                              )}
                              {Number(row.excess_break_minutes || 0) > 0 && (
                                <div style={{ fontSize: 11, color: '#b91c1c', fontWeight: 700 }}>
                                  +{row.excess_break_minutes}m over limit (deducted)
                                </div>
                              )}
                            </td>
                            <td className={Number(row.ot_hours) > 0 ? 'pay-text-warn' : ''}>
                              {Number(row.ot_hours || 0).toFixed(2)} hrs
                            </td>
                            <td>
                              {row.ot_status === 'pending' && <span className="pay-pill pay-pill-pending">Pending</span>}
                              {row.ot_status === 'approved' && <span className="pay-pill pay-pill-ok">Approved ({row.ot_approved_hours}h)</span>}
                              {row.ot_status === 'rejected' && <span className="pay-pill pay-pill-bad">Rejected</span>}
                              {row.ot_status === 'none' && <span style={{ color: '#6b8f96' }}>—</span>}
                            </td>
                            <td>
                              <button type="button" className="pay-mini-btn" onClick={() => openManualFor(row)}>
                                <AppIcon name="edit" size={12} /> Edit
                              </button>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {/* ── TAB 3: OT Approvals Queue ── */}
            {tab === 'ot' && (
              pendingOt.length === 0 ? (
                <div className="pay-empty">No pending overtime approvals for {month}. All caught up!</div>
              ) : (
                <div className="pay-table-wrap">
                  <table className="pay-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Employee</th>
                        <th>Shift Std</th>
                        <th>Worked</th>
                        <th>OT Claimed</th>
                        <th>Est. OT Pay</th>
                        <th>Cross-Verify &amp; Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingOt.map((row) => (
                        <tr key={row.id}>
                          <td><strong>{row.attendance_date}</strong></td>
                          <td>
                            <strong>{row.employee_name}</strong>
                            <div style={{ fontSize: 11.5, color: '#5f8087' }}>{row.emp_code} · {row.department}</div>
                          </td>
                          <td>{Number(row.working_hours_per_day)} hrs</td>
                          <td>{(Number(row.worked_minutes || 0) / 60).toFixed(2)} hrs</td>
                          <td className="pay-text-warn"><strong>{Number(row.ot_hours).toFixed(2)} hrs</strong></td>
                          <td>{fmtCurrency(Number(row.ot_hours) * Number(row.ot_rate_per_hour))}</td>
                          <td>
                            <div className="pay-action-group">
                              <button type="button" className="pay-mini-btn is-approve" onClick={() => openOtReview(row, 'approved')}>
                                <AppIcon name="check-circle" size={13} /> Approve
                              </button>
                              <button type="button" className="pay-mini-btn is-reject" onClick={() => openOtReview(row, 'rejected')}>
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* ── TAB 4: Advances & Deductions ── */}
            {tab === 'advances' && (
              advances.length === 0 ? (
                <div className="pay-empty">No salary advances or deductions recorded for {month}.</div>
              ) : (
                <div className="pay-table-wrap">
                  <table className="pay-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Employee</th>
                        <th>Type</th>
                        <th>Amount</th>
                        <th>Reason</th>
                        <th>Delete</th>
                      </tr>
                    </thead>
                    <tbody>
                      {advances.map((a) => (
                        <tr key={a.id}>
                          <td>{a.entry_date}</td>
                          <td>
                            <strong>{a.employee_name}</strong>
                            <div style={{ fontSize: 11.5, color: '#5f8087' }}>{a.emp_code} · {a.department}</div>
                          </td>
                          <td>
                            <span className={`pay-pill ${a.entry_type === 'advance' ? 'pay-pill-pending' : 'pay-pill-bad'}`}>
                              {a.entry_type}
                            </span>
                          </td>
                          <td className="pay-text-bad">{fmtCurrency(a.amount)}</td>
                          <td>{a.reason || '—'}</td>
                          <td>
                            <button type="button" className="pay-mini-btn is-reject" onClick={() => deleteAdvance(a.id)}>
                              <AppIcon name="trash" size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* ── TAB 5: Monthly Salary & Payslips ── */}
            {tab === 'salary' && (
              <>
                <div className="pay-banner">
                  <AppIcon name="calendar" size={16} />
                  <span>
                    <strong>{month}</strong> has <strong>{summary?.days_in_month || 30} calendar days</strong>.
                    Per-day salary = <strong>Monthly Salary ÷ {summary?.days_in_month || 30}</strong>.
                    There is <strong>no paid leave</strong> — every absent day is deducted as Loss of Pay (LOP).
                    Only <strong>Supervisor-verified &amp; Admin-approved OT</strong> hours are paid.
                  </span>
                </div>

                {(!summary?.employees || summary.employees.length === 0) ? (
                  <div className="pay-empty">No active employees for {month}.</div>
                ) : (
                  <div className="pay-table-wrap">
                    <table className="pay-table">
                      <thead>
                        <tr>
                          <th>Employee</th>
                          <th>Monthly</th>
                          <th>Per Day</th>
                          <th>Present</th>
                          <th>LOP</th>
                          <th>Approved OT</th>
                          <th>Adv / Ded</th>
                          <th>Net Payable</th>
                          <th>Payslip</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.employees.map((e) => (
                          <tr key={e.employee_id}>
                            <td>
                              <strong>{e.name}</strong>
                              <div style={{ fontSize: 11.5, color: '#5f8087' }}>{e.emp_code} · {e.department}</div>
                            </td>
                            <td>{fmtCurrency(e.monthly_salary)}</td>
                            <td>{fmtCurrency(e.per_day_salary)}</td>
                            <td><strong>{e.present_days}</strong> / {e.days_in_month}</td>
                            <td className={e.lop_days > 0 ? 'pay-text-bad' : ''}>
                              {e.lop_days}d (-{fmtCurrency(e.lop_deduction)})
                            </td>
                            <td className={e.ot_pay > 0 ? 'pay-text-good' : ''}>
                              {e.approved_ot_hours}h ({fmtCurrency(e.ot_pay)})
                              {e.pending_ot_hours > 0 && (
                                <div style={{ fontSize: 11, color: '#b45309' }}>{e.pending_ot_hours}h pending</div>
                              )}
                            </td>
                            <td className={(e.advances + e.deductions) > 0 ? 'pay-text-bad' : ''}>
                              -{fmtCurrency(e.advances + e.deductions)}
                            </td>
                            <td><strong style={{ fontSize: 14.5 }}>{fmtCurrency(e.net_salary)}</strong></td>
                            <td>
                              <button type="button" className="pay-mini-btn" onClick={() => downloadPayslipPdf(e)}>
                                <AppIcon name="file-text" size={13} /> PDF
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* ── Add / Edit Employee Modal ── */}
      {empModal && (
        <div className="pay-modal" onClick={(e) => { if (e.target === e.currentTarget && !submitting) setEmpModal(null); }}>
          <form className="pay-modal-card" onSubmit={saveEmployee}>
            <div className="pay-modal-header">
              <h2 className="pay-modal-title">{empModal.mode === 'edit' ? 'Edit Employee' : 'Add Employee & Generate QR'}</h2>
              <button type="button" className="pay-close-btn" onClick={() => setEmpModal(null)}><AppIcon name="close" size={15} /></button>
            </div>
            <label className="pay-label">Employee Name *</label>
            <input className="pay-input" required value={empForm.name} onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })} />
            <div className="pay-row-2">
              <div>
                <label className="pay-label">Employee Code (optional)</label>
                <input className="pay-input" placeholder="Auto e.g. EMP-001" disabled={empModal.mode === 'edit'} value={empForm.emp_code} onChange={(e) => setEmpForm({ ...empForm, emp_code: e.target.value })} />
              </div>
              <div>
                <label className="pay-label">Department / Type *</label>
                <select className="pay-select" value={empForm.department} onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })}>
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            </div>
            <div className="pay-row-2">
              <div>
                <label className="pay-label">Phone (optional)</label>
                <input className="pay-input" value={empForm.phone} onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })} />
              </div>
              <div>
                <label className="pay-label">Working Hours / Day *</label>
                <input className="pay-input" type="number" step="0.5" min="1" max="24" required value={empForm.working_hours_per_day} onChange={(e) => setEmpForm({ ...empForm, working_hours_per_day: e.target.value })} />
              </div>
            </div>
            <div className="pay-row-2">
              <div>
                <label className="pay-label">Monthly Salary (₹) *</label>
                <input className="pay-input" type="number" min="0" step="0.01" required value={empForm.monthly_salary} onChange={(e) => setEmpForm({ ...empForm, monthly_salary: e.target.value })} />
              </div>
              <div>
                <label className="pay-label">OT Amount / Hr (₹) *</label>
                <input className="pay-input" type="number" min="0" step="0.01" required value={empForm.ot_rate_per_hour} onChange={(e) => setEmpForm({ ...empForm, ot_rate_per_hour: e.target.value })} />
              </div>
            </div>
            <div className="pay-row-2">
              <div>
                <label className="pay-label">Timing Mode *</label>
                <select
                  className="pay-select"
                  value={empForm.timing_mode || 'clocking'}
                  onChange={(e) => setEmpForm({ ...empForm, timing_mode: e.target.value })}
                >
                  <option value="clocking">Clocking Hours (Flexible — e.g. Chef)</option>
                  <option value="shift">Fixed Shift Timing (e.g. 06:00–16:00)</option>
                </select>
              </div>
              <div>
                <label className="pay-label">Max Paid Break (mins)</label>
                <input
                  className="pay-input"
                  type="number"
                  min="0"
                  max="240"
                  value={empForm.max_break_minutes ?? '60'}
                  onChange={(e) => setEmpForm({ ...empForm, max_break_minutes: e.target.value })}
                />
              </div>
            </div>
            {empForm.timing_mode === 'shift' && (
              <div className="pay-row-2">
                <div>
                  <label className="pay-label">Shift Start (IST) *</label>
                  <input
                    className="pay-input"
                    type="time"
                    required
                    value={empForm.shift_start_time || '06:00'}
                    onChange={(e) => setEmpForm({ ...empForm, shift_start_time: e.target.value })}
                  />
                </div>
                <div>
                  <label className="pay-label">Shift End (IST) *</label>
                  <input
                    className="pay-input"
                    type="time"
                    required
                    value={empForm.shift_end_time || '16:00'}
                    onChange={(e) => setEmpForm({ ...empForm, shift_end_time: e.target.value })}
                  />
                </div>
              </div>
            )}
            <div className="pay-modal-actions">
              <button type="button" className="pay-btn pay-btn-secondary" onClick={() => setEmpModal(null)}>Cancel</button>
              <button type="submit" className="pay-btn pay-btn-primary" disabled={submitting}>{submitting ? 'Saving…' : 'Save Employee'}</button>
            </div>
          </form>
        </div>
      )}

      {/* ── Printable Employee ID QR Badge Modal ── */}
      {qrEmp && (
        <div className="pay-modal" onClick={(e) => { if (e.target === e.currentTarget) setQrEmp(null); }}>
          <div className="pay-modal-card" style={{ maxWidth: 390 }}>
            <div className="pay-modal-header">
              <h2 className="pay-modal-title">Employee ID Card QR</h2>
              <button type="button" className="pay-close-btn" onClick={() => setQrEmp(null)}><AppIcon name="close" size={15} /></button>
            </div>
            <div className="pay-id-card pay-id-print-area">
              <div className="pay-id-brand">Sorgavasal · Pavin Cafeteria</div>
              <div className="pay-id-qr-wrap">
                <QRCodeSVG value={qrEmp.qr_token} size={185} fgColor="#0e3b43" level="M" />
              </div>
              <p className="pay-id-name">{qrEmp.name}</p>
              <p className="pay-id-dept">{qrEmp.department}</p>
              <div className="pay-id-code">{qrEmp.emp_code}</div>
              <div className="pay-id-meta">Scan Code: {qrEmp.qr_token}</div>
            </div>
            <div className="pay-modal-actions">
              <button type="button" className="pay-btn pay-btn-secondary" onClick={() => handleRegenerateQr(qrEmp)}>Regenerate QR</button>
              <button type="button" className="pay-btn pay-btn-primary" onClick={() => window.print()}>Print Badge</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Manual Attendance Modal ── */}
      {manualModal && (
        <div className="pay-modal" onClick={(e) => { if (e.target === e.currentTarget && !submitting) setManualModal(null); }}>
          <form className="pay-modal-card" onSubmit={saveManual}>
            <div className="pay-modal-header">
              <h2 className="pay-modal-title">Manual Attendance Entry</h2>
              <button type="button" className="pay-close-btn" onClick={() => setManualModal(null)}><AppIcon name="close" size={15} /></button>
            </div>
            <label className="pay-label">Employee *</label>
            <select className="pay-select" required value={manualForm.employee_id} onChange={(e) => setManualForm({ ...manualForm, employee_id: e.target.value })}>
              {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name} ({emp.emp_code})</option>)}
            </select>
            <div className="pay-row-2">
              <div>
                <label className="pay-label">Date *</label>
                <input className="pay-input" type="date" required value={manualForm.attendance_date} onChange={(e) => setManualForm({ ...manualForm, attendance_date: e.target.value })} />
              </div>
              <div>
                <label className="pay-label">Status</label>
                <select className="pay-select" value={manualForm.status} onChange={(e) => setManualForm({ ...manualForm, status: e.target.value })}>
                  <option value="present">Present</option>
                  <option value="absent">Absent (LOP)</option>
                </select>
              </div>
            </div>
            {manualForm.status === 'present' && (
              <>
                <div className="pay-row-2">
                  <div>
                    <label className="pay-label">Check In (IST)</label>
                    <input className="pay-input" type="time" value={manualForm.check_in_time} onChange={(e) => setManualForm({ ...manualForm, check_in_time: e.target.value })} />
                  </div>
                  <div>
                    <label className="pay-label">Check Out (IST)</label>
                    <input className="pay-input" type="time" value={manualForm.check_out_time} onChange={(e) => setManualForm({ ...manualForm, check_out_time: e.target.value })} />
                  </div>
                </div>
                <div className="pay-breaks-editor">
                  <div className="pay-breaks-head">
                    <label className="pay-label" style={{ margin: 0 }}>
                      Breaks ({manualForm.breaks.length}) — No Limit
                    </label>
                    <button type="button" className="pay-mini-btn" onClick={addManualBreak}>
                      <AppIcon name="plus" size={12} /> Add Break
                    </button>
                  </div>
                  {manualForm.breaks.length === 0 ? (
                    <div style={{ fontSize: 12, color: '#5f8087' }}>No breaks added yet.</div>
                  ) : (
                    manualForm.breaks.map((b, idx) => (
                      <div key={idx} className="pay-break-edit-row">
                        <input
                          className="pay-input"
                          type="time"
                          title="Break Out"
                          value={b.break_out_time}
                          onChange={(e) => updateManualBreak(idx, 'break_out_time', e.target.value)}
                        />
                        <span style={{ color: '#5f8087', fontWeight: 700 }}>→</span>
                        <input
                          className="pay-input"
                          type="time"
                          title="Break In"
                          value={b.break_in_time}
                          onChange={(e) => updateManualBreak(idx, 'break_in_time', e.target.value)}
                        />
                        <button type="button" className="pay-mini-btn is-reject" onClick={() => removeManualBreak(idx)}>
                          <AppIcon name="trash" size={12} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
            <label className="pay-label">Notes</label>
            <input className="pay-input" value={manualForm.notes} onChange={(e) => setManualForm({ ...manualForm, notes: e.target.value })} />
            <div className="pay-modal-actions">
              <button type="button" className="pay-btn pay-btn-secondary" onClick={() => setManualModal(null)}>Cancel</button>
              <button type="submit" className="pay-btn pay-btn-primary" disabled={submitting}>{submitting ? 'Saving…' : 'Save Attendance'}</button>
            </div>
          </form>
        </div>
      )}

      {/* ── OT Review Modal ── */}
      {otModal && (
        <div className="pay-modal" onClick={(e) => { if (e.target === e.currentTarget && !submitting) setOtModal(null); }}>
          <form className="pay-modal-card" onSubmit={saveOtReview}>
            <div className="pay-modal-header">
              <h2 className="pay-modal-title">{otForm.decision === 'approved' ? 'Approve Overtime' : 'Reject Overtime'}</h2>
              <button type="button" className="pay-close-btn" onClick={() => setOtModal(null)}><AppIcon name="close" size={15} /></button>
            </div>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, color: '#47686d' }}>
              <strong>{otModal.employee_name}</strong> ({otModal.attendance_date}) · Worked{' '}
              {(Number(otModal.worked_minutes || 0) / 60).toFixed(2)} hrs vs {otModal.working_hours_per_day} hrs shift
            </p>
            {otForm.decision === 'approved' && (
              <>
                <label className="pay-label">Approved OT Hours (max {otModal.ot_hours})</label>
                <input
                  className="pay-input"
                  type="number"
                  min="0"
                  max={otModal.ot_hours}
                  step="0.25"
                  required
                  value={otForm.approved_hours}
                  onChange={(e) => setOtForm({ ...otForm, approved_hours: e.target.value })}
                />
              </>
            )}
            <label className="pay-label">Supervisor Cross-Verify Note</label>
            <input
              className="pay-input"
              placeholder="e.g. Verified with Kitchen Supervisor"
              value={otForm.supervisor_note}
              onChange={(e) => setOtForm({ ...otForm, supervisor_note: e.target.value })}
            />
            <div className="pay-modal-actions">
              <button type="button" className="pay-btn pay-btn-secondary" onClick={() => setOtModal(null)}>Cancel</button>
              <button type="submit" className={`pay-btn ${otForm.decision === 'approved' ? 'pay-btn-success' : 'pay-btn-danger'}`} disabled={submitting}>
                {submitting ? 'Saving…' : (otForm.decision === 'approved' ? 'Confirm Approve OT' : 'Confirm Reject OT')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Advance / Deduction Modal ── */}
      {advModal && (
        <div className="pay-modal" onClick={(e) => { if (e.target === e.currentTarget && !submitting) setAdvModal(false); }}>
          <form className="pay-modal-card" onSubmit={saveAdvance}>
            <div className="pay-modal-header">
              <h2 className="pay-modal-title">Add Advance / Deduction</h2>
              <button type="button" className="pay-close-btn" onClick={() => setAdvModal(false)}><AppIcon name="close" size={15} /></button>
            </div>
            <label className="pay-label">Employee *</label>
            <select className="pay-select" required value={advForm.employee_id} onChange={(e) => setAdvForm({ ...advForm, employee_id: e.target.value })}>
              {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name} ({emp.emp_code})</option>)}
            </select>
            <div className="pay-row-2">
              <div>
                <label className="pay-label">Date *</label>
                <input className="pay-input" type="date" required value={advForm.entry_date} onChange={(e) => setAdvForm({ ...advForm, entry_date: e.target.value })} />
              </div>
              <div>
                <label className="pay-label">Type *</label>
                <select className="pay-select" value={advForm.entry_type} onChange={(e) => setAdvForm({ ...advForm, entry_type: e.target.value })}>
                  <option value="advance">Salary Advance</option>
                  <option value="deduction">Deduction</option>
                </select>
              </div>
            </div>
            <label className="pay-label">Amount (₹) *</label>
            <input className="pay-input" type="number" min="1" step="0.01" required value={advForm.amount} onChange={(e) => setAdvForm({ ...advForm, amount: e.target.value })} />
            <label className="pay-label">Reason (Optional)</label>
            <input className="pay-input" placeholder="e.g. Festival advance" value={advForm.reason} onChange={(e) => setAdvForm({ ...advForm, reason: e.target.value })} />
            <div className="pay-modal-actions">
              <button type="button" className="pay-btn pay-btn-secondary" onClick={() => setAdvModal(false)}>Cancel</button>
              <button type="submit" className="pay-btn pay-btn-primary" disabled={submitting}>{submitting ? 'Saving…' : 'Save Entry'}</button>
            </div>
          </form>
        </div>
      )}
      {/* ── Three-dot Staff Action Menu ── */}
      {openMenu && (() => {
        const emp = openMenu.emp;
        return (
          <div
            ref={menuRef}
            role="menu"
            className={`pay-kebab-menu ${openMenu.openUp ? 'is-up' : ''}`}
            style={{ top: openMenu.top, left: openMenu.left }}
          >
            <div className="pay-kebab-header">
              <p className="pay-kebab-title">{emp.name}</p>
              <div className="pay-kebab-meta">
                <strong>{emp.emp_code}</strong> · {emp.department}<br />
                Shift: {Number(emp.working_hours_per_day)} hrs/day · Salary: {fmtCurrency(emp.monthly_salary)}<br />
                OT Rate: {fmtCurrency(emp.ot_rate_per_hour)}/hr
                {emp.phone ? ` · ${emp.phone}` : ''}
              </div>
            </div>
            <button type="button" className="pay-kebab-item" onClick={() => { setOpenMenu(null); setQrEmp(emp); }}>
              <AppIcon name="camera" size={15} />
              <span>Print / View ID Card QR</span>
            </button>
            <button type="button" className="pay-kebab-item" onClick={() => { setOpenMenu(null); handleRegenerateQr(emp); }}>
              <AppIcon name="refresh" size={15} />
              <span>Regenerate QR Code</span>
            </button>
            <button type="button" className="pay-kebab-item" onClick={() => { setOpenMenu(null); openEditEmp(emp); }}>
              <AppIcon name="edit" size={15} />
              <span>Edit Employee Details</span>
            </button>
            <button type="button" className="pay-kebab-item is-danger" onClick={() => { setOpenMenu(null); deactivateEmp(emp); }}>
              <AppIcon name="trash" size={15} />
              <span>Remove Employee</span>
            </button>
          </div>
        );
      })()}
    </AdminShell>
  );
}
