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
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import API from '../api';
import { Colors } from '../colors';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const fmtDate = (d) => {
  if (!d) return '-';
  const dt = new Date(`${String(d).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return String(d);
  return `${String(dt.getDate()).padStart(2, '0')} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
};

const fmtNegBal = (bal) => (Number(bal) < 0 ? `-₹${Math.abs(Number(bal)).toFixed(2)}` : '—');

export default function MealPlansAdminScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState('plans'); // 'plans' | 'reports'
  const [plans, setPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(true);

  // Reports state
  const [reportPlanId, setReportPlanId] = useState('all');
  const [reportSubTab, setReportSubTab] = useState('employee-wise'); // 'summary' | 'employee-wise' | 'day-wise'
  const [reportData, setReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);

  const loadPlans = useCallback(() => {
    setLoadingPlans(true);
    API.get('/meal-plans')
      .then((res) => setPlans(res.data || []))
      .catch(() => Alert.alert('Error', 'Could not load meal plans'))
      .finally(() => setLoadingPlans(false));
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  // Build Month-wise filter options (same grouping as Web MealPlans.js)
  const monthOptions = useMemo(() => {
    const map = new Map();
    plans.forEach((p) => {
      const ym = String(p.start_date || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym) && !map.has(ym)) {
        const [y, m] = ym.split('-');
        const label = `${FULL_MONTHS[Number(m) - 1] || m} ${y} Month Plan`;
        map.set(ym, label);
      }
    });
    return Array.from(map.entries()).map(([ym, label]) => ({ value: `month:${ym}`, label }));
  }, [plans]);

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

  const togglePlan = async (plan) => {
    try {
      const res = await API.patch(`/meal-plans/${plan.id}/toggle`);
      setPlans((prev) => prev.map((p) => (p.id === plan.id ? { ...p, ...res.data } : p)));
    } catch {
      Alert.alert('Error', 'Could not toggle plan status');
    }
  };

  const shareReportPdf = async () => {
    if (!reportData) return;
    let title = 'Subsidy Report';
    let head = [];
    let body = [];

    if (reportSubTab === 'employee-wise') {
      title = 'Subsidy Employee-wise Report';
      head = ['Employee', 'ID', 'Plan', 'Collected', 'Opted Out', 'No Show', 'Pending', 'Neg. Bal'];
      body = (reportData.employees || []).map((e) => [
        e.name,
        e.pis_id || '-',
        e.plan_name || '-',
        e.collected ?? 0,
        e.opted_out ?? 0,
        e.no_show ?? 0,
        e.pending ?? 0,
        fmtNegBal(e.wallet_balance),
      ]);
    } else if (reportSubTab === 'day-wise') {
      title = 'Subsidy Day-wise Report';
      head = ['Date', 'Employee', 'ID', 'Plan', 'Status', 'Neg. Bal'];
      body = (reportData.days || []).map((d) => [
        fmtDate(d.date),
        d.employee_name || d.name || '-',
        d.pis_id || '-',
        d.plan_name || '-',
        d.status,
        fmtNegBal(d.wallet_balance),
      ]);
    } else {
      title = 'Subsidy Summary Report';
      const list = reportData.plans || [reportData];
      head = ['Plan', 'Subscribers', 'Price/Day', 'Employer', 'Users'];
      body = list.map((p) => [
        p.plan_name || p.name || '-',
        p.total_subscribers ?? p.subscribers ?? 0,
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
        <h1>Sorgavasal</h1>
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

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.hero} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>🍱 Meal Plans Admin</Text>
        <View style={{ width: 60 }} />
      </View>

      <View style={styles.tabs}>
        <TouchableOpacity style={tab === 'plans' ? styles.activeTab : styles.tab} onPress={() => setTab('plans')}>
          <Text style={tab === 'plans' ? styles.activeTabText : styles.tabText}>Plans ({plans.length})</Text>
        </TouchableOpacity>
        <TouchableOpacity style={tab === 'reports' ? styles.activeTab : styles.tab} onPress={() => setTab('reports')}>
          <Text style={tab === 'reports' ? styles.activeTabText : styles.tabText}>Subsidy Reports</Text>
        </TouchableOpacity>
      </View>

      {tab === 'plans' ? (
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
                    <Text style={styles.planName}>
                      {p.meal_type === 'dinner' ? '🌙 ' : '🌞 '}
                      {p.name}
                    </Text>
                    <Text style={styles.planMeta}>
                      {fmtDate(p.start_date)} → {fmtDate(p.end_date)} · {p.total_days} days
                    </Text>
                    <Text style={styles.planPrice}>
                      Employee: ₹{p.customer_price_per_day}/day · Subsidy: ₹{p.employee_subsidy_per_day}/day
                    </Text>
                  </View>
                  <Switch
                    value={!!p.is_active}
                    onValueChange={() => togglePlan(p)}
                    trackColor={{ false: '#ccc', true: Colors.medium }}
                    thumbColor={Colors.white}
                  />
                </View>
              </View>
            ))
          )}
          <View style={{ height: insets.bottom + 24 }} />
        </ScrollView>
      ) : (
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
                <TouchableOpacity style={styles.pdfBtn} onPress={shareReportPdf}>
                  <Text style={styles.pdfBtnText}>📄 Export PDF Report</Text>
                </TouchableOpacity>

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
    </View>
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
  tabs: { flexDirection: 'row', backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  tab: { flex: 1, paddingVertical: 13, alignItems: 'center' },
  activeTab: { flex: 1, paddingVertical: 13, alignItems: 'center', borderBottomWidth: 3, borderBottomColor: Colors.primary, backgroundColor: Colors.surface },
  tabText: { color: Colors.subtext, fontSize: 14, fontWeight: '600' },
  activeTabText: { color: Colors.primary, fontSize: 14, fontWeight: '700' },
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
  filterSection: { backgroundColor: Colors.white, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  chipRow: { paddingHorizontal: 12, gap: 8, marginBottom: 10 },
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
  subTabsRow: { flexDirection: 'row', paddingHorizontal: 12, gap: 8 },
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
  pdfBtnText: { color: Colors.white, fontSize: 13.5, fontWeight: '700' },
  empTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  empName: { fontSize: 15, fontWeight: '700', color: Colors.dark },
  negBal: { fontSize: 13.5, fontWeight: '800', color: Colors.error },
  empStats: { fontSize: 12.5, color: Colors.primary, fontWeight: '600', marginTop: 4 },
  emptyText: { textAlign: 'center', color: Colors.subtext, marginTop: 32, fontSize: 14 },
});
