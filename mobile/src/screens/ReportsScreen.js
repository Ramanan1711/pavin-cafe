import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, TextInput, Alert, ActivityIndicator, StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import * as XLSX from 'xlsx';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import AdminShell from '../components/AdminShell';
import AppIcon from '../components/AppIcon';

// Same report data the web admin's AdminReports.js uses (GET /orders/reports/*),
// not the older /reports/* endpoints this screen used to hit — those have no
// date ranges and no meal-plan reporting at all.

// new Date().toISOString().slice(0,10) converts to UTC first, which silently
// returns yesterday's date between midnight and 5:30am IST. Shifting the
// instant forward by the IST offset and reading it back with the UTC getters
// (which never apply another timezone conversion on top) gives the correct
// IST calendar date regardless of the device's own local timezone.
const todayStr = () => {
  const pad = (n) => String(n).padStart(2, '0');
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}`;
};
const monthStartStr = (d = todayStr()) => `${d.slice(0, 7)}-01`;
const money = (n) => `₹${Number(n || 0).toFixed(0)}`;

export default function ReportsScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState('daily');

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="Reports"
      title="Reports & Analytics"
      subtitle="Sales, Items & Meal Plans">

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
        {[
          { key: 'daily', label: 'Daily' },
          { key: 'weekly', label: 'Weekly' },
          { key: 'monthly', label: 'Monthly' },
          { key: 'items', label: 'Item-wise' },
          { key: 'mealplans', label: 'Meal Plans' },
        ].map((t) => (
          <TouchableOpacity key={t.key} style={tab === t.key ? styles.activeTab : styles.tab} onPress={() => setTab(t.key)}>
            <Text style={tab === t.key ? styles.activeTabText : styles.tabText}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {tab === 'daily' && <DailyReport />}
      {tab === 'weekly' && <WeeklyReport />}
      {tab === 'monthly' && <MonthlyReport />}
      {tab === 'items' && <ItemsReport />}
      {tab === 'mealplans' && <MealPlanReport />}
    </AdminShell>
  );
}

// ─── Shared bits ─────────────────────────────────────────────────────────────

function DateField({ label, value, onChangeText }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.dateInput}
        value={value}
        onChangeText={onChangeText}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={Colors.light}
        autoCapitalize="none"
      />
    </View>
  );
}

function StatCards({ cards }) {
  return (
    <View style={styles.statsRow}>
      {cards.map((c) => (
        <View key={c.label} style={styles.statCard}>
          <Text style={styles.statValue}>{c.value}</Text>
          <Text style={styles.statLabel}>{c.label}</Text>
        </View>
      ))}
    </View>
  );
}

function ExportButtons({ onPdf, onExcel, disabled }) {
  return (
    <View style={styles.exportRow}>
      <TouchableOpacity style={[styles.pdfBtn, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, disabled && styles.btnDisabled]} disabled={disabled} onPress={onPdf}>
        <AppIcon name="file-text" size={15} color={Colors.white} />
        <Text style={styles.exportBtnText}>PDF</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[styles.excelBtn, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, disabled && styles.btnDisabled]} disabled={disabled} onPress={onExcel}>
        <AppIcon name="bar-chart" size={15} color={Colors.white} />
        <Text style={styles.exportBtnText}>Excel</Text>
      </TouchableOpacity>
    </View>
  );
}

// Shared PDF builder: title, subtitle, summary lines, a single table.
const buildPdfHtml = ({ title, subtitle, summaryLines, head, body }) => `
  <html><head><style>
    body { font-family: Arial; padding: 20px; color: #0b2d33; }
    h1 { text-align: center; color: #0b2d33; margin-bottom: 4px; }
    h2 { text-align: center; color: #21737c; font-size: 15px; margin: 4px 0; }
    .meta { text-align: center; color: #154d55; font-size: 13px; margin: 2px 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 14px; }
    th { background: #154d55; color: white; padding: 8px; text-align: left; font-size: 12px; }
    td { padding: 6px 8px; border-bottom: 1px solid #d6e7ea; font-size: 12px; }
  </style></head><body>
    <h1>PAVIN CAFETERIA</h1>
    <h2>${title}</h2>
    <p class="meta">${subtitle}</p>
    ${summaryLines.map((l) => `<p class="meta">${l}</p>`).join('')}
    <table>
      <thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${body.map((row) => `<tr>${row.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>
  </body></html>
`;

const sharePdf = async ({ title, subtitle, summaryLines, head, body, filename }) => {
  try {
    const html = buildPdfHtml({ title, subtitle, summaryLines, head, body });
    const { uri } = await Print.printToFileAsync({ html });
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: title });
  } catch {
    Alert.alert('Error', 'Could not generate PDF');
  }
};

const shareExcel = async ({ summaryRows, detailRows, filename }) => {
  try {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Detailed Data');
    const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
    const file = new File(Paths.cache, filename);
    file.create({ overwrite: true });
    file.write(bytes);
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      dialogTitle: filename,
    });
  } catch {
    Alert.alert('Error', 'Could not generate Excel file');
  }
};

// ─── 1. Daily ────────────────────────────────────────────────────────────────

function DailyReport() {
  const [date, setDate] = useState(todayStr());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    API.get('/orders/reports/daily', { params: { date } }).then((r) => setData(r.data)).finally(() => setLoading(false));
  }, [date]);

  useEffect(() => { load(); }, [load]);

  const rows = data?.orders || [];
  const itemsText = (items) => items.map((i) => `${i.name} x${i.qty}`).join(', ');

  const doPdf = () => sharePdf({
    title: 'Daily Sales Report',
    subtitle: `Date: ${date}`,
    summaryLines: [
      `Total Orders: ${data.summary.totalOrders}`,
      `Total Revenue: ${money(data.summary.totalRevenue)}`,
      `Average Order Value: ${money(data.summary.avgOrderValue)}`,
    ],
    head: ['Bill No', 'Customer', 'Items', 'Amount', 'Time'],
    body: rows.map((o) => [o.bill_number, o.name, itemsText(o.items), money(o.total_amount), new Date(o.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })]),
  });
  const doExcel = () => shareExcel({
    summaryRows: [{ Date: date, 'Total Orders': data.summary.totalOrders, 'Total Revenue': data.summary.totalRevenue }],
    detailRows: rows.map((o) => ({ 'Bill No': o.bill_number, Customer: o.name, Items: itemsText(o.items), Amount: o.total_amount, Time: new Date(o.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) })),
    filename: `Daily_Sales_${date}.xlsx`,
  });

  return (
    <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
      <DateField label="Date" value={date} onChangeText={setDate} />
      {loading ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 24 }} /> : (
        <>
          <StatCards cards={[
            { label: 'Orders', value: data.summary.totalOrders },
            { label: 'Revenue', value: money(data.summary.totalRevenue) },
            { label: 'Avg Order', value: money(data.summary.avgOrderValue) },
          ]} />
          <ExportButtons onPdf={doPdf} onExcel={doExcel} disabled={rows.length === 0} />
          {rows.length === 0 ? <Text style={styles.emptyText}>No orders for this date.</Text> : rows.map((o) => (
            <View key={o.id} style={styles.orderCard}>
              <View style={styles.orderRow}>
                <Text style={styles.orderBill}>#{o.bill_number}</Text>
                <Text style={styles.orderAmount}>{money(o.total_amount)}</Text>
              </View>
              <Text style={styles.orderCustomer}>{o.name}</Text>
              <Text style={styles.orderDate}>{itemsText(o.items)}</Text>
              <Text style={styles.orderDate}>{new Date(o.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} · {o.status}</Text>
            </View>
          ))}
        </>
      )}
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

// ─── 2. Weekly ───────────────────────────────────────────────────────────────

function WeeklyReport() {
  const [anyDay, setAnyDay] = useState(todayStr());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    API.get('/orders/reports/weekly', { params: { start: anyDay } }).then((r) => setData(r.data)).finally(() => setLoading(false));
  }, [anyDay]);

  useEffect(() => { load(); }, [load]);

  const days = data?.days || [];
  const maxRevenue = Math.max(1, ...days.map((d) => d.revenue));

  const doPdf = () => sharePdf({
    title: 'Weekly Sales Report',
    subtitle: `Week: ${data.start} to ${data.end}`,
    summaryLines: [`Total Orders: ${data.summary.totalOrders}`, `Total Revenue: ${money(data.summary.totalRevenue)}`],
    head: ['Date', 'Orders', 'Revenue'],
    body: days.map((d) => [d.date, d.orders_count, money(d.revenue)]),
  });
  const doExcel = () => shareExcel({
    summaryRows: [{ Week: `${data.start} to ${data.end}`, 'Total Orders': data.summary.totalOrders, 'Total Revenue': data.summary.totalRevenue }],
    detailRows: days.map((d) => ({ Date: d.date, Orders: d.orders_count, Revenue: d.revenue })),
    filename: `Weekly_Sales_${data.start}.xlsx`,
  });

  return (
    <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
      <DateField label="Any day in the week" value={anyDay} onChangeText={setAnyDay} />
      {loading ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 24 }} /> : (
        <>
          <Text style={styles.rangeNote}>{data.start} → {data.end}</Text>
          <StatCards cards={[
            { label: 'Orders', value: data.summary.totalOrders },
            { label: 'Revenue', value: money(data.summary.totalRevenue) },
          ]} />
          <ExportButtons onPdf={doPdf} onExcel={doExcel} disabled={data.summary.totalOrders === 0} />
          {days.map((d) => (
            <View key={d.date} style={styles.peakRow}>
              <Text style={styles.peakHour}>{d.date.slice(5)}</Text>
              <View style={styles.peakBarBg}>
                <View style={[styles.peakBar, { width: `${(d.revenue / maxRevenue) * 100}%` }]} />
              </View>
              <Text style={styles.peakCount}>{money(d.revenue)}</Text>
            </View>
          ))}
        </>
      )}
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

// ─── 3. Monthly ──────────────────────────────────────────────────────────────

function MonthlyReport() {
  const [month, setMonth] = useState(todayStr().slice(0, 7)); // "YYYY-MM"
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    const [year, m] = month.split('-').map(Number);
    if (!year || !m) return;
    setLoading(true);
    API.get('/orders/reports/monthly', { params: { year, month: m } }).then((r) => setData(r.data)).finally(() => setLoading(false));
  }, [month]);

  useEffect(() => { load(); }, [load]);

  const weeks = data?.weeks || [];

  const doPdf = () => sharePdf({
    title: 'Monthly Sales Report',
    subtitle: `Month: ${month}`,
    summaryLines: [`Total Orders: ${data.summary.totalOrders}`, `Total Revenue: ${money(data.summary.totalRevenue)}`],
    head: ['Week', 'Orders', 'Revenue'],
    body: weeks.map((w) => [w.label, w.orders_count, money(w.revenue)]),
  });
  const doExcel = () => shareExcel({
    summaryRows: [{ Month: month, 'Total Orders': data.summary.totalOrders, 'Total Revenue': data.summary.totalRevenue }],
    detailRows: weeks.map((w) => ({ Week: w.label, Orders: w.orders_count, Revenue: w.revenue })),
    filename: `Monthly_Sales_${month}.xlsx`,
  });

  return (
    <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
      <DateField label="Month (YYYY-MM)" value={month} onChangeText={setMonth} />
      {loading || !data ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 24 }} /> : (
        <>
          <StatCards cards={[
            { label: 'Orders', value: data.summary.totalOrders },
            { label: 'Revenue', value: money(data.summary.totalRevenue) },
          ]} />
          <ExportButtons onPdf={doPdf} onExcel={doExcel} disabled={weeks.length === 0} />
          {weeks.map((w) => (
            <View key={w.week_start} style={styles.orderCard}>
              <View style={styles.orderRow}>
                <Text style={styles.orderBill}>{w.label}</Text>
                <Text style={styles.orderAmount}>{money(w.revenue)}</Text>
              </View>
              <Text style={styles.orderCustomer}>{w.orders_count} orders</Text>
            </View>
          ))}
        </>
      )}
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

// ─── 4. Item-wise ────────────────────────────────────────────────────────────

function ItemsReport() {
  const [from, setFrom] = useState(monthStartStr());
  const [to, setTo] = useState(todayStr());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    API.get('/orders/reports/items', { params: { from, to } }).then((r) => setData(r.data)).finally(() => setLoading(false));
  }, [from, to]);

  useEffect(() => { load(); }, [load]);

  const items = data?.items || [];
  const topItem = items[0]?.name || '-';

  const doPdf = () => sharePdf({
    title: 'Item-wise Sales Report',
    subtitle: `From ${from} to ${to}`,
    summaryLines: [`Total Qty Sold: ${data.summary.totalQty}`, `Total Revenue: ${money(data.summary.totalRevenue)}`, `Top Item: ${topItem}`],
    head: ['Item', 'Category', 'Qty Sold', 'Revenue'],
    body: items.map((i) => [i.name, i.category, i.total_qty, money(i.total_revenue)]),
  });
  const doExcel = () => shareExcel({
    summaryRows: [{ From: from, To: to, 'Total Qty': data.summary.totalQty, 'Total Revenue': data.summary.totalRevenue, 'Top Item': topItem }],
    detailRows: items.map((i) => ({ Item: i.name, Category: i.category, Qty: i.total_qty, Revenue: i.total_revenue, 'Avg Price': i.avg_price })),
    filename: `Item_Sales_${from}_to_${to}.xlsx`,
  });

  return (
    <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
      <View style={styles.row2}>
        <DateField label="From" value={from} onChangeText={setFrom} />
        <DateField label="To" value={to} onChangeText={setTo} />
      </View>
      {loading ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 24 }} /> : (
        <>
          <StatCards cards={[
            { label: 'Items Sold', value: data.summary.totalQty },
            { label: 'Revenue', value: money(data.summary.totalRevenue) },
            { label: 'Top Item', value: topItem },
          ]} />
          <ExportButtons onPdf={doPdf} onExcel={doExcel} disabled={items.length === 0} />
          {items.map((i) => (
            <View key={i.name} style={styles.itemCard}>
              <View style={styles.itemInfo}>
                <Text style={styles.itemName}>{i.name}</Text>
                <Text style={styles.itemCat}>{i.category}</Text>
              </View>
              <View style={styles.itemStats}>
                <Text style={styles.itemSold}>{i.total_qty} sold</Text>
                <Text style={styles.itemRevenue}>{money(i.total_revenue)}</Text>
              </View>
            </View>
          ))}
        </>
      )}
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

// ─── 5. Meal Plans ───────────────────────────────────────────────────────────

const collectionRateColor = (rate) => (rate > 80 ? '#2e7d32' : rate >= 50 ? '#e65100' : '#c62828');

function MealPlanReport() {
  const [from, setFrom] = useState(monthStartStr());
  const [to, setTo] = useState(todayStr());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    API.get('/orders/reports/meal-plans', { params: { from, to } }).then((r) => setData(r.data)).finally(() => setLoading(false));
  }, [from, to]);

  useEffect(() => { load(); }, [load]);

  if (loading || !data) {
    return (
      <ScrollView style={styles.body}>
        <View style={styles.row2}>
          <DateField label="From" value={from} onChangeText={setFrom} />
          <DateField label="To" value={to} onChangeText={setTo} />
        </View>
        <ActivityIndicator color={Colors.primary} style={{ marginTop: 24 }} />
      </ScrollView>
    );
  }

  const { subscription_summary: s, daily_collection: daily, optout_summary: o, per_plan_breakdown: perPlan, wallet_overview: w } = data;

  const doPdf = () => sharePdf({
    title: 'Meal Plan Report',
    subtitle: `From ${from} to ${to}`,
    summaryLines: [
      `Subscriptions: ${s.total_subscriptions} | Revenue: ${money(s.total_revenue)} | Subsidy: ${money(s.total_employee_subsidy)}`,
      `Opt-outs: ${o.total_optouts} (${money(o.total_wallet_credited)} credited) | No-shows: ${o.total_noshow} (${money(o.total_penalty_charged)} penalties)`,
    ],
    head: ['Plan', 'Subscribers', 'Revenue', 'Collected', 'Opt-outs', 'No-shows', 'Rate %'],
    body: perPlan.map((p) => [p.plan_name, p.subscriber_count, money(p.total_revenue), p.collected_count, p.opted_out_count, p.no_show_count, `${p.collection_rate}%`]),
  });
  const doExcel = () => shareExcel({
    summaryRows: [{
      From: from, To: to, Subscriptions: s.total_subscriptions, Revenue: s.total_revenue, Subsidy: s.total_employee_subsidy,
      'Opt-outs': o.total_optouts, 'Wallet Credited': o.total_wallet_credited, 'No-shows': o.total_noshow, 'Penalties': o.total_penalty_charged,
    }],
    detailRows: perPlan.map((p) => ({ Plan: p.plan_name, Subscribers: p.subscriber_count, Revenue: p.total_revenue, Subsidy: p.total_employee_subsidy, Collected: p.collected_count, OptedOut: p.opted_out_count, NoShow: p.no_show_count, 'Rate %': p.collection_rate })),
    filename: `Meal_Plan_Report_${from}_to_${to}.xlsx`,
  });

  return (
    <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
      <View style={styles.row2}>
        <DateField label="From" value={from} onChangeText={setFrom} />
        <DateField label="To" value={to} onChangeText={setTo} />
      </View>

      <StatCards cards={[
        { label: 'Subscriptions', value: s.total_subscriptions },
        { label: 'Revenue', value: money(s.total_revenue) },
        { label: 'Subsidy', value: money(s.total_employee_subsidy) },
        { label: 'Active', value: s.active_subscriptions },
      ]} />
      <ExportButtons onPdf={doPdf} onExcel={doExcel} disabled={perPlan.length === 0} />

      <Text style={styles.sectionTitle}>Daily Collection</Text>
      {daily.length === 0 ? <Text style={styles.emptyText}>No activity in this range.</Text> : daily.map((d) => (
        <View key={d.date} style={styles.orderCard}>
          <Text style={styles.orderBill}>{d.date}</Text>
          <Text style={styles.orderDate}>
            Confirmed {d.confirmed_count} · <Text style={{ color: '#2e7d32' }}>Collected {d.collected_count}</Text> · <Text style={{ color: '#e65100' }}>Opted-out {d.opted_out_count}</Text> · <Text style={{ color: '#c62828' }}>No-show {d.no_show_count}</Text> · Pending {d.pending_count}
          </Text>
        </View>
      ))}

      <Text style={styles.sectionTitle}>Opt-outs & Penalties</Text>
      <StatCards cards={[
        { label: 'Opt-outs', value: o.total_optouts },
        { label: 'Wallet Credited', value: money(o.total_wallet_credited) },
        { label: 'No-shows', value: o.total_noshow },
        { label: 'Penalties', value: money(o.total_penalty_charged) },
      ]} />

      <Text style={styles.sectionTitle}>Per Plan Breakdown</Text>
      {perPlan.length === 0 ? <Text style={styles.emptyText}>No meal plans found.</Text> : perPlan.map((p) => (
        <View key={p.plan_id} style={styles.orderCard}>
          <View style={styles.orderRow}>
            <Text style={styles.orderBill}>{p.plan_name}</Text>
            <Text style={[styles.orderAmount, { color: collectionRateColor(p.collection_rate) }]}>{p.collection_rate}%</Text>
          </View>
          <Text style={styles.orderCustomer}>{p.subscriber_count} subscribers · {money(p.total_revenue)} revenue</Text>
          <Text style={styles.orderDate}>Collected {p.collected_count} · Opted-out {p.opted_out_count} · No-show {p.no_show_count}</Text>
        </View>
      ))}

      <Text style={styles.sectionTitle}>Wallet Overview</Text>
      <StatCards cards={[
        { label: 'Positive Balances', value: money(w.total_positive_balances) },
        { label: 'Negative Balances', value: money(w.total_negative_balances) },
        { label: 'Users Negative', value: w.users_with_negative },
      ]} />
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { backgroundColor: Colors.hero, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backBtn: { backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 10, padding: 8 },
  backText: { color: Colors.white, fontSize: 14 },
  headerTitle: { fontSize: 20, color: Colors.white, fontWeight: 'bold' },
  tabs: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.pale, flexGrow: 0, flexShrink: 0 },
  tabsContent: { paddingHorizontal: 8 },
  tab: { paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center' },
  activeTab: { paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 3, borderBottomColor: Colors.primary },
  tabText: { color: Colors.subtext, fontSize: 13 },
  activeTabText: { color: Colors.primary, fontSize: 13, fontWeight: 'bold' },
  body: { flex: 1, padding: 16 },
  fieldLabel: { fontSize: 12, fontWeight: 'bold', color: Colors.primary, marginBottom: 6 },
  dateInput: { borderWidth: 1.5, borderColor: Colors.pale, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: Colors.dark, backgroundColor: Colors.white },
  row2: { flexDirection: 'row', gap: 12, marginBottom: 4 },
  rangeNote: { fontSize: 12, color: Colors.subtext, marginTop: 8, marginBottom: 4 },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14, marginBottom: 4 },
  statCard: { flex: 1, minWidth: '45%', backgroundColor: Colors.white, borderRadius: 12, padding: 14, alignItems: 'center', elevation: 2 },
  statValue: { fontSize: 18, fontWeight: 'bold', color: Colors.primary, marginBottom: 4 },
  statLabel: { fontSize: 11, color: Colors.subtext, textAlign: 'center' },
  exportRow: { flexDirection: 'row', gap: 10, marginVertical: 12 },
  pdfBtn: { flex: 1, backgroundColor: '#e53935', borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
  excelBtn: { flex: 1, backgroundColor: '#1e7e34', borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
  btnDisabled: { opacity: 0.5 },
  exportBtnText: { color: Colors.white, fontWeight: 'bold', fontSize: 13 },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: Colors.dark, marginTop: 18, marginBottom: 10 },
  emptyText: { color: Colors.subtext, fontSize: 14, textAlign: 'center', marginTop: 20 },
  orderCard: { backgroundColor: Colors.white, borderRadius: 12, padding: 14, marginBottom: 8, elevation: 2 },
  orderRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  orderBill: { fontSize: 14, fontWeight: 'bold', color: Colors.dark },
  orderAmount: { fontSize: 14, fontWeight: 'bold', color: Colors.primary },
  orderCustomer: { fontSize: 13, color: Colors.subtext, marginBottom: 2 },
  orderDate: { fontSize: 11, color: Colors.light },
  itemCard: { backgroundColor: Colors.white, borderRadius: 12, padding: 14, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12, elevation: 2 },
  itemInfo: { flex: 1 },
  itemName: { fontSize: 15, fontWeight: '600', color: Colors.dark, marginBottom: 2 },
  itemCat: { fontSize: 12, color: Colors.subtext },
  itemStats: { alignItems: 'flex-end' },
  itemSold: { fontSize: 13, fontWeight: 'bold', color: Colors.primary },
  itemRevenue: { fontSize: 12, color: Colors.subtext },
  peakRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  peakHour: { width: 50, fontSize: 12, color: Colors.dark },
  peakBarBg: { flex: 1, backgroundColor: Colors.pale, borderRadius: 4, height: 20 },
  peakBar: { backgroundColor: Colors.primary, borderRadius: 4, height: 20 },
  peakCount: { width: 64, fontSize: 12, color: Colors.subtext, textAlign: 'right' },
});
