import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Modal,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import * as Print from 'expo-print';
import API from '../api';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../colors';
import AdminShell from '../components/AdminShell';
import AppIcon from '../components/AppIcon';
import ActionMenuModal, { KebabButton } from '../components/ActionMenu';
import { getUser, canAccessSubPage } from '../session';

const DEPARTMENTS = [
  'Chef',
  'Sous Chef',
  'Cooking Helper',
  'House Keeping',
  'Kitchen Staff',
  'Counter / Billing',
  'Delivery',
  'Supervisor',
  'Other',
];

const SCAN_ACTIONS = [
  { id: 'auto', label: 'Auto Next' },
  { id: 'check_in', label: 'Check In' },
  { id: 'break_out', label: 'Break Out' },
  { id: 'break_in', label: 'Break In' },
  { id: 'check_out', label: 'Check Out' },
];

const TABS = [
  { id: 'staff', label: 'Staff & QR', icon: 'users' },
  { id: 'attendance', label: 'Attendance', icon: 'clock' },
  { id: 'advances', label: 'Advances', icon: 'receipt' },
  { id: 'monthly', label: 'Salary Sheet', icon: 'bar-chart' },
];

const todayIST = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
};

const currentMonthIST = () => todayIST().slice(0, 7);

const shiftDateStr = (dateStr, delta) => {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
};

const shiftMonthStr = (monthStr, delta) => {
  const [y, m] = String(monthStr).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return dt.toISOString().slice(0, 7);
};

const fmtCurrency = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtTimeIST = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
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
    hourCycle: 'h23',
  }).formatToParts(d);
  const h = parts.find((p) => p.type === 'hour')?.value || '00';
  const m = parts.find((p) => p.type === 'minute')?.value || '00';
  return `${h}:${m}`;
};

const fmtMins = (mins) => {
  const n = Math.max(0, Math.round(Number(mins || 0)));
  if (n < 60) return `${n}m`;
  const h = Math.floor(n / 60);
  const r = n % 60;
  return r > 0 ? `${h}h ${r}m` : `${h}h`;
};

const fmtHours = (hrs) => {
  const n = Number(hrs || 0);
  if (n <= 0) return '0h';
  return `${Number(n.toFixed(2))}h`;
};

const otBadgeStyle = (status) => {
  if (status === 'approved') return { bg: '#dcfce7', color: '#15803d', label: 'Approved' };
  if (status === 'rejected') return { bg: '#fee2e2', color: '#b91c1c', label: 'Rejected' };
  if (status === 'pending') return { bg: '#fef3c7', color: '#b45309', label: 'Pending' };
  return { bg: '#f1f5f9', color: '#64748b', label: 'None' };
};

export default function PayrollScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState('staff');
  const [sessionUser, setSessionUser] = useState({ role: 'admin', is_super_admin: true });
  const PAY_SUB_MAP = { staff: 'employees', attendance: 'attendance', advances: 'advances', monthly: 'salary' };
  const canTab = (id) => canAccessSubPage(sessionUser, '/payroll', PAY_SUB_MAP[id] || id);
  const canReviewOt = canAccessSubPage(sessionUser, '/payroll', 'ot');

  useEffect(() => {
    getUser().then((u) => {
      if (!u?.id) return;
      setSessionUser(u);
      const first = TABS.find((t) => canAccessSubPage(u, '/payroll', PAY_SUB_MAP[t.id] || t.id));
      if (first) setTab(first.id);
    });
  }, []);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [attDate, setAttDate] = useState(todayIST());
  const [month, setMonth] = useState(currentMonthIST());

  const [employees, setEmployees] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [summary, setSummary] = useState(null);

  // Scanner state
  const [scanAction, setScanAction] = useState('auto');
  const [scanCode, setScanCode] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const scannedRef = useRef(false);

  // Action menu (⋮)
  const [menuEmp, setMenuEmp] = useState(null);

  // Modals
  const [empModal, setEmpModal] = useState(null); // { mode: 'create' | 'edit', emp? }
  const [empForm, setEmpForm] = useState({
    emp_code: '',
    name: '',
    department: 'Chef',
    phone: '',
    working_hours_per_day: '10',
    monthly_salary: '',
    ot_rate_per_hour: '0',
    timing_mode: 'clocking',
    shift_start_time: '06:00',
    shift_end_time: '16:00',
    max_break_minutes: '60',
  });

  const [qrEmp, setQrEmp] = useState(null);
  const qrRef = useRef(null);

  const [manualModal, setManualModal] = useState(false);
  const [manualForm, setManualForm] = useState({
    employee_id: '',
    attendance_date: todayIST(),
    status: 'present',
    check_in_time: '08:00',
    check_out_time: '18:00',
    breaks: [],
    notes: '',
  });

  const [otModal, setOtModal] = useState(null);
  const [otForm, setOtForm] = useState({
    decision: 'approved',
    approved_hours: '',
    supervisor_note: '',
  });

  const [advModal, setAdvModal] = useState(false);
  const [advForm, setAdvForm] = useState({
    employee_id: '',
    entry_type: 'advance',
    entry_date: todayIST(),
    amount: '',
    reason: '',
  });

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [empRes, attRes, advRes, sumRes] = await Promise.all([
        API.get('/payroll/employees'),
        API.get(`/payroll/attendance?date=${encodeURIComponent(attDate)}`),
        API.get(`/payroll/advances?month=${encodeURIComponent(month)}`),
        API.get(`/payroll/monthly-summary?month=${encodeURIComponent(month)}`),
      ]);
      setEmployees(Array.isArray(empRes.data) ? empRes.data : []);
      setAttendance(Array.isArray(attRes.data) ? attRes.data : []);
      setAdvances(Array.isArray(advRes.data) ? advRes.data : []);
      setSummary(sumRes.data || null);
    } catch (err) {
      Alert.alert('Payroll Error', err.response?.data?.message || 'Could not load payroll data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [attDate, month]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // ── Scanner Handlers ──
  const submitScan = useCallback(async (codeValue) => {
    const clean = String(codeValue || '').trim();
    if (!clean) return Alert.alert('Missing Code', 'Enter an Employee Code (e.g. EMP-001) or scan a QR/Barcode.');
    try {
      const res = await API.post('/payroll/attendance/scan', {
        code: clean,
        action: scanAction,
        date: attDate,
      });
      Alert.alert('Punch Recorded', res.data?.message || 'Attendance recorded');
      setScanCode('');
      loadAll(true);
    } catch (err) {
      Alert.alert('Scan Failed', err.response?.data?.message || 'Could not record punch');
    }
  }, [scanAction, attDate, loadAll]);

  const openCameraScanner = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res?.granted) {
        return Alert.alert('Camera Permission', 'Allow camera access to scan Employee ID QR/Barcodes.');
      }
    }
    scannedRef.current = false;
    setCameraOpen(true);
  };

  const handleBarcodeScanned = async ({ data }) => {
    if (scannedRef.current) return;
    scannedRef.current = true;
    setCameraOpen(false);
    await submitScan(data);
  };

  // ── Employee Handlers ──
  const openCreateEmp = () => {
    setEmpForm({
      emp_code: '',
      name: '',
      department: 'Chef',
      phone: '',
      working_hours_per_day: '10',
      monthly_salary: '',
      ot_rate_per_hour: '0',
      timing_mode: 'clocking',
      shift_start_time: '06:00',
      shift_end_time: '16:00',
      max_break_minutes: '60',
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

  const saveEmployee = async () => {
    if (!empForm.name.trim()) return Alert.alert('Validation', 'Employee name is required.');
    const rawBreak = empForm.max_break_minutes === '' ? 60 : Number(empForm.max_break_minutes);
    const payload = {
      emp_code: empForm.emp_code.trim() || undefined,
      name: empForm.name.trim(),
      department: empForm.department,
      phone: empForm.phone.trim() || null,
      working_hours_per_day: Number(empForm.working_hours_per_day || 10),
      monthly_salary: Number(empForm.monthly_salary || 0),
      ot_rate_per_hour: Number(empForm.ot_rate_per_hour || 0),
      timing_mode: empForm.timing_mode === 'shift' ? 'shift' : 'clocking',
      shift_start_time: empForm.timing_mode === 'shift' ? empForm.shift_start_time.trim() : null,
      shift_end_time: empForm.timing_mode === 'shift' ? empForm.shift_end_time.trim() : null,
      max_break_minutes: Number.isFinite(rawBreak) ? rawBreak : 60,
    };

    setSubmitting(true);
    try {
      if (empModal.mode === 'edit') {
        await API.put(`/payroll/employees/${empModal.emp.id}`, payload);
        Alert.alert('Saved', 'Employee updated successfully.');
      } else {
        const res = await API.post('/payroll/employees', payload);
        Alert.alert('Added', `${res.data.name} (${res.data.emp_code}) added.`);
        setQrEmp(res.data);
      }
      setEmpModal(null);
      loadAll(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not save employee');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmRemoveEmp = (emp) => {
    Alert.alert(
      'Remove Employee',
      `Remove "${emp.name}" (${emp.emp_code}) from active payroll?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await API.delete(`/payroll/employees/${emp.id}`);
              loadAll(true);
            } catch (err) {
              Alert.alert('Error', err.response?.data?.message || 'Could not remove employee');
            }
          },
        },
      ]
    );
  };

  const confirmRegenerateQr = (emp) => {
    Alert.alert(
      'Regenerate ID QR',
      `Generate a new QR code for ${emp.name}? Their old ID card QR will stop working.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Regenerate',
          onPress: async () => {
            try {
              const res = await API.post(`/payroll/employees/${emp.id}/regenerate-qr`);
              setQrEmp(res.data);
              Alert.alert('Updated', 'New QR code generated.');
              loadAll(true);
            } catch (err) {
              Alert.alert('Error', err.response?.data?.message || 'Could not regenerate QR');
            }
          },
        },
      ]
    );
  };

  const printQrBadge = async (emp) => {
    if (!emp) return;
    const timingLabel = emp.timing_mode === 'shift' && emp.shift_start_time && emp.shift_end_time
      ? `Shift: ${emp.shift_start_time} – ${emp.shift_end_time}`
      : `Clocking: ${Number(emp.working_hours_per_day || 10)} hrs/day`;

    const doPrint = async (dataUrl) => {
      const qrImg = dataUrl
        ? `<img src="data:image/png;base64,${dataUrl}" style="width:190px;height:190px;margin:12px auto;display:block;" />`
        : `<p style="font-family:monospace;font-size:12px;word-break:break-all;margin:16px 0;">${emp.qr_token}</p>`;
      const html = `
        <html>
          <body style="font-family:-apple-system,Arial,sans-serif;text-align:center;padding:32px;color:#113a40;">
            <div style="border:2px solid #0d5c63;border-radius:16px;padding:24px;max-width:340px;margin:0 auto;">
              <div style="font-size:12px;font-weight:700;letter-spacing:1.2px;color:#0d5c63;">PAVIN CAFETERIA · STAFF ID</div>
              <h2 style="margin:8px 0 4px;font-size:22px;">${emp.name}</h2>
              <div style="font-size:14px;color:#4f6d73;margin-bottom:4px;">${emp.emp_code} · ${emp.department}</div>
              <div style="font-size:12px;color:#4f6d73;">${timingLabel} · Break cap ${emp.max_break_minutes ?? 60}m</div>
              ${qrImg}
              <div style="font-size:10px;color:#64748b;font-family:monospace;word-break:break-all;">${emp.qr_token || emp.emp_code}</div>
            </div>
          </body>
        </html>
      `;
      try {
        await Print.printAsync({ html });
      } catch {}
    };

    if (qrRef.current && typeof qrRef.current.toDataURL === 'function') {
      qrRef.current.toDataURL((dataUrl) => doPrint(dataUrl));
    } else {
      await doPrint(null);
    }
  };

  // ── Manual Attendance Handlers ──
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

  const addBreakRow = () => {
    setManualForm((prev) => ({
      ...prev,
      breaks: [...prev.breaks, { break_out_time: '', break_in_time: '' }],
    }));
  };

  const updateBreakRow = (idx, field, value) => {
    setManualForm((prev) => ({
      ...prev,
      breaks: prev.breaks.map((b, i) => (i === idx ? { ...b, [field]: value } : b)),
    }));
  };

  const removeBreakRow = (idx) => {
    setManualForm((prev) => ({
      ...prev,
      breaks: prev.breaks.filter((_, i) => i !== idx),
    }));
  };

  const saveManualAttendance = async () => {
    if (!manualForm.employee_id) return Alert.alert('Validation', 'Please select an employee.');
    setSubmitting(true);
    try {
      await API.post('/payroll/attendance/manual', {
        employee_id: Number(manualForm.employee_id),
        attendance_date: manualForm.attendance_date,
        status: manualForm.status,
        check_in_time: manualForm.status === 'present' ? manualForm.check_in_time.trim() || null : null,
        check_out_time: manualForm.status === 'present' ? manualForm.check_out_time.trim() || null : null,
        breaks: manualForm.status === 'present'
          ? manualForm.breaks.filter((b) => b.break_out_time.trim())
          : [],
        notes: manualForm.notes.trim() || null,
      });
      setManualModal(false);
      loadAll(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not save attendance');
    } finally {
      setSubmitting(false);
    }
  };

  // ── OT Review Handlers ──
  const openOtReview = (row) => {
    setOtModal(row);
    setOtForm({
      decision: row.ot_status === 'rejected' ? 'rejected' : 'approved',
      approved_hours: String(row.ot_approved_hours > 0 ? row.ot_approved_hours : row.ot_hours || 0),
      supervisor_note: row.ot_supervisor_note || '',
    });
  };

  const saveOtReview = async () => {
    if (!otModal) return;
    setSubmitting(true);
    try {
      await API.patch(`/payroll/attendance/${otModal.id}/ot-review`, {
        decision: otForm.decision,
        approved_hours: otForm.decision === 'approved' ? Number(otForm.approved_hours || 0) : 0,
        supervisor_note: otForm.supervisor_note.trim() || null,
      });
      setOtModal(null);
      loadAll(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not save OT review');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Advances Handlers ──
  const openCreateAdvance = () => {
    setAdvForm({
      employee_id: employees[0]?.id ? String(employees[0].id) : '',
      entry_type: 'advance',
      entry_date: todayIST(),
      amount: '',
      reason: '',
    });
    setAdvModal(true);
  };

  const saveAdvance = async () => {
    if (!advForm.employee_id) return Alert.alert('Validation', 'Select an employee.');
    if (!Number(advForm.amount) || Number(advForm.amount) <= 0) {
      return Alert.alert('Validation', 'Enter an amount greater than 0.');
    }
    setSubmitting(true);
    try {
      await API.post('/payroll/advances', {
        employee_id: Number(advForm.employee_id),
        entry_type: advForm.entry_type,
        entry_date: advForm.entry_date,
        entry_month: month,
        amount: Number(advForm.amount),
        reason: advForm.reason.trim() || null,
      });
      setAdvModal(false);
      loadAll(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not save entry');
    } finally {
      setSubmitting(false);
    }
  };

  const deleteAdvance = (adv) => {
    Alert.alert('Delete Entry', `Delete ${adv.entry_type} of ${fmtCurrency(adv.amount)} for ${adv.employee_name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/payroll/advances/${adv.id}`);
            loadAll(true);
          } catch (err) {
            Alert.alert('Error', err.response?.data?.message || 'Could not delete entry');
          }
        },
      },
    ]);
  };

  const totals = summary?.totals || {
    staff_count: employees.length,
    monthly_base: 0,
    net_payable: 0,
    pending_ot_count: 0,
    ot_pay: 0,
    lop_deduction: 0,
    advances: 0,
    deductions: 0,
  };
  const actualToPay = Number(((totals.monthly_base || 0) + (totals.ot_pay || 0)).toFixed(2));
  const totalLopAdv = Number(((totals.lop_deduction || 0) + (totals.advances || 0) + (totals.deductions || 0)).toFixed(2));
  const daysInSelectedMonth = summary?.days_in_month || 30;

  return (
    <AdminShell title="Payroll Management" navigation={navigation} activeRoute="Payroll">
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ paddingBottom: insets.bottom + 36 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadAll(true)} colors={[Colors.primary]} />}
      >
        {/* ── KPI Strip ── */}
        <View style={styles.kpiGrid}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Net Payable ({month})</Text>
            <Text style={[styles.kpiValue, { fontSize: 17 }]}>{fmtCurrency(totals.net_payable)}</Text>
            <Text style={styles.kpiSub}>{daysInSelectedMonth} days · After LOP & adv</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Active Staff</Text>
            <Text style={styles.kpiValue}>{totals.staff_count}</Text>
            <Text style={styles.kpiSub}>Base {fmtCurrency(totals.monthly_base)}</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Actual to Pay</Text>
            <Text style={[styles.kpiValue, { fontSize: 17 }]}>{fmtCurrency(actualToPay)}</Text>
            <Text style={styles.kpiSub}>Base + OT (before LOP/Adv)</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>Approved OT Pay</Text>
            <Text style={[styles.kpiValue, { fontSize: 17, color: '#15803d' }]}>{fmtCurrency(totals.ot_pay)}</Text>
            <Text style={styles.kpiSub}>{totals.pending_ot_count} OT awaiting review</Text>
          </View>
          <View style={[styles.kpiCard, { width: '100%' }]}>
            <Text style={styles.kpiLabel}>LOP & Advances</Text>
            <Text style={[styles.kpiValue, { fontSize: 17, color: '#b91c1c' }]}>{fmtCurrency(totalLopAdv)}</Text>
            <Text style={styles.kpiSub}>LOP {fmtCurrency(totals.lop_deduction)} · Adv {fmtCurrency(totals.advances)}</Text>
          </View>
        </View>

        {/* ── Tab Bar ── */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll} contentContainerStyle={styles.tabRow}>
          {TABS.filter((t) => canTab(t.id)).map((t) => {
            const active = tab === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
                onPress={() => setTab(t.id)}
              >
                <AppIcon name={t.icon} size={14} color={active ? '#fff' : Colors.primary} />
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={Colors.primary} />
          </View>
        ) : (
          <>
            {/* ── TAB 1: STAFF & ID QR ── */}
            {tab === 'staff' && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Staff Directory ({employees.length})</Text>
                  <TouchableOpacity style={styles.primaryBtn} onPress={openCreateEmp}>
                    <AppIcon name="plus" size={14} color="#fff" />
                    <Text style={styles.primaryBtnText}>Add Staff</Text>
                  </TouchableOpacity>
                </View>

                {employees.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>No employees yet. Tap “Add Staff” to create an employee and ID QR.</Text>
                  </View>
                ) : (
                  employees.map((emp) => (
                    <View key={emp.id} style={styles.card}>
                      <View style={styles.cardTop}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <Text style={styles.cardTitle}>{emp.name}</Text>
                            <View style={styles.deptBadge}>
                              <Text style={styles.deptBadgeText}>{emp.department}</Text>
                            </View>
                          </View>
                          <Text style={styles.cardMeta}>
                            {emp.emp_code}{emp.phone ? ` · ${emp.phone}` : ''}
                          </Text>
                        </View>
                        <KebabButton onPress={() => setMenuEmp(emp)} />
                      </View>

                      <View style={styles.infoGrid}>
                        <View style={styles.infoCell}>
                          <Text style={styles.infoLabel}>Timing</Text>
                          <Text style={styles.infoValue}>
                            {emp.timing_mode === 'shift' && emp.shift_start_time && emp.shift_end_time
                              ? `${emp.shift_start_time} – ${emp.shift_end_time}`
                              : `Clocking · ${Number(emp.working_hours_per_day)}h`}
                          </Text>
                          <Text style={styles.infoSub}>
                            {emp.timing_mode === 'shift' ? 'Fixed Shift' : 'Flexible'} · Break cap {emp.max_break_minutes ?? 60}m
                          </Text>
                        </View>
                        <View style={styles.infoCell}>
                          <Text style={styles.infoLabel}>Salary / OT</Text>
                          <Text style={styles.infoValue}>{fmtCurrency(emp.monthly_salary)}</Text>
                          <Text style={styles.infoSub}>OT {fmtCurrency(emp.ot_rate_per_hour)}/hr</Text>
                        </View>
                      </View>

                      <View style={styles.cardActions}>
                        <TouchableOpacity style={styles.miniBtn} onPress={() => setQrEmp(emp)}>
                          <AppIcon name="camera" size={13} color={Colors.primary} />
                          <Text style={styles.miniBtnText}>Print ID QR</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}

            {/* ── TAB 2: ATTENDANCE & QR/CAMERA SCANNER ── */}
            {tab === 'attendance' && (
              <View style={styles.section}>
                {/* Date stepper */}
                <View style={styles.dateBar}>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setAttDate(shiftDateStr(attDate, -1))}>
                    <Text style={styles.stepBtnText}>‹</Text>
                  </TouchableOpacity>
                  <Text style={styles.dateText}>{attDate}</Text>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setAttDate(shiftDateStr(attDate, 1))}>
                    <Text style={styles.stepBtnText}>›</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.secondaryBtn} onPress={() => openManualFor(null)}>
                    <Text style={styles.secondaryBtnText}>+ Manual</Text>
                  </TouchableOpacity>
                </View>

                {/* Scanner Card */}
                <View style={styles.scannerCard}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 10 }}>
                    {SCAN_ACTIONS.map((a) => {
                      const active = scanAction === a.id;
                      return (
                        <TouchableOpacity
                          key={a.id}
                          style={[styles.chipBtn, active && styles.chipBtnActive]}
                          onPress={() => setScanAction(a.id)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>{a.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <TextInput
                    style={styles.input}
                    placeholder="Type EMP-001 or scan QR/Barcode..."
                    placeholderTextColor="#7f9aa0"
                    value={scanCode}
                    onChangeText={setScanCode}
                    autoCapitalize="characters"
                    returnKeyType="done"
                    onSubmitEditing={() => submitScan(scanCode)}
                  />
                  <View style={styles.scannerBtns}>
                    <TouchableOpacity style={[styles.primaryBtn, { flex: 1, justifyContent: 'center' }]} onPress={() => submitScan(scanCode)}>
                      <Text style={styles.primaryBtnText}>Record Punch</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.secondaryBtn, { flex: 1, justifyContent: 'center', flexDirection: 'row', gap: 6 }]} onPress={openCameraScanner}>
                      <AppIcon name="camera" size={14} color={Colors.primary} />
                      <Text style={styles.secondaryBtnText}>Camera Scan</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Attendance list */}
                {attendance.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>No punches recorded for {attDate}.</Text>
                  </View>
                ) : (
                  attendance.map((row) => {
                    const breaksList = Array.isArray(row.breaks) ? row.breaks : [];
                    const otInfo = otBadgeStyle(row.ot_status);
                    const cap = Number(row.max_break_minutes ?? 60);
                    const excess = Number(row.excess_break_minutes || 0);
                    const late = Number(row.late_minutes || 0);
                    const early = Number(row.early_exit_minutes || 0);
                    return (
                      <View key={row.id} style={styles.card}>
                        <View style={styles.cardTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.cardTitle}>{row.employee_name}</Text>
                            <Text style={styles.cardMeta}>{row.emp_code} · {row.department}</Text>
                          </View>
                          <View style={[styles.statusBadge, { backgroundColor: row.status === 'absent' ? '#fee2e2' : '#dcfce7' }]}>
                            <Text style={[styles.statusBadgeText, { color: row.status === 'absent' ? '#b91c1c' : '#15803d' }]}>
                              {row.status === 'absent' ? 'Absent (LOP)' : 'Present'}
                            </Text>
                          </View>
                        </View>

                        {row.status !== 'absent' && (
                          <>
                            <View style={styles.punchGrid}>
                              <View style={styles.punchCell}>
                                <Text style={styles.infoLabel}>Check In</Text>
                                <Text style={styles.punchTime}>{fmtTimeIST(row.check_in_at)}</Text>
                                {late > 0 && (
                                  <Text style={styles.warnTag}>Late: {fmtMins(late)}</Text>
                                )}
                              </View>
                              <View style={styles.punchCell}>
                                <Text style={styles.infoLabel}>Check Out</Text>
                                <Text style={styles.punchTime}>{fmtTimeIST(row.check_out_at)}</Text>
                                {early > 0 && (
                                  <Text style={styles.warnTag}>Early: {fmtMins(early)}</Text>
                                )}
                              </View>
                              <View style={styles.punchCell}>
                                <Text style={styles.infoLabel}>Worked</Text>
                                <Text style={styles.punchTime}>{fmtMins(row.worked_minutes)}</Text>
                                <Text style={styles.infoSub}>
                                  Break {fmtMins(row.break_minutes)} / {cap}m ({breaksList.length})
                                </Text>
                              </View>
                            </View>

                            {excess > 0 && (
                              <View style={styles.excessBox}>
                                <Text style={styles.excessText}>+{fmtMins(excess)} over {cap}m break limit (deducted)</Text>
                              </View>
                            )}

                            {breaksList.length > 0 && (
                              <View style={styles.breakWrap}>
                                {breaksList.map((b, i) => (
                                  <View key={b.id || i} style={[styles.breakChip, !b.break_in_at && styles.breakChipActive]}>
                                    <Text style={[styles.breakChipText, !b.break_in_at && { color: '#92400e' }]}>
                                      #{i + 1}: {fmtTimeIST(b.break_out_at)} – {b.break_in_at ? `${fmtTimeIST(b.break_in_at)} (${fmtMins(b.duration_minutes)})` : 'On Break'}
                                    </Text>
                                  </View>
                                ))}
                              </View>
                            )}

                            <View style={styles.otRow}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Text style={styles.infoLabel}>OT: {fmtHours(row.ot_hours)}</Text>
                                <View style={[styles.statusBadge, { backgroundColor: otInfo.bg }]}>
                                  <Text style={[styles.statusBadgeText, { color: otInfo.color }]}>{otInfo.label}</Text>
                                </View>
                              </View>
                              <View style={{ flexDirection: 'row', gap: 8 }}>
                                {canReviewOt && Number(row.ot_hours || 0) > 0 && (
                                  <TouchableOpacity style={styles.miniBtn} onPress={() => openOtReview(row)}>
                                    <Text style={styles.miniBtnText}>Review OT</Text>
                                  </TouchableOpacity>
                                )}
                                <TouchableOpacity style={styles.miniBtn} onPress={() => openManualFor(row)}>
                                  <Text style={styles.miniBtnText}>Edit</Text>
                                </TouchableOpacity>
                              </View>
                            </View>
                          </>
                        )}
                      </View>
                    );
                  })
                )}
              </View>
            )}

            {/* ── TAB 3: ADVANCES & DEDUCTIONS ── */}
            {tab === 'advances' && (
              <View style={styles.section}>
                <View style={styles.dateBar}>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setMonth(shiftMonthStr(month, -1))}>
                    <Text style={styles.stepBtnText}>‹</Text>
                  </TouchableOpacity>
                  <Text style={styles.dateText}>{month}</Text>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setMonth(shiftMonthStr(month, 1))}>
                    <Text style={styles.stepBtnText}>›</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.primaryBtn} onPress={openCreateAdvance}>
                    <AppIcon name="plus" size={14} color="#fff" />
                    <Text style={styles.primaryBtnText}>Add Entry</Text>
                  </TouchableOpacity>
                </View>

                {advances.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>No advances or deductions for {month}.</Text>
                  </View>
                ) : (
                  advances.map((adv) => (
                    <View key={adv.id} style={styles.card}>
                      <View style={styles.cardTop}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cardTitle}>{adv.employee_name}</Text>
                          <Text style={styles.cardMeta}>{adv.emp_code} · {adv.entry_date}</Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={[styles.cardTitle, { color: adv.entry_type === 'deduction' ? '#b91c1c' : '#0d5c63' }]}>
                            {fmtCurrency(adv.amount)}
                          </Text>
                          <Text style={styles.infoSub}>{adv.entry_type === 'deduction' ? 'Deduction' : 'Advance'}</Text>
                        </View>
                      </View>
                      {adv.reason ? <Text style={styles.reasonText}>{adv.reason}</Text> : null}
                      <View style={styles.cardActions}>
                        <TouchableOpacity style={[styles.miniBtn, { borderColor: '#fecaca' }]} onPress={() => deleteAdvance(adv)}>
                          <Text style={[styles.miniBtnText, { color: '#b91c1c' }]}>Delete</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}

            {/* ── TAB 4: MONTHLY SALARY SHEET ── */}
            {tab === 'monthly' && (
              <View style={styles.section}>
                <View style={styles.dateBar}>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setMonth(shiftMonthStr(month, -1))}>
                    <Text style={styles.stepBtnText}>‹</Text>
                  </TouchableOpacity>
                  <Text style={styles.dateText}>{month} ({daysInSelectedMonth} days)</Text>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setMonth(shiftMonthStr(month, 1))}>
                    <Text style={styles.stepBtnText}>›</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.noteBox}>
                  <Text style={styles.noteText}>
                    Exact calendar-day rule: per-day rate = monthly salary ÷ {daysInSelectedMonth}. Absent days are Loss of Pay (LOP). Only approved OT hours are paid.
                  </Text>
                </View>

                {(summary?.employees || []).length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>No active employees for {month}.</Text>
                  </View>
                ) : (
                  (summary?.employees || []).map((row) => (
                    <View key={row.employee_id} style={styles.card}>
                      <View style={styles.cardTop}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cardTitle}>{row.name}</Text>
                          <Text style={styles.cardMeta}>{row.emp_code} · {row.department}</Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={[styles.cardTitle, { color: Colors.primary }]}>{fmtCurrency(row.net_salary)}</Text>
                          <Text style={styles.infoSub}>Net Payable</Text>
                        </View>
                      </View>
                      <View style={styles.salaryGrid}>
                        <Text style={styles.salaryItem}>Base: {fmtCurrency(row.monthly_salary)} ({fmtCurrency(row.per_day_salary)}/day)</Text>
                        <Text style={styles.salaryItem}>Present: {row.present_days} · LOP: {row.lop_days} (-{fmtCurrency(row.lop_deduction)})</Text>
                        <Text style={styles.salaryItem}>Earned Base: {fmtCurrency(row.earned_base_salary)}</Text>
                        <Text style={styles.salaryItem}>
                          OT Approved: {fmtHours(row.approved_ot_hours)} (+{fmtCurrency(row.ot_pay)})
                          {row.pending_ot_count > 0 ? ` · ${row.pending_ot_count} pending` : ''}
                        </Text>
                        <Text style={styles.salaryItem}>Advances: -{fmtCurrency(row.advances)} · Deductions: -{fmtCurrency(row.deductions)}</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* ── Three-Dot (⋮) Staff Action Menu ── */}
      <ActionMenuModal
        visible={Boolean(menuEmp)}
        onClose={() => setMenuEmp(null)}
        title={menuEmp ? `${menuEmp.name} (${menuEmp.emp_code})` : ''}
        subtitle={menuEmp ? `${menuEmp.department} · ${menuEmp.timing_mode === 'shift' ? `${menuEmp.shift_start_time}–${menuEmp.shift_end_time}` : `Clocking ${menuEmp.working_hours_per_day}h`} · Break cap ${menuEmp.max_break_minutes ?? 60}m` : ''}
        actions={menuEmp ? [
          { label: 'Print ID QR', icon: 'camera', onPress: () => { const e = menuEmp; setMenuEmp(null); setQrEmp(e); } },
          { label: 'Regenerate QR', icon: 'refresh', onPress: () => { const e = menuEmp; setMenuEmp(null); confirmRegenerateQr(e); } },
          { label: 'Edit Employee', icon: 'edit', onPress: () => { const e = menuEmp; setMenuEmp(null); openEditEmp(e); } },
          { label: 'Remove Staff', icon: 'trash', tone: 'danger', onPress: () => { const e = menuEmp; setMenuEmp(null); confirmRemoveEmp(e); } },
        ] : []}
      />

      {/* ── Add / Edit Employee Modal ── */}
      <Modal visible={Boolean(empModal)} animationType="slide" transparent onRequestClose={() => setEmpModal(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{empModal?.mode === 'edit' ? 'Edit Employee' : 'Add Employee'}</Text>
            <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Employee Name *</Text>
              <TextInput style={styles.input} value={empForm.name} onChangeText={(v) => setEmpForm({ ...empForm, name: v })} placeholder="e.g. Vicky" />

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Emp Code</Text>
                  <TextInput style={styles.input} editable={empModal?.mode !== 'edit'} value={empForm.emp_code} onChangeText={(v) => setEmpForm({ ...empForm, emp_code: v })} placeholder="Auto EMP-001" autoCapitalize="characters" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Phone</Text>
                  <TextInput style={styles.input} value={empForm.phone} onChangeText={(v) => setEmpForm({ ...empForm, phone: v })} keyboardType="phone-pad" placeholder="Optional" />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Department *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 10 }}>
                {DEPARTMENTS.map((d) => (
                  <TouchableOpacity key={d} style={[styles.chipBtn, empForm.department === d && styles.chipBtnActive]} onPress={() => setEmpForm({ ...empForm, department: d })}>
                    <Text style={[styles.chipText, empForm.department === d && styles.chipTextActive]}>{d}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Working Hrs/Day *</Text>
                  <TextInput style={styles.input} value={empForm.working_hours_per_day} onChangeText={(v) => setEmpForm({ ...empForm, working_hours_per_day: v })} keyboardType="decimal-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Max Paid Break (m)</Text>
                  <TextInput style={styles.input} value={empForm.max_break_minutes} onChangeText={(v) => setEmpForm({ ...empForm, max_break_minutes: v })} keyboardType="number-pad" placeholder="60" />
                </View>
              </View>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Monthly Salary (₹) *</Text>
                  <TextInput style={styles.input} value={empForm.monthly_salary} onChangeText={(v) => setEmpForm({ ...empForm, monthly_salary: v })} keyboardType="decimal-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>OT Rate / Hr (₹)</Text>
                  <TextInput style={styles.input} value={empForm.ot_rate_per_hour} onChangeText={(v) => setEmpForm({ ...empForm, ot_rate_per_hour: v })} keyboardType="decimal-pad" />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Timing Mode *</Text>
              <View style={[styles.row2, { marginBottom: 10 }]}>
                <TouchableOpacity style={[styles.chipBtn, { flex: 1, alignItems: 'center' }, empForm.timing_mode === 'clocking' && styles.chipBtnActive]} onPress={() => setEmpForm({ ...empForm, timing_mode: 'clocking' })}>
                  <Text style={[styles.chipText, empForm.timing_mode === 'clocking' && styles.chipTextActive]}>Clocking (Flexible)</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.chipBtn, { flex: 1, alignItems: 'center' }, empForm.timing_mode === 'shift' && styles.chipBtnActive]} onPress={() => setEmpForm({ ...empForm, timing_mode: 'shift' })}>
                  <Text style={[styles.chipText, empForm.timing_mode === 'shift' && styles.chipTextActive]}>Fixed Shift</Text>
                </TouchableOpacity>
              </View>

              {empForm.timing_mode === 'shift' && (
                <View style={styles.row2}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Shift Start (HH:MM)</Text>
                    <TextInput style={styles.input} value={empForm.shift_start_time} onChangeText={(v) => setEmpForm({ ...empForm, shift_start_time: v })} placeholder="06:00" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Shift End (HH:MM)</Text>
                    <TextInput style={styles.input} value={empForm.shift_end_time} onChangeText={(v) => setEmpForm({ ...empForm, shift_end_time: v })} placeholder="16:00" />
                  </View>
                </View>
              )}
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => setEmpModal(null)}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} disabled={submitting} onPress={saveEmployee}>
                <Text style={styles.primaryBtnText}>{submitting ? 'Saving…' : 'Save Employee'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Printable Employee ID QR Badge Modal ── */}
      <Modal visible={Boolean(qrEmp)} animationType="fade" transparent onRequestClose={() => setQrEmp(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { alignItems: 'center' }]}>
            <Text style={styles.badgeBrand}>PAVIN CAFETERIA · STAFF ID</Text>
            <Text style={styles.modalTitle}>{qrEmp?.name}</Text>
            <Text style={styles.cardMeta}>{qrEmp?.emp_code} · {qrEmp?.department}</Text>
            <Text style={[styles.infoSub, { marginBottom: 14 }]}>
              {qrEmp?.timing_mode === 'shift' && qrEmp?.shift_start_time && qrEmp?.shift_end_time
                ? `Shift ${qrEmp.shift_start_time} – ${qrEmp.shift_end_time}`
                : `Clocking ${Number(qrEmp?.working_hours_per_day || 10)} hrs/day`} · Break cap {qrEmp?.max_break_minutes ?? 60}m
            </Text>
            {qrEmp && (
              <View style={styles.qrFrame}>
                <QRCode
                  value={qrEmp.qr_token || qrEmp.emp_code}
                  size={180}
                  getRef={(c) => { qrRef.current = c; }}
                />
              </View>
            )}
            <Text style={styles.qrTokenText}>{qrEmp?.qr_token || qrEmp?.emp_code}</Text>
            <View style={[styles.modalActions, { width: '100%' }]}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => setQrEmp(null)}>
                <Text style={styles.secondaryBtnText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => printQrBadge(qrEmp)}>
                <Text style={styles.primaryBtnText}>Print / PDF</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Manual Attendance Modal (Unlimited Breaks) ── */}
      <Modal visible={manualModal} animationType="slide" transparent onRequestClose={() => setManualModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Manual Attendance</Text>
            <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Employee</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 10 }}>
                {employees.map((e) => (
                  <TouchableOpacity
                    key={e.id}
                    style={[styles.chipBtn, manualForm.employee_id === String(e.id) && styles.chipBtnActive]}
                    onPress={() => setManualForm({ ...manualForm, employee_id: String(e.id) })}
                  >
                    <Text style={[styles.chipText, manualForm.employee_id === String(e.id) && styles.chipTextActive]}>
                      {e.name} ({e.emp_code})
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Date (YYYY-MM-DD)</Text>
                  <TextInput style={styles.input} value={manualForm.attendance_date} onChangeText={(v) => setManualForm({ ...manualForm, attendance_date: v })} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Status</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {['present', 'absent'].map((st) => (
                      <TouchableOpacity key={st} style={[styles.chipBtn, { flex: 1, alignItems: 'center' }, manualForm.status === st && styles.chipBtnActive]} onPress={() => setManualForm({ ...manualForm, status: st })}>
                        <Text style={[styles.chipText, manualForm.status === st && styles.chipTextActive]}>{st === 'present' ? 'Present' : 'Absent'}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>

              {manualForm.status === 'present' && (
                <>
                  <View style={styles.row2}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Check In (HH:MM)</Text>
                      <TextInput style={styles.input} value={manualForm.check_in_time} onChangeText={(v) => setManualForm({ ...manualForm, check_in_time: v })} placeholder="08:00" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Check Out (HH:MM)</Text>
                      <TextInput style={styles.input} value={manualForm.check_out_time} onChangeText={(v) => setManualForm({ ...manualForm, check_out_time: v })} placeholder="18:00" />
                    </View>
                  </View>

                  <View style={styles.sectionHeader}>
                    <Text style={styles.fieldLabel}>Breaks ({manualForm.breaks.length}) — No Limit</Text>
                    <TouchableOpacity style={styles.miniBtn} onPress={addBreakRow}>
                      <Text style={styles.miniBtnText}>+ Add Break</Text>
                    </TouchableOpacity>
                  </View>
                  {manualForm.breaks.map((b, idx) => (
                    <View key={idx} style={[styles.row2, { alignItems: 'center' }]}>
                      <TextInput style={[styles.input, { flex: 1 }]} placeholder="Out (10:00)" value={b.break_out_time} onChangeText={(v) => updateBreakRow(idx, 'break_out_time', v)} />
                      <TextInput style={[styles.input, { flex: 1 }]} placeholder="In (10:20)" value={b.break_in_time} onChangeText={(v) => updateBreakRow(idx, 'break_in_time', v)} />
                      <TouchableOpacity onPress={() => removeBreakRow(idx)} style={styles.delIconBtn}>
                        <Ionicons name="close" size={18} color="#b91c1c" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </>
              )}

              <Text style={styles.fieldLabel}>Notes</Text>
              <TextInput style={styles.input} value={manualForm.notes} onChangeText={(v) => setManualForm({ ...manualForm, notes: v })} placeholder="Optional note" />
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => setManualModal(false)}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} disabled={submitting} onPress={saveManualAttendance}>
                <Text style={styles.primaryBtnText}>{submitting ? 'Saving…' : 'Save Attendance'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── OT Review Modal ── */}
      <Modal visible={Boolean(otModal)} animationType="fade" transparent onRequestClose={() => setOtModal(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Review Overtime</Text>
            <Text style={[styles.cardMeta, { marginBottom: 12 }]}>
              {otModal?.employee_name} · {otModal?.attendance_date} · Recorded OT: {fmtHours(otModal?.ot_hours)}
            </Text>
            <View style={[styles.row2, { marginBottom: 10 }]}>
              <TouchableOpacity style={[styles.chipBtn, { flex: 1, alignItems: 'center' }, otForm.decision === 'approved' && styles.chipBtnActive]} onPress={() => setOtForm({ ...otForm, decision: 'approved' })}>
                <Text style={[styles.chipText, otForm.decision === 'approved' && styles.chipTextActive]}>Approve</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.chipBtn, { flex: 1, alignItems: 'center' }, otForm.decision === 'rejected' && { backgroundColor: '#b91c1c', borderColor: '#b91c1c' }]} onPress={() => setOtForm({ ...otForm, decision: 'rejected' })}>
                <Text style={[styles.chipText, otForm.decision === 'rejected' && { color: '#fff' }]}>Reject</Text>
              </TouchableOpacity>
            </View>
            {otForm.decision === 'approved' && (
              <>
                <Text style={styles.fieldLabel}>Approved OT Hours (max {fmtHours(otModal?.ot_hours)})</Text>
                <TextInput style={styles.input} value={otForm.approved_hours} onChangeText={(v) => setOtForm({ ...otForm, approved_hours: v })} keyboardType="decimal-pad" />
              </>
            )}
            <Text style={styles.fieldLabel}>Supervisor Note</Text>
            <TextInput style={styles.input} value={otForm.supervisor_note} onChangeText={(v) => setOtForm({ ...otForm, supervisor_note: v })} placeholder="Cross-verified with supervisor" />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => setOtModal(null)}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} disabled={submitting} onPress={saveOtReview}>
                <Text style={styles.primaryBtnText}>{submitting ? 'Saving…' : 'Save Decision'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Add Advance / Deduction Modal ── */}
      <Modal visible={advModal} animationType="slide" transparent onRequestClose={() => setAdvModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add Advance / Deduction</Text>
            <Text style={styles.fieldLabel}>Employee</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 10 }}>
              {employees.map((e) => (
                <TouchableOpacity key={e.id} style={[styles.chipBtn, advForm.employee_id === String(e.id) && styles.chipBtnActive]} onPress={() => setAdvForm({ ...advForm, employee_id: String(e.id) })}>
                  <Text style={[styles.chipText, advForm.employee_id === String(e.id) && styles.chipTextActive]}>{e.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={[styles.row2, { marginBottom: 10 }]}>
              <TouchableOpacity style={[styles.chipBtn, { flex: 1, alignItems: 'center' }, advForm.entry_type === 'advance' && styles.chipBtnActive]} onPress={() => setAdvForm({ ...advForm, entry_type: 'advance' })}>
                <Text style={[styles.chipText, advForm.entry_type === 'advance' && styles.chipTextActive]}>Advance</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.chipBtn, { flex: 1, alignItems: 'center' }, advForm.entry_type === 'deduction' && { backgroundColor: '#b91c1c', borderColor: '#b91c1c' }]} onPress={() => setAdvForm({ ...advForm, entry_type: 'deduction' })}>
                <Text style={[styles.chipText, advForm.entry_type === 'deduction' && { color: '#fff' }]}>Deduction</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Date (YYYY-MM-DD)</Text>
                <TextInput style={styles.input} value={advForm.entry_date} onChangeText={(v) => setAdvForm({ ...advForm, entry_date: v })} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Amount (₹) *</Text>
                <TextInput style={styles.input} value={advForm.amount} onChangeText={(v) => setAdvForm({ ...advForm, amount: v })} keyboardType="decimal-pad" />
              </View>
            </View>
            <Text style={styles.fieldLabel}>Reason</Text>
            <TextInput style={styles.input} value={advForm.reason} onChangeText={(v) => setAdvForm({ ...advForm, reason: v })} placeholder="Optional note" />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => setAdvModal(false)}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} disabled={submitting} onPress={saveAdvance}>
                <Text style={styles.primaryBtnText}>{submitting ? 'Saving…' : 'Save Entry'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Full-Screen Camera QR / Barcode Scanner Modal ── */}
      <Modal visible={cameraOpen} animationType="slide" onRequestClose={() => setCameraOpen(false)}>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <View style={[styles.camHeader, { paddingTop: insets.top + 12 }]}>
            <Text style={styles.camTitle}>Scan Staff ID ({SCAN_ACTIONS.find((a) => a.id === scanAction)?.label})</Text>
            <TouchableOpacity style={styles.camCloseBtn} onPress={() => setCameraOpen(false)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="close" size={16} color={Colors.white} />
                <Text style={styles.camCloseText}>Close</Text>
              </View>
            </TouchableOpacity>
          </View>
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr', 'code128', 'code39', 'ean13', 'ean8'] }}
            onBarcodeScanned={handleBarcodeScanned}
          />
        </View>
      </Modal>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f8f9' },
  centerBox: { padding: 48, alignItems: 'center', justifyContent: 'center' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  kpiCard: {
    width: '48.6%',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#dce8ea',
  },
  kpiLabel: { fontSize: 11, color: '#5f8087', fontWeight: '600' },
  kpiValue: { fontSize: 20, fontWeight: '800', color: '#0d3f46', marginTop: 2 },
  kpiSub: { fontSize: 10.5, color: '#789298', marginTop: 2 },
  tabScroll: { maxHeight: 46, marginBottom: 4 },
  tabRow: { paddingHorizontal: 12, gap: 8, alignItems: 'center' },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cce0e4',
  },
  tabBtnActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: 12.5, fontWeight: '700', color: Colors.primary },
  tabTextActive: { color: '#fff' },
  section: { padding: 12, gap: 10 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: '#0d3f46' },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#dce8ea',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#0d3f46' },
  cardMeta: { fontSize: 12, color: '#5f8087', marginTop: 2 },
  deptBadge: { backgroundColor: '#e6f3f5', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  deptBadgeText: { fontSize: 10.5, fontWeight: '700', color: '#0d5c63' },
  infoGrid: { flexDirection: 'row', gap: 10, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#edf4f5' },
  infoCell: { flex: 1 },
  infoLabel: { fontSize: 10.5, color: '#6b878d', fontWeight: '600' },
  infoValue: { fontSize: 13.5, fontWeight: '700', color: '#0d3f46', marginTop: 1 },
  infoSub: { fontSize: 11, color: '#5f8087', marginTop: 1 },
  cardActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 10 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 9,
  },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  secondaryBtn: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#b9d4d9',
    alignItems: 'center',
  },
  secondaryBtnText: { color: Colors.primary, fontSize: 13, fontWeight: '700' },
  miniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#b9d4d9',
    backgroundColor: '#f6fbfc',
  },
  miniBtnText: { color: Colors.primary, fontSize: 12, fontWeight: '700' },
  dateBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cce0e4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { fontSize: 20, fontWeight: '700', color: Colors.primary, marginTop: -2 },
  dateText: { flex: 1, textAlign: 'center', fontSize: 14, fontWeight: '700', color: '#0d3f46' },
  scannerCard: { backgroundColor: '#fff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#dce8ea' },
  scannerBtns: { flexDirection: 'row', gap: 8, marginTop: 8 },
  chipBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#f1f7f8',
    borderWidth: 1,
    borderColor: '#cce0e4',
  },
  chipBtnActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: '#275960' },
  chipTextActive: { color: '#fff' },
  input: {
    backgroundColor: '#f8fbfb',
    borderWidth: 1,
    borderColor: '#c9dfe3',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13.5,
    color: '#0d3f46',
    marginBottom: 8,
  },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  punchGrid: { flexDirection: 'row', gap: 8, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#edf4f5' },
  punchCell: { flex: 1 },
  punchTime: { fontSize: 13.5, fontWeight: '700', color: '#0d3f46', marginTop: 1 },
  warnTag: { fontSize: 10.5, fontWeight: '700', color: '#b45309', marginTop: 2 },
  excessBox: { backgroundColor: '#fef2f2', borderRadius: 7, paddingHorizontal: 9, paddingVertical: 5, marginTop: 8 },
  excessText: { fontSize: 11.5, fontWeight: '700', color: '#b91c1c' },
  breakWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  breakChip: { backgroundColor: '#eef6f7', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  breakChipActive: { backgroundColor: '#fef3c7' },
  breakChipText: { fontSize: 11, fontWeight: '600', color: '#1e5057' },
  otRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#edf4f5' },
  reasonText: { fontSize: 12.5, color: '#47666c', marginTop: 6 },
  noteBox: { backgroundColor: '#e6f3f5', borderRadius: 10, padding: 10 },
  noteText: { fontSize: 12, color: '#144c54', lineHeight: 17 },
  salaryGrid: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#edf4f5', gap: 4 },
  salaryItem: { fontSize: 12.5, color: '#275960' },
  emptyBox: { backgroundColor: '#fff', borderRadius: 12, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: '#dce8ea' },
  emptyText: { fontSize: 13, color: '#5f8087', textAlign: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(13, 40, 44, 0.5)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, maxHeight: '90%' },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#0d3f46', marginBottom: 6 },
  fieldLabel: { fontSize: 11.5, fontWeight: '700', color: '#396269', marginBottom: 4 },
  row2: { flexDirection: 'row', gap: 8 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 },
  badgeBrand: { fontSize: 10.5, fontWeight: '800', color: Colors.primary, letterSpacing: 1, marginBottom: 4 },
  qrFrame: { padding: 12, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#d0e3e6', marginBottom: 8 },
  qrTokenText: { fontSize: 10, color: '#64748b', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', textAlign: 'center' },
  delIconBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  camHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#0d3f46',
  },
  camTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  camCloseBtn: { backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  camCloseText: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
