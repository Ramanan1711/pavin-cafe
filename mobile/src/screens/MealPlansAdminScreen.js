import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Switch,
  Alert,
  ActivityIndicator,
  Modal,
  TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import API from '../api';
import { Colors } from '../colors';
import { shareExcelSheets } from '../utils/excel';
import AdminShell from '../components/AdminShell';
import ActionMenuModal, { KebabButton } from '../components/ActionMenu';
import { getUser, canAccessSubPage } from '../session';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAY_STATUSES = ['pending', 'confirmed', 'collected', 'opted_out', 'no_show'];

const fmtDate = (d) => {
  if (!d) return '-';
  const dt = new Date(`${String(d).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return String(d);
  return `${String(dt.getDate()).padStart(2, '0')} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
};

const fmtNegBal = (bal) => (Number(bal) < 0 ? `-₹${Math.abs(Number(bal)).toFixed(2)}` : '—');
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmtDayChip = (iso) => {
  const dt = new Date(`${iso}T00:00:00Z`);
  return `${String(dt.getUTCDate()).padStart(2, '0')} ${MONTHS[dt.getUTCMonth()]} (${WEEKDAY_NAMES[dt.getUTCDay()]})`;
};
const localToISTOffset = (val) => {
  const s = String(val || '').trim().replace(' ', 'T');
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return `${s.slice(0, 16)}:00+05:30`;
  return null;
};
const isoToLocalIST = (iso) => {
  if (!iso) return '';
  const dt = new Date(new Date(iso).getTime() + 5.5 * 60 * 60 * 1000);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.toISOString().slice(0, 10)} ${dt.toISOString().slice(11, 16)}`;
};

// Generate Mon-Fri ISO dates between start and end inclusive.
const weekdaysBetween = (startStr, endStr) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startStr) || !/^\d{4}-\d{2}-\d{2}$/.test(endStr)) return [];
  const start = new Date(`${startStr}T00:00:00Z`);
  const end = new Date(`${endStr}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return [];
  const days = [];
  const cur = new Date(start);
  while (cur <= end && days.length < 90) {
    const wd = cur.getUTCDay();
    if (wd !== 0 && wd !== 6) days.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return days;
};

const EMPTY_PLAN_FORM = {
  id: null,
  name: '',
  meal_type: 'lunch',
  start_date: '',
  end_date: '',
  customer_price_per_day: '15',
  employee_subsidy_per_day: '25',
  penalty_amount: '40',
  cutoff_time: '08:00',
  description: '',
  subscription_start: '',
  subscription_end: '',
};

export default function MealPlansAdminScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState('plans'); // 'plans' | 'reports' | 'floors' | 'wallets'
  const [plans, setPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(true);

  // Plan Create / Edit Modal
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [planForm, setPlanForm] = useState(EMPTY_PLAN_FORM);
  const [selectedDays, setSelectedDays] = useState([]);
  const [savingPlan, setSavingPlan] = useState(false);
  const [planActionItem, setPlanActionItem] = useState(null);
  const [floorActionItem, setFloorActionItem] = useState(null);

  // Subscribers & Day-Status Override Modals
  const [subsModalPlan, setSubsModalPlan] = useState(null);
  const [subscribers, setSubscribers] = useState([]);
  const [subsLoading, setSubsLoading] = useState(false);
  const [manageDaysSub, setManageDaysSub] = useState(null);
  const [manageDays, setManageDays] = useState([]);
  const [daysLoading, setDaysLoading] = useState(false);
  const [updatingDayId, setUpdatingDayId] = useState(null);

  // Floors tab
  const [floors, setFloors] = useState([]);
  const [floorsLoading, setFloorsLoading] = useState(false);
  const [floorForm, setFloorForm] = useState(null); // null | { id, name, sort_order }
  const [sessionUser, setSessionUser] = useState({ role: 'admin', is_super_admin: true });
  const canSub = (subId) => canAccessSubPage(sessionUser, '/meal-plans', subId);

  useEffect(() => {
    getUser().then((u) => {
      if (!u?.id) return;
      setSessionUser(u);
      const map = [
        { key: 'plans', sub: 'active' },
        { key: 'reports', sub: 'reports' },
        { key: 'floors', sub: 'floors' },
        { key: 'wallets', sub: 'wallet' },
      ];
      const first = map.find((m) => canAccessSubPage(u, '/meal-plans', m.sub));
      if (first) setTab(first.key);
    });
  }, []);

  // Wallets tab
  const [wallets, setWallets] = useState([]);
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletSearch, setWalletSearch] = useState('');
  const [adjustModal, setAdjustModal] = useState(null); // { user_id, name, balance, mode, amount, reason }
  const [adjusting, setAdjusting] = useState(false);

  // Reports tab
  const [reportPlanId, setReportPlanId] = useState('all');
  const [reportSubTab, setReportSubTab] = useState('employee-wise');
  const [reportData, setReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);

  const loadPlans = useCallback(() => {
    setLoadingPlans(true);
    API.get('/meal-plans')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : (Array.isArray(res.data?.plans) ? res.data.plans : []);
        setPlans(list);
      })
      .catch(() => Alert.alert('Error', 'Could not load meal plans'))
      .finally(() => setLoadingPlans(false));
  }, []);

  const loadFloors = useCallback(() => {
    setFloorsLoading(true);
    API.get('/meal-plans/floors/all')
      .then((res) => setFloors(Array.isArray(res.data) ? res.data : []))
      .catch(() => Alert.alert('Error', 'Could not load floors'))
      .finally(() => setFloorsLoading(false));
  }, []);

  const loadWallets = useCallback(() => {
    setWalletLoading(true);
    API.get('/meal-plans/admin/wallet-overview')
      .then((res) => setWallets(Array.isArray(res.data) ? res.data : []))
      .catch(() => Alert.alert('Error', 'Could not load wallets'))
      .finally(() => setWalletLoading(false));
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    if (tab === 'floors') loadFloors();
    if (tab === 'wallets') loadWallets();
  }, [tab, loadFloors, loadWallets]);

  const safePlans = Array.isArray(plans) ? plans : [];

  const monthOptions = useMemo(() => {
    const map = new Map();
    safePlans.forEach((p) => {
      const ym = String(p.start_date || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym) && !map.has(ym)) {
        const [y, m] = ym.split('-');
        const label = `${FULL_MONTHS[Number(m) - 1] || m} ${y} Month Plan`;
        map.set(ym, label);
      }
    });
    return Array.from(map.entries()).map(([ym, label]) => ({ value: `month:${ym}`, label }));
  }, [safePlans]);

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
      .then((res) => setReportData(res.data))
      .catch(() => {
        setReportData(null);
        Alert.alert('Error', 'Could not load subsidy report');
      })
      .finally(() => setReportLoading(false));
  }, [reportPlanId, reportSubTab]);

  useEffect(() => {
    if (tab === 'reports') loadReport();
  }, [tab, loadReport]);

  // ── Plan CRUD ───────────────────────────────────────────────────────────────

  const openCreatePlan = () => {
    setPlanForm(EMPTY_PLAN_FORM);
    setSelectedDays([]);
    setShowPlanModal(true);
  };

  const openEditPlan = (p) => {
    const start = String(p.start_date || '').slice(0, 10);
    const end = String(p.end_date || '').slice(0, 10);
    setPlanForm({
      id: p.id,
      name: p.name || '',
      meal_type: p.meal_type || 'lunch',
      start_date: start,
      end_date: end,
      customer_price_per_day: String(p.customer_price_per_day ?? '15'),
      employee_subsidy_per_day: String(p.employee_subsidy_per_day ?? '25'),
      penalty_amount: String(p.penalty_amount ?? '40'),
      cutoff_time: String(p.cutoff_time || '08:00').slice(0, 5),
      description: p.description || '',
      subscription_start: isoToLocalIST(p.subscription_start),
      subscription_end: isoToLocalIST(p.subscription_end),
    });
    setSelectedDays(Array.isArray(p.meal_days) ? p.meal_days : weekdaysBetween(start, end));
    setShowPlanModal(true);
  };

  const allRangeWeekdays = useMemo(
    () => weekdaysBetween(planForm.start_date.trim(), planForm.end_date.trim()),
    [planForm.start_date, planForm.end_date]
  );

  const updatePlanDates = (field, val) => {
    setPlanForm((prev) => {
      const next = { ...prev, [field]: val };
      const generated = weekdaysBetween(next.start_date.trim(), next.end_date.trim());
      if (generated.length > 0) setSelectedDays(generated);
      return next;
    });
  };

  const toggleMealDay = (iso) => {
    setSelectedDays((prev) =>
      prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso].sort()
    );
  };

  const savePlan = async () => {
    if (!planForm.name.trim()) return Alert.alert('Required', 'Enter a plan name.');
    if (selectedDays.length === 0) {
      return Alert.alert('Invalid Dates', 'Select at least one meal day between Start and End dates.');
    }
    setSavingPlan(true);
    const payload = {
      name: planForm.name.trim(),
      meal_type: planForm.meal_type,
      start_date: planForm.start_date.trim(),
      end_date: planForm.end_date.trim(),
      meal_days: selectedDays,
      customer_price_per_day: planForm.customer_price_per_day,
      employee_subsidy_per_day: planForm.employee_subsidy_per_day,
      penalty_amount: planForm.penalty_amount || 0,
      cutoff_time: planForm.cutoff_time || '08:00',
      description: planForm.description.trim(),
      subscription_start: localToISTOffset(planForm.subscription_start),
      subscription_end: localToISTOffset(planForm.subscription_end),
    };
    try {
      if (planForm.id) {
        await API.put(`/meal-plans/${planForm.id}`, payload);
      } else {
        await API.post('/meal-plans', payload);
      }
      setShowPlanModal(false);
      loadPlans();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not save plan');
    } finally {
      setSavingPlan(false);
    }
  };

  const togglePlan = async (plan) => {
    try {
      const res = await API.patch(`/meal-plans/${plan.id}/toggle`);
      setPlans((prev) => prev.map((p) => (p.id === plan.id ? { ...p, ...res.data } : p)));
    } catch {
      Alert.alert('Error', 'Could not toggle plan status');
    }
  };

  const deletePlan = (plan) => {
    if (Number(plan.subscriber_count || 0) > 0) {
      Toast.show({
        type: 'error',
        text1: 'Cannot Delete Plan',
        text2: 'This plan has active subscribers.',
      });
      return;
    }
    Alert.alert('Delete Plan', `Delete "${plan.name}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/meal-plans/${plan.id}`);
            loadPlans();
            Toast.show({
              type: 'success',
              text1: 'Meal Plan Deleted',
              text2: `"${plan.name}" has been deleted.`,
            });
          } catch (err) {
            Toast.show({
              type: 'error',
              text1: 'Delete Failed',
              text2: err.response?.data?.message || 'Could not delete plan',
            });
          }
        },
      },
    ]);
  };

  // ── Subscribers & Day Status Override ───────────────────────────────────────

  const openSubscribers = async (plan) => {
    setSubsModalPlan(plan);
    setSubsLoading(true);
    try {
      const res = await API.get(`/meal-plans/${plan.id}/subscriptions`);
      setSubscribers(Array.isArray(res.data) ? res.data : (Array.isArray(res.data?.subscriptions) ? res.data.subscriptions : []));
    } catch {
      Alert.alert('Error', 'Could not load subscribers');
      setSubsModalPlan(null);
    } finally {
      setSubsLoading(false);
    }
  };

  const openManageDays = async (sub) => {
    setManageDaysSub(sub);
    setDaysLoading(true);
    try {
      const res = await API.get(`/meal-plans/admin/subscriptions/${sub.id}/days`);
      setManageDays(Array.isArray(res.data) ? res.data : []);
    } catch {
      Alert.alert('Error', 'Could not load meal days');
      setManageDaysSub(null);
    } finally {
      setDaysLoading(false);
    }
  };

  const updateDayStatus = async (dayId, newStatus) => {
    setUpdatingDayId(dayId);
    try {
      const res = await API.patch(`/meal-plans/admin/days/${dayId}/status`, { status: newStatus });
      setManageDays((prev) => prev.map((d) => (d.id === dayId ? res.data : d)));
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not update status');
    } finally {
      setUpdatingDayId(null);
    }
  };

  // ── Floors CRUD ─────────────────────────────────────────────────────────────

  const saveFloor = async () => {
    if (!floorForm?.name?.trim()) return Alert.alert('Required', 'Enter floor name.');
    try {
      if (floorForm.id) {
        await API.put(`/meal-plans/floors/${floorForm.id}`, {
          name: floorForm.name.trim(),
          sort_order: Number(floorForm.sort_order) || 0,
        });
      } else {
        await API.post('/meal-plans/floors', {
          name: floorForm.name.trim(),
          sort_order: Number(floorForm.sort_order) || 0,
        });
      }
      setFloorForm(null);
      loadFloors();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not save floor');
    }
  };

  const toggleFloor = async (f) => {
    try {
      await API.put(`/meal-plans/floors/${f.id}`, { name: f.name, is_active: !f.is_active, sort_order: f.sort_order });
      loadFloors();
    } catch {
      Alert.alert('Error', 'Could not update floor');
    }
  };

  const deleteFloor = (f) => {
    Alert.alert('Delete Floor', `Delete "${f.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/meal-plans/floors/${f.id}`);
            loadFloors();
          } catch {
            Alert.alert('Error', 'Could not delete floor');
          }
        },
      },
    ]);
  };

  // ── Wallet Adjustment ───────────────────────────────────────────────────────

  const submitWalletAdjust = async () => {
    const num = Number(adjustModal?.amount);
    if (!adjustModal || Number.isNaN(num)) return Alert.alert('Invalid', 'Enter a valid amount.');
    if (!adjustModal.reason?.trim()) return Alert.alert('Required', 'Enter a reason.');
    setAdjusting(true);
    try {
      const res = await API.post('/meal-plans/admin/wallet-adjust', {
        user_id: adjustModal.user_id,
        mode: adjustModal.mode,
        amount: num,
        reason: adjustModal.reason.trim(),
      });
      Alert.alert('Updated', `New balance: ₹${Number(res.data.balance).toFixed(2)}`);
      setWallets((prev) =>
        prev.map((w) => (w.user_id === adjustModal.user_id ? { ...w, balance: res.data.balance } : w))
      );
      setAdjustModal(null);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not adjust wallet');
    } finally {
      setAdjusting(false);
    }
  };

  // ── PDF Report Export ───────────────────────────────────────────────────────

  const shareReportPdf = async () => {
    if (!reportData) return;
    let title = 'Subsidy Report';
    let head = [];
    let body = [];

    if (reportSubTab === 'employee-wise') {
      title = 'Subsidy Employee-wise Report';
      head = ['Employee', 'ID', 'Plan', 'Collected', 'Opted Out', 'No Show', 'Pending', 'Neg. Bal'];
      body = (reportData.employees || []).map((e) => [
        e.name, e.pis_id || '-', e.plan_name || '-',
        e.collected ?? 0, e.opted_out ?? 0, e.no_show ?? 0, e.pending ?? 0, fmtNegBal(e.wallet_balance),
      ]);
    } else if (reportSubTab === 'day-wise') {
      title = 'Subsidy Day-wise Report';
      head = ['Date', 'Employee', 'ID', 'Plan', 'Status', 'Neg. Bal'];
      body = (reportData.days || []).map((d) => [
        fmtDate(d.date), d.employee_name || d.name || '-', d.pis_id || '-', d.plan_name || '-', d.status, fmtNegBal(d.wallet_balance),
      ]);
    } else {
      title = 'Subsidy Summary Report';
      const list = reportData.plans || [reportData];
      head = ['Plan', 'Subscribers', 'Price/Day', 'Employer', 'Users'];
      body = list.map((p) => [
        p.plan_name || p.name || '-', p.total_subscribers ?? p.subscribers ?? 0,
        `₹${Number(p.customer_price_per_day || 0).toFixed(0)}`,
        `₹${Number(p.total_paid_by_employer || 0).toFixed(0)}`,
        `₹${Number(p.total_paid_by_users || 0).toFixed(0)}`,
      ]);
    }

    const html = `
      <html><head><style>
        body { font-family: Arial; padding: 18px; color: #0b2d33; }
        h1 { text-align: center; color: #0b2d33; margin-bottom: 4px; }
        h3 { text-align: center; color: #21737c; margin-top: 0; }
        table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 11px; }
        th { background: #154d55; color: #fff; padding: 7px; text-align: left; }
        td { padding: 6px 7px; border-bottom: 1px solid #d6e7ea; }
      </style></head><body>
        <h1>Pavin Cafeteria</h1>
        <h3>${title}</h3>
        <table>
          <thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
          <tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </body></html>
    `;
    try {
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: title });
    } catch {
      Alert.alert('Error', 'Could not generate PDF');
    }
  };

  const shareReportExcel = async () => {
    if (!reportData) return;
    if (reportSubTab === 'employee-wise') {
      const rows = (reportData.employees || []).map((e) => ({
        'Employee Name': e.name,
        'Employee ID': e.pis_id || '',
        'Plan': e.plan_name || '',
        'Collected': e.collected ?? 0,
        'Opted Out': e.opted_out ?? 0,
        'No Show': e.no_show ?? 0,
        'Pending': e.pending ?? 0,
        'Negative Balance': fmtNegBal(e.wallet_balance),
      }));
      await shareExcelSheets([{ name: 'Employee-wise', rows }], 'subsidy_employee_wise.xlsx');
    } else if (reportSubTab === 'day-wise') {
      const rows = (reportData.days || []).map((d) => ({
        'Date': fmtDate(d.date),
        'Employee Name': d.employee_name || d.name || '',
        'Employee ID': d.pis_id || '',
        'Plan': d.plan_name || '',
        'Status': d.status,
        'Negative Balance': fmtNegBal(d.wallet_balance),
      }));
      await shareExcelSheets([{ name: 'Day-wise', rows }], 'subsidy_day_wise.xlsx');
    } else {
      const list = reportData.plans || [reportData];
      const rows = list.map((p) => ({
        'Plan': p.plan_name || p.name || '',
        'Subscribers': p.total_subscribers ?? p.subscribers ?? 0,
        'Price/Day': Number(p.customer_price_per_day || 0),
        'Paid by Employer': Number(p.total_paid_by_employer || 0),
        'Paid by Users': Number(p.total_paid_by_users || 0),
      }));
      await shareExcelSheets([{ name: 'Summary', rows }], 'subsidy_summary.xlsx');
    }
  };

  const filteredWallets = (Array.isArray(wallets) ? wallets : []).filter((w) => {
    const q = walletSearch.trim().toLowerCase();
    if (!q) return true;
    return `${w.name || ''} ${w.email || ''}`.toLowerCase().includes(q);
  });

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="MealPlansAdmin"
      title="Meal Plans"
      subtitle="Plans, Floors, Wallets & Reports"
      headerRight={canSub('create') ? (
        <TouchableOpacity style={[styles.newPlanBtn, { flexDirection: 'row', alignItems: 'center', gap: 4 }]} onPress={openCreatePlan}>
          <Ionicons name="add" size={16} color={Colors.white} />
          <Text style={styles.newPlanBtnText}>Plan</Text>
        </TouchableOpacity>
      ) : null}>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={{ flexGrow: 1 }}>
        {[
          { key: 'plans', sub: 'active', label: `Plans (${plans.length})` },
          { key: 'reports', sub: 'reports', label: 'Reports' },
          { key: 'floors', sub: 'floors', label: 'Floors' },
          { key: 'wallets', sub: 'wallet', label: 'Wallets' },
        ].filter((t) => canSub(t.sub)).map((t) => (
          <TouchableOpacity key={t.key} style={tab === t.key ? styles.activeTab : styles.tab} onPress={() => setTab(t.key)}>
            <Text style={tab === t.key ? styles.activeTabText : styles.tabText}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* ── PLANS TAB ── */}
      {tab === 'plans' && (
        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          {loadingPlans ? (
            <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 32 }} />
          ) : plans.length === 0 ? (
            <Text style={styles.emptyText}>No meal plans configured.</Text>
          ) : (
            plans.map((p) => (
              <View key={p.id} style={styles.card}>
                <View style={styles.planTop}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons
                        name={p.meal_type === 'dinner' ? 'moon-outline' : 'sunny-outline'}
                        size={16}
                        color={p.meal_type === 'dinner' ? Colors.medium : Colors.primary}
                      />
                      <Text style={styles.planName}>{p.name}</Text>
                    </View>
                    <Text style={styles.planMeta}>
                      {fmtDate(p.start_date)} → {fmtDate(p.end_date)} · {p.total_days} days
                    </Text>
                    <Text style={styles.planPrice}>
                      Employee: ₹{p.customer_price_per_day}/day · Subsidy: ₹{p.employee_subsidy_per_day}/day
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Switch
                      value={!!p.is_active}
                      onValueChange={() => togglePlan(p)}
                      trackColor={{ false: '#ccc', true: Colors.medium }}
                      thumbColor={Colors.white}
                    />
                    <KebabButton
                      accessibilityLabel={`Actions for ${p.name}`}
                      onPress={() => setPlanActionItem(p)}
                    />
                  </View>
                </View>
                <View style={styles.planActions}>
                  <TouchableOpacity style={styles.smallBtn} onPress={() => openSubscribers(p)}>
                    <Text style={styles.smallBtnText}>Subscribers ({p.subscriber_count || 0})</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
          <View style={{ height: insets.bottom + 24 }} />
        </ScrollView>
      )}

      {/* ── REPORTS TAB ── */}
      {tab === 'reports' && (
        <View style={{ flex: 1 }}>
          <View style={styles.filterSection}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              <TouchableOpacity
                style={[styles.chip, reportPlanId === 'all' && styles.chipActive]}
                onPress={() => setReportPlanId('all')}>
                <Text style={[styles.chipText, reportPlanId === 'all' && styles.chipTextActive]}>All Plans</Text>
              </TouchableOpacity>
              {monthOptions.map((m) => (
                <TouchableOpacity
                  key={m.value}
                  style={[styles.chip, reportPlanId === m.value && styles.chipActive]}
                  onPress={() => setReportPlanId(m.value)}>
                  <Text style={[styles.chipText, reportPlanId === m.value && styles.chipTextActive]}>
                    {m.label}
                  </Text>
                </TouchableOpacity>
              ))}
              {plans.map((p) => (
                <TouchableOpacity
                  key={p.id}
                  style={[styles.chip, reportPlanId === String(p.id) && styles.chipActive]}
                  onPress={() => setReportPlanId(String(p.id))}>
                  <Text style={[styles.chipText, reportPlanId === String(p.id) && styles.chipTextActive]}>
                    {p.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <View style={styles.subTabsRow}>
              {[
                { key: 'employee-wise', label: 'Employee-wise' },
                { key: 'day-wise', label: 'Day-wise' },
                { key: 'summary', label: 'Summary' },
              ].map((st) => (
                <TouchableOpacity
                  key={st.key}
                  style={[styles.subTabBtn, reportSubTab === st.key && styles.subTabBtnActive]}
                  onPress={() => setReportSubTab(st.key)}>
                  <Text style={[styles.subTabText, reportSubTab === st.key && styles.subTabTextActive]}>
                    {st.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {reportLoading ? (
              <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 32 }} />
            ) : !reportData ? (
              <Text style={styles.emptyText}>No report data available.</Text>
            ) : (
              <>
                <View style={styles.exportRow}>
                  <TouchableOpacity style={[styles.pdfBtn, { flex: 1, marginBottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]} onPress={shareReportPdf}>
                    <Ionicons name="document-text-outline" size={16} color={Colors.white} />
                    <Text style={styles.pdfBtnText}>Export PDF</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.excelBtn, { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]} onPress={shareReportExcel}>
                    <Ionicons name="stats-chart-outline" size={16} color={Colors.white} />
                    <Text style={styles.pdfBtnText}>Export Excel</Text>
                  </TouchableOpacity>
                </View>

                {reportSubTab === 'employee-wise' &&
                  (reportData.employees || []).map((e, idx) => (
                    <View key={`${e.pis_id || e.name}-${idx}`} style={styles.card}>
                      <View style={styles.empTop}>
                        <Text style={styles.empName}>{e.name}</Text>
                        <Text style={styles.negBal}>{fmtNegBal(e.wallet_balance)}</Text>
                      </View>
                      <Text style={styles.planMeta}>
                        {e.pis_id || 'No PIS ID'} · {e.plan_name || '-'}
                      </Text>
                      <Text style={styles.empStats}>
                        Collected: {e.collected ?? 0} · Opted Out: {e.opted_out ?? 0} · No Show: {e.no_show ?? 0} · Pending: {e.pending ?? 0}
                      </Text>
                    </View>
                  ))}

                {reportSubTab === 'day-wise' &&
                  (reportData.days || []).slice(0, 100).map((d, idx) => (
                    <View key={`${d.id || idx}`} style={styles.card}>
                      <View style={styles.empTop}>
                        <Text style={styles.empName}>{d.employee_name || d.name || '-'}</Text>
                        <Text style={styles.negBal}>{fmtNegBal(d.wallet_balance)}</Text>
                      </View>
                      <Text style={styles.planMeta}>
                        {fmtDate(d.date)} · {d.pis_id || '-'} · {d.status}
                      </Text>
                    </View>
                  ))}

                {reportSubTab === 'summary' &&
                  (reportData.plans || [reportData]).map((p, idx) => (
                    <View key={`${p.plan_name || p.name}-${idx}`} style={styles.card}>
                      <Text style={styles.empName}>{p.plan_name || p.name || 'Summary'}</Text>
                      <Text style={styles.planMeta}>
                        Subscribers: {p.total_subscribers ?? p.subscribers ?? 0} · Price/Day: ₹{Number(p.customer_price_per_day || 0).toFixed(0)}
                      </Text>
                      <Text style={styles.empStats}>
                        Employer: ₹{Number(p.total_paid_by_employer || 0).toFixed(0)} · Users: ₹{Number(p.total_paid_by_users || 0).toFixed(0)}
                      </Text>
                    </View>
                  ))}
              </>
            )}
            <View style={{ height: insets.bottom + 24 }} />
          </ScrollView>
        </View>
      )}

      {/* ── FLOORS TAB ── */}
      {tab === 'floors' && (
        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          <TouchableOpacity
            style={styles.pdfBtn}
            onPress={() => setFloorForm({ id: null, name: '', sort_order: String(floors.length + 1) })}>
            <Text style={styles.pdfBtnText}>+ Add Floor</Text>
          </TouchableOpacity>
          {floorsLoading ? (
            <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 24 }} />
          ) : (
            floors.map((f) => (
              <View key={f.id} style={styles.card}>
                <View style={styles.planTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.empName}>{f.name}</Text>
                    <Text style={styles.planMeta}>Order: {f.sort_order}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Switch
                      value={!!f.is_active}
                      onValueChange={() => toggleFloor(f)}
                      trackColor={{ false: '#ccc', true: Colors.medium }}
                      thumbColor={Colors.white}
                    />
                    <KebabButton
                      accessibilityLabel={`Actions for ${f.name}`}
                      onPress={() => setFloorActionItem(f)}
                    />
                  </View>
                </View>
              </View>
            ))
          )}
          <View style={{ height: insets.bottom + 24 }} />
        </ScrollView>
      )}

      {/* ── WALLETS TAB ── */}
      {tab === 'wallets' && (
        <View style={{ flex: 1 }}>
          <View style={styles.filterSection}>
            <TextInput
              style={styles.searchInput}
              placeholder="Search employee name or email..."
              placeholderTextColor={Colors.light}
              value={walletSearch}
              onChangeText={setWalletSearch}
            />
          </View>
          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {walletLoading ? (
              <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 24 }} />
            ) : (
              filteredWallets.map((w) => (
                <View key={w.user_id} style={styles.card}>
                  <View style={styles.empTop}>
                    <Text style={styles.empName}>{w.name}</Text>
                    <Text style={[styles.negBal, { color: Number(w.balance) < 0 ? Colors.error : Colors.success }]}>
                      ₹{Number(w.balance || 0).toFixed(2)}
                    </Text>
                  </View>
                  <Text style={styles.planMeta}>{w.email}</Text>
                  <TouchableOpacity
                    style={[styles.smallBtn, { marginTop: 8, alignSelf: 'flex-start' }]}
                    onPress={() =>
                      setAdjustModal({
                        user_id: w.user_id,
                        name: w.name,
                        balance: w.balance,
                        mode: 'add',
                        amount: '',
                        reason: '',
                      })
                    }>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Ionicons name="card-outline" size={14} color={Colors.white} />
                      <Text style={styles.smallBtnText}>Adjust Wallet</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              ))
            )}
            <View style={{ height: insets.bottom + 24 }} />
          </ScrollView>
        </View>
      )}

      {/* ── Create / Edit Plan Modal ── */}
      <Modal visible={showPlanModal} animationType="slide" transparent onRequestClose={() => setShowPlanModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 16 }]}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>{planForm.id ? 'Edit Meal Plan' : 'Create Meal Plan'}</Text>
              <Text style={styles.label}>Meal Type</Text>
              <View style={styles.subTabsRow}>
                {['lunch', 'dinner'].map((mt) => (
                  <TouchableOpacity
                    key={mt}
                    style={[styles.subTabBtn, planForm.meal_type === mt && styles.subTabBtnActive]}
                    onPress={() => setPlanForm((f) => ({ ...f, meal_type: mt }))}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                      <Ionicons
                        name={mt === 'dinner' ? 'moon-outline' : 'sunny-outline'}
                        size={14}
                        color={planForm.meal_type === mt ? Colors.white : Colors.subtext}
                      />
                      <Text style={[styles.subTabText, planForm.meal_type === mt && styles.subTabTextActive]}>
                        {mt === 'dinner' ? 'Dinner' : 'Lunch'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.label}>Plan Name *</Text>
              <TextInput style={styles.input} value={planForm.name} onChangeText={(v) => setPlanForm((f) => ({ ...f, name: v }))} placeholder="e.g. January Lunch Plan" placeholderTextColor={Colors.light} />
              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Start Date *</Text>
                  <TextInput style={styles.input} value={planForm.start_date} onChangeText={(v) => updatePlanDates('start_date', v)} placeholder="YYYY-MM-DD" placeholderTextColor={Colors.light} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>End Date *</Text>
                  <TextInput style={styles.input} value={planForm.end_date} onChangeText={(v) => updatePlanDates('end_date', v)} placeholder="YYYY-MM-DD" placeholderTextColor={Colors.light} />
                </View>
              </View>
              {allRangeWeekdays.length > 0 && (
                <>
                  <Text style={styles.label}>
                    Meal Days — Tap to exclude holidays ({selectedDays.length}/{allRangeWeekdays.length})
                  </Text>
                  <View style={styles.daysGrid}>
                    {allRangeWeekdays.map((d) => {
                      const active = selectedDays.includes(d);
                      return (
                        <TouchableOpacity
                          key={d}
                          style={[styles.dayChip, active && styles.dayChipActive]}
                          onPress={() => toggleMealDay(d)}>
                          <Text style={[styles.dayChipText, active && styles.dayChipTextActive]}>
                            {fmtDayChip(d)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}
              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Sub Opens (IST)</Text>
                  <TextInput style={styles.input} value={planForm.subscription_start} onChangeText={(v) => setPlanForm((f) => ({ ...f, subscription_start: v }))} placeholder="YYYY-MM-DD HH:MM" placeholderTextColor={Colors.light} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Sub Closes (IST)</Text>
                  <TextInput style={styles.input} value={planForm.subscription_end} onChangeText={(v) => setPlanForm((f) => ({ ...f, subscription_end: v }))} placeholder="YYYY-MM-DD HH:MM" placeholderTextColor={Colors.light} />
                </View>
              </View>
              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Employee ₹/day</Text>
                  <TextInput style={styles.input} value={planForm.customer_price_per_day} onChangeText={(v) => setPlanForm((f) => ({ ...f, customer_price_per_day: v }))} keyboardType="decimal-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Subsidy ₹/day</Text>
                  <TextInput style={styles.input} value={planForm.employee_subsidy_per_day} onChangeText={(v) => setPlanForm((f) => ({ ...f, employee_subsidy_per_day: v }))} keyboardType="decimal-pad" />
                </View>
              </View>
              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>No-show Penalty ₹</Text>
                  <TextInput style={styles.input} value={planForm.penalty_amount} onChangeText={(v) => setPlanForm((f) => ({ ...f, penalty_amount: v }))} keyboardType="decimal-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Cutoff (HH:MM)</Text>
                  <TextInput style={styles.input} value={planForm.cutoff_time} onChangeText={(v) => setPlanForm((f) => ({ ...f, cutoff_time: v }))} placeholder="08:00" />
                </View>
              </View>
              <Text style={styles.label}>Description</Text>
              <TextInput style={styles.input} value={planForm.description} onChangeText={(v) => setPlanForm((f) => ({ ...f, description: v }))} placeholder="Optional" placeholderTextColor={Colors.light} />
              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowPlanModal(false)}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.saveBtn, savingPlan && { opacity: 0.6 }]} onPress={savePlan} disabled={savingPlan}>
                  <Text style={styles.smallBtnText}>{savingPlan ? 'Saving...' : 'Save Plan'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── Subscribers Modal ── */}
      <Modal visible={!!subsModalPlan} animationType="slide" transparent onRequestClose={() => setSubsModalPlan(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <Ionicons name="people-outline" size={20} color={Colors.primary} />
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>{subsModalPlan?.name}</Text>
            </View>
            <ScrollView style={{ maxHeight: 420 }}>
              {subsLoading ? (
                <ActivityIndicator color={Colors.primary} style={{ marginVertical: 20 }} />
              ) : subscribers.length === 0 ? (
                <Text style={styles.emptyText}>No subscribers yet.</Text>
              ) : (
                subscribers.map((sub) => (
                  <View key={sub.id} style={styles.card}>
                    <Text style={styles.empName}>{sub.subscriber_name} ({sub.pis_id || '-'})</Text>
                    <Text style={styles.planMeta}>{sub.phase} · {sub.floor} · {sub.status}</Text>
                    <TouchableOpacity
                      style={[styles.smallBtn, { marginTop: 6, alignSelf: 'flex-start' }]}
                      onPress={() => openManageDays(sub)}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <Ionicons name="calendar-outline" size={14} color={Colors.white} />
                        <Text style={styles.smallBtnText}>Manage Days</Text>
                      </View>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </ScrollView>
            <TouchableOpacity style={[styles.cancelBtn, { marginTop: 10 }]} onPress={() => setSubsModalPlan(null)}>
              <Text style={styles.cancelText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── Manage Subscriber Days Modal ── */}
      <Modal visible={!!manageDaysSub} animationType="slide" transparent onRequestClose={() => setManageDaysSub(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <Ionicons name="calendar-outline" size={20} color={Colors.primary} />
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>{manageDaysSub?.subscriber_name}</Text>
            </View>
            <ScrollView style={{ maxHeight: 420 }}>
              {daysLoading ? (
                <ActivityIndicator color={Colors.primary} style={{ marginVertical: 20 }} />
              ) : (
                manageDays.map((day) => (
                  <View key={day.id} style={styles.dayCard}>
                    <Text style={styles.empName}>{fmtDate(day.date)} · {day.status}</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 6 }}>
                      {DAY_STATUSES.map((st) => (
                        <TouchableOpacity
                          key={st}
                          disabled={updatingDayId === day.id}
                          style={[styles.dayChip, day.status === st && styles.dayChipActive]}
                          onPress={() => updateDayStatus(day.id, st)}>
                          <Text style={[styles.dayChipText, day.status === st && styles.dayChipTextActive]}>
                            {st}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                ))
              )}
            </ScrollView>
            <TouchableOpacity style={[styles.cancelBtn, { marginTop: 10 }]} onPress={() => setManageDaysSub(null)}>
              <Text style={styles.cancelText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── Floor Modal ── */}
      <Modal visible={!!floorForm} animationType="slide" transparent onRequestClose={() => setFloorForm(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.modalTitle}>{floorForm?.id ? 'Edit Floor' : 'Add Floor'}</Text>
            <Text style={styles.label}>Floor Name *</Text>
            <TextInput style={styles.input} value={floorForm?.name || ''} onChangeText={(v) => setFloorForm((f) => ({ ...f, name: v }))} placeholder="e.g. 3rd Floor" />
            <Text style={styles.label}>Sort Order</Text>
            <TextInput style={styles.input} value={floorForm?.sort_order || ''} onChangeText={(v) => setFloorForm((f) => ({ ...f, sort_order: v }))} keyboardType="number-pad" />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setFloorForm(null)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={saveFloor}>
                <Text style={styles.smallBtnText}>Save Floor</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Adjust Wallet Modal ── */}
      <Modal visible={!!adjustModal} animationType="slide" transparent onRequestClose={() => setAdjustModal(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Ionicons name="card-outline" size={20} color={Colors.primary} />
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>Adjust Wallet — {adjustModal?.name}</Text>
            </View>
            <Text style={styles.planMeta}>Current Balance: ₹{Number(adjustModal?.balance || 0).toFixed(2)}</Text>
            <View style={[styles.subTabsRow, { marginTop: 10 }]}>
              {['add', 'set'].map((mode) => (
                <TouchableOpacity
                  key={mode}
                  style={[styles.subTabBtn, adjustModal?.mode === mode && styles.subTabBtnActive]}
                  onPress={() => setAdjustModal((m) => ({ ...m, mode }))}>
                  <Text style={[styles.subTabText, adjustModal?.mode === mode && styles.subTabTextActive]}>
                    {mode === 'add' ? 'Add / Deduct (+/-)' : 'Set Exact Balance'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>Amount (₹)</Text>
            <TextInput style={styles.input} value={adjustModal?.amount || ''} onChangeText={(v) => setAdjustModal((m) => ({ ...m, amount: v }))} keyboardType="numbers-and-punctuation" placeholder="e.g. 50 or -15" />
            <Text style={styles.label}>Reason *</Text>
            <TextInput style={styles.input} value={adjustModal?.reason || ''} onChangeText={(v) => setAdjustModal((m) => ({ ...m, reason: v }))} placeholder="Manual adjustment reason..." />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setAdjustModal(null)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, adjusting && { opacity: 0.6 }]} onPress={submitWalletAdjust} disabled={adjusting}>
                <Text style={styles.smallBtnText}>{adjusting ? 'Saving...' : 'Update Wallet'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <ActionMenuModal
        visible={!!planActionItem}
        title={planActionItem?.name || ''}
        subtitle={planActionItem ? `${planActionItem.meal_type === 'dinner' ? 'Dinner' : 'Lunch'} · ${planActionItem.total_days} days · ${planActionItem.subscriber_count || 0} subscribers` : ''}
        meta={planActionItem ? `Employee ₹${planActionItem.customer_price_per_day}/day · Subsidy ₹${planActionItem.employee_subsidy_per_day}/day` : ''}
        onClose={() => setPlanActionItem(null)}
        actions={planActionItem ? [
          {
            label: `View Subscribers (${planActionItem.subscriber_count || 0})`,
            description: 'Manage enrolled employees & daily status',
            icon: 'users',
            onPress: () => openSubscribers(planActionItem),
          },
          {
            label: planActionItem.is_active ? 'Deactivate Plan' : 'Activate Plan',
            description: planActionItem.is_active ? 'Hide plan from new subscriptions' : 'Allow employees to subscribe',
            icon: planActionItem.is_active ? 'pause' : 'play',
            tone: planActionItem.is_active ? 'default' : 'success',
            onPress: () => togglePlan(planActionItem),
          },
          Number(planActionItem.subscriber_count || 0) === 0 ? {
            label: 'Edit Plan',
            description: 'Update dates, name, or pricing',
            icon: 'edit',
            onPress: () => openEditPlan(planActionItem),
          } : null,
          Number(planActionItem.subscriber_count || 0) === 0 ? {
            label: 'Delete Plan',
            description: 'Permanently delete this plan',
            icon: 'trash',
            tone: 'danger',
            onPress: () => deletePlan(planActionItem),
          } : null,
        ] : []}
      />

      <ActionMenuModal
        visible={!!floorActionItem}
        title={floorActionItem?.name || ''}
        subtitle={floorActionItem ? `Sort order: ${floorActionItem.sort_order}` : ''}
        meta={floorActionItem ? (floorActionItem.is_active ? 'Status: Active' : 'Status: Inactive') : ''}
        onClose={() => setFloorActionItem(null)}
        actions={floorActionItem ? [
          {
            label: floorActionItem.is_active ? 'Deactivate Floor' : 'Activate Floor',
            icon: floorActionItem.is_active ? 'pause' : 'play',
            tone: floorActionItem.is_active ? 'default' : 'success',
            onPress: () => toggleFloor(floorActionItem),
          },
          {
            label: 'Edit Floor',
            description: 'Change floor name or display order',
            icon: 'edit',
            onPress: () => setFloorForm({ id: floorActionItem.id, name: floorActionItem.name, sort_order: String(floorActionItem.sort_order || 0) }),
          },
          {
            label: 'Delete Floor',
            description: 'Remove this floor permanently',
            icon: 'trash',
            tone: 'danger',
            onPress: () => deleteFloor(floorActionItem),
          },
        ] : []}
      />
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    backgroundColor: Colors.hero,
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: { backgroundColor: 'rgba(214,236,244,0.18)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  backText: { color: Colors.white, fontSize: 13.5, fontWeight: '600' },
  headerTitle: { fontSize: 18, color: Colors.white, fontWeight: 'bold' },
  newPlanBtn: { backgroundColor: Colors.medium, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  newPlanBtnText: { color: Colors.white, fontSize: 13, fontWeight: '700' },
  tabs: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border, flexGrow: 0, flexShrink: 0 },
  tab: { flex: 1, minWidth: 88, paddingVertical: 13, paddingHorizontal: 10, alignItems: 'center' },
  activeTab: { flex: 1, minWidth: 88, paddingVertical: 13, paddingHorizontal: 10, alignItems: 'center', borderBottomWidth: 3, borderBottomColor: Colors.primary, backgroundColor: Colors.surface },
  tabText: { color: Colors.subtext, fontSize: 13.5, fontWeight: '600' },
  activeTabText: { color: Colors.primary, fontSize: 13.5, fontWeight: '700' },
  body: { flex: 1, padding: 14 },
  card: {
    backgroundColor: Colors.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  planTop: { flexDirection: 'row', alignItems: 'center' },
  planName: { fontSize: 15.5, fontWeight: '700', color: Colors.dark, marginBottom: 4 },
  planMeta: { fontSize: 12.5, color: Colors.subtext, marginBottom: 3 },
  planPrice: { fontSize: 12.5, color: Colors.primary, fontWeight: '600' },
  planActions: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  smallBtn: { backgroundColor: Colors.primary, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  smallBtnAlt: { backgroundColor: Colors.medium, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  smallBtnDanger: { backgroundColor: Colors.error, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  smallBtnText: { color: Colors.white, fontSize: 12, fontWeight: '700' },
  filterSection: { backgroundColor: Colors.white, paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  searchInput: {
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: Colors.dark,
  },
  chipRow: { gap: 8, marginBottom: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: Colors.subtext },
  chipTextActive: { color: Colors.white },
  subTabsRow: { flexDirection: 'row', gap: 8 },
  subTabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  subTabBtnActive: { backgroundColor: Colors.pale, borderColor: Colors.primary },
  subTabText: { fontSize: 12, fontWeight: '600', color: Colors.subtext },
  subTabTextActive: { color: Colors.dark, fontWeight: '700' },
  pdfBtn: { backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 11, alignItems: 'center', marginBottom: 12 },
  excelBtn: { backgroundColor: '#1e7e34', borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  exportRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  pdfBtnText: { color: Colors.white, fontSize: 13.5, fontWeight: '700' },
  empTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  empName: { fontSize: 15, fontWeight: '700', color: Colors.dark },
  negBal: { fontSize: 13.5, fontWeight: '800', color: Colors.error },
  empStats: { fontSize: 12.5, color: Colors.primary, fontWeight: '600', marginTop: 4 },
  emptyText: { textAlign: 'center', color: Colors.subtext, marginTop: 32, fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11,45,51,0.55)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: Colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, maxHeight: '88%' },
  modalTitle: { fontSize: 19, fontWeight: '800', color: Colors.dark, marginBottom: 10 },
  label: { fontSize: 12.5, fontWeight: '700', color: Colors.primary, marginBottom: 5, marginTop: 10 },
  input: {
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: Colors.dark,
    backgroundColor: Colors.surface,
  },
  row2: { flexDirection: 'row', gap: 10 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  cancelBtn: { flex: 1, backgroundColor: Colors.pale, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  cancelText: { color: Colors.primary, fontWeight: '700', fontSize: 14 },
  saveBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  dayCard: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  dayChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  dayChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  dayChipText: { fontSize: 11.5, color: Colors.subtext, fontWeight: '600' },
  dayChipTextActive: { color: Colors.white },
});
