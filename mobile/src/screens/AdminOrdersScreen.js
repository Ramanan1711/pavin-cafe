import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  TextInput,
  Modal,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import { shareExcelSheets } from '../utils/excel';
import AdminShell from '../components/AdminShell';
import AppIcon from '../components/AppIcon';

const todayStr = () => {
  const pad = (n) => String(n).padStart(2, '0');
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}`;
};

const fmtDate = (d) => {
  if (!d) return '-';
  const dt = new Date(`${String(d).slice(0, 10)}T00:00:00`);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const money = (n) => `₹${Number(n || 0).toFixed(2)}`;

export default function AdminOrdersScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState('create'); // 'create' | 'list'
  const [menuItems, setMenuItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);

  // Create form
  const [clientName, setClientName] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [orderDate, setOrderDate] = useState(todayStr());
  const [orderTime, setOrderTime] = useState('12:30');
  const [notes, setNotes] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [cart, setCart] = useState({});
  const [submitting, setSubmitting] = useState(false);

  // List & QR modal
  const [statusFilter, setStatusFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [qrOrder, setQrOrder] = useState(null);

  const loadOrders = useCallback(() => {
    setLoading(true);
    const params = {};
    if (statusFilter !== 'all') params.status = statusFilter;
    if (fromDate.trim()) params.from = fromDate.trim();
    if (toDate.trim()) params.to = toDate.trim();
    API.get('/orders/admin-orders', { params })
      .then((res) => setOrders(Array.isArray(res.data) ? res.data : []))
      .catch(() => Alert.alert('Error', 'Could not load admin orders'))
      .finally(() => setLoading(false));
  }, [statusFilter, fromDate, toDate]);

  useEffect(() => {
    API.get('/menu/admin').then((res) => setMenuItems(res.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === 'list') loadOrders();
  }, [tab, loadOrders]);

  const setQty = (id, delta) => {
    setCart((prev) => {
      const next = (prev[id] || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  };

  const selectedItems = Object.entries(cart)
    .map(([id, quantity]) => {
      const item = menuItems.find((m) => m.id === Number(id));
      return item ? { ...item, quantity } : null;
    })
    .filter(Boolean);

  const orderTotal = selectedItems.reduce((sum, i) => sum + Number(i.price) * i.quantity, 0);

  const handleCreate = async () => {
    if (!clientName.trim() || !memberName.trim()) {
      return Alert.alert('Required', 'Enter both Client Name and Member Name.');
    }
    if (!orderDate.trim() || !orderTime.trim()) {
      return Alert.alert('Required', 'Enter Order Date (YYYY-MM-DD) and Time (HH:MM).');
    }
    if (selectedItems.length === 0) {
      return Alert.alert('Required', 'Select at least one menu item.');
    }
    setSubmitting(true);
    try {
      const res = await API.post('/orders/admin-orders', {
        client_name: clientName.trim(),
        member_name: memberName.trim(),
        member_phone: memberPhone.trim(),
        order_date: orderDate.trim(),
        order_time: orderTime.trim(),
        notes: notes.trim(),
        items: selectedItems.map((i) => ({ menu_item_id: i.id, quantity: i.quantity })),
      });
      Alert.alert('Order Created', `Bill #${res.data.order.bill_number} created!`);
      setQrOrder({ ...res.data.order, items: res.data.items });
      setClientName('');
      setMemberName('');
      setMemberPhone('');
      setNotes('');
      setCart({});
      setTab('list');
      loadOrders();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not create admin order');
    } finally {
      setSubmitting(false);
    }
  };

  const shareInvoicePdf = async (order) => {
    const rows = (order.items || [])
      .map(
        (it) =>
          `<tr><td>${it.name}</td><td style="text-align:center">${it.quantity}</td><td style="text-align:right">₹${Number(it.price).toFixed(2)}</td><td style="text-align:right">₹${(Number(it.price) * it.quantity).toFixed(2)}</td></tr>`
      )
      .join('');
    const html = `
      <html><head><style>
        body { font-family: Arial; padding: 20px; color: #0b2d33; }
        h1 { text-align: center; color: #0b2d33; margin-bottom: 4px; }
        h3 { text-align: center; color: #21737c; margin-top: 0; }
        hr { border-color: #154d55; }
        table { width: 100%; border-collapse: collapse; margin-top: 16px; }
        th { background: #154d55; color: #fff; padding: 9px; text-align: left; }
        td { padding: 8px 9px; border-bottom: 1px solid #d6e7ea; }
        .total { font-size: 16px; font-weight: bold; text-align: right; margin-top: 12px; }
      </style></head><body>
        <h1>Pavin Cafeteria</h1>
        <h3>Admin Order Invoice — #${order.bill_number}</h3>
        <hr/>
        <p><b>Client:</b> ${order.client_name}</p>
        <p><b>Member:</b> ${order.member_name}${order.member_phone ? ` (${order.member_phone})` : ''}</p>
        <p><b>Order Date & Time:</b> ${fmtDate(order.order_date)} · ${order.order_time}</p>
        <p><b>Status:</b> ${order.status}</p>
        <table>
          <thead><tr><th>Item</th><th style="text-align:center">Qty</th><th style="text-align:right">Rate</th><th style="text-align:right">Amount</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <p class="total">Total: ${money(order.total_amount)}</p>
      </body></html>
    `;
    try {
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `Invoice ${order.bill_number}` });
    } catch {
      Alert.alert('Error', 'Could not generate invoice PDF');
    }
  };

  const shareOrdersExcel = async () => {
    const rows = filteredOrders.map((o) => ({
      'Bill Number': o.bill_number,
      'Client': o.client_name,
      'Member': o.member_name,
      'Phone': o.member_phone || '',
      'Order Date': fmtDate(o.order_date),
      'Order Time': o.order_time,
      'Status': o.status,
      'Total': Number(o.total_amount || 0),
      'Items': (o.items || []).map((i) => `${i.name} x${i.quantity}`).join(', '),
    }));
    await shareExcelSheets([{ name: 'Admin Orders', rows }], 'admin_orders.xlsx');
  };

  const filteredMenu = menuItems.filter((m) =>
    `${m.name} ${m.category || ''}`.toLowerCase().includes(itemSearch.toLowerCase())
  );

  const filteredOrders = orders.filter((o) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(o.bill_number || '').toLowerCase().includes(q) ||
      String(o.client_name || '').toLowerCase().includes(q) ||
      String(o.member_name || '').toLowerCase().includes(q)
    );
  });

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="AdminOrders"
      title="Admin Orders"
      subtitle="Client & Member Orders">

      <View style={styles.tabs}>
        <TouchableOpacity style={tab === 'create' ? styles.activeTab : styles.tab} onPress={() => setTab('create')}>
          <Text style={tab === 'create' ? styles.activeTabText : styles.tabText}>+ Create Order</Text>
        </TouchableOpacity>
        <TouchableOpacity style={tab === 'list' ? styles.activeTab : styles.tab} onPress={() => setTab('list')}>
          <Text style={tab === 'list' ? styles.activeTabText : styles.tabText}>Orders List</Text>
        </TouchableOpacity>
      </View>

      {tab === 'create' ? (
        <ScrollView style={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Client & Member Details</Text>
            <Text style={styles.label}>Client Name *</Text>
            <TextInput style={styles.input} value={clientName} onChangeText={setClientName} placeholder="e.g. Pinnacle Infotech" placeholderTextColor={Colors.light} />
            <Text style={styles.label}>Member Name *</Text>
            <TextInput style={styles.input} value={memberName} onChangeText={setMemberName} placeholder="Person collecting the meal" placeholderTextColor={Colors.light} />
            <Text style={styles.label}>Member Phone (Optional)</Text>
            <TextInput style={styles.input} value={memberPhone} onChangeText={setMemberPhone} placeholder="10-digit phone" placeholderTextColor={Colors.light} keyboardType="phone-pad" />
            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Order Date *</Text>
                <TextInput style={styles.input} value={orderDate} onChangeText={setOrderDate} placeholder="YYYY-MM-DD" placeholderTextColor={Colors.light} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Order Time *</Text>
                <TextInput style={styles.input} value={orderTime} onChangeText={setOrderTime} placeholder="12:30" placeholderTextColor={Colors.light} />
              </View>
            </View>
            <Text style={styles.label}>Notes (Optional)</Text>
            <TextInput style={styles.input} value={notes} onChangeText={setNotes} placeholder="Special instructions..." placeholderTextColor={Colors.light} />
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Select Menu Items</Text>
            <TextInput
              style={[styles.input, { marginBottom: 10 }]}
              value={itemSearch}
              onChangeText={setItemSearch}
              placeholder="Search items..."
              placeholderTextColor={Colors.light}
            />
            {filteredMenu.map((item) => {
              const qty = cart[item.id] || 0;
              return (
                <View key={item.id} style={styles.menuRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.menuName}>{item.name}</Text>
                    <Text style={styles.menuPrice}>₹{item.price}</Text>
                  </View>
                  <View style={styles.qtyBox}>
                    <TouchableOpacity style={styles.qtyBtn} onPress={() => setQty(item.id, -1)}>
                      <Text style={styles.qtyBtnText}>−</Text>
                    </TouchableOpacity>
                    <Text style={styles.qtyVal}>{qty}</Text>
                    <TouchableOpacity style={styles.qtyBtn} onPress={() => setQty(item.id, 1)}>
                      <Text style={styles.qtyBtnText}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>

          <View style={styles.summaryBar}>
            <Text style={styles.summaryText}>
              {selectedItems.length} items · Total {money(orderTotal)}
            </Text>
            <TouchableOpacity
              style={[styles.createBtn, submitting && { opacity: 0.6 }]}
              onPress={handleCreate}
              disabled={submitting}>
              <Text style={styles.createBtnText}>
                {submitting ? 'Creating...' : 'Create Order & Generate QR'}
              </Text>
            </TouchableOpacity>
          </View>
          <View style={{ height: insets.bottom + 24 }} />
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>
          <View style={styles.filterBar}>
            <TextInput
              style={[styles.input, { marginBottom: 8 }]}
              value={search}
              onChangeText={setSearch}
              placeholder="Search Bill #, Client, Member..."
              placeholderTextColor={Colors.light}
            />
            <View style={[styles.row2, { marginBottom: 8 }]}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={fromDate}
                onChangeText={setFromDate}
                placeholder="From YYYY-MM-DD"
                placeholderTextColor={Colors.light}
              />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={toDate}
                onChangeText={setToDate}
                placeholder="To YYYY-MM-DD"
                placeholderTextColor={Colors.light}
              />
            </View>
            <View style={styles.filterRow}>
              {['all', 'pending', 'collected'].map((st) => (
                <TouchableOpacity
                  key={st}
                  style={[styles.filterChip, statusFilter === st && styles.filterChipActive]}
                  onPress={() => setStatusFilter(st)}>
                  <Text style={[styles.filterChipText, statusFilter === st && styles.filterChipTextActive]}>
                    {st.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={[styles.excelMiniBtn, { flexDirection: 'row', alignItems: 'center', gap: 4 }]} onPress={shareOrdersExcel}>
                <AppIcon name="bar-chart" size={13} color={Colors.white} />
                <Text style={styles.filterChipTextActive}>Excel</Text>
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {loading ? (
              <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 32 }} />
            ) : filteredOrders.length === 0 ? (
              <Text style={styles.emptyText}>No admin orders found.</Text>
            ) : (
              filteredOrders.map((o) => (
                <View key={o.id} style={styles.card}>
                  <View style={styles.orderTop}>
                    <Text style={styles.billNo}>#{o.bill_number}</Text>
                    <View
                      style={[
                        styles.statusBadge,
                        { backgroundColor: o.status === 'collected' ? Colors.success : Colors.warning },
                      ]}>
                      <Text style={styles.statusText}>{o.status}</Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                    <AppIcon name="user" size={13} color={Colors.primary} />
                    <Text style={[styles.clientText, { marginBottom: 0 }]}>{o.client_name} · {o.member_name}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                    <AppIcon name="calendar" size={13} color={Colors.subtext} />
                    <Text style={[styles.dateText, { marginBottom: 0 }]}>{fmtDate(o.order_date)} · {o.order_time}</Text>
                  </View>
                  <Text style={styles.totalText}>{money(o.total_amount)}</Text>
                  <View style={styles.orderActions}>
                    <TouchableOpacity style={[styles.qrBtn, styles.inlineBtn]} onPress={() => setQrOrder(o)}>
                      <Ionicons name="qr-code-outline" size={15} color={Colors.white} />
                      <Text style={styles.actionBtnText}>Show QR</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.pdfBtn, styles.inlineBtn]} onPress={() => shareInvoicePdf(o)}>
                      <Ionicons name="document-text-outline" size={15} color={Colors.white} />
                      <Text style={styles.actionBtnText}>Invoice PDF</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
            <View style={{ height: insets.bottom + 24 }} />
          </ScrollView>
        </View>
      )}

      {/* QR Modal */}
      <Modal visible={!!qrOrder} animationType="slide" transparent onRequestClose={() => setQrOrder(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Ionicons name="qr-code-outline" size={20} color={Colors.primary} />
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>Admin Order QR</Text>
            </View>
            {!!qrOrder && (
              <>
                <Text style={styles.modalSub}>Bill #{qrOrder.bill_number}</Text>
                <Text style={styles.modalSub}>
                  {qrOrder.client_name} — {qrOrder.member_name}
                </Text>
                <View style={styles.qrWrap}>
                  <QRCode
                    value={JSON.stringify({ type: 'admin_order', token: qrOrder.qr_token })}
                    size={210}
                    color={Colors.dark}
                    backgroundColor="#ffffff"
                  />
                </View>
                <Text style={styles.modalHint}>
                  Show this QR at the Kitchen counter on {fmtDate(qrOrder.order_date)} ({qrOrder.order_time})
                </Text>
                <View style={styles.orderActions}>
                  <TouchableOpacity style={[styles.pdfBtn, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]} onPress={() => shareInvoicePdf(qrOrder)}>
                    <AppIcon name="file-text" size={15} color={Colors.white} />
                    <Text style={styles.actionBtnText}>Invoice PDF</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.closeBtn} onPress={() => setQrOrder(null)}>
                    <Text style={styles.actionBtnText}>Close</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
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
  tabs: { flexDirection: 'row', backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  tab: { flex: 1, paddingVertical: 13, alignItems: 'center' },
  activeTab: { flex: 1, paddingVertical: 13, alignItems: 'center', borderBottomWidth: 3, borderBottomColor: Colors.primary, backgroundColor: Colors.surface },
  tabText: { color: Colors.subtext, fontSize: 14, fontWeight: '600' },
  activeTabText: { color: Colors.primary, fontSize: 14, fontWeight: '700' },
  body: { flex: 1, padding: 14 },
  card: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: Colors.dark, marginBottom: 10 },
  label: { fontSize: 12.5, fontWeight: '700', color: Colors.primary, marginBottom: 5, marginTop: 10 },
  input: {
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
    color: Colors.dark,
    backgroundColor: Colors.surface,
  },
  row2: { flexDirection: 'row', gap: 10 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  menuName: { fontSize: 14.5, fontWeight: '600', color: Colors.dark },
  menuPrice: { fontSize: 12.5, color: Colors.subtext, marginTop: 2 },
  qtyBox: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: Colors.pale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnText: { fontSize: 17, fontWeight: 'bold', color: Colors.dark },
  qtyVal: { fontSize: 15, fontWeight: '700', color: Colors.dark, minWidth: 20, textAlign: 'center' },
  summaryBar: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  summaryText: { fontSize: 15, fontWeight: '700', color: Colors.dark, marginBottom: 10, textAlign: 'center' },
  createBtn: { backgroundColor: Colors.primary, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  createBtnText: { color: Colors.white, fontSize: 15, fontWeight: '700' },
  filterBar: { backgroundColor: Colors.white, padding: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  filterRow: { flexDirection: 'row', gap: 8 },
  filterChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterChipText: { fontSize: 11.5, fontWeight: '700', color: Colors.subtext },
  filterChipTextActive: { color: Colors.white },
  excelMiniBtn: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1e7e34',
  },
  emptyText: { textAlign: 'center', color: Colors.subtext, marginTop: 32, fontSize: 14 },
  orderTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  billNo: { fontSize: 16, fontWeight: '800', color: Colors.dark },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  statusText: { color: Colors.white, fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  clientText: { fontSize: 14, fontWeight: '600', color: Colors.dark, marginBottom: 3 },
  dateText: { fontSize: 12.5, color: Colors.subtext, marginBottom: 6 },
  totalText: { fontSize: 16, fontWeight: '800', color: Colors.primary, marginBottom: 10 },
  orderActions: { flexDirection: 'row', gap: 8 },
  qrBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  pdfBtn: { flex: 1, backgroundColor: Colors.medium, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  closeBtn: { flex: 1, backgroundColor: Colors.dark, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  inlineBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  actionBtnText: { color: Colors.white, fontSize: 13, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11, 45, 51, 0.65)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { backgroundColor: Colors.white, borderRadius: 22, padding: 22, width: '100%', alignItems: 'center' },
  modalTitle: { fontSize: 19, fontWeight: '800', color: Colors.dark, marginBottom: 6 },
  modalSub: { fontSize: 13.5, color: Colors.subtext, marginBottom: 2, textAlign: 'center' },
  qrWrap: { marginVertical: 16, padding: 14, backgroundColor: Colors.surface, borderRadius: 14, borderWidth: 1, borderColor: Colors.border },
  modalHint: { fontSize: 12.5, color: Colors.subtext, textAlign: 'center', marginBottom: 16 },
});
