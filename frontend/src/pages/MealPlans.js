import React, { useState, useEffect, useCallback, useRef } from 'react';
import API from '../api';
import AdminShell, { canAccessSubPage, firstAllowedSubPage, getStoredAdminUser } from '../components/AdminShell';
import AppIcon from '../components/AppIcon';
import toast from 'react-hot-toast';

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------
// Local Y-M-D, not toISOString() — that converts to UTC, which silently
// shifts the date back a day once the local zone is ahead of UTC (IST is
// +5:30: local midnight on the 2nd is still the 1st in UTC).
const toYMD = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};
const dateRange = (start, end) => {
  if (!start || !end) return [];
  const startD = new Date(`${start}T00:00:00`);
  const endD = new Date(`${end}T00:00:00`);
  if (Number.isNaN(startD.getTime()) || Number.isNaN(endD.getTime()) || startD > endD) return [];
  const result = [];
  const cur = new Date(startD);
  while (cur <= endD) {
    result.push(toYMD(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return result;
};
const isWeekend = (dateStr) => {
  const day = new Date(`${dateStr}T00:00:00`).getDay();
  return day === 0 || day === 6;
};
const chipLabel = (dateStr) => {
  const d = new Date(`${dateStr}T00:00:00`);
  return {
    date: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    weekday: d.toLocaleDateString('en-IN', { weekday: 'short' }),
  };
};
const fmtReportDate = (dateStr) => {
  const d = new Date(`${dateStr}T00:00:00`);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

// A <input type="datetime-local"> value ("2026-10-20T09:00") is wall-clock
// with no timezone of its own — this admin tool operates in IST, so that's
// what it means. Appending the IST offset explicitly before it reaches the
// backend removes all ambiguity (same reasoning as toYMD above, just for a
// date+time together) rather than letting Postgres guess a server timezone.
const localToISTOffset = (localValue) => {
  if (!localValue) return null;
  const withSeconds = localValue.length === 16 ? `${localValue}:00` : localValue;
  return `${withSeconds}+05:30`;
};

// The reverse, for pre-filling the Edit form: an API-returned UTC instant
// becomes the IST wall-clock value a datetime-local input expects. Reads
// IST components directly off the Date rather than trusting the viewing
// browser's own timezone, since the value is always meant as IST.
const isoToLocalIST = (isoValue) => {
  if (!isoValue) return '';
  const d = new Date(isoValue);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
};

// Table display: "DD Mon YYYY, HH:MM" in IST.
const formatWindowDateTime = (isoValue) => {
  if (!isoValue) return null;
  const d = new Date(isoValue);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('day')} ${get('month')} ${get('year')}, ${get('hour')}:${get('minute')}`;
};

// ---------------------------------------------------------------------------
// Reusable calendar day-chip selector. Manages its own selection state but
// reports every change up via onChange; the diffing in the effect below
// means it behaves correctly both on a fresh Create form (every weekday in
// a newly-picked range gets auto-selected) and when editing an existing
// plan (changing the date range keeps whatever was already selected that's
// still in range, and only auto-adds genuinely new weekdays — it doesn't
// silently wipe out manual toggles just because the range moved slightly).
// ---------------------------------------------------------------------------
function MealDayPicker({ startDate, endDate, initialSelectedDays, onChange, pricePerDay }) {
  const [allDays, setAllDays] = useState(() => dateRange(startDate, endDate));
  const [selectedDays, setSelectedDays] = useState(() => initialSelectedDays || []);
  const prevAllDaysRef = useRef(allDays);

  useEffect(() => {
    const days = dateRange(startDate, endDate);
    const prevSet = new Set(prevAllDaysRef.current);
    setAllDays(days);
    setSelectedDays((prev) => {
      const keep = prev.filter((d) => days.includes(d));
      const added = days.filter((d) => !prevSet.has(d) && !isWeekend(d));
      return Array.from(new Set([...keep, ...added])).sort();
    });
    prevAllDaysRef.current = days;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate]);

  useEffect(() => {
    onChange(selectedDays);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDays]);

  const toggleDay = (day) => {
    setSelectedDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()));
  };

  if (allDays.length === 0) {
    return <p style={s.dayHint}>Pick a start and end date to choose meal days.</p>;
  }

  return (
    <div>
      <div style={s.dayChips}>
        {allDays.map((day) => {
          const selected = selectedDays.includes(day);
          const weekend = isWeekend(day);
          const label = chipLabel(day);
          return (
            <button
              type="button"
              key={day}
              onClick={() => toggleDay(day)}
              style={{
                ...s.dayChip,
                ...(selected ? s.dayChipSelected : s.dayChipDeselected),
                ...(weekend ? s.dayChipWeekend : {}),
              }}
            >
              <span style={s.dayChipDate}>{label.date}</span>
              <span style={s.dayChipWeekday}>{label.weekday}</span>
            </button>
          );
        })}
      </div>
      <p style={s.dayCount}>
        {selectedDays.length} days selected → Customer pays ₹{(selectedDays.length * Number(pricePerDay || 0)).toFixed(0)}
      </p>
    </div>
  );
}

const emptyForm = {
  name: '', meal_type: 'lunch', start_date: '', end_date: '',
  customer_price_per_day: '', employee_subsidy_per_day: '',
  penalty_amount: '', cutoff_time: '08:00', description: '',
  subscription_start: '', subscription_end: '',
};

export default function MealPlans() {
  const currentAdmin = getStoredAdminUser();
  const canTab = (id) => canAccessSubPage(currentAdmin, '/meal-plans', id);
  const [tab, setTab] = useState(() => firstAllowedSubPage(currentAdmin, '/meal-plans', 'active'));
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);

  // Create tab
  const [form, setForm] = useState(emptyForm);
  const [createSelectedDays, setCreateSelectedDays] = useState([]);
  const [creating, setCreating] = useState(false);

  // Edit modal
  const [editForm, setEditForm] = useState(null);
  const [editSelectedDays, setEditSelectedDays] = useState([]);
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal
  const [deleteTargetPlan, setDeleteTargetPlan] = useState(null);
  const [deletingPlan, setDeletingPlan] = useState(false);

  // Three-dot action menu (Active Plans & Floors tables)
  const [openPlanMenu, setOpenPlanMenu] = useState(null); // { plan, floor, kind, top, left, openUp }
  const planMenuRef = useRef(null);

  useEffect(() => {
    if (!openPlanMenu) return;
    const handleOutside = (e) => {
      if (planMenuRef.current && planMenuRef.current.contains(e.target)) return;
      if (e.target.closest && e.target.closest('.mp-kebab-btn')) return;
      setOpenPlanMenu(null);
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpenPlanMenu(null);
    };
    const handleScroll = () => setOpenPlanMenu(null);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [openPlanMenu]);

  const togglePlanMenu = (e, plan) => {
    e.stopPropagation();
    if (openPlanMenu?.kind === 'plan' && openPlanMenu?.plan?.id === plan.id) {
      setOpenPlanMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 280;
    const approxHeight = 310;
    const openUp = window.innerHeight - rect.bottom < approxHeight && rect.top > approxHeight;
    const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12));
    const top = openUp ? rect.top - 8 : rect.bottom + 8;
    setOpenPlanMenu({ kind: 'plan', plan, top, left, openUp });
  };

  const toggleFloorMenu = (e, floor) => {
    e.stopPropagation();
    if (openPlanMenu?.kind === 'floor' && openPlanMenu?.floor?.id === floor.id) {
      setOpenPlanMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 250;
    const approxHeight = 230;
    const openUp = window.innerHeight - rect.bottom < approxHeight && rect.top > approxHeight;
    const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12));
    const top = openUp ? rect.top - 8 : rect.bottom + 8;
    setOpenPlanMenu({ kind: 'floor', floor, top, left, openUp });
  };

  // Subscribers tab
  const [subsData, setSubsData] = useState(null);
  const [subsLoading, setSubsLoading] = useState(false);

  // Wallet Overview tab
  const [wallets, setWallets] = useState([]);
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletFilter, setWalletFilter] = useState('all');
  const [walletSearch, setWalletSearch] = useState('');
  const [adjustModal, setAdjustModal] = useState(null);
  const [adjustingWallet, setAdjustingWallet] = useState(false);

  // Day-status override modal (Subscribers tab)
  const [manageDaysSub, setManageDaysSub] = useState(null);
  const [manageDays, setManageDays] = useState([]);
  const [manageDaysLoading, setManageDaysLoading] = useState(false);
  const [updatingDayId, setUpdatingDayId] = useState(null);

  // Floors tab
  const [floors, setFloors] = useState([]);
  const [floorsLoading, setFloorsLoading] = useState(false);
  const [floorForm, setFloorForm] = useState(null);
  const [savingFloor, setSavingFloor] = useState(false);

  // Reports tab
  const [reportPlanId, setReportPlanId] = useState('');
  const [reportSubTab, setReportSubTab] = useState('summary');
  const [report1Data, setReport1Data] = useState(null);
  const [report2Data, setReport2Data] = useState(null);
  const [report3Data, setReport3Data] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);

  const loadPlans = useCallback(() => {
    setLoading(true);
    API.get('/meal-plans').then((res) => setPlans(res.data)).finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadPlans(); }, [loadPlans]);

  // Hides everything but #print-area while a report print is in progress,
  // so the print dialog only ever shows the report table, not the whole page.
  useEffect(() => {
    const style = document.createElement('style');
    style.id = 'print-report-style';
    style.innerHTML = `
      @media print {
        body > *:not(#print-area) { display: none !important; }
        #print-area { display: block !important; }
      }
    `;
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); };
  }, []);

  const loadWallets = useCallback(() => {
    setWalletLoading(true);
    API.get('/meal-plans/admin/wallet-overview').then((res) => setWallets(res.data)).finally(() => setWalletLoading(false));
  }, []);

  useEffect(() => {
    if (tab === 'wallet') loadWallets();
  }, [tab, loadWallets]);

  const loadFloors = useCallback(() => {
    setFloorsLoading(true);
    API.get('/meal-plans/floors/all').then((res) => setFloors(res.data)).finally(() => setFloorsLoading(false));
  }, []);

  useEffect(() => {
    if (tab === 'floors') loadFloors();
  }, [tab, loadFloors]);

  const loadReport = useCallback(() => {
    if (!reportPlanId) return;
    setReportLoading(true);
    let endpoint;
    if (reportPlanId === 'all') {
      endpoint = `/meal-plans/reports/all/${reportSubTab}`;
    } else if (reportPlanId.startsWith('month:')) {
      endpoint = `/meal-plans/reports/all/${reportSubTab}?month=${reportPlanId.slice(6)}`;
    } else {
      endpoint = `/meal-plans/${reportPlanId}/report/${reportSubTab}`;
    }
    API.get(endpoint)
      .then((res) => {
        if (reportSubTab === 'summary') setReport1Data(res.data);
        else if (reportSubTab === 'employee-wise') setReport2Data(res.data);
        else setReport3Data(res.data);
      })
      .catch(() => toast.error('Could not load report'))
      .finally(() => setReportLoading(false));
  }, [reportPlanId, reportSubTab]);

  useEffect(() => {
    if (tab === 'reports') loadReport();
  }, [tab, loadReport]);

  const escapeHtml = (val) => String(val ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const fmtNegativeBalance = (bal) => (Number(bal) < 0 ? `-₹${Math.abs(Number(bal)).toFixed(2)}` : '—');

  const printReport = (reportType) => {
    let title = '';
    let headerRow = [];
    let rows = [];

    if (reportType === 'summary' && report1Data) {
      if (report1Data.plans) {
        title = `${report1Data.plan_name || 'All Plans'} — Summary Report`;
        headerRow = ['Plan Name', 'Subscribers', 'Price/Day', 'Total/Head', 'Employer/Head', 'Paid by Employer', 'Paid by Users'];
        rows = report1Data.plans.map((p) => [
          p.plan_name,
          p.total_subscribers,
          `₹${Number(p.employee_payable_per_day).toFixed(0)}`,
          `₹${Number(p.total_amount_per_head).toFixed(0)}`,
          `₹${Number(p.employer_contribution_per_head).toFixed(0)}`,
          `₹${Number(p.total_paid_by_employer).toFixed(0)}`,
          `₹${Number(p.total_paid_by_all_users).toFixed(0)}`,
        ]);
        if (report1Data.grand_totals) {
          rows.push([
            'Grand Total',
            report1Data.grand_totals.total_subscribers,
            '',
            '',
            '',
            `₹${Number(report1Data.grand_totals.total_paid_by_employer).toFixed(0)}`,
            `₹${Number(report1Data.grand_totals.total_paid_by_all_users).toFixed(0)}`,
          ]);
        }
      } else {
        title = `${report1Data.plan_name} — Summary Report`;
        rows = [
          ['Meal Plan Name', report1Data.plan_name],
          ['Total Subscribers', report1Data.total_subscribers],
          ['Total Amount / Head', `₹${Number(report1Data.total_amount_per_head).toFixed(0)}`],
          ['Employer Contribution / Head', `₹${Number(report1Data.employer_contribution_per_head).toFixed(0)}`],
          ['Employee Payable / Day', `₹${Number(report1Data.employee_payable_per_day).toFixed(0)}`],
          ['Total Paid by Employer', `₹${Number(report1Data.total_paid_by_employer).toFixed(0)}`],
          ['Total Paid by All Users', `₹${Number(report1Data.total_paid_by_all_users).toFixed(0)}`],
        ];
      }
    } else if (reportType === 'employee' && report2Data) {
      if (report2Data.meal_days) {
        title = `${report2Data.plan_name} — Employee-wise Report`;
        headerRow = ['Employee Name', 'Employee ID', 'Negative Balance', ...report2Data.meal_days.map((d) => chipLabel(d).date)];
        rows = report2Data.employees.map((emp) => [
          emp.name,
          emp.employee_id,
          fmtNegativeBalance(emp.wallet_balance),
          ...report2Data.meal_days.map((d) => {
            const status = emp.days[d];
            return status === 'collected' ? 'C' : status === 'no_show' ? 'N' : status === 'opted_out' ? 'O' : '–';
          }),
        ]);
      } else {
        title = `${report2Data.plan_name || 'All Plans'} — Employee-wise Report`;
        headerRow = ['Employee Name', 'Employee ID', 'Plan', 'Collected', 'Opted Out', 'No Show', 'Pending', 'Negative Balance'];
        rows = report2Data.employees.map((emp) => [
          emp.employee_name, emp.pis_id, emp.plan_name, emp.collected, emp.opted_out, emp.no_show, emp.pending, fmtNegativeBalance(emp.wallet_balance),
        ]);
      }
    } else if (reportType === 'day' && report3Data) {
      title = `${report3Data.plan_name || 'All Plans'} — Day-wise Report`;
      headerRow = ['Date', 'Total', 'Collected', 'Opted Out', 'No Show', 'Negative Balance', 'Employer Amount'];
      rows = report3Data.days.map((d) => [
        fmtReportDate(d.date), d.total, d.collected, d.opted_out, d.no_show, d.negative_balance || 0, `₹${Number(d.employer_amount).toFixed(0)}`,
      ]);
    } else {
      return;
    }

    const headHtml = headerRow.length
      ? `<thead><tr>${headerRow.map((h) => `<th style="border:1px solid #333;padding:6px 10px;text-align:left;">${escapeHtml(h)}</th>`).join('')}</tr></thead>`
      : '';
    const bodyHtml = `<tbody>${rows.map((row) =>
      `<tr>${row.map((cell) => `<td style="border:1px solid #333;padding:6px 10px;">${escapeHtml(cell)}</td>`).join('')}</tr>`
    ).join('')}</tbody>`;

    const printArea = document.createElement('div');
    printArea.id = 'print-area';
    printArea.style.background = 'white';
    printArea.style.color = 'black';
    printArea.style.padding = '20px';
    printArea.innerHTML = `
      <h2 style="margin:0 0 14px;">${escapeHtml(title)}</h2>
      <table style="border-collapse:collapse;width:100%;font-size:13px;">${headHtml}${bodyHtml}</table>
    `;

    document.body.appendChild(printArea);
    window.print();
    document.body.removeChild(printArea);
  };


  const exportReportExcel = (reportType) => {
    let filename = '';
    let headers = [];
    let rows = [];

    if (reportType === 'summary' && report1Data) {
      if (report1Data.plans) {
        filename = (report1Data.plan_name || 'All_Plans').replace(/\s+/g, '_') + '_Summary_Report.csv';
        headers = ['Plan Name', 'Total Subscribers', 'Employee Payable / Day', 'Total Amount / Head', 'Employer Contribution / Head', 'Total Paid by Employer', 'Total Paid by All Users'];
        rows = report1Data.plans.map((p) => [
          p.plan_name,
          p.total_subscribers,
          String(Number(p.employee_payable_per_day).toFixed(0)),
          String(Number(p.total_amount_per_head).toFixed(0)),
          String(Number(p.employer_contribution_per_head).toFixed(0)),
          String(Number(p.total_paid_by_employer).toFixed(0)),
          String(Number(p.total_paid_by_all_users).toFixed(0)),
        ]);
        if (report1Data.grand_totals) {
          rows.push([
            'Grand Total',
            report1Data.grand_totals.total_subscribers,
            '',
            '',
            '',
            String(Number(report1Data.grand_totals.total_paid_by_employer).toFixed(0)),
            String(Number(report1Data.grand_totals.total_paid_by_all_users).toFixed(0)),
          ]);
        }
      } else {
        filename = report1Data.plan_name.replace(/\s+/g, '_') + '_Summary_Report.csv';
        rows = [
          ['Meal Plan Name', report1Data.plan_name],
          ['Total Subscribers', report1Data.total_subscribers],
          ['Total Amount / Head', String(Number(report1Data.total_amount_per_head).toFixed(0))],
          ['Employer Contribution / Head', String(Number(report1Data.employer_contribution_per_head).toFixed(0))],
          ['Employee Payable / Day', String(Number(report1Data.employee_payable_per_day).toFixed(0))],
          ['Total Paid by Employer', String(Number(report1Data.total_paid_by_employer).toFixed(0))],
          ['Total Paid by All Users', String(Number(report1Data.total_paid_by_all_users).toFixed(0))],
        ];
      }
    } else if (reportType === 'employee' && report2Data) {
      if (report2Data.meal_days) {
        filename = report2Data.plan_name.replace(/\s+/g, '_') + '_Employee_Report.csv';
        headers = ['Employee Name', 'Employee ID', 'Negative Balance', ...report2Data.meal_days.map((d) => chipLabel(d).date)];
        rows = report2Data.employees.map((emp) => [
          emp.name, emp.employee_id, fmtNegativeBalance(emp.wallet_balance),
          ...report2Data.meal_days.map((d) => {
            const status = emp.days[d];
            return status === 'collected' ? 'C' : status === 'no_show' ? 'N' : status === 'opted_out' ? 'O' : '-';
          }),
        ]);
      } else {
        filename = (report2Data.plan_name || 'All_Plans').replace(/\s+/g, '_') + '_Employee_Report.csv';
        headers = ['Employee Name', 'Employee ID', 'Plan', 'Collected', 'Opted Out', 'No Show', 'Pending', 'Negative Balance'];
        rows = report2Data.employees.map((emp) => [
          emp.employee_name, emp.pis_id, emp.plan_name, emp.collected, emp.opted_out, emp.no_show, emp.pending, fmtNegativeBalance(emp.wallet_balance),
        ]);
      }
    } else if (reportType === 'day' && report3Data) {
      filename = (report3Data.plan_name || 'All_Plans').replace(/\s+/g, '_') + '_Day_Report.csv';
      headers = ['Date', 'Total', 'Collected', 'Opted Out', 'No Show', 'Negative Balance', 'Employer Amount'];
      rows = report3Data.days.map((d) => [
        fmtReportDate(d.date), d.total, d.collected, d.opted_out, d.no_show, d.negative_balance || 0, String(Number(d.employer_amount).toFixed(0)),
      ]);
    } else { return; }

    const allRows = headers.length ? [headers, ...rows] : rows;
    const csv = allRows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  };

  const openAddFloor = () => setFloorForm({ id: null, name: '', sort_order: 0, is_active: true });
  const openEditFloor = (floor) => setFloorForm({ id: floor.id, name: floor.name, sort_order: floor.sort_order, is_active: floor.is_active });

  const saveFloor = async (e) => {
    e.preventDefault();
    setSavingFloor(true);
    try {
      if (floorForm.id) {
        await API.put(`/meal-plans/floors/${floorForm.id}`, {
          name: floorForm.name, is_active: floorForm.is_active, sort_order: Number(floorForm.sort_order) || 0,
        });
        toast.success('Floor updated');
      } else {
        await API.post('/meal-plans/floors', { name: floorForm.name, sort_order: Number(floorForm.sort_order) || 0 });
        toast.success('Floor added');
      }
      setFloorForm(null);
      loadFloors();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save floor');
    } finally {
      setSavingFloor(false);
    }
  };

  const toggleFloorActive = async (floor) => {
    try {
      await API.put(`/meal-plans/floors/${floor.id}`, { name: floor.name, is_active: !floor.is_active, sort_order: floor.sort_order });
      toast.success(floor.is_active ? 'Floor deactivated' : 'Floor activated');
      loadFloors();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update floor');
    }
  };

  const deleteFloor = async (floor) => {
    if (floor.in_use) return;
    if (!window.confirm(`Delete "${floor.name}"? This cannot be undone.`)) return;
    try {
      await API.delete(`/meal-plans/floors/${floor.id}`);
      toast.success('Floor deleted');
      loadFloors();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete floor');
    }
  };

  const createPlan = async (e) => {
    e.preventDefault();
    if (createSelectedDays.length === 0) return toast.error('Select at least one meal day');
    setCreating(true);
    try {
      await API.post('/meal-plans', {
        name: form.name,
        meal_type: form.meal_type || 'lunch',
        start_date: form.start_date,
        end_date: form.end_date,
        meal_days: createSelectedDays,
        customer_price_per_day: form.customer_price_per_day,
        employee_subsidy_per_day: form.employee_subsidy_per_day,
        penalty_amount: form.penalty_amount || 0,
        cutoff_time: form.cutoff_time,
        description: form.description,
        subscription_start: localToISTOffset(form.subscription_start),
        subscription_end: localToISTOffset(form.subscription_end),
      });
      toast.success('Meal plan created');
      setForm(emptyForm);
      setCreateSelectedDays([]);
      setTab('active');
      loadPlans();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create plan');
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (plan) => {
    if (plan.subscriber_count > 0) return;
    setEditForm({
      id: plan.id,
      name: plan.name,
      meal_type: plan.meal_type || 'lunch',
      start_date: plan.start_date,
      end_date: plan.end_date,
      customer_price_per_day: plan.customer_price_per_day,
      employee_subsidy_per_day: plan.employee_subsidy_per_day,
      penalty_amount: plan.penalty_amount,
      cutoff_time: (plan.cutoff_time || '08:00:00').slice(0, 5),
      description: plan.description || '',
      subscription_start: isoToLocalIST(plan.subscription_start),
      subscription_end: isoToLocalIST(plan.subscription_end),
    });
    setEditSelectedDays(plan.meal_days || []);
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (editSelectedDays.length === 0) return toast.error('Select at least one meal day');
    setSaving(true);
    try {
      const res = await API.put(`/meal-plans/${editForm.id}`, {
        name: editForm.name,
        meal_type: editForm.meal_type || 'lunch',
        start_date: editForm.start_date,
        end_date: editForm.end_date,
        meal_days: editSelectedDays,
        customer_price_per_day: editForm.customer_price_per_day,
        employee_subsidy_per_day: editForm.employee_subsidy_per_day,
        penalty_amount: editForm.penalty_amount || 0,
        cutoff_time: editForm.cutoff_time,
        description: editForm.description,
        subscription_start: localToISTOffset(editForm.subscription_start),
        subscription_end: localToISTOffset(editForm.subscription_end),
      });
      setPlans(plans.map((p) => (p.id === editForm.id ? { ...p, ...res.data } : p)));
      toast.success('Meal plan updated');
      setEditForm(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update plan');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (plan) => {
    try {
      const res = await API.patch(`/meal-plans/${plan.id}/toggle`);
      setPlans(plans.map((p) => (p.id === plan.id ? { ...p, ...res.data } : p)));
      toast.success(res.data.is_active ? 'Plan activated' : 'Plan deactivated');
    } catch {
      toast.error('Could not update plan');
    }
  };

  const deletePlan = (plan) => {
    if (plan.subscriber_count > 0) {
      toast.error('Cannot delete a plan with active subscribers');
      return;
    }
    setDeleteTargetPlan(plan);
  };

  const confirmDeletePlan = async () => {
    if (!deleteTargetPlan || deletingPlan) return;
    const plan = deleteTargetPlan;
    setDeletingPlan(true);
    try {
      await API.delete(`/meal-plans/${plan.id}`);
      setPlans((prev) => prev.filter((p) => p.id !== plan.id));
      toast.success(`Meal plan "${plan.name}" deleted`);
      setDeleteTargetPlan(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete plan');
    } finally {
      setDeletingPlan(false);
    }
  };

  const downloadSubscribersPDF = () => {
    if (!subsData) return;
    const printWindow = window.open('', '_blank');
    const rows = subsData.subscriptions.map((sub, i) => `
      <tr style="background:${i % 2 === 0 ? '#f9f9f9' : '#fff'}">
        <td>${escapeHtml(sub.subscriber_name || sub.customer_name || '-')}</td>
        <td>${escapeHtml(sub.email || '-')}</td>
        <td>${escapeHtml(sub.phone || '-')}</td>
        <td>${escapeHtml(sub.pis_id || '-')}</td>
        <td>${escapeHtml(sub.phase || '-')}</td>
        <td>${escapeHtml(sub.department || '-')}</td>
        <td>${escapeHtml([sub.building, sub.floor].filter(Boolean).join(' / ') || '-')}</td>
        <td>${sub.total_days}</td>
        <td>₹${Number(sub.amount_paid).toFixed(0)}</td>
        <td style="color:${Number(sub.wallet_balance) < 0 ? '#e53935' : '#2e7d32'}">₹${Number(sub.wallet_balance).toFixed(2)}</td>
        <td>${escapeHtml(sub.status)}</td>
      </tr>`).join('');
    printWindow.document.write(`
      <html><head><title>${escapeHtml(subsData.plan.name)} — Subscribers</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 20px; font-size: 12px; }
        h2 { color: #02457A; }
        .summary { margin-bottom: 16px; color: #555; }
        table { width: 100%; border-collapse: collapse; }
        th { background: #02457A; color: white; padding: 8px; text-align: left; }
        td { padding: 7px 8px; border-bottom: 1px solid #eee; }
        @media print { body { padding: 0; } }
      </style></head>
      <body>
        <h2>${escapeHtml(subsData.plan.name)} — Subscribers</h2>
        <div class="summary">
          Total Subscribers: <b>${subsData.summary.total_subscribers}</b> &nbsp;|&nbsp;
          Total Revenue: <b>₹${subsData.summary.total_revenue.toFixed(0)}</b> &nbsp;|&nbsp;
          Total Employee Subsidy: <b>₹${subsData.summary.total_employee_subsidy.toFixed(0)}</b>
        </div>
        <table>
          <thead><tr>
            <th>Name</th><th>Email</th><th>Phone</th><th>PIS ID</th><th>Phase</th>
            <th>Department</th><th>Building / Floor</th><th>Days</th>
            <th>Amount Paid</th><th>Wallet Balance</th><th>Status</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </body></html>`);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => { printWindow.print(); printWindow.close(); }, 500);
  };

  const downloadSubscribersExcel = () => {
    if (!subsData) return;
    const headers = ['Name','Email','Phone','PIS ID','Phase','Department','Building / Floor','Days','Amount Paid','Wallet Balance','Status'];
    const rows = subsData.subscriptions.map(sub => [
      sub.subscriber_name || sub.customer_name || '',
      sub.email || '',
      sub.phone || '',
      sub.pis_id || '',
      sub.phase || '',
      sub.department || '',
      [sub.building, sub.floor].filter(Boolean).join(' / '),
      sub.total_days,
      Number(sub.amount_paid).toFixed(0),
      Number(sub.wallet_balance).toFixed(2),
      sub.status,
    ]);
    const csvContent = [headers, ...rows]
      .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${subsData.plan.name.replace(/\s+/g, '_')}_subscribers.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const viewSubscribers = async (plan) => {
    setTab('subscribers');
    setSubsLoading(true);
    setSubsData(null);
    try {
      const res = await API.get(`/meal-plans/${plan.id}/subscriptions`);
      setSubsData(res.data);
    } catch {
      toast.error('Could not load subscribers');
    } finally {
      setSubsLoading(false);
    }
  };

  const filteredWallets = wallets.filter((w) => {
    if (walletFilter === 'positive' && !(Number(w.balance) > 0)) return false;
    if (walletFilter === 'negative' && !(Number(w.balance) < 0)) return false;
    const q = walletSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(w.customer_name || '').toLowerCase().includes(q) ||
      String(w.customer_email || '').toLowerCase().includes(q) ||
      String(w.pis_id || '').toLowerCase().includes(q)
    );
  });

  const openAdjustWallet = (w) => {
    setAdjustModal({
      user_id: w.user_id,
      customer_name: w.customer_name,
      customer_email: w.customer_email,
      pis_id: w.pis_id,
      balance: Number(w.balance),
      mode: 'add',
      amount: '',
      reason: '',
    });
  };

  const saveWalletAdjust = async (e) => {
    e.preventDefault();
    if (!adjustModal) return;
    const num = Number(adjustModal.amount);
    if (!Number.isFinite(num) || (adjustModal.mode !== 'set' && num <= 0)) {
      return toast.error('Enter a valid amount');
    }
    if (!adjustModal.reason.trim()) {
      return toast.error('Reason is required');
    }
    setAdjustingWallet(true);
    try {
      const res = await API.post('/meal-plans/admin/wallet-adjust', {
        user_id: adjustModal.user_id,
        mode: adjustModal.mode,
        amount: num,
        reason: adjustModal.reason.trim(),
      });
      toast.success(`Wallet updated: ₹${Number(res.data.balance).toFixed(2)}`);
      setWallets((prev) =>
        prev.map((w) => (w.user_id === adjustModal.user_id ? { ...w, balance: res.data.balance } : w))
      );
      setAdjustModal(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update wallet');
    } finally {
      setAdjustingWallet(false);
    }
  };

  const openManageDays = async (sub) => {
    setManageDaysSub(sub);
    setManageDays([]);
    setManageDaysLoading(true);
    try {
      const res = await API.get(`/meal-plans/admin/subscriptions/${sub.id}/days`);
      setManageDays(res.data);
    } catch {
      toast.error('Could not load meal days');
      setManageDaysSub(null);
    } finally {
      setManageDaysLoading(false);
    }
  };

  const updateDayStatus = async (dayId, newStatus) => {
    setUpdatingDayId(dayId);
    try {
      const res = await API.patch(`/meal-plans/admin/days/${dayId}/status`, { status: newStatus });
      setManageDays((prev) => prev.map((d) => (d.id === dayId ? res.data : d)));
      toast.success(`Updated ${res.data.date} to ${res.data.status}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update day status');
    } finally {
      setUpdatingDayId(null);
    }
  };

  return (
    <AdminShell
      title="Meal Plans & Wallet Hub"
      subtitle="Subsidy plans, subscribers, floors & reports"
      flush
    >
      <div style={s.tabs}>
        {canTab('active') && <button style={tab === 'active' ? s.tabActive : s.tab} onClick={() => setTab('active')}>Active Plans</button>}
        {canTab('create') && <button style={tab === 'create' ? s.tabActive : s.tab} onClick={() => setTab('create')}>Create Plan</button>}
        {canTab('subscribers') && <button style={tab === 'subscribers' ? s.tabActive : s.tab} onClick={() => setTab('subscribers')}>Subscribers</button>}
        {canTab('wallet') && <button style={tab === 'wallet' ? s.tabActive : s.tab} onClick={() => setTab('wallet')}>Wallet Overview</button>}
        {canTab('floors') && <button style={tab === 'floors' ? s.tabActive : s.tab} onClick={() => setTab('floors')}>Floors</button>}
        {canTab('reports') && <button style={tab === 'reports' ? s.tabActive : s.tab} onClick={() => setTab('reports')}>Reports</button>}
      </div>

      <div style={s.body}>
        {tab === 'active' && (
          loading ? <p style={s.loadingText}>Loading meal plans...</p> : (
            plans.length === 0 ? (
              <div style={s.empty}><p style={s.emptyText}>No meal plans yet. Create one to get started.</p></div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={s.table}>
                  <thead>
                    <tr style={s.tableHeader}>
                      <th style={s.th}>Plan Name</th>
                      <th style={s.th}>Date Range</th>
                      <th style={s.th}>Days</th>
                      <th style={s.th}>Customer ₹/day</th>
                      <th style={s.th}>Employee ₹/day</th>
                      <th style={s.th}>Penalty</th>
                      <th style={s.th}>Subscription Window</th>
                      <th style={s.th}>Subscribers</th>
                      <th style={s.th}>Status</th>
                      <th style={{ ...s.th, textAlign: 'center', width: '80px' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plans.map((p) => (
                      <tr key={p.id} style={s.tr}>
                        <td style={s.td}><strong>{p.name}</strong></td>
                        <td style={s.td}>{p.start_date} → {p.end_date}</td>
                        <td style={s.td}>{p.total_days}</td>
                        <td style={s.td}>₹{Number(p.customer_price_per_day).toFixed(0)}</td>
                        <td style={s.td}>₹{Number(p.employee_subsidy_per_day).toFixed(0)}</td>
                        <td style={s.td}>₹{Number(p.penalty_amount).toFixed(0)}</td>
                        <td style={s.td}>
                          {p.subscription_start || p.subscription_end ? (
                            <span>
                              {formatWindowDateTime(p.subscription_start) || 'No start'} → {formatWindowDateTime(p.subscription_end) || 'No end'}
                            </span>
                          ) : (
                            <span style={s.openBadge}>Open</span>
                          )}
                        </td>
                        <td style={s.td}><span style={s.subBadge}>{p.subscriber_count}</span></td>
                        <td style={s.td}>
                          <span style={{ ...s.badge, background: p.is_active ? '#4caf50' : '#9e9e9e' }}>
                            {p.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td style={{ ...s.td, textAlign: 'center' }}>
                          <button
                            type="button"
                            className="mp-kebab-btn"
                            aria-label={`Actions for ${p.name}`}
                            aria-haspopup="menu"
                            aria-expanded={openPlanMenu?.plan?.id === p.id}
                            style={{
                              ...s.kebabBtn,
                              ...(openPlanMenu?.plan?.id === p.id ? s.kebabBtnActive : {}),
                            }}
                            onClick={(e) => togglePlanMenu(e, p)}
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
          )
        )}

        {tab === 'create' && (
          <form style={s.form} onSubmit={createPlan}>
            <h2 style={s.formTitle}>Create New Meal Plan</h2>

            <label style={s.fieldLabel}>Plan Name</label>
            <input style={s.input} placeholder="e.g. October Lunch Plan" value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })} required />

            <label style={s.fieldLabel}>Meal Type</label>
            <select style={s.input} value={form.meal_type}
              onChange={(e) => setForm({ ...form, meal_type: e.target.value })}>
              <option value="lunch">Lunch Plan</option>
              <option value="dinner">Dinner Plan</option>
            </select>

            <div style={s.row2}>
              <div style={{ flex: 1 }}>
                <label style={s.fieldLabel}>Start Date</label>
                <input style={s.input} type="date" value={form.start_date}
                  onChange={(e) => setForm({ ...form, start_date: e.target.value })} required />
              </div>
              <div style={{ flex: 1 }}>
                <label style={s.fieldLabel}>End Date</label>
                <input style={s.input} type="date" value={form.end_date} min={form.start_date || undefined}
                  onChange={(e) => setForm({ ...form, end_date: e.target.value })} required />
              </div>
            </div>

            <label style={s.fieldLabel}>Meal Days</label>
            <MealDayPicker
              startDate={form.start_date}
              endDate={form.end_date}
              initialSelectedDays={[]}
              onChange={setCreateSelectedDays}
              pricePerDay={form.customer_price_per_day}
            />

            <div style={s.row2}>
              <div style={{ flex: 1 }}>
                <label style={s.fieldLabel}>Customer Price / Day (₹)</label>
                <input style={s.input} type="number" min="0" step="0.01" value={form.customer_price_per_day}
                  onChange={(e) => setForm({ ...form, customer_price_per_day: e.target.value })} required />
              </div>
              <div style={{ flex: 1 }}>
                <label style={s.fieldLabel}>Employee Subsidy / Day (₹)</label>
                <input style={s.input} type="number" min="0" step="0.01" value={form.employee_subsidy_per_day}
                  onChange={(e) => setForm({ ...form, employee_subsidy_per_day: e.target.value })} required />
              </div>
            </div>

            <div style={s.totalBox}>
              Total price: {createSelectedDays.length} days × ₹{Number(form.customer_price_per_day || 0).toFixed(0)}
              {' = '}
              <strong>₹{(createSelectedDays.length * Number(form.customer_price_per_day || 0)).toFixed(0)}</strong>
              {' (what the customer pays)'}
            </div>

            <div style={s.row2}>
              <div style={{ flex: 1 }}>
                <label style={s.fieldLabel}>Penalty Amount (₹)</label>
                <input style={s.input} type="number" min="0" step="0.01" value={form.penalty_amount}
                  onChange={(e) => setForm({ ...form, penalty_amount: e.target.value })} placeholder="0" />
              </div>
              <div style={{ flex: 1 }}>
                <label style={s.fieldLabel}>Daily Cutoff Time</label>
                <input style={s.input} type="time" value={form.cutoff_time}
                  onChange={(e) => setForm({ ...form, cutoff_time: e.target.value })} required />
              </div>
            </div>

            <label style={s.fieldLabel}>Description</label>
            <textarea style={{ ...s.input, minHeight: '70px', resize: 'vertical' }} value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} />

            <div style={s.row2}>
              <div style={{ flex: 1 }}>
                <label style={s.fieldLabel}>Subscription Window Start</label>
                <input style={s.input} type="datetime-local" value={form.subscription_start}
                  onChange={(e) => setForm({ ...form, subscription_start: e.target.value })} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={s.fieldLabel}>Subscription Window End</label>
                <input style={s.input} type="datetime-local" value={form.subscription_end}
                  onChange={(e) => setForm({ ...form, subscription_end: e.target.value })} />
              </div>
            </div>
            <p style={s.windowHint}>Customers can only subscribe during this window.</p>

            <button style={{ ...s.submitBtn, opacity: creating ? 0.6 : 1 }} type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Create Meal Plan'}
            </button>
          </form>
        )}

        {tab === 'subscribers' && (
          subsLoading ? <p style={s.loadingText}>Loading subscribers...</p> : (
            !subsData ? (
              <div style={s.empty}>
                <p style={s.emptyText}>Select a plan from "Active Plans" and click "View Subscribers".</p>
              </div>
            ) : (
              <div>
                <h2 style={s.formTitle}>{subsData.plan.name} — Subscribers</h2>
                <div style={s.summaryBar}>
                  <span>Total Subscribers: <b>{subsData.summary.total_subscribers}</b></span>
                  <span>Total Revenue: <b>₹{subsData.summary.total_revenue.toFixed(0)}</b></span>
                  <span>Total Employee Subsidy: <b>₹{subsData.summary.total_employee_subsidy.toFixed(0)}</b></span>
                </div>
                {subsData.subscriptions.length === 0 ? (
                  <div style={s.empty}><p style={s.emptyText}>No subscribers yet for this plan.</p></div>
                ) : (
                  <div>
                    <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
                      <button onClick={downloadSubscribersPDF} style={{ ...s.smallBtn, background: '#e53935', color: '#fff', borderColor: '#e53935' }}>⬇ Download PDF</button>
                      <button onClick={downloadSubscribersExcel} style={{ ...s.smallBtn, background: '#2e7d32', color: '#fff', borderColor: '#2e7d32' }}>⬇ Download Excel</button>
                    </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={s.table}>
                      <thead>
                        <tr style={s.tableHeader}>
                          <th style={s.th}>Employee</th>
                          <th style={s.th}>Name</th>
                          <th style={s.th}>Email</th>
                          <th style={s.th}>Phone</th>
                          <th style={s.th}>Phase</th>
                          <th style={s.th}>PIS ID</th>
                          <th style={s.th}>Department</th>
                          <th style={s.th}>Building / Floor</th>
                          <th style={s.th}>Days</th>
                          <th style={s.th}>Amount Paid</th>
                          <th style={s.th}>Wallet Balance</th>
                          <th style={s.th}>Status</th>
                          <th style={s.th}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {subsData.subscriptions.map((sub) => (
                          <tr key={sub.id} style={s.tr}>
                            <td style={s.td}>{sub.customer_name}</td>
                            <td style={s.td}>{sub.subscriber_name || '-'}</td>
                            <td style={s.td}>{sub.email || '-'}</td>
                            <td style={s.td}>{sub.phone || '-'}</td>
                            <td style={s.td}>{sub.phase || '-'}</td>
                            <td style={s.td}>{sub.pis_id || '-'}</td>
                            <td style={s.td}>{sub.department || '-'}</td>
                            <td style={s.td}>{[sub.building, sub.floor].filter(Boolean).join(' / ') || '-'}</td>
                            <td style={s.td}>{sub.total_days}</td>
                            <td style={s.td}>₹{Number(sub.amount_paid).toFixed(0)}</td>
                            <td style={s.td}>
                              <span style={{ color: Number(sub.wallet_balance) < 0 ? '#e53935' : '#2e7d32', fontWeight: 'bold' }}>
                                ₹{Number(sub.wallet_balance).toFixed(2)}
                              </span>
                            </td>
                            <td style={s.td}>
                              <span style={{ ...s.badge, background: sub.status === 'active' ? '#4caf50' : sub.status === 'cancelled' ? '#e53935' : '#9e9e9e' }}>
                                {sub.status}
                              </span>
                            </td>
                            <td style={s.td}>
                              <button style={s.smallBtn} onClick={() => openManageDays(sub)}>Manage Days</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  </div>
                )}
              </div>
            )
          )
        )}

        {tab === 'wallet' && (
          walletLoading ? <p style={s.loadingText}>Loading wallet balances...</p> : (
            <div>
              <div style={{ ...s.filterBar, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button style={walletFilter === 'all' ? s.filterBtnActive : s.filterBtn} onClick={() => setWalletFilter('all')}>All</button>
                  <button style={walletFilter === 'positive' ? s.filterBtnActive : s.filterBtn} onClick={() => setWalletFilter('positive')}>Positive</button>
                  <button style={walletFilter === 'negative' ? s.filterBtnActive : s.filterBtn} onClick={() => setWalletFilter('negative')}>Negative</button>
                </div>
                <input
                  style={{ ...s.input, maxWidth: '280px', marginBottom: 0 }}
                  placeholder="Search PIS ID, name, or email..."
                  value={walletSearch}
                  onChange={(e) => setWalletSearch(e.target.value)}
                />
              </div>
              {filteredWallets.length === 0 ? (
                <div style={s.empty}><p style={s.emptyText}>No wallet balances to show.</p></div>
              ) : (
                <table style={s.table}>
                  <thead>
                    <tr style={s.tableHeader}>
                      <th style={s.th}>Customer</th>
                      <th style={s.th}>PIS ID</th>
                      <th style={s.th}>Email</th>
                      <th style={s.th}>Wallet Balance</th>
                      <th style={s.th}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredWallets.map((w) => (
                      <tr key={w.user_id} style={s.tr}>
                        <td style={s.td}>{w.customer_name}</td>
                        <td style={s.td}>{w.pis_id || '-'}</td>
                        <td style={s.td}>{w.customer_email}</td>
                        <td style={s.td}>
                          <span style={{ color: Number(w.balance) < 0 ? '#e53935' : '#2e7d32', fontWeight: 'bold' }}>
                            ₹{Number(w.balance).toFixed(2)}
                          </span>
                        </td>
                        <td style={s.td}>
                          <button style={s.smallBtn} onClick={() => openAdjustWallet(w)}>Adjust Wallet</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )
        )}

        {tab === 'floors' && (
          <div>
            <div style={s.floorsHeader}>
              <h2 style={s.formTitle}>Meal Plan Floors</h2>
              <button style={s.submitBtnSmall} onClick={openAddFloor}>+ Add Floor</button>
            </div>
            {floorsLoading ? <p style={s.loadingText}>Loading floors...</p> : (
              floors.length === 0 ? (
                <div style={s.empty}><p style={s.emptyText}>No floors yet. Add one to get started.</p></div>
              ) : (
                <table style={s.table}>
                  <thead>
                    <tr style={s.tableHeader}>
                      <th style={s.th}>Name</th>
                      <th style={s.th}>Status</th>
                      <th style={s.th}>Sort Order</th>
                      <th style={{ ...s.th, textAlign: 'center', width: '80px' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {floors.map((f) => (
                      <tr key={f.id} style={s.tr}>
                        <td style={s.td}><strong>{f.name}</strong></td>
                        <td style={s.td}>
                          <span style={{ ...s.badge, background: f.is_active ? '#4caf50' : '#9e9e9e' }}>
                            {f.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td style={s.td}>{f.sort_order}</td>
                        <td style={{ ...s.td, textAlign: 'center' }}>
                          <button
                            type="button"
                            className="mp-kebab-btn"
                            aria-label={`Actions for ${f.name}`}
                            aria-haspopup="menu"
                            aria-expanded={openPlanMenu?.kind === 'floor' && openPlanMenu?.floor?.id === f.id}
                            style={{
                              ...s.kebabBtn,
                              ...(openPlanMenu?.kind === 'floor' && openPlanMenu?.floor?.id === f.id ? s.kebabBtnActive : {}),
                            }}
                            onClick={(e) => toggleFloorMenu(e, f)}
                          >
                            ⋮
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            )}
          </div>
        )}
        {tab === 'reports' && (
          <div>
            <div style={s.reportControls}>
              <select
                style={{ ...s.input, maxWidth: '320px' }}
                value={reportPlanId}
                onChange={(e) => {
                  setReport1Data(null);
                  setReport2Data(null);
                  setReport3Data(null);
                  setReportPlanId(e.target.value);
                }}
              >
                <option value="">Select a plan...</option>
                <option value="all">All Plans</option>
                {(() => {
                  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
                  const months = Array.from(new Set(plans.map((p) => (p.start_date || '').slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))).sort().reverse();
                  if (!months.length) return null;
                  return (
                    <optgroup label="Month-wise Plans">
                      {months.map((ym) => {
                        const [y, m] = ym.split('-').map(Number);
                        return <option key={`month:${ym}`} value={`month:${ym}`}>{monthNames[m - 1] || ym} {y} — Month Plan</option>;
                      })}
                    </optgroup>
                  );
                })()}
                <optgroup label="Individual Plans">
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </optgroup>
              </select>
            </div>

            {reportPlanId && (
              <>
                <div style={s.filterBar}>
                  <button style={reportSubTab === 'summary' ? s.filterBtnActive : s.filterBtn} onClick={() => setReportSubTab('summary')}>Summary</button>
                  <button style={reportSubTab === 'employee-wise' ? s.filterBtnActive : s.filterBtn} onClick={() => setReportSubTab('employee-wise')}>Employee-wise</button>
                  <button style={reportSubTab === 'day-wise' ? s.filterBtnActive : s.filterBtn} onClick={() => setReportSubTab('day-wise')}>Day-wise</button>
                </div>

                {reportLoading ? <p style={s.loadingText}>Loading report...</p> : (
                  <>
                    {reportSubTab === 'summary' && report1Data && (
                      report1Data.plans ? (
                        <div style={s.summaryCard}>
                          <h2 style={s.formTitle}>{report1Data.plan_name || 'All Plans'} — Combined Summary</h2>
                          {report1Data.grand_totals && (
                            <div style={s.summaryGrid}>
                              <div style={s.summaryItem}><span style={s.summaryLabel}>Total Plans</span><span style={s.summaryValue}>{report1Data.plans.length}</span></div>
                              <div style={s.summaryItem}><span style={s.summaryLabel}>Total Subscribers</span><span style={s.summaryValue}>{report1Data.grand_totals.total_subscribers}</span></div>
                              <div style={s.summaryItem}><span style={s.summaryLabel}>Total Paid by Employer</span><span style={s.summaryValue}>₹{Number(report1Data.grand_totals.total_paid_by_employer).toFixed(0)}</span></div>
                              <div style={s.summaryItem}><span style={s.summaryLabel}>Total Paid by All Users</span><span style={s.summaryValue}>₹{Number(report1Data.grand_totals.total_paid_by_all_users).toFixed(0)}</span></div>
                            </div>
                          )}
                          <div style={{ overflowX: 'auto', marginBottom: '16px' }}>
                            <table style={s.table}>
                              <thead>
                                <tr style={s.tableHeader}>
                                  <th style={s.th}>Plan Name</th>
                                  <th style={s.th}>Subscribers</th>
                                  <th style={s.th}>Price/Day</th>
                                  <th style={s.th}>Total/Head</th>
                                  <th style={s.th}>Employer/Head</th>
                                  <th style={s.th}>Paid by Employer</th>
                                  <th style={s.th}>Paid by Users</th>
                                </tr>
                              </thead>
                              <tbody>
                                {report1Data.plans.map((p) => (
                                  <tr key={p.plan_id} style={s.tr}>
                                    <td style={s.td}>{p.plan_name}</td>
                                    <td style={s.td}>{p.total_subscribers}</td>
                                    <td style={s.td}>₹{Number(p.employee_payable_per_day).toFixed(0)}</td>
                                    <td style={s.td}>₹{Number(p.total_amount_per_head).toFixed(0)}</td>
                                    <td style={s.td}>₹{Number(p.employer_contribution_per_head).toFixed(0)}</td>
                                    <td style={s.td}>₹{Number(p.total_paid_by_employer).toFixed(0)}</td>
                                    <td style={s.td}>₹{Number(p.total_paid_by_all_users).toFixed(0)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <button style={s.submitBtnSmall} onClick={() => printReport('summary')}>Download PDF</button>
                          <button style={{ ...s.submitBtnSmall, background: '#2e7d32', marginLeft: 8 }} onClick={() => exportReportExcel('summary')}>Download Excel</button>
                        </div>
                      ) : (
                        <div style={s.summaryCard}>
                          <h2 style={s.formTitle}>{report1Data.plan_name} — Plan Summary</h2>
                          <div style={s.summaryGrid}>
                            <div style={s.summaryItem}><span style={s.summaryLabel}>Total Subscribers</span><span style={s.summaryValue}>{report1Data.total_subscribers}</span></div>
                            <div style={s.summaryItem}><span style={s.summaryLabel}>Total Amount / Head</span><span style={s.summaryValue}>₹{Number(report1Data.total_amount_per_head).toFixed(0)}</span></div>
                            <div style={s.summaryItem}><span style={s.summaryLabel}>Employer Contribution / Head</span><span style={s.summaryValue}>₹{Number(report1Data.employer_contribution_per_head).toFixed(0)}</span></div>
                            <div style={s.summaryItem}><span style={s.summaryLabel}>Employee Payable / Day</span><span style={s.summaryValue}>₹{Number(report1Data.employee_payable_per_day).toFixed(0)}</span></div>
                            <div style={s.summaryItem}><span style={s.summaryLabel}>Total Paid by Employer</span><span style={s.summaryValue}>₹{Number(report1Data.total_paid_by_employer).toFixed(0)}</span></div>
                            <div style={s.summaryItem}><span style={s.summaryLabel}>Total Paid by All Users</span><span style={s.summaryValue}>₹{Number(report1Data.total_paid_by_all_users).toFixed(0)}</span></div>
                          </div>
                          <button style={s.submitBtnSmall} onClick={() => printReport('summary')}>Download PDF</button>
                          <button style={{ ...s.submitBtnSmall, background: '#2e7d32', marginLeft: 8 }} onClick={() => exportReportExcel('summary')}>Download Excel</button>
                        </div>
                      )
                    )}

                    {reportSubTab === 'employee-wise' && report2Data && (
                      <div>
                        <div style={s.floorsHeader}>
                          <h2 style={s.formTitle}>
                            {report2Data.meal_days ? `${report2Data.plan_name} — Employee-wise Day Status` : `${report2Data.plan_name || 'All Plans'} — Employee-wise Summary`}
                          </h2>
                          <div>
                            <button style={s.submitBtnSmall} onClick={() => printReport('employee')}>Download PDF</button>
                            <button style={{ ...s.submitBtnSmall, background: '#2e7d32', marginLeft: 8 }} onClick={() => exportReportExcel('employee')}>Download Excel</button>
                          </div>
                        </div>
                        {report2Data.employees.length === 0 ? (
                          <div style={s.empty}><p style={s.emptyText}>No subscribers found.</p></div>
                        ) : report2Data.meal_days ? (
                          <div style={{ overflowX: 'auto' }}>
                            <table style={s.table}>
                              <thead>
                                <tr style={s.tableHeader}>
                                  <th style={s.th}>Employee Name</th>
                                  <th style={s.th}>Employee ID</th>
                                  <th style={s.th}>Negative Balance</th>
                                  {report2Data.meal_days.map((d) => (
                                    <th key={d} style={{ ...s.th, width: '40px', textAlign: 'center' }}>{chipLabel(d).date}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {report2Data.employees.map((emp) => (
                                  <tr key={emp.employee_id} style={s.tr}>
                                    <td style={s.td}>{emp.name}</td>
                                    <td style={s.td}>{emp.employee_id}</td>
                                    <td style={{ ...s.td, color: Number(emp.wallet_balance) < 0 ? '#e53935' : '#5B6B70', fontWeight: Number(emp.wallet_balance) < 0 ? 'bold' : 'normal' }}>
                                      {fmtNegativeBalance(emp.wallet_balance)}
                                    </td>
                                    {report2Data.meal_days.map((d) => {
                                      const status = emp.days[d];
                                      const letter = status === 'collected' ? 'C' : status === 'no_show' ? 'N' : status === 'opted_out' ? 'O' : '–';
                                      const bg = status === 'collected' ? '#4caf50' : status === 'no_show' ? '#e53935' : status === 'opted_out' ? '#9e9e9e' : '#D6EBEE';
                                      const color = status ? 'white' : '#97CADB';
                                      return (
                                        <td key={d} style={{ ...s.td, textAlign: 'center', width: '40px' }}>
                                          <span style={{ ...s.dayPill, background: bg, color }}>{letter}</span>
                                        </td>
                                      );
                                    })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div style={{ overflowX: 'auto' }}>
                            <table style={s.table}>
                              <thead>
                                <tr style={s.tableHeader}>
                                  <th style={s.th}>Employee Name</th>
                                  <th style={s.th}>Employee ID</th>
                                  <th style={s.th}>Plan</th>
                                  <th style={s.th}>Collected</th>
                                  <th style={s.th}>Opted Out</th>
                                  <th style={s.th}>No Show</th>
                                  <th style={s.th}>Pending</th>
                                  <th style={s.th}>Negative Balance</th>
                                </tr>
                              </thead>
                              <tbody>
                                {report2Data.employees.map((emp) => (
                                  <tr key={emp.subscription_id} style={s.tr}>
                                    <td style={s.td}>{emp.employee_name}</td>
                                    <td style={s.td}>{emp.pis_id}</td>
                                    <td style={s.td}>{emp.plan_name}</td>
                                    <td style={s.td}>{emp.collected}</td>
                                    <td style={s.td}>{emp.opted_out}</td>
                                    <td style={s.td}>{emp.no_show}</td>
                                    <td style={s.td}>{emp.pending}</td>
                                    <td style={{ ...s.td, color: Number(emp.wallet_balance) < 0 ? '#e53935' : '#5B6B70', fontWeight: Number(emp.wallet_balance) < 0 ? 'bold' : 'normal' }}>
                                      {fmtNegativeBalance(emp.wallet_balance)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {reportSubTab === 'day-wise' && report3Data && (
                      <div>
                        <div style={s.floorsHeader}>
                          <h2 style={s.formTitle}>{report3Data.plan_name || 'All Plans'} — Day-wise Report</h2>
                          <div>
                            <button style={s.submitBtnSmall} onClick={() => printReport('day')}>
                              Download PDF
                            </button>
                            <button style={{ ...s.submitBtnSmall, background: '#2e7d32', marginLeft: 8 }} onClick={() => exportReportExcel('day')}>
                              Download Excel
                            </button>
                          </div>
                        </div>
                        <table style={s.table}>
                          <thead>
                            <tr style={s.tableHeader}>
                              <th style={s.th}>Day</th>
                              <th style={s.th}>Total Quantity</th>
                              <th style={s.th}>Collected</th>
                              <th style={s.th}>Opted Out</th>
                              <th style={s.th}>No Show</th>
                              <th style={s.th}>Negative Balance</th>
                              <th style={s.th}>Employer Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {report3Data.days.map((d) => (
                              <tr key={d.date} style={s.tr}>
                                <td style={s.td}>{fmtReportDate(d.date)}</td>
                                <td style={s.td}>{d.total}</td>
                                <td style={s.td}>{d.collected}</td>
                                <td style={s.td}>{d.opted_out}</td>
                                <td style={s.td}>{d.no_show}</td>
                                <td style={{ ...s.td, color: (d.negative_balance || 0) > 0 ? '#e53935' : '#5B6B70', fontWeight: (d.negative_balance || 0) > 0 ? 'bold' : 'normal' }}>
                                  {d.negative_balance || 0}
                                </td>
                                <td style={s.td}>₹{Number(d.employer_amount).toFixed(0)}</td>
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
        )}
      </div>

      {floorForm && (
        <div style={s.modal}>
          <div style={{ ...s.modalContent, maxWidth: '420px' }}>
            <h2 style={s.formTitle}>{floorForm.id ? 'Edit Floor' : 'Add Floor'}</h2>
            <form onSubmit={saveFloor}>
              <label style={s.fieldLabel}>Floor Name</label>
              <input style={s.input} value={floorForm.name}
                onChange={(e) => setFloorForm({ ...floorForm, name: e.target.value })} required />

              <label style={s.fieldLabel}>Sort Order</label>
              <input style={s.input} type="number" value={floorForm.sort_order}
                onChange={(e) => setFloorForm({ ...floorForm, sort_order: e.target.value })} />

              <div style={s.modalActions}>
                <button type="button" style={s.cancelBtn} onClick={() => setFloorForm(null)} disabled={savingFloor}>Cancel</button>
                <button type="submit" style={{ ...s.saveBtn, opacity: savingFloor ? 0.6 : 1 }} disabled={savingFloor}>
                  {savingFloor ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {adjustModal && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <h2 style={s.formTitle}>Adjust Wallet — {adjustModal.customer_name}</h2>
            <p style={{ margin: '0 0 12px', color: '#555', fontSize: '13px' }}>
              {adjustModal.pis_id ? `PIS: ${adjustModal.pis_id} · ` : ''}{adjustModal.customer_email} · Current: <b>₹{adjustModal.balance.toFixed(2)}</b>
            </p>
            <form onSubmit={saveWalletAdjust}>
              <label style={s.fieldLabel}>Action</label>
              <select
                style={s.input}
                value={adjustModal.mode}
                onChange={(e) => setAdjustModal({ ...adjustModal, mode: e.target.value })}
              >
                <option value="add">Add (+ Credit)</option>
                <option value="deduct">Deduct (- Debit)</option>
                <option value="set">Set Exact Balance</option>
              </select>

              <label style={s.fieldLabel}>Amount (₹)</label>
              <input
                style={s.input}
                type="number"
                step="0.01"
                value={adjustModal.amount}
                onChange={(e) => setAdjustModal({ ...adjustModal, amount: e.target.value })}
                placeholder="e.g. 40"
                required
              />

              <label style={s.fieldLabel}>Reason (Audit Log)</label>
              <input
                style={s.input}
                value={adjustModal.reason}
                onChange={(e) => setAdjustModal({ ...adjustModal, reason: e.target.value })}
                placeholder="e.g. Reversal of no-show penalty"
                required
              />

              <div style={s.modalActions}>
                <button type="button" style={s.cancelBtn} onClick={() => setAdjustModal(null)} disabled={adjustingWallet}>Cancel</button>
                <button type="submit" style={s.submitBtnSmall} disabled={adjustingWallet}>
                  {adjustingWallet ? 'Saving...' : 'Save Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {manageDaysSub && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ ...s.formTitle, margin: 0 }}>
                Meal Days — {manageDaysSub.subscriber_name || manageDaysSub.customer_name} {manageDaysSub.pis_id ? `(${manageDaysSub.pis_id})` : ''}
              </h2>
              <button type="button" style={s.smallBtn} onClick={() => setManageDaysSub(null)}>✕</button>
            </div>
            {manageDaysLoading ? (
              <p style={s.loadingText}>Loading meal days...</p>
            ) : (
              <div style={{ maxHeight: '420px', overflowY: 'auto' }}>
                <table style={s.table}>
                  <thead>
                    <tr style={s.tableHeader}>
                      <th style={s.th}>Date</th>
                      <th style={s.th}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {manageDays.map((d) => (
                      <tr key={d.id} style={s.tr}>
                        <td style={s.td}>{fmtReportDate(d.date)}</td>
                        <td style={s.td}>
                          <select
                            style={{ ...s.input, marginBottom: 0, padding: '6px 8px' }}
                            value={d.status}
                            disabled={updatingDayId === d.id}
                            onChange={(e) => updateDayStatus(d.id, e.target.value)}
                          >
                            <option value="pending">pending</option>
                            <option value="confirmed">confirmed</option>
                            <option value="collected">collected</option>
                            <option value="opted_out">opted_out</option>
                            <option value="no_show">no_show</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {editForm && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <h2 style={s.formTitle}>Edit Meal Plan</h2>
            <form onSubmit={saveEdit}>
              <label style={s.fieldLabel}>Plan Name</label>
              <input style={s.input} value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} required />

              <label style={s.fieldLabel}>Meal Type</label>
              <select style={s.input} value={editForm.meal_type || 'lunch'}
                onChange={(e) => setEditForm({ ...editForm, meal_type: e.target.value })}>
                <option value="lunch">🌞 Lunch Plan</option>
                <option value="dinner">Dinner Plan</option>
              </select>

              <div style={s.row2}>
                <div style={{ flex: 1 }}>
                  <label style={s.fieldLabel}>Start Date</label>
                  <input style={s.input} type="date" value={editForm.start_date}
                    onChange={(e) => setEditForm({ ...editForm, start_date: e.target.value })} required />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={s.fieldLabel}>End Date</label>
                  <input style={s.input} type="date" value={editForm.end_date} min={editForm.start_date || undefined}
                    onChange={(e) => setEditForm({ ...editForm, end_date: e.target.value })} required />
                </div>
              </div>

              <label style={s.fieldLabel}>Meal Days</label>
              <MealDayPicker
                startDate={editForm.start_date}
                endDate={editForm.end_date}
                initialSelectedDays={editSelectedDays}
                onChange={setEditSelectedDays}
                pricePerDay={editForm.customer_price_per_day}
              />

              <div style={s.row2}>
                <div style={{ flex: 1 }}>
                  <label style={s.fieldLabel}>Customer Price / Day (₹)</label>
                  <input style={s.input} type="number" min="0" step="0.01" value={editForm.customer_price_per_day}
                    onChange={(e) => setEditForm({ ...editForm, customer_price_per_day: e.target.value })} required />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={s.fieldLabel}>Employee Subsidy / Day (₹)</label>
                  <input style={s.input} type="number" min="0" step="0.01" value={editForm.employee_subsidy_per_day}
                    onChange={(e) => setEditForm({ ...editForm, employee_subsidy_per_day: e.target.value })} required />
                </div>
              </div>

              <div style={s.row2}>
                <div style={{ flex: 1 }}>
                  <label style={s.fieldLabel}>Penalty Amount (₹)</label>
                  <input style={s.input} type="number" min="0" step="0.01" value={editForm.penalty_amount}
                    onChange={(e) => setEditForm({ ...editForm, penalty_amount: e.target.value })} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={s.fieldLabel}>Daily Cutoff Time</label>
                  <input style={s.input} type="time" value={editForm.cutoff_time}
                    onChange={(e) => setEditForm({ ...editForm, cutoff_time: e.target.value })} required />
                </div>
              </div>

              <label style={s.fieldLabel}>Description</label>
              <textarea style={{ ...s.input, minHeight: '70px', resize: 'vertical' }} value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} />

              <div style={s.row2}>
                <div style={{ flex: 1 }}>
                  <label style={s.fieldLabel}>Subscription Window Start</label>
                  <input style={s.input} type="datetime-local" value={editForm.subscription_start}
                    onChange={(e) => setEditForm({ ...editForm, subscription_start: e.target.value })} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={s.fieldLabel}>Subscription Window End</label>
                  <input style={s.input} type="datetime-local" value={editForm.subscription_end}
                    onChange={(e) => setEditForm({ ...editForm, subscription_end: e.target.value })} />
                </div>
              </div>
              <p style={s.windowHint}>Customers can only subscribe during this window.</p>

              <div style={s.modalActions}>
                <button type="button" style={s.cancelBtn} onClick={() => setEditForm(null)} disabled={saving}>Cancel</button>
                <button type="submit" style={{ ...s.saveBtn, opacity: saving ? 0.6 : 1 }} disabled={saving}>
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {openPlanMenu && openPlanMenu.kind === 'plan' && (() => {
        const p = openPlanMenu.plan;
        const hasSubs = Number(p.subscriber_count) > 0;
        return (
          <div
            ref={planMenuRef}
            role="menu"
            style={{
              ...s.kebabMenu,
              top: openPlanMenu.top,
              left: openPlanMenu.left,
              transform: openPlanMenu.openUp ? 'translateY(-100%)' : 'none',
            }}
          >
            <div style={s.kebabHeader}>
              <div style={s.kebabTitleRow}>
                <span style={s.kebabTitle}>{p.name}</span>
                <span style={{
                  ...s.kebabStatusPill,
                  background: p.is_active ? '#e8f5e9' : '#f1f5f9',
                  color: p.is_active ? '#2e7d32' : '#475569',
                }}>
                  {p.is_active ? '● Active' : '● Inactive'}
                </span>
              </div>
              <div style={s.kebabInfoGrid}>
                <span style={s.kebabMetaLine}>{p.start_date} → {p.end_date} ({p.total_days} days)</span>
                <span style={s.kebabMetaLine}>
                  Customer ₹{Number(p.customer_price_per_day).toFixed(0)}/d · Emp ₹{Number(p.employee_subsidy_per_day).toFixed(0)}/d · Penalty ₹{Number(p.penalty_amount).toFixed(0)}
                </span>
                <span style={s.kebabMetaLine}>
                  Window: {p.subscription_start || p.subscription_end
                    ? `${formatWindowDateTime(p.subscription_start) || 'No start'} → ${formatWindowDateTime(p.subscription_end) || 'No end'}`
                    : 'Open'}
                </span>
                <span style={s.kebabMetaLine}>
                  Subscribers: <strong>{p.subscriber_count}</strong>
                </span>
              </div>
            </div>

            <button
              type="button"
              role="menuitem"
              style={{ ...s.kebabItem, color: '#154d55' }}
              onClick={() => {
                setOpenPlanMenu(null);
                viewSubscribers(p);
              }}
            >
              <AppIcon name="users" size={15} />
              <span>View Subscribers ({p.subscriber_count})</span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={hasSubs}
              title={hasSubs ? 'Cannot edit a plan with subscribers' : ''}
              style={{ ...s.kebabItem, ...(hasSubs ? s.kebabItemDisabled : {}) }}
              onClick={() => {
                setOpenPlanMenu(null);
                openEdit(p);
              }}
            >
              <AppIcon name="edit" size={15} />
              <span>Edit Plan{hasSubs ? ' (locked)' : ''}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              style={{ ...s.kebabItem, color: p.is_active ? '#b45309' : '#2e7d32' }}
              onClick={() => {
                setOpenPlanMenu(null);
                toggleActive(p);
              }}
            >
              <AppIcon name={p.is_active ? 'pause' : 'play'} size={15} />
              <span>{p.is_active ? 'Deactivate Plan' : 'Activate Plan'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={hasSubs}
              title={hasSubs ? 'Cannot delete a plan with subscribers' : ''}
              style={{
                ...s.kebabItem,
                color: hasSubs ? '#94a3b8' : '#c62828',
                ...(hasSubs ? s.kebabItemDisabled : {}),
              }}
              onClick={() => {
                setOpenPlanMenu(null);
                deletePlan(p);
              }}
            >
              <AppIcon name="trash" size={15} />
              <span>Delete Plan{hasSubs ? ' (locked)' : ''}</span>
            </button>
          </div>
        );
      })()}

      {deleteTargetPlan && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mp-delete-title"
          style={{ ...s.modal, zIndex: 1200 }}
          onClick={() => { if (!deletingPlan) setDeleteTargetPlan(null); }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '18px',
              padding: '24px',
              width: '100%',
              maxWidth: '420px',
              boxShadow: '0 24px 60px rgba(9,36,41,0.28)',
              border: '1px solid #d5e8eb',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 id="mp-delete-title" style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0e3b43' }}>
                Delete Meal Plan
              </h3>
              <button
                type="button"
                aria-label="Close"
                disabled={deletingPlan}
                onClick={() => setDeleteTargetPlan(null)}
                style={{
                  background: '#f1f7f8',
                  border: '1px solid #d5e8eb',
                  borderRadius: '8px',
                  width: '32px',
                  height: '32px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#395b62',
                }}
              >
                <AppIcon name="close" size={16} />
              </button>
            </div>
            <p style={{ margin: '0 0 20px', color: '#395b62', fontSize: '14px', lineHeight: 1.55 }}>
              Delete <strong>&ldquo;{deleteTargetPlan.name}&rdquo;</strong>? This cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                disabled={deletingPlan}
                onClick={() => setDeleteTargetPlan(null)}
                style={{
                  padding: '9px 16px',
                  borderRadius: '10px',
                  border: '1px solid #c6dfe3',
                  background: '#ffffff',
                  color: '#154d55',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingPlan}
                onClick={confirmDeletePlan}
                style={{
                  padding: '9px 18px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#c62828',
                  color: '#ffffff',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  cursor: deletingPlan ? 'default' : 'pointer',
                  opacity: deletingPlan ? 0.7 : 1,
                }}
              >
                {deletingPlan ? 'Deleting...' : 'Delete Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {openPlanMenu && openPlanMenu.kind === 'floor' && (() => {
        const f = openPlanMenu.floor;
        return (
          <div
            ref={planMenuRef}
            role="menu"
            style={{
              ...s.kebabMenu,
              width: '250px',
              top: openPlanMenu.top,
              left: openPlanMenu.left,
              transform: openPlanMenu.openUp ? 'translateY(-100%)' : 'none',
            }}
          >
            <div style={s.kebabHeader}>
              <div style={s.kebabTitleRow}>
                <span style={s.kebabTitle}>{f.name}</span>
                <span style={{
                  ...s.kebabStatusPill,
                  background: f.is_active ? '#e8f5e9' : '#f1f5f9',
                  color: f.is_active ? '#2e7d32' : '#475569',
                }}>
                  {f.is_active ? '● Active' : '● Inactive'}
                </span>
              </div>
              <div style={s.kebabInfoGrid}>
                <span style={s.kebabMetaLine}>Sort Order: <strong>{f.sort_order}</strong></span>
                <span style={s.kebabMetaLine}>
                  Usage: <strong>{f.in_use ? 'In use by subscriptions' : 'No subscriptions linked'}</strong>
                </span>
              </div>
            </div>

            <button
              type="button"
              role="menuitem"
              style={s.kebabItem}
              onClick={() => {
                setOpenPlanMenu(null);
                openEditFloor(f);
              }}
            >
              <AppIcon name="edit" size={15} />
              <span>Edit Floor</span>
            </button>

            <button
              type="button"
              role="menuitem"
              style={{ ...s.kebabItem, color: f.is_active ? '#b45309' : '#2e7d32' }}
              onClick={() => {
                setOpenPlanMenu(null);
                toggleFloorActive(f);
              }}
            >
              <AppIcon name={f.is_active ? 'pause' : 'play'} size={15} />
              <span>{f.is_active ? 'Deactivate Floor' : 'Activate Floor'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={f.in_use}
              title={f.in_use ? 'Cannot delete a floor with subscriptions' : ''}
              style={{
                ...s.kebabItem,
                color: f.in_use ? '#94a3b8' : '#c62828',
                ...(f.in_use ? s.kebabItemDisabled : {}),
              }}
              onClick={() => {
                setOpenPlanMenu(null);
                deleteFloor(f);
              }}
            >
              <AppIcon name="trash" size={15} />
              <span>Delete Floor{f.in_use ? ' (locked)' : ''}</span>
            </button>
          </div>
        );
      })()}
    </AdminShell>
  );
}

const s = {
  container: { minHeight: '100vh', background: '#edf5f6' },
  header: {
    background: 'linear-gradient(145deg, #0b2d33 0%, #154d55 52%, #237882 100%)',
    padding: '16px 24px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
    boxShadow: '0 8px 24px rgba(7, 30, 34, 0.18)',
  },
  headerBrand: { display: 'flex', alignItems: 'center', gap: '14px' },
  logoBadge: {
    background: '#ffffff',
    borderRadius: '12px',
    padding: '5px 11px',
    boxShadow: '0 6px 16px rgba(6, 28, 32, 0.24)',
    display: 'inline-flex',
    alignItems: 'center',
  },
  logoImg: { height: '32px', width: 'auto', display: 'block', objectFit: 'contain' },
  headerKicker: {
    margin: '0 0 2px',
    fontSize: '11px',
    fontWeight: '700',
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
    color: '#b7e4ea',
  },
  headerTitle: { fontSize: '21px', color: 'white', fontWeight: '700', margin: 0 },
  headerRight: { display: 'flex', gap: '10px' },
  backBtn: {
    padding: '9px 16px',
    background: 'rgba(255,255,255,0.14)',
    color: 'white',
    border: '1px solid rgba(214,236,244,0.35)',
    borderRadius: '10px',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  tabs: {
    background: 'white',
    padding: '10px 24px',
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
    borderBottom: '1px solid #d5e8eb',
    boxShadow: '0 2px 10px rgba(14, 59, 67, 0.04)',
  },
  tab: {
    padding: '9px 16px',
    border: '1px solid transparent',
    borderRadius: '10px',
    background: '#f2f8f9',
    color: '#267b84',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  tabActive: {
    padding: '9px 16px',
    border: 'none',
    borderRadius: '10px',
    background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)',
    color: '#ffffff',
    fontSize: '14px',
    fontWeight: '700',
    boxShadow: '0 4px 12px rgba(27, 101, 110, 0.24)',
    cursor: 'pointer',
  },
  body: { padding: '24px', maxWidth: '1240px', margin: '0 auto' },
  loadingText: { textAlign: 'center', color: '#537178', padding: '40px' },
  empty: { textAlign: 'center', padding: '60px', background: 'white', borderRadius: '16px', border: '1px solid #d5e8eb' },
  emptyText: { color: '#537178', fontSize: '16px' },

  table: {
    width: '100%',
    borderCollapse: 'collapse',
    background: 'white',
    borderRadius: '16px',
    overflow: 'hidden',
    border: '1px solid #d5e8eb',
    boxShadow: '0 6px 18px rgba(14, 59, 67, 0.06)',
  },
  tableHeader: { background: 'linear-gradient(135deg, #154d55 0%, #247b84 100%)' },
  th: { padding: '14px 16px', textAlign: 'left', color: 'white', fontWeight: '700', fontSize: '13px', whiteSpace: 'nowrap' },
  tr: { borderBottom: '1px solid #e6f2f4' },
  td: { padding: '14px 16px', fontSize: '13px', color: '#0e3b43', whiteSpace: 'nowrap' },
  badge: { padding: '4px 10px', borderRadius: '20px', color: 'white', fontSize: '12px', fontWeight: 'bold' },
  subBadge: { background: '#e4f3f5', color: '#175963', padding: '3px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' },
  openBadge: { color: '#2e7d32', fontWeight: 'bold' },
  actionRow: { display: 'flex', gap: '6px', flexWrap: 'wrap' },
  smallBtn: { padding: '6px 11px', background: '#267b84', color: 'white', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' },
  smallBtnDanger: { padding: '6px 11px', background: '#e53935', color: 'white', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' },
  smallBtnView: { padding: '6px 11px', background: '#0e3b43', color: 'white', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' },
  smallBtnDisabled: { opacity: 0.4, cursor: 'not-allowed' },
  kebabBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '34px',
    height: '34px',
    borderRadius: '10px',
    border: '1px solid #cfe4e8',
    background: '#f4fafb',
    color: '#0e3b43',
    fontSize: '20px',
    lineHeight: 1,
    fontWeight: '700',
    cursor: 'pointer',
  },
  kebabBtnActive: {
    background: '#154d55',
    borderColor: '#154d55',
    color: '#ffffff',
  },
  kebabMenu: {
    position: 'fixed',
    zIndex: 300,
    width: '280px',
    background: '#ffffff',
    border: '1px solid #cfe4e8',
    borderRadius: '14px',
    boxShadow: '0 18px 42px rgba(7, 30, 34, 0.22), 0 2px 8px rgba(7, 30, 34, 0.08)',
    padding: '8px',
  },
  kebabHeader: {
    padding: '8px 10px 10px',
    borderBottom: '1px solid #e6f2f4',
    marginBottom: '6px',
  },
  kebabTitleRow: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '8px',
    marginBottom: '6px',
  },
  kebabTitle: {
    fontSize: '14px',
    fontWeight: '700',
    color: '#0e3b43',
    lineHeight: 1.25,
  },
  kebabStatusPill: {
    flexShrink: 0,
    fontSize: '11px',
    fontWeight: '700',
    padding: '2px 8px',
    borderRadius: '999px',
  },
  kebabInfoGrid: {
    display: 'flex',
    flexDirection: 'column',
    gap: '3px',
  },
  kebabMetaLine: {
    fontSize: '12px',
    color: '#537178',
    lineHeight: 1.35,
  },
  kebabItem: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '9px 10px',
    border: 'none',
    borderRadius: '9px',
    background: 'transparent',
    color: '#0e3b43',
    fontSize: '13.5px',
    fontWeight: '600',
    textAlign: 'left',
    cursor: 'pointer',
  },
  kebabItemDisabled: {
    opacity: 0.48,
    cursor: 'not-allowed',
  },

  form: {
    background: 'white',
    padding: '28px',
    borderRadius: '18px',
    maxWidth: '640px',
    border: '1px solid #d5e8eb',
    boxShadow: '0 8px 22px rgba(14, 59, 67, 0.07)',
  },
  formTitle: { fontSize: '20px', fontWeight: 'bold', color: '#0e3b43', marginBottom: '18px' },
  fieldLabel: { display: 'block', fontSize: '13px', fontWeight: 'bold', color: '#175963', margin: '14px 0 6px' },
  input: {
    width: '100%',
    padding: '11px 12px',
    border: '1.5px solid #cde4e8',
    borderRadius: '10px',
    fontSize: '15px',
    color: '#0e3b43',
    background: '#f5fafb',
    boxSizing: 'border-box',
    fontFamily: 'inherit',
  },
  row2: { display: 'flex', gap: '16px' },
  totalBox: { marginTop: '16px', padding: '12px 14px', background: '#e4f3f5', borderRadius: '10px', color: '#0e3b43', fontSize: '14px' },
  windowHint: { fontSize: '12px', color: '#537178', margin: '6px 0 0' },
  submitBtn: {
    width: '100%',
    padding: '13px',
    background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)',
    color: 'white',
    border: 'none',
    borderRadius: '10px',
    fontSize: '16px',
    fontWeight: 'bold',
    cursor: 'pointer',
    marginTop: '20px',
  },
  submitBtnSmall: {
    padding: '9px 16px',
    background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)',
    color: 'white',
    border: 'none',
    borderRadius: '10px',
    fontSize: '13px',
    fontWeight: 'bold',
    cursor: 'pointer',
  },
  floorsHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' },

  dayHint: { color: '#537178', fontSize: '13px', margin: '4px 0 0' },
  dayChips: { display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '4px' },
  dayChip: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '58px', height: '48px', borderRadius: '10px', border: '2px solid transparent', cursor: 'pointer', fontFamily: 'inherit' },
  dayChipSelected: { background: '#1b656e', color: 'white' },
  dayChipDeselected: { background: '#f2f8f9', color: '#0e3b43' },
  dayChipWeekend: { borderColor: '#ff9800' },
  dayChipDate: { fontSize: '12px', fontWeight: 'bold', lineHeight: 1.3 },
  dayChipWeekday: { fontSize: '10px', opacity: 0.85, lineHeight: 1.3 },
  dayCount: { fontSize: '13px', color: '#175963', fontWeight: '600', marginTop: '10px' },

  summaryBar: {
    display: 'flex',
    gap: '24px',
    flexWrap: 'wrap',
    background: 'white',
    padding: '14px 18px',
    borderRadius: '14px',
    marginBottom: '16px',
    color: '#0e3b43',
    fontSize: '14px',
    border: '1px solid #d5e8eb',
    boxShadow: '0 4px 14px rgba(14, 59, 67, 0.05)',
  },

  filterBar: { display: 'flex', gap: '8px', marginBottom: '16px' },
  filterBtn: { padding: '8px 16px', background: 'white', border: '1px solid #cde4e8', color: '#175963', borderRadius: '20px', fontSize: '13px', fontWeight: '600', cursor: 'pointer' },
  filterBtnActive: {
    padding: '8px 16px',
    background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)',
    border: '1px solid transparent',
    color: 'white',
    borderRadius: '20px',
    fontSize: '13px',
    fontWeight: 'bold',
    cursor: 'pointer',
  },

  reportControls: { marginBottom: '16px' },
  summaryCard: {
    background: 'white',
    borderRadius: '16px',
    padding: '24px',
    border: '1px solid #d5e8eb',
    boxShadow: '0 6px 18px rgba(14, 59, 67, 0.06)',
  },
  summaryGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', margin: '16px 0 20px' },
  summaryItem: { display: 'flex', flexDirection: 'column', gap: '4px', background: '#edf7f8', border: '1px solid #cde4e8', borderRadius: '12px', padding: '14px 16px' },
  summaryLabel: { fontSize: '12px', color: '#175963', fontWeight: 'bold', textTransform: 'uppercase' },
  summaryValue: { fontSize: '22px', color: '#0e3b43', fontWeight: 'bold' },
  dayPill: { display: 'inline-block', width: '24px', height: '24px', lineHeight: '24px', borderRadius: '50%', fontSize: '12px', fontWeight: 'bold' },

  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(9,36,41,0.62)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '20px' },
  modalContent: { background: 'white', borderRadius: '18px', padding: '28px', width: '100%', maxWidth: '640px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 50px rgba(7,30,34,0.3)' },
  modalActions: { display: 'flex', gap: '10px', marginTop: '22px' },
  cancelBtn: { flex: 1, padding: '12px', background: '#e6f2f4', color: '#175963', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  saveBtn: { flex: 1, padding: '12px', background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)', color: 'white', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
};
