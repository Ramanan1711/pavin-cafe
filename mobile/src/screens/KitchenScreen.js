import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, StatusBar, Modal, Alert, TextInput
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import * as XLSX from 'xlsx';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import { clearSession } from '../session';
import AppIcon from '../components/AppIcon';

const fmtIST = (date, opts) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', ...opts }).format(date);
const formatPickupDate = (value) =>
  value ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value)) : '';
// Assembled field-by-field so the order ("DD Mon YYYY") and 3-letter month
// stay fixed regardless of locale conventions.
const formatGeneratedAt = () => {
  const now = new Date();
  const day = fmtIST(now, { day: '2-digit' });
  const month = fmtIST(now, { month: 'short' });
  const year = fmtIST(now, { year: 'numeric' });
  const time = fmtIST(now, { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${day} ${month} ${year}, ${time}`;
};
const inr = (n) => `Rs ${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const safeName = (s) => String(s).replace(/[^a-zA-Z0-9]+/g, '_');

export default function KitchenScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState('live');

  // --- Live Orders (KOT) ---
  const [orders, setOrders] = useState([]);
  const [showScanner, setShowScanner] = useState(false);
  const [scannedOrder, setScannedOrder] = useState(null);
  const [scannedAdminOrder, setScannedAdminOrder] = useState(null);
  const [scanLoading, setScanLoading] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const scannedRef = useRef(false);
  const hidInputRef = useRef(null);
  const [hidValue, setHidValue] = useState('');
  const [hidFocused, setHidFocused] = useState(false);

  // --- Pre-orders & Filter ---
  const [mealFilter, setMealFilter] = useState('all');
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    fetchOrders();
    const interval = setInterval(fetchOrders, 10000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mealFilter]);

  const fetchOrders = async () => {
    try {
      const params = mealFilter !== 'all' ? { meal_type: mealFilter } : {};
      const res = await API.get('/orders/kot', { params });
      setOrders(res.data);
    } catch {}
  };

  useEffect(() => {
    if (tab === 'preorders') fetchTomorrowGroups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, mealFilter]);

  const fetchTomorrowGroups = async () => {
    try {
      const params = mealFilter !== 'all' ? { meal_type: mealFilter } : {};
      const res = await API.get('/kitchen/preorder-groups-today', { params });
      setGroups(res.data);
      if (res.data.length && !res.data.some((g) => g.id === selectedGroupId)) {
        setSelectedGroupId(res.data[0].id);
      } else if (res.data.length === 0) {
        setSelectedGroupId(null);
      }
    } catch {
      Alert.alert('Error', "Could not load tomorrow's pre-order groups");
    }
  };

  const clearKOTs = () => {
    Alert.alert('Clear KOTs', 'Clear all pending KOTs? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear KOTs',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.post('/orders/clear-kot');
            fetchOrders();
            Alert.alert('Done', 'KOTs cleared');
          } catch {
            Alert.alert('Error', 'Could not clear KOTs');
          }
        },
      },
    ]);
  };

  const fetchSummary = async (groupId) => {
    if (!groupId) { setSummary(null); return; }
    setSummaryLoading(true);
    try {
      const res = await API.get(`/kitchen/preorder-summary?group_id=${groupId}`);
      setSummary(res.data);
    } catch {
      Alert.alert('Error', 'Could not load preorder summary');
      setSummary(null);
    }
    setSummaryLoading(false);
  };

  useEffect(() => {
    fetchSummary(selectedGroupId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroupId]);

  const openScanner = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert('Permission needed', 'Camera permission is required to scan QR codes');
        return;
      }
    }
    scannedRef.current = false;
    setShowScanner(true);
  };

  const processScannedToken = async (raw) => {
    const str = String(raw || '').trim();
    if (!str) return;

    let parsed = null;
    try { parsed = JSON.parse(str); } catch {}

    setScanLoading(true);
    try {
      if (parsed && parsed.type === 'admin_order' && parsed.token) {
        const res = await API.get(`/orders/admin-orders/scan/${encodeURIComponent(parsed.token)}`);
        setScannedAdminOrder(res.data);
      } else {
        const res = await API.get(`/orders/scan/${encodeURIComponent(str)}`);
        setScannedOrder(res.data);
      }
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Invalid QR code or order not found');
    }
    setScanLoading(false);
  };

  const handleScan = async ({ data }) => {
    if (scannedRef.current) return;
    scannedRef.current = true;
    setShowScanner(false);
    await processScannedToken(data);
  };

  const handleHidSubmit = () => {
    const val = hidValue;
    setHidValue('');
    if (!scanLoading && !scannedOrder && !scannedAdminOrder && !showScanner) {
      processScannedToken(val);
    }
  };

  const collectAdminOrder = async (order) => {
    try {
      await API.post(`/orders/admin-orders/${order.id}/collect`);
      Alert.alert('Collected', `${order.client_name} (${order.member_name}) — #${order.bill_number}`);
      setScannedAdminOrder(null);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to collect admin order');
    }
  };

  const markDelivered = async (order) => {
    try {
      await API.patch(`/orders/${order.id}/deliver`);
      Alert.alert('Delivered', `${order.customer_name} — #${order.bill_number}`);
      setScannedOrder(null);
      fetchOrders();
      if (tab === 'preorders') fetchSummary(selectedGroupId);
    } catch {
      Alert.alert('Error', 'Failed to update order');
    }
  };

  const logout = async () => {
    await clearSession();
    navigation.replace('Login');
  };

  const updateStatus = async (orderId, status) => {
    try {
      await API.patch(`/orders/${orderId}/status`, { status });
      fetchOrders();
    } catch {}
  };

  const statusColor = (s) => {
    if (s === 'pending') return '#ff9800';
    if (s === 'preparing') return Colors.medium;
    if (s === 'ready') return '#4caf50';
    return '#9e9e9e';
  };

  // ---- PDF (expo-print) / Excel (expo-file-system + xlsx) exports ----

  const buildPdfHtml = (includeOrders) => {
    const { group, items, orders: preorders, totals } = summary;
    const itemRows = items.map((i) => `
      <tr>
        <td>${i.item_name}</td>
        <td style="text-align:center">${i.total_quantity} pcs</td>
      </tr>`).join('');

    const orderBlocks = includeOrders ? `
      <h3>INDIVIDUAL ORDERS</h3>
      <hr/>
      ${preorders.map((o) => `
        <p class="orderLine"><b>#${o.bill_number}</b> | ${o.customer_name} | ${o.slot_name || '-'} | ${o.status}</p>
        <p class="itemsLine">${o.items.map((it) => `${it.name} x${it.quantity}`).join('<br/>')}</p>
      `).join('')}
    ` : '';

    return `
      <html><head><style>
        body { font-family: Arial; padding: 20px; color: #0b2d33; }
        h1 { text-align: center; color: #0b2d33; margin-bottom: 4px; }
        h2 { text-align: center; color: #21737c; font-size: 16px; margin: 4px 0; }
        h3 { color: #0b2d33; margin-top: 20px; }
        .meta { text-align: center; color: #154d55; font-size: 13px; margin: 2px 0; }
        .gen { text-align: center; color: #999; font-size: 12px; margin-bottom: 10px; }
        hr { border-color: #154d55; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th { background: #154d55; color: white; padding: 8px; text-align: left; }
        td { padding: 6px 8px; border-bottom: 1px solid #d6e7ea; }
        .totals { font-weight: bold; font-size: 15px; text-align: center; margin-top: 14px; }
        .orderLine { margin-bottom: 2px; font-size: 13px; }
        .itemsLine { margin: 0 0 10px 12px; font-size: 12px; color: #333; }
      </style></head><body>
        <h1>PAVIN CAFETERIA</h1>
        <h2>Pre-order ${includeOrders ? 'Full List' : 'Summary'} — ${group.name}</h2>
        <p class="meta">Pickup Date: ${formatPickupDate(group.pickup_date)} | Slot: ${group.pickup_slot || group.meal_slot}</p>
        <p class="gen">Generated: ${formatGeneratedAt()}</p>
        <hr/>
        <h3>ITEM SUMMARY</h3>
        <table>
          <thead><tr><th>Item</th><th style="text-align:center">Qty</th></tr></thead>
          <tbody>${itemRows}</tbody>
        </table>
        <hr/>
        <p class="totals">TOTAL ORDERS: ${totals.total_orders} | TOTAL ITEMS: ${totals.total_items}</p>
        ${orderBlocks}
      </body></html>
    `;
  };

  const sharePdf = async (includeOrders) => {
    if (!summary) return;
    setExporting(true);
    try {
      const html = buildPdfHtml(includeOrders);
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: includeOrders ? 'Preorder Full List' : 'Preorder Summary',
      });
    } catch {
      Alert.alert('Error', 'Could not generate PDF');
    }
    setExporting(false);
  };

  const shareExcel = async () => {
    if (!summary) return;
    setExporting(true);
    try {
      const summarySheet = XLSX.utils.json_to_sheet(
        summary.items.map((i) => ({
          'Item Name': i.item_name,
          'Total Quantity': i.total_quantity,
        }))
      );
      const orderRows = [];
      summary.orders.forEach((o) => {
        o.items.forEach((it, idx) => {
          orderRows.push({
            'Bill Number': idx === 0 ? o.bill_number : '',
            'Customer': idx === 0 ? o.customer_name : '',
            'Slot': idx === 0 ? (o.slot_name || '') : '',
            'Status': idx === 0 ? o.status : '',
            'Item': it.name,
            'Quantity': it.quantity,
          });
        });
      });
      const ordersSheet = XLSX.utils.json_to_sheet(orderRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');
      XLSX.utils.book_append_sheet(wb, ordersSheet, 'Orders');
      const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));

      const fileName = `Preorder_${safeName(summary.group.name)}_${formatPickupDate(summary.group.pickup_date)}.xlsx`;
      const file = new File(Paths.cache, fileName);
      file.create({ overwrite: true });
      file.write(bytes);

      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        dialogTitle: 'Preorder Excel',
      });
    } catch {
      Alert.alert('Error', 'Could not generate Excel file');
    }
    setExporting(false);
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.dark} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerLeft}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Ionicons name="flame-outline" size={20} color={Colors.white} />
            <Text style={styles.headerTitle}>Kitchen</Text>
          </View>
          {tab === 'live' && (
            <View style={styles.countBadge}>
              <Text style={styles.countText}>{orders.length} orders</Text>
            </View>
          )}
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity style={[styles.mealPlanBtn, styles.headerIconBtn]} onPress={() => navigation.navigate('MealPlanKitchen')}>
            <Ionicons name="restaurant-outline" size={15} color={Colors.white} />
            <Text style={styles.scanBtnText}>Meals</Text>
          </TouchableOpacity>
          {tab === 'live' && (
            <TouchableOpacity style={[styles.scanBtn, styles.headerIconBtn]} onPress={openScanner}>
              <Ionicons name="qr-code-outline" size={15} color={Colors.white} />
              <Text style={styles.scanBtnText}>Scan</Text>
            </TouchableOpacity>
          )}
          {navigation.canGoBack() ? (
            <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
              <Text style={styles.backText}>Admin</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.backBtn} onPress={logout}>
              <Ionicons name="log-out-outline" size={17} color={Colors.white} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.tabs}>
        <TouchableOpacity style={tab === 'live' ? styles.activeTab : styles.tab} onPress={() => setTab('live')}>
          <Text style={tab === 'live' ? styles.activeTabText : styles.tabText}>Live Orders</Text>
        </TouchableOpacity>
        <TouchableOpacity style={tab === 'preorders' ? styles.activeTab : styles.tab} onPress={() => setTab('preorders')}>
          <Text style={tab === 'preorders' ? styles.activeTabText : styles.tabText}>Pre-orders</Text>
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.mealFilterBar} contentContainerStyle={styles.mealFilterRow}>
        {[
          { key: 'all', label: 'All' },
          { key: 'Breakfast', label: 'Breakfast' },
          { key: 'Lunch', label: 'Lunch' },
          { key: 'Snacks', label: 'Snacks' },
          { key: 'Dinner', label: 'Dinner' },
        ].map((m) => (
          <TouchableOpacity
            key={m.key}
            style={[styles.mealFilterChip, mealFilter === m.key && styles.mealFilterChipActive]}
            onPress={() => setMealFilter(m.key)}>
            <Text style={[styles.mealFilterText, mealFilter === m.key && styles.mealFilterTextActive]}>
              {m.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {tab === 'live' && (
        <ScrollView
          style={styles.body}
          contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
          showsVerticalScrollIndicator={false}>
          <View style={styles.liveToolsRow}>
            <TouchableOpacity
              style={[styles.hidPill, hidFocused ? styles.hidPillReady : styles.hidPillIdle]}
              onPress={() => hidInputRef.current?.focus()}>
              <Text style={[styles.hidPillText, { color: hidFocused ? '#4caf50' : '#ff9800' }]}>
                {hidFocused ? 'USB / BT Ready' : 'Arm Scanner'}
              </Text>
              <TextInput
                ref={hidInputRef}
                value={hidValue}
                onChangeText={setHidValue}
                onSubmitEditing={handleHidSubmit}
                onFocus={() => setHidFocused(true)}
                onBlur={() => setHidFocused(false)}
                showSoftInputOnFocus={false}
                blurOnSubmit={false}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.hidHiddenInput}
              />
            </TouchableOpacity>
            <TouchableOpacity style={[styles.clearKotBtn, { flexDirection: 'row', alignItems: 'center', gap: 5 }]} onPress={clearKOTs}>
              <AppIcon name="trash" size={14} color={Colors.white} />
              <Text style={styles.clearKotText}>Clear KOTs</Text>
            </TouchableOpacity>
          </View>
          {orders.length === 0 ? (
            <View style={styles.empty}>
              <View style={{ marginBottom: 10 }}>
                <AppIcon name="check-circle" size={44} color={Colors.success} />
              </View>
              <Text style={styles.emptyText}>No active orders</Text>
            </View>
          ) : (
            orders.map(order => (
              <View key={order.id} style={styles.kot}>
                <View style={styles.kotHeader}>
                  <View>
                    <Text style={styles.kotBill}>#{order.bill_number}</Text>
                    <Text style={styles.kotCustomer}>{order.customer_name}</Text>
                    <Text style={styles.kotTime}>{new Date(order.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}</Text>
                  </View>
                  <View style={styles.kotBadges}>
                    <View style={[styles.statusBadge, { backgroundColor: statusColor(order.status) }]}>
                      <Text style={styles.statusText}>{order.status}</Text>
                    </View>
                    {order.order_type === 'preorder' && (
                      <View style={styles.preorderBadge}>
                        <Text style={styles.preorderText}>PRE-ORDER</Text>
                      </View>
                    )}
                    {!!order.slot_name && (
                      <View style={[styles.slotBadge, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                        <AppIcon name="clock" size={11} color={Colors.primary} />
                        <Text style={styles.slotText}>{order.slot_name}</Text>
                      </View>
                    )}
                  </View>
                </View>
                <View style={styles.kotItems}>
                  {Array.isArray(order.items) && order.items.map((item, i) => (
                    <View key={i} style={styles.kotItem}>
                      <Text style={styles.kotItemName}>{item.name}</Text>
                      <Text style={styles.kotItemQty}>×{item.quantity}</Text>
                    </View>
                  ))}
                </View>
                <View style={styles.kotActions}>
                  {order.status === 'pending' && (
                    <TouchableOpacity style={styles.preparingBtn} onPress={() => updateStatus(order.id, 'preparing')}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <Ionicons name="restaurant-outline" size={14} color={Colors.white} />
                        <Text style={styles.actionBtnText}>Preparing</Text>
                      </View>
                    </TouchableOpacity>
                  )}
                  {order.status === 'preparing' && (
                    <TouchableOpacity style={[styles.readyBtn, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]} onPress={() => updateStatus(order.id, 'ready')}>
                      <AppIcon name="check-circle" size={15} color={Colors.white} />
                      <Text style={styles.actionBtnText}>Ready</Text>
                    </TouchableOpacity>
                  )}
                  {order.status === 'ready' && (
                    <TouchableOpacity style={styles.deliverBtn} onPress={() => markDelivered(order)}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <Ionicons name="checkmark-done-outline" size={14} color={Colors.white} />
                        <Text style={styles.actionBtnText}>Delivered</Text>
                      </View>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))
          )}
        </ScrollView>
      )}

      {tab === 'preorders' && (
        <ScrollView
          style={styles.body}
          contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
          showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionLabel}>Tomorrow's pre-order groups</Text>
          {groups.length === 0 ? (
            <View style={styles.empty}>
              <View style={{ marginBottom: 10 }}>
                <AppIcon name="box" size={44} color={Colors.light} />
              </View>
              <Text style={styles.emptyText}>No pre-order groups scheduled for tomorrow</Text>
            </View>
          ) : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.groupScroller}>
                {groups.map((g) => (
                  <TouchableOpacity
                    key={g.id}
                    style={[styles.groupChip, selectedGroupId === g.id && styles.groupChipActive]}
                    onPress={() => setSelectedGroupId(g.id)}>
                    <Text style={[styles.groupChipText, selectedGroupId === g.id && styles.groupChipTextActive]}>
                      {g.name}
                    </Text>
                    <Text style={[styles.groupChipSub, selectedGroupId === g.id && styles.groupChipSubActive]}>
                      {formatPickupDate(g.pickup_date)} · {g.pickup_slot || g.meal_slot}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {!!summaryLoading && <Text style={styles.emptyText}>Loading summary...</Text>}

              {!summaryLoading && !!summary && (
                <>
                  <View style={styles.downloadBar}>
                    <TouchableOpacity style={[styles.pdfBtn, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }]} disabled={exporting} onPress={() => sharePdf(false)}>
                      <AppIcon name="file-text" size={14} color={Colors.white} />
                      <Text style={styles.pdfBtnText}>Summary PDF</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.pdfBtn, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }]} disabled={exporting} onPress={() => sharePdf(true)}>
                      <AppIcon name="file-text" size={14} color={Colors.white} />
                      <Text style={styles.pdfBtnText}>Full List PDF</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.excelBtn, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }]} disabled={exporting} onPress={shareExcel}>
                      <AppIcon name="bar-chart" size={14} color={Colors.white} />
                      <Text style={styles.pdfBtnText}>Excel</Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.sectionTitle}>Item Summary</Text>
                  <View style={styles.summaryTable}>
                    {summary.items.map((i) => (
                      <View key={i.id} style={styles.summaryRow}>
                        <Text style={styles.summaryItemName}>{i.item_name}</Text>
                        <Text style={styles.summaryQty}>{i.total_quantity} pcs</Text>
                      </View>
                    ))}
                    {summary.items.length === 0 && <Text style={styles.emptyText}>No items ordered yet.</Text>}
                  </View>

                  <View style={styles.totalsBar}>
                    <Text style={styles.totalsText}>Orders: {summary.totals.total_orders}</Text>
                    <Text style={styles.totalsText}>Items: {summary.totals.total_items}</Text>
                  </View>

                  <Text style={styles.sectionTitle}>Individual Orders</Text>
                  {summary.orders.map((o) => (
                    <View key={o.bill_number} style={styles.orderCard}>
                      <View style={styles.orderCardTop}>
                        <Text style={styles.orderBill}>#{o.bill_number}</Text>
                        <View style={[styles.statusBadge, { backgroundColor: statusColor(o.status) }]}>
                          <Text style={styles.statusText}>{o.status}</Text>
                        </View>
                      </View>
                      <Text style={styles.orderCustomer}>{o.customer_name}{o.slot_name ? ` · ${o.slot_name}` : ''}</Text>
                      <View style={styles.orderItemsRow}>
                        {o.items.map((it, idx) => (
                          <View key={idx} style={styles.orderItemChip}>
                            <Text style={styles.orderItemChipText}>{it.name} ×{it.quantity}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  ))}
                  {summary.orders.length === 0 && <Text style={styles.emptyText}>No orders yet for this group.</Text>}
                </>
              )}
            </>
          )}
        </ScrollView>
      )}

      {/* QR Scanner */}
      <Modal visible={showScanner} animationType="slide">
        <View style={[styles.scannerContainer, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.scannerHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Ionicons name="camera-outline" size={20} color={Colors.white} />
              <Text style={styles.scannerTitle}>Scan Customer QR</Text>
            </View>
            <TouchableOpacity style={styles.closeScanBtn} onPress={() => setShowScanner(false)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="close" size={16} color={Colors.white} />
                <Text style={styles.closeScanText}>Close</Text>
              </View>
            </TouchableOpacity>
          </View>
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleScan}
          />
          <Text style={styles.scanHint}>Point camera at customer's QR code (regular, pre-order, or admin order)</Text>
        </View>
      </Modal>

      {/* Loading */}
      {!!scanLoading && (
        <Modal visible={true} transparent animationType="fade">
          <View style={styles.loadingModal}>
            <View style={styles.loadingBox}>
              <Text style={styles.loadingText}>Loading order...</Text>
            </View>
          </View>
        </Modal>
      )}

      {/* Scanned Order */}
      {!!scannedOrder && (
        <Modal visible={true} animationType="slide" transparent>
          <View style={styles.scannedModal}>
            <View style={[styles.scannedContent, { marginBottom: Math.max(insets.bottom, 16) }]}>
              <View style={styles.scannedHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="clipboard-outline" size={18} color={Colors.primary} />
                  <Text style={styles.scannedTitle}>Order Details</Text>
                </View>
                <TouchableOpacity onPress={() => setScannedOrder(null)}>
                  <Ionicons name="close" size={20} color={Colors.subtext} />
                </TouchableOpacity>
              </View>
              <View style={styles.scannedInfo}>
                <Text style={styles.scannedBill}>Bill #{scannedOrder.order.bill_number}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="person-outline" size={15} color={Colors.dark} />
                  <Text style={styles.scannedCustomer}>{scannedOrder.order.customer_name}</Text>
                </View>
                {!!scannedOrder.order.slot_name && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Ionicons name="time-outline" size={14} color={Colors.subtext} />
                    <Text style={styles.scannedSlot}>{scannedOrder.order.slot_name}</Text>
                  </View>
                )}
                {scannedOrder.order.order_type === 'preorder' && (
                  <View style={[styles.preorderBadge, { alignSelf: 'flex-start', marginBottom: 6 }]}>
                    <Text style={styles.preorderText}>PRE-ORDER</Text>
                  </View>
                )}
                <View style={[styles.statusBadge, { backgroundColor: statusColor(scannedOrder.order.status), alignSelf: 'flex-start' }]}>
                  <Text style={styles.statusText}>{scannedOrder.order.status}</Text>
                </View>
              </View>
              <ScrollView style={{ maxHeight: 200 }}>
                {scannedOrder.items.map((item, i) => (
                  <View key={i} style={styles.scannedItem}>
                    <Text style={styles.scannedItemName}>{item.name}</Text>
                    <Text style={styles.scannedItemQty}>×{item.quantity}</Text>
                    <Text style={styles.scannedItemPrice}>₹{(item.quantity * parseFloat(item.price)).toFixed(0)}</Text>
                  </View>
                ))}
              </ScrollView>
              <View style={styles.scannedTotal}>
                <Text style={styles.scannedTotalLabel}>Total</Text>
                <Text style={styles.scannedTotalAmount}>₹{parseFloat(scannedOrder.order.total_amount).toFixed(0)}</Text>
              </View>
              {scannedOrder.order.status !== 'completed' ? (
                <TouchableOpacity style={styles.deliverBtn} onPress={() => markDelivered(scannedOrder.order)}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="checkmark-done-outline" size={16} color={Colors.white} />
                    <Text style={styles.actionBtnText}>Mark as Delivered</Text>
                  </View>
                </TouchableOpacity>
              ) : (
                <View style={styles.completedBox}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} />
                    <Text style={styles.completedText}>Already Delivered</Text>
                  </View>
                </View>
              )}
            </View>
          </View>
        </Modal>
      )}

      {/* Scanned Admin Order */}
      {!!scannedAdminOrder && (
        <Modal visible={true} animationType="slide" transparent>
          <View style={styles.scannedModal}>
            <View style={[styles.scannedContent, { marginBottom: Math.max(insets.bottom, 16) }]}>
              <View style={styles.scannedHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="business-outline" size={18} color={Colors.primary} />
                  <Text style={styles.scannedTitle}>Admin Order</Text>
                </View>
                <TouchableOpacity onPress={() => setScannedAdminOrder(null)}>
                  <Ionicons name="close" size={20} color={Colors.subtext} />
                </TouchableOpacity>
              </View>
              <View style={styles.scannedInfo}>
                <Text style={styles.scannedBill}>Bill #{scannedAdminOrder.order.bill_number}</Text>
                <Text style={styles.scannedCustomer}>
                  {scannedAdminOrder.order.client_name} — {scannedAdminOrder.order.member_name}
                </Text>
                <Text style={styles.scannedSlot}>
                  {scannedAdminOrder.order.order_date} · {scannedAdminOrder.order.order_time}
                </Text>
                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor: scannedAdminOrder.already_collected ? '#4caf50' : '#ff9800',
                      alignSelf: 'flex-start',
                    },
                  ]}>
                  <Text style={styles.statusText}>{scannedAdminOrder.order.status}</Text>
                </View>
              </View>
              <ScrollView style={{ maxHeight: 200 }}>
                {scannedAdminOrder.items.map((item, i) => (
                  <View key={i} style={styles.scannedItem}>
                    <Text style={styles.scannedItemName}>{item.name}</Text>
                    <Text style={styles.scannedItemQty}>×{item.quantity}</Text>
                    <Text style={styles.scannedItemPrice}>
                      ₹{(item.quantity * parseFloat(item.price)).toFixed(0)}
                    </Text>
                  </View>
                ))}
              </ScrollView>
              <View style={styles.scannedTotal}>
                <Text style={styles.scannedTotalLabel}>Total</Text>
                <Text style={styles.scannedTotalAmount}>
                  ₹{parseFloat(scannedAdminOrder.order.total_amount).toFixed(0)}
                </Text>
              </View>
              {!scannedAdminOrder.already_collected ? (
                <TouchableOpacity
                  style={styles.deliverBtn}
                  onPress={() => collectAdminOrder(scannedAdminOrder.order)}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="checkmark-circle-outline" size={16} color={Colors.white} />
                    <Text style={styles.actionBtnText}>Mark Collected</Text>
                  </View>
                </TouchableOpacity>
              ) : (
                <View style={styles.completedBox}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} />
                    <Text style={styles.completedText}>Already Collected</Text>
                  </View>
                </View>
              )}
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#071b20' },
  header: { backgroundColor: Colors.dark, paddingHorizontal: 16, paddingBottom: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerTitle: { fontSize: 19, color: Colors.white, fontWeight: 'bold' },
  countBadge: { backgroundColor: Colors.primary, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  countText: { color: Colors.pale, fontSize: 12 },
  headerRight: { flexDirection: 'row', gap: 6 },
  mealPlanBtn: { backgroundColor: Colors.medium, borderRadius: 10, padding: 8, paddingHorizontal: 10 },
  headerIconBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  scanBtn: { backgroundColor: '#4caf50', borderRadius: 10, padding: 8, paddingHorizontal: 12 },
  scanBtnText: { color: Colors.white, fontSize: 12.5, fontWeight: 'bold' },
  backBtn: { backgroundColor: 'rgba(214,236,244,0.16)', borderRadius: 10, padding: 8, paddingHorizontal: 12 },
  backText: { color: Colors.white, fontSize: 12.5 },
  tabs: { flexDirection: 'row', backgroundColor: Colors.hero, borderBottomWidth: 1, borderBottomColor: Colors.primary },
  tab: { flex: 1, padding: 14, alignItems: 'center' },
  activeTab: { flex: 1, padding: 14, alignItems: 'center', borderBottomWidth: 3, borderBottomColor: Colors.accent },
  tabText: { color: Colors.light, fontSize: 15 },
  activeTabText: { color: Colors.white, fontSize: 15, fontWeight: 'bold' },
  body: { flex: 1, padding: 16 },
  mealFilterBar: { backgroundColor: Colors.dark, flexGrow: 0, flexShrink: 0, borderBottomWidth: 1, borderBottomColor: Colors.primary },
  mealFilterRow: { paddingHorizontal: 14, paddingVertical: 8, gap: 8, alignItems: 'center' },
  mealFilterChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Colors.hero,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  mealFilterChipActive: { backgroundColor: Colors.medium, borderColor: Colors.medium },
  mealFilterText: { fontSize: 12, fontWeight: '600', color: Colors.light },
  mealFilterTextActive: { color: Colors.white },
  liveToolsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 },
  clearKotBtn: {
    backgroundColor: 'rgba(229, 57, 53, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(229, 57, 53, 0.5)',
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  clearKotText: { color: '#ff8a80', fontSize: 12, fontWeight: '700' },
  hidPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  hidPillReady: { backgroundColor: 'rgba(76,175,80,0.14)', borderColor: 'rgba(76,175,80,0.45)' },
  hidPillIdle: { backgroundColor: 'rgba(255,152,0,0.14)', borderColor: 'rgba(255,152,0,0.45)' },
  hidPillText: { fontSize: 12, fontWeight: '700' },
  hidHiddenInput: { width: 1, height: 1, opacity: 0, position: 'absolute' },
  empty: { alignItems: 'center', paddingTop: 60 },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyText: { fontSize: 16, color: Colors.light, textAlign: 'center' },
  kot: { backgroundColor: Colors.hero, borderRadius: 14, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: Colors.primary },
  kotHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  kotBill: { fontSize: 18, fontWeight: 'bold', color: Colors.white, marginBottom: 2 },
  kotCustomer: { fontSize: 13, color: Colors.light, marginBottom: 2 },
  kotTime: { fontSize: 12, color: Colors.subtext },
  kotBadges: { alignItems: 'flex-end', gap: 4 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  statusText: { color: Colors.white, fontSize: 11, fontWeight: 'bold' },
  preorderBadge: { backgroundColor: '#9c27b0', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  preorderText: { color: Colors.white, fontSize: 10, fontWeight: 'bold' },
  slotBadge: { backgroundColor: Colors.primary, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  slotText: { color: Colors.white, fontSize: 10 },
  kotItems: { borderTopWidth: 1, borderTopColor: Colors.primary, paddingTop: 10, marginBottom: 10 },
  kotItem: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 },
  kotItemName: { fontSize: 14, color: Colors.white },
  kotItemQty: { fontSize: 14, fontWeight: 'bold', color: Colors.light },
  kotActions: { flexDirection: 'row', gap: 8 },
  preparingBtn: { flex: 1, backgroundColor: '#ff9800', borderRadius: 10, padding: 10, alignItems: 'center' },
  readyBtn: { flex: 1, backgroundColor: '#4caf50', borderRadius: 10, padding: 10, alignItems: 'center' },
  deliverBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: 10, padding: 12, alignItems: 'center', marginTop: 8 },
  actionBtnText: { color: Colors.white, fontSize: 13, fontWeight: 'bold' },
  scannerContainer: { flex: 1, backgroundColor: '#000' },
  scannerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20 },
  scannerTitle: { fontSize: 18, color: Colors.white, fontWeight: 'bold' },
  closeScanBtn: { backgroundColor: '#e53935', borderRadius: 10, padding: 8, paddingHorizontal: 14 },
  closeScanText: { color: Colors.white, fontSize: 14, fontWeight: 'bold' },
  camera: { flex: 1 },
  scanHint: { textAlign: 'center', color: Colors.light, padding: 20, fontSize: 14 },
  loadingModal: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.6)' },
  loadingBox: { backgroundColor: Colors.white, borderRadius: 14, padding: 24 },
  loadingText: { fontSize: 16, color: Colors.dark },
  scannedModal: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  scannedContent: { backgroundColor: Colors.white, borderRadius: 24, padding: 24, margin: 16 },
  scannedHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  scannedTitle: { fontSize: 18, fontWeight: 'bold', color: Colors.dark },
  closeScanned: { fontSize: 20, color: Colors.subtext, padding: 4 },
  scannedInfo: { backgroundColor: Colors.pale, borderRadius: 10, padding: 14, marginBottom: 14 },
  scannedBill: { fontSize: 18, fontWeight: 'bold', color: Colors.dark, marginBottom: 4 },
  scannedCustomer: { fontSize: 14, color: Colors.primary, marginBottom: 4 },
  scannedSlot: { fontSize: 13, color: Colors.subtext, marginBottom: 8 },
  scannedItem: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.pale },
  scannedItemName: { fontSize: 14, color: Colors.dark, flex: 2 },
  scannedItemQty: { fontSize: 14, color: Colors.subtext, flex: 1, textAlign: 'center' },
  scannedItemPrice: { fontSize: 14, fontWeight: 'bold', color: Colors.primary, flex: 1, textAlign: 'right' },
  scannedTotal: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderTopWidth: 2, borderTopColor: Colors.pale, marginVertical: 8 },
  scannedTotalLabel: { fontSize: 16, fontWeight: 'bold', color: Colors.dark },
  scannedTotalAmount: { fontSize: 16, fontWeight: 'bold', color: Colors.primary },
  completedBox: { backgroundColor: '#e8f5e9', borderRadius: 10, padding: 14, alignItems: 'center' },
  completedText: { color: '#4caf50', fontWeight: 'bold', fontSize: 15 },

  sectionLabel: { color: Colors.subtext, fontSize: 13, fontWeight: 'bold', marginBottom: 10 },
  groupScroller: { marginBottom: 16 },
  groupChip: { backgroundColor: '#1a1a2e', borderRadius: 12, padding: 12, marginRight: 10, minWidth: 160, borderWidth: 1, borderColor: Colors.primary },
  groupChipActive: { backgroundColor: Colors.medium, borderColor: Colors.medium },
  groupChipText: { color: Colors.white, fontWeight: 'bold', fontSize: 14, marginBottom: 4 },
  groupChipTextActive: { color: Colors.white },
  groupChipSub: { color: Colors.subtext, fontSize: 11 },
  groupChipSubActive: { color: Colors.pale },
  downloadBar: { flexDirection: 'row', gap: 8, marginBottom: 20, flexWrap: 'wrap' },
  pdfBtn: { backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12 },
  excelBtn: { backgroundColor: '#1e7e34', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12 },
  pdfBtnText: { color: Colors.white, fontSize: 12, fontWeight: 'bold' },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: Colors.white, marginTop: 8, marginBottom: 10 },
  summaryTable: { backgroundColor: '#1a1a2e', borderRadius: 12, borderWidth: 1, borderColor: Colors.primary, overflow: 'hidden' },
  summaryRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderTopWidth: 1, borderTopColor: '#0a0a2e' },
  summaryItemName: { flex: 2, color: Colors.white, fontSize: 13 },
  summaryQty: { flex: 1, color: Colors.light, fontSize: 13, textAlign: 'center' },
  summaryValue: { flex: 1, color: Colors.white, fontSize: 13, textAlign: 'right', fontWeight: 'bold' },
  totalsBar: { flexDirection: 'row', justifyContent: 'space-around', backgroundColor: '#12122a', borderWidth: 1, borderColor: Colors.primary, borderRadius: 10, padding: 12, marginVertical: 14 },
  totalsText: { color: Colors.light, fontSize: 12 },
  orderCard: { backgroundColor: '#1a1a2e', borderRadius: 10, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: Colors.primary },
  orderCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  orderBill: { color: Colors.white, fontWeight: 'bold', fontSize: 14 },
  orderCustomer: { color: Colors.light, fontSize: 12, marginBottom: 8 },
  orderItemsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  orderItemChip: { backgroundColor: '#0a0a2e', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  orderItemChipText: { color: Colors.subtext, fontSize: 11 },
});