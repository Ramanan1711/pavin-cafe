import React, { useState, useEffect } from 'react';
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
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import AppIcon from '../components/AppIcon';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import AdminShell from '../components/AdminShell';

const PAYMENT_MODES = ['cash', 'upi', 'card'];

export default function BillingScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [menuItems, setMenuItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [cart, setCart] = useState({});
  const [paymentMode, setPaymentMode] = useState('cash');
  const [submitting, setSubmitting] = useState(false);
  const [lastBill, setLastBill] = useState(null);

  useEffect(() => {
    API.get('/menu')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        setMenuItems(list.filter((i) => i.is_available !== false));
      })
      .catch(() => Alert.alert('Error', 'Could not load menu'))
      .finally(() => setLoading(false));
  }, []);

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

  const total = selectedItems.reduce((sum, i) => sum + Number(i.price) * i.quantity, 0);

  const placeBill = async () => {
    if (selectedItems.length === 0) return Alert.alert('Empty', 'Add items to the bill first.');
    setSubmitting(true);
    try {
      const res = await API.post('/orders', {
        items: selectedItems.map((i) => ({ menu_item_id: i.id, quantity: i.quantity })),
        payment_mode: paymentMode,
      });
      const order = res.data?.order || res.data;
      setLastBill({
        ...order,
        items: selectedItems,
        payment_mode: paymentMode,
      });
      setCart({});
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to generate bill');
    } finally {
      setSubmitting(false);
    }
  };

  const printReceipt = async (bill) => {
    const rows = (bill.items || [])
      .map(
        (i) =>
          `<tr><td>${i.name}</td><td style="text-align:center">${i.quantity}</td><td style="text-align:right">₹${(Number(i.price) * i.quantity).toFixed(2)}</td></tr>`
      )
      .join('');
    const html = `
      <html><head><style>
        body { font-family: Arial; padding: 20px; color: #0b2d33; }
        h1 { text-align: center; color: #0b2d33; margin-bottom: 4px; }
        h3 { text-align: center; color: #21737c; margin-top: 0; }
        hr { border-color: #154d55; }
        table { width: 100%; border-collapse: collapse; margin-top: 14px; }
        th { background: #154d55; color: #fff; padding: 8px; text-align: left; }
        td { padding: 7px 8px; border-bottom: 1px solid #d6e7ea; }
        .total { font-size: 16px; font-weight: bold; text-align: right; margin-top: 12px; }
      </style></head><body>
        <h1>Pavin Cafeteria</h1>
        <h3>Counter Bill #${bill.bill_number || bill.id}</h3>
        <hr/>
        <p><b>Payment Mode:</b> ${String(bill.payment_mode || paymentMode).toUpperCase()}</p>
        <table>
          <thead><tr><th>Item</th><th style="text-align:center">Qty</th><th style="text-align:right">Amount</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <p class="total">Total: ₹${Number(bill.total_amount || total).toFixed(2)}</p>
      </body></html>
    `;
    try {
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `Bill #${bill.bill_number || bill.id}` });
    } catch {
      Alert.alert('Error', 'Could not generate PDF receipt');
    }
  };

  const categories = ['All', ...new Set(menuItems.map((i) => i.category).filter(Boolean))];

  const filtered = menuItems.filter((m) => {
    const matchesCat = activeCategory === 'All' || m.category === activeCategory;
    const matchesQ = `${m.name} ${m.category || ''}`.toLowerCase().includes(search.toLowerCase());
    return matchesCat && matchesQ;
  });

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="Billing"
      title="Counter Billing"
      subtitle="Walk-in POS & Receipts">

      <View style={styles.searchWrap}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search menu items..."
          placeholderTextColor={Colors.light}
          value={search}
          onChangeText={setSearch}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
          {categories.map((cat) => (
            <TouchableOpacity
              key={cat}
              style={[styles.catChip, activeCategory === cat && styles.catChipActive]}
              onPress={() => setActiveCategory(cat)}>
              <Text style={[styles.catChipText, activeCategory === cat && styles.catChipTextActive]}>
                {cat}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
        {loading ? (
          <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 32 }} />
        ) : (
          filtered.map((item) => {
            const qty = cart[item.id] || 0;
            return (
              <View key={item.id} style={styles.itemCard}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  <Text style={styles.itemMeta}>{item.category} · ₹{item.price}</Text>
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
          })
        )}
        <View style={{ height: 140 }} />
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View style={styles.modeRow}>
          {PAYMENT_MODES.map((m) => (
            <TouchableOpacity
              key={m}
              style={[styles.modeChip, paymentMode === m && styles.modeChipActive]}
              onPress={() => setPaymentMode(m)}>
              <Text style={[styles.modeText, paymentMode === m && styles.modeTextActive]}>
                {m.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          style={[styles.billBtn, (submitting || selectedItems.length === 0) && { opacity: 0.6 }]}
          onPress={placeBill}
          disabled={submitting || selectedItems.length === 0}>
          <Text style={styles.billBtnText}>
            {submitting ? 'Generating...' : `Generate Bill · ₹${total.toFixed(0)} (${selectedItems.length})`}
          </Text>
        </TouchableOpacity>
      </View>

      <Modal visible={!!lastBill} animationType="slide" transparent onRequestClose={() => setLastBill(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 6 }}>
              <AppIcon name="check-circle" size={22} color="#16a34a" />
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>Bill Generated</Text>
            </View>
            {!!lastBill && (
              <>
                <Text style={styles.modalSub}>Bill #{lastBill.bill_number || lastBill.id}</Text>
                <Text style={styles.modalTotal}>₹{Number(lastBill.total_amount || 0).toFixed(2)}</Text>
                <View style={styles.modalActions}>
                  <TouchableOpacity style={[styles.pdfBtn, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]} onPress={() => printReceipt(lastBill)}>
                    <AppIcon name="file-text" size={15} color={Colors.white} />
                    <Text style={styles.actionText}>Receipt PDF</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.closeBtn} onPress={() => setLastBill(null)}>
                    <Text style={styles.actionText}>Done</Text>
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
  searchWrap: { backgroundColor: Colors.white, padding: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  catRow: { gap: 8, marginTop: 10 },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  catChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  catChipText: { fontSize: 12, fontWeight: '600', color: Colors.subtext },
  catChipTextActive: { color: Colors.white },
  searchInput: {
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
    color: Colors.dark,
  },
  body: { flex: 1, padding: 14 },
  itemCard: {
    backgroundColor: Colors.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  itemName: { fontSize: 15, fontWeight: '700', color: Colors.dark },
  itemMeta: { fontSize: 12.5, color: Colors.subtext, marginTop: 2 },
  qtyBox: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyBtn: { width: 32, height: 32, borderRadius: 9, backgroundColor: Colors.pale, alignItems: 'center', justifyContent: 'center' },
  qtyBtnText: { fontSize: 18, fontWeight: 'bold', color: Colors.dark },
  qtyVal: { fontSize: 15, fontWeight: '700', color: Colors.dark, minWidth: 20, textAlign: 'center' },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  modeChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  modeChipActive: { backgroundColor: Colors.pale, borderColor: Colors.primary },
  modeText: { fontSize: 12, fontWeight: '700', color: Colors.subtext },
  modeTextActive: { color: Colors.dark },
  billBtn: { backgroundColor: Colors.primary, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  billBtnText: { color: Colors.white, fontSize: 15, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11,45,51,0.6)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { backgroundColor: Colors.white, borderRadius: 20, padding: 24, width: '100%', alignItems: 'center' },
  modalTitle: { fontSize: 20, fontWeight: '800', color: Colors.dark, marginBottom: 6 },
  modalSub: { fontSize: 14, color: Colors.subtext, marginBottom: 6 },
  modalTotal: { fontSize: 26, fontWeight: '800', color: Colors.primary, marginBottom: 18 },
  modalActions: { flexDirection: 'row', gap: 10, width: '100%' },
  pdfBtn: { flex: 1, backgroundColor: Colors.medium, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  closeBtn: { flex: 1, backgroundColor: Colors.dark, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  actionText: { color: Colors.white, fontWeight: '700', fontSize: 14 },
});
