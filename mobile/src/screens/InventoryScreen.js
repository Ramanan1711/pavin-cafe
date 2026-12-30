import React, { useState, useEffect, useCallback } from 'react';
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
import API from '../api';
import { Colors } from '../colors';
import AdminShell from '../components/AdminShell';
import AppIcon from '../components/AppIcon';
import ActionMenuModal, { KebabButton } from '../components/ActionMenu';
import { getUser, canAccessSubPage } from '../session';

const CATEGORIES = ['Meat', 'Grocery', 'Vegetables', 'Dairy', 'Spices', 'Beverages', 'Packaging', 'Other'];
const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'pkt', 'box', 'bag'];
const MEAL_TYPES = ['Breakfast', 'Lunch', 'Snacks', 'Dinner', 'General'];
const USAGE_TYPES = [
  { id: 'prep', label: 'Food Preparing' },
  { id: 'waste', label: 'Waste / Spoilage' },
  { id: 'adjustment', label: 'Manual Adjustment' },
];

const TABS = [
  { id: 'stock', label: 'Stock', icon: 'clipboard' },
  { id: 'purchases', label: 'Purchases', icon: 'receipt' },
  { id: 'usage', label: 'Food Prep', icon: 'utensils' },
  { id: 'recipes', label: 'Recipes', icon: 'file-text' },
  { id: 'links', label: 'Menu Links', icon: 'refresh' },
  { id: 'summary', label: 'Summary', icon: 'bar-chart' },
  { id: 'insights', label: 'Profit & Loss', icon: 'shield' },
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

const fmtDate = (val) => {
  if (!val) return '-';
  const raw = String(val);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00+05:30`) : new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
};

const fmtQty = (val) => {
  const n = Number(val || 0);
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3)));
};

const fmtCurrency = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const stockStatus = (item) => {
  const qty = Number(item.current_qty || 0);
  const min = Number(item.min_stock_level || 0);
  if (qty <= 0) return { label: 'Out of Stock', bg: '#fee2e2', color: '#b91c1c', key: 'out' };
  if (qty <= min) return { label: 'Low Stock', bg: '#fef3c7', color: '#b45309', key: 'low' };
  return { label: 'In Stock', bg: '#dcfce7', color: '#15803d', key: 'ok' };
};

const catBadgeColors = (cat) => {
  const map = {
    Meat: { bg: '#fee2e2', color: '#b91c1c' },
    Grocery: { bg: '#e0f2fe', color: '#0369a1' },
    Vegetables: { bg: '#dcfce7', color: '#15803d' },
    Dairy: { bg: '#fef9c3', color: '#a16207' },
    Spices: { bg: '#ffedd5', color: '#c2410c' },
    Beverages: { bg: '#f3e8ff', color: '#7e22ce' },
    Packaging: { bg: '#e2e8f0', color: '#334155' },
  };
  return map[cat] || { bg: '#e6f3f5', color: '#154d55' };
};

export default function InventoryScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState('stock');
  const [sessionUser, setSessionUser] = useState({ role: 'admin', is_super_admin: true });
  const canTab = (id) => canAccessSubPage(sessionUser, '/inventory', id);

  useEffect(() => {
    getUser().then((u) => {
      if (!u?.id) return;
      setSessionUser(u);
      const first = TABS.find((t) => canAccessSubPage(u, '/inventory', t.id));
      if (first) setTab(first.id);
    });
  }, []);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [items, setItems] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [usageLogs, setUsageLogs] = useState([]);
  const [summary, setSummary] = useState(null);
  const [insights, setInsights] = useState(null);
  const [recipes, setRecipes] = useState([]);
  const [menuLinks, setMenuLinks] = useState([]);

  // Filters
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [menuSearch, setMenuSearch] = useState('');

  // Action menu (⋮)
  const [actionItem, setActionItem] = useState(null);

  // Modals
  const [submitting, setSubmitting] = useState(false);
  const [itemModal, setItemModal] = useState(null);
  const [itemForm, setItemForm] = useState({ name: '', category: 'Grocery', unit: 'kg', opening_qty: '', min_stock_level: '', avg_unit_cost: '' });

  const [purchaseModal, setPurchaseModal] = useState(false);
  const [purchaseForm, setPurchaseForm] = useState({ item_id: '', purchase_date: todayIST(), quantity: '', unit_cost: '', total_expense: '', supplier: '', bill_ref: '', notes: '' });

  const [usageModal, setUsageModal] = useState(false);
  const [usageForm, setUsageForm] = useState({ item_id: '', usage_date: todayIST(), meal_type: 'Lunch', usage_type: 'prep', dish_name: '', quantity_used: '', notes: '' });

  const [applyModal, setApplyModal] = useState(null);
  const [applyForm, setApplyForm] = useState({ usage_date: todayIST(), meal_type: 'Lunch', multiplier: '1', notes: '' });

  const [linkModal, setLinkModal] = useState(null);
  const [linkRows, setLinkRows] = useState([]);

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const pParams = catFilter !== 'all' ? { category: catFilter } : {};
      const [iRes, pRes, uRes, sRes, rRes, mlRes, inRes] = await Promise.all([
        API.get('/inventory/items'),
        API.get('/inventory/purchases', { params: pParams }),
        API.get('/inventory/usage'),
        API.get('/inventory/summary'),
        API.get('/inventory/recipes'),
        API.get('/inventory/menu-links'),
        API.get('/inventory/insights'),
      ]);
      setItems(Array.isArray(iRes.data) ? iRes.data : []);
      setPurchases(Array.isArray(pRes.data) ? pRes.data : []);
      setUsageLogs(Array.isArray(uRes.data) ? uRes.data : []);
      setSummary(sRes.data || null);
      setRecipes(Array.isArray(rRes.data) ? rRes.data : []);
      setMenuLinks(Array.isArray(mlRes.data) ? mlRes.data : []);
      setInsights(inRes.data || null);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not load inventory data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [catFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // ── Item CRUD ──
  const openCreateItem = () => {
    setItemForm({ name: '', category: 'Grocery', unit: 'kg', opening_qty: '', min_stock_level: '', avg_unit_cost: '' });
    setItemModal({ mode: 'create' });
  };

  const openEditItem = (it) => {
    setItemForm({
      name: it.name,
      category: it.category,
      unit: it.unit,
      opening_qty: '',
      min_stock_level: String(it.min_stock_level ?? ''),
      avg_unit_cost: '',
    });
    setItemModal({ mode: 'edit', item: it });
  };

  const saveItem = async () => {
    if (!itemForm.name.trim()) return Alert.alert('Required', 'Please enter item name.');
    setSubmitting(true);
    try {
      if (itemModal.mode === 'edit') {
        await API.put(`/inventory/items/${itemModal.item.id}`, {
          name: itemForm.name.trim(),
          category: itemForm.category,
          unit: itemForm.unit,
          min_stock_level: Number(itemForm.min_stock_level || 0),
        });
      } else {
        await API.post('/inventory/items', {
          name: itemForm.name.trim(),
          category: itemForm.category,
          unit: itemForm.unit,
          opening_qty: Number(itemForm.opening_qty || 0),
          min_stock_level: Number(itemForm.min_stock_level || 0),
          avg_unit_cost: Number(itemForm.avg_unit_cost || 0),
        });
      }
      setItemModal(null);
      loadAll(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not save item');
    } finally {
      setSubmitting(false);
    }
  };

  const removeItem = (it) => {
    Alert.alert('Remove Item?', `Remove "${it.name}" from active stock list?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/inventory/items/${it.id}`);
            loadAll(true);
          } catch (err) {
            Alert.alert('Error', err.response?.data?.message || 'Could not remove item');
          }
        },
      },
    ]);
  };

  // ── Purchase CRUD ──
  const openPurchaseFor = (it) => {
    setPurchaseForm({
      item_id: it?.id ? String(it.id) : (items[0]?.id ? String(items[0].id) : ''),
      purchase_date: todayIST(),
      quantity: '',
      unit_cost: it?.avg_unit_cost ? String(it.avg_unit_cost) : '',
      total_expense: '',
      supplier: '',
      bill_ref: '',
      notes: '',
    });
    setPurchaseModal(true);
  };

  const savePurchase = async () => {
    if (!purchaseForm.item_id || !purchaseForm.quantity) {
      return Alert.alert('Required', 'Select an item and enter quantity.');
    }
    setSubmitting(true);
    try {
      await API.post('/inventory/purchases', {
        ...purchaseForm,
        item_id: Number(purchaseForm.item_id),
        quantity: Number(purchaseForm.quantity),
        unit_cost: purchaseForm.unit_cost !== '' ? Number(purchaseForm.unit_cost) : undefined,
        total_expense: purchaseForm.total_expense !== '' ? Number(purchaseForm.total_expense) : undefined,
      });
      setPurchaseModal(false);
      loadAll(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not save purchase');
    } finally {
      setSubmitting(false);
    }
  };

  const deletePurchase = (p) => {
    Alert.alert('Delete Purchase?', `Reverse ${fmtQty(p.quantity)} ${p.item_unit} of ${p.item_name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/inventory/purchases/${p.id}`);
            loadAll(true);
          } catch (err) {
            Alert.alert('Error', err.response?.data?.message || 'Could not delete purchase');
          }
        },
      },
    ]);
  };

  // ── Usage / Food Prep CRUD ──
  const openUsageFor = (it) => {
    setUsageForm({
      item_id: it?.id ? String(it.id) : (items[0]?.id ? String(items[0].id) : ''),
      usage_date: todayIST(),
      meal_type: 'Lunch',
      usage_type: 'prep',
      dish_name: '',
      quantity_used: '',
      notes: '',
    });
    setUsageModal(true);
  };

  const saveUsage = async () => {
    if (!usageForm.item_id || !usageForm.quantity_used || !usageForm.dish_name.trim()) {
      return Alert.alert('Required', 'Select item, dish name, and quantity used.');
    }
    setSubmitting(true);
    try {
      await API.post('/inventory/usage', {
        ...usageForm,
        item_id: Number(usageForm.item_id),
        dish_name: usageForm.dish_name.trim(),
        quantity_used: Number(usageForm.quantity_used),
      });
      setUsageModal(false);
      loadAll(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not log food prep');
    } finally {
      setSubmitting(false);
    }
  };

  const deleteUsage = (u) => {
    Alert.alert('Delete Entry?', `Restore ${fmtQty(u.quantity_used)} ${u.item_unit} of ${u.item_name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/inventory/usage/${u.id}`);
            loadAll(true);
          } catch (err) {
            Alert.alert('Error', err.response?.data?.message || 'Could not delete entry');
          }
        },
      },
    ]);
  };

  // ── Apply Recipe ──
  const doApplyRecipe = async () => {
    setSubmitting(true);
    try {
      const res = await API.post(`/inventory/recipes/${applyModal.id}/apply`, {
        ...applyForm,
        multiplier: Number(applyForm.multiplier || 1),
      });
      Alert.alert('Recipe Applied', `Deducted ${res.data.deducted_count} ingredient(s) for ${res.data.recipe_name}.`);
      setApplyModal(null);
      loadAll(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not apply recipe');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Menu Links ──
  const openLinkModal = (menuItem) => {
    setLinkRows(
      menuItem.ingredients?.length
        ? menuItem.ingredients.map((l) => ({ item_id: String(l.item_id), qty_per_unit: String(l.qty_per_unit) }))
        : (items[0]?.id ? [{ item_id: String(items[0].id), qty_per_unit: '' }] : [])
    );
    setLinkModal(menuItem);
  };

  const saveLinks = async () => {
    setSubmitting(true);
    try {
      const cleaned = linkRows.filter((r) => r.item_id && r.qty_per_unit !== '');
      await API.put(`/inventory/menu-links/${linkModal.id}`, {
        ingredients: cleaned.map((r) => ({ item_id: Number(r.item_id), qty_per_unit: Number(r.qty_per_unit) })),
      });
      setLinkModal(null);
      loadAll(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not save menu links');
    } finally {
      setSubmitting(false);
    }
  };

  const stockStats = summary?.stock || { total_items: items.length, low_stock_count: 0, out_of_stock_count: 0, stock_value: 0 };
  const expStats = summary?.expenses || { total: 0, meat: 0, grocery: 0, by_category: [] };
  const rangeLabel = summary?.range ? `${fmtDate(summary.range.from)} → ${fmtDate(summary.range.to)}` : 'This Week';

  const filteredItems = items.filter((it) => {
    if (catFilter !== 'all' && it.category !== catFilter) return false;
    if (statusFilter !== 'all' && stockStatus(it).key !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return it.name.toLowerCase().includes(q) || (it.category || '').toLowerCase().includes(q);
    }
    return true;
  });

  const pnl = insights?.pnl || {};
  const waste = insights?.waste || { total_loss: 0, entries: 0, pct_of_expense: 0, by_item: [], by_day: [] };
  const foodCostPct = Number(pnl.food_cost_pct || 0);
  const netProfit = Number(pnl.net_profit || 0);
  const fcColor = foodCostPct <= 40 ? '#15803d' : foodCostPct <= 60 ? '#b45309' : '#b91c1c';

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="Inventory"
      title="Inventory Management"
      subtitle="Stock, Expenses & P&L"
      headerRight={
        <TouchableOpacity style={styles.refreshBtn} onPress={() => loadAll(true)}>
          <AppIcon name="refresh" size={16} color={Colors.white} />
        </TouchableOpacity>
      }>
      <ScrollView
        style={styles.body}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 20 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadAll(true)} tintColor={Colors.primary} />}
        showsVerticalScrollIndicator={false}>

        {/* ── KPI Row ── */}
        <View style={styles.kpiGrid}>
          <View style={[styles.kpiCard, styles.kpiAccent]}>
            <Text style={styles.kpiLabelAccent}>TOTAL EXPENSE</Text>
            <Text style={styles.kpiValAccent}>{fmtCurrency(expStats.total)}</Text>
            <Text style={styles.kpiSubAccent}>{rangeLabel}</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>MEAT EXPENSE</Text>
            <Text style={[styles.kpiVal, { color: '#b91c1c' }]}>{fmtCurrency(expStats.meat)}</Text>
            <Text style={styles.kpiSub}>
              {expStats.total > 0 ? `${((expStats.meat / expStats.total) * 100).toFixed(0)}% of expense` : '0% of expense'}
            </Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>GROCERY EXPENSE</Text>
            <Text style={[styles.kpiVal, { color: '#0369a1' }]}>{fmtCurrency(expStats.grocery)}</Text>
            <Text style={styles.kpiSub}>
              {expStats.total > 0 ? `${((expStats.grocery / expStats.total) * 100).toFixed(0)}% of expense` : '0% of expense'}
            </Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>LOW / OUT</Text>
            <Text style={[styles.kpiVal, { color: '#c2410c' }]}>
              {Number(stockStats.low_stock_count || 0) + Number(stockStats.out_of_stock_count || 0)}
            </Text>
            <Text style={styles.kpiSub}>{stockStats.total_items} tracked · {stockStats.out_of_stock_count} out</Text>
          </View>
        </View>

        {/* ── Tabs ── */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll}>
          {TABS.filter((t) => canTab(t.id)).map((t) => {
            const active = tab === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                style={[styles.tabPill, active && styles.tabPillActive]}
                onPress={() => setTab(t.id)}>
                <AppIcon name={t.icon} size={14} color={active ? Colors.white : Colors.primary} />
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* ── Quick Actions ── */}
        <View style={styles.quickRow}>
          <TouchableOpacity style={[styles.qBtn, styles.qBtnSecondary]} onPress={openCreateItem}>
            <AppIcon name="plus" size={14} color={Colors.primary} />
            <Text style={styles.qBtnSecText}>Add Item</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.qBtn, styles.qBtnPrimary, items.length === 0 && { opacity: 0.5 }]} disabled={items.length === 0} onPress={() => openPurchaseFor(null)}>
            <AppIcon name="receipt" size={14} color={Colors.white} />
            <Text style={styles.qBtnText}>Purchase</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.qBtn, styles.qBtnSuccess, items.length === 0 && { opacity: 0.5 }]} disabled={items.length === 0} onPress={() => openUsageFor(null)}>
            <AppIcon name="utensils" size={14} color={Colors.white} />
            <Text style={styles.qBtnText}>Food Prep</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 36 }} />
        ) : (
          <>
            {/* ── TAB: STOCK REMAINING ── */}
            {tab === 'stock' && (
              <>
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search stock item..."
                  placeholderTextColor={Colors.light}
                  value={search}
                  onChangeText={setSearch}
                />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
                  {['all', 'ok', 'low', 'out'].map((s) => (
                    <TouchableOpacity key={s} style={[styles.chip, statusFilter === s && styles.chipActive]} onPress={() => setStatusFilter(s)}>
                      <Text style={[styles.chipText, statusFilter === s && styles.chipTextActive]}>
                        {s === 'all' ? 'All Status' : s === 'ok' ? 'In Stock' : s === 'low' ? 'Low' : 'Out'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                  {['all', ...CATEGORIES].map((c) => (
                    <TouchableOpacity key={`c-${c}`} style={[styles.chip, catFilter === c && styles.chipDark]} onPress={() => setCatFilter(c)}>
                      <Text style={[styles.chipText, catFilter === c && styles.chipTextActive]}>
                        {c === 'all' ? 'All Categories' : c}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                {filteredItems.length === 0 ? (
                  <View style={styles.emptyCard}><Text style={styles.emptyText}>No stock items found.</Text></View>
                ) : (
                  filteredItems.map((it) => {
                    const st = stockStatus(it);
                    const cc = catBadgeColors(it.category);
                    const estVal = Number(it.current_qty || 0) * Number(it.avg_unit_cost || 0);
                    return (
                      <View key={it.id} style={styles.card}>
                        <View style={styles.cardTop}>
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={styles.cardTitle}>{it.name}</Text>
                            <View style={styles.badgeLine}>
                              <View style={[styles.pill, { backgroundColor: cc.bg }]}>
                                <Text style={[styles.pillText, { color: cc.color }]}>{it.category}</Text>
                              </View>
                              <View style={[styles.pill, { backgroundColor: st.bg }]}>
                                <Text style={[styles.pillText, { color: st.color }]}>{st.label}</Text>
                              </View>
                            </View>
                          </View>
                          <KebabButton accessibilityLabel={`Actions for ${it.name}`} onPress={() => setActionItem(it)} />
                        </View>
                        <View style={styles.metaGrid}>
                          <View style={styles.metaBox}>
                            <Text style={styles.metaLbl}>Remaining</Text>
                            <Text style={styles.metaVal}>{fmtQty(it.current_qty)} {it.unit}</Text>
                          </View>
                          <View style={styles.metaBox}>
                            <Text style={styles.metaLbl}>Min Stock</Text>
                            <Text style={styles.metaVal}>{fmtQty(it.min_stock_level)} {it.unit}</Text>
                          </View>
                          <View style={styles.metaBox}>
                            <Text style={styles.metaLbl}>Avg Cost</Text>
                            <Text style={styles.metaVal}>{fmtCurrency(it.avg_unit_cost)}</Text>
                          </View>
                          <View style={styles.metaBox}>
                            <Text style={styles.metaLbl}>Est. Value</Text>
                            <Text style={styles.metaVal}>{fmtCurrency(estVal)}</Text>
                          </View>
                        </View>
                      </View>
                    );
                  })
                )}
              </>
            )}

            {/* ── TAB: PURCHASES ── */}
            {tab === 'purchases' && (
              purchases.length === 0 ? (
                <View style={styles.emptyCard}><Text style={styles.emptyText}>No weekly purchases recorded yet.</Text></View>
              ) : (
                purchases.map((p) => {
                  const cc = catBadgeColors(p.category);
                  return (
                    <View key={p.id} style={styles.card}>
                      <View style={styles.cardTop}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cardTitle}>{p.item_name}</Text>
                          <Text style={styles.subText}>{fmtDate(p.purchase_date)}{p.supplier ? ` · ${p.supplier}` : ''}</Text>
                        </View>
                        <TouchableOpacity onPress={() => deletePurchase(p)} style={styles.delIcon}>
                          <AppIcon name="trash" size={15} color="#dc2626" />
                        </TouchableOpacity>
                      </View>
                      <View style={styles.rowBetween}>
                        <View style={[styles.pill, { backgroundColor: cc.bg }]}>
                          <Text style={[styles.pillText, { color: cc.color }]}>{p.category} · {fmtQty(p.quantity)} {p.item_unit}</Text>
                        </View>
                        <Text style={styles.amountText}>{fmtCurrency(p.total_expense)}</Text>
                      </View>
                    </View>
                  );
                })
              )
            )}

            {/* ── TAB: FOOD PREPARING ── */}
            {tab === 'usage' && (
              usageLogs.length === 0 ? (
                <View style={styles.emptyCard}><Text style={styles.emptyText}>No food prep logs yet.</Text></View>
              ) : (
                usageLogs.map((u) => (
                  <View key={u.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>{u.dish_name || u.item_name}</Text>
                        <Text style={styles.subText}>{fmtDate(u.usage_date)} · {u.meal_type} · {u.item_name}</Text>
                      </View>
                      <TouchableOpacity onPress={() => deleteUsage(u)} style={styles.delIcon}>
                        <AppIcon name="trash" size={15} color="#dc2626" />
                      </TouchableOpacity>
                    </View>
                    <View style={styles.rowBetween}>
                      <View style={[styles.pill, { backgroundColor: u.usage_type === 'waste' ? '#fee2e2' : '#e6f3f5' }]}>
                        <Text style={[styles.pillText, { color: u.usage_type === 'waste' ? '#b91c1c' : Colors.primary }]}>
                          {u.usage_type === 'waste' ? 'Waste' : u.usage_type === 'adjustment' ? 'Adjustment' : 'Prep'}
                        </Text>
                      </View>
                      <Text style={styles.amountText}>{fmtQty(u.quantity_used)} {u.item_unit}</Text>
                    </View>
                  </View>
                ))
              )
            )}

            {/* ── TAB: RECIPES ── */}
            {tab === 'recipes' && (
              recipes.length === 0 ? (
                <View style={styles.emptyCard}><Text style={styles.emptyText}>No recipe templates yet. Add templates on web or ask admin to set them up.</Text></View>
              ) : (
                recipes.map((r) => (
                  <View key={r.id} style={styles.card}>
                    <Text style={styles.cardTitle}>{r.name}</Text>
                    <Text style={styles.subText}>{r.meal_type} · {r.default_servings} servings · {r.items?.length || 0} ingredients</Text>
                    <View style={styles.badgeLine}>
                      {(r.items || []).map((ing) => (
                        <View key={ing.id} style={[styles.pill, { backgroundColor: '#edf6f7' }]}>
                          <Text style={[styles.pillText, { color: Colors.text }]}>{ing.item_name}: {fmtQty(ing.quantity)} {ing.item_unit}</Text>
                        </View>
                      ))}
                    </View>
                    <TouchableOpacity
                      style={[styles.qBtn, styles.qBtnSuccess, { marginTop: 10 }]}
                      onPress={() => {
                        setApplyForm({ usage_date: todayIST(), meal_type: r.meal_type || 'Lunch', multiplier: '1', notes: '' });
                        setApplyModal(r);
                      }}>
                      <AppIcon name="play" size={14} color={Colors.white} />
                      <Text style={styles.qBtnText}>Apply &amp; Deduct Stock</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )
            )}

            {/* ── TAB: MENU LINKS ── */}
            {tab === 'links' && (
              <>
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search menu item..."
                  placeholderTextColor={Colors.light}
                  value={menuSearch}
                  onChangeText={setMenuSearch}
                />
                {menuLinks
                  .filter((m) => !menuSearch.trim() || m.name.toLowerCase().includes(menuSearch.trim().toLowerCase()))
                  .map((m) => (
                    <View key={m.id} style={styles.card}>
                      <View style={styles.cardTop}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cardTitle}>{m.name}</Text>
                          <Text style={styles.subText}>{m.category} · ₹{Number(m.price).toFixed(0)}</Text>
                        </View>
                        <TouchableOpacity style={[styles.qBtn, styles.qBtnSecondary]} onPress={() => openLinkModal(m)}>
                          <AppIcon name="edit" size={13} color={Colors.primary} />
                          <Text style={styles.qBtnSecText}>{m.ingredients?.length ? 'Edit' : 'Link'}</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={styles.badgeLine}>
                        {(!m.ingredients || m.ingredients.length === 0) ? (
                          <Text style={styles.subText}>Not linked to stock yet</Text>
                        ) : (
                          m.ingredients.map((l) => (
                            <View key={l.id} style={[styles.pill, { backgroundColor: '#edf6f7' }]}>
                              <Text style={[styles.pillText, { color: Colors.text }]}>{l.item_name}: {fmtQty(l.qty_per_unit)} {l.item_unit}</Text>
                            </View>
                          ))
                        )}
                      </View>
                    </View>
                  ))}
              </>
            )}

            {/* ── TAB: EXPENSE SUMMARY ── */}
            {tab === 'summary' && (
              <>
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Category Expense Breakdown</Text>
                  {(!expStats.by_category || expStats.by_category.length === 0) ? (
                    <Text style={styles.subText}>No expenses recorded yet.</Text>
                  ) : (
                    expStats.by_category.map((row) => {
                      const val = Number(row.total_expense || 0);
                      const pct = expStats.total > 0 ? Math.min(100, (val / expStats.total) * 100) : 0;
                      return (
                        <View key={row.category} style={{ marginBottom: 10 }}>
                          <View style={styles.rowBetween}>
                            <Text style={styles.barLabel}>{row.category} ({row.purchase_count})</Text>
                            <Text style={styles.barLabel}>{fmtCurrency(val)} · {pct.toFixed(0)}%</Text>
                          </View>
                          <View style={styles.barTrack}>
                            <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: row.category === 'Meat' ? '#dc2626' : '#0284c7' }]} />
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Stock Value Snapshot</Text>
                  <View style={styles.rowBetween}><Text style={styles.subText}>Estimated Stock Value</Text><Text style={styles.amountText}>{fmtCurrency(stockStats.stock_value)}</Text></View>
                  <View style={styles.rowBetween}><Text style={styles.subText}>Active Items</Text><Text style={styles.amountText}>{stockStats.total_items}</Text></View>
                  <View style={styles.rowBetween}><Text style={styles.subText}>Low / Out of Stock</Text><Text style={[styles.amountText, { color: '#b91c1c' }]}>{stockStats.low_stock_count} / {stockStats.out_of_stock_count}</Text></View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Weekly Expense History</Text>
                  {(!summary?.weekly || summary.weekly.length === 0) ? (
                    <Text style={styles.subText}>No weekly history yet.</Text>
                  ) : (
                    summary.weekly.map((w) => (
                      <View key={w.week_start} style={styles.weekRow}>
                        <Text style={styles.cardTitle}>{fmtDate(w.week_start)}</Text>
                        <Text style={styles.subText}>Meat {fmtCurrency(w.meat_expense)} · Grocery {fmtCurrency(w.grocery_expense)}</Text>
                        <Text style={[styles.amountText, { marginTop: 2 }]}>Total: {fmtCurrency(w.total_expense)}</Text>
                      </View>
                    ))
                  )}
                </View>
              </>
            )}

            {/* ── TAB: PROFIT & LOSS ── */}
            {tab === 'insights' && (
              <>
                <View style={styles.kpiGrid}>
                  <View style={[styles.kpiCard, styles.kpiAccent]}>
                    <Text style={styles.kpiLabelAccent}>TOTAL REVENUE</Text>
                    <Text style={styles.kpiValAccent}>{fmtCurrency(pnl.total_revenue)}</Text>
                    <Text style={styles.kpiSubAccent}>Orders + Admin + Meals</Text>
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>NET PROFIT / (LOSS)</Text>
                    <Text style={[styles.kpiVal, { color: netProfit >= 0 ? '#15803d' : '#b91c1c' }]}>{fmtCurrency(netProfit)}</Text>
                    <Text style={styles.kpiSub}>Margin: {Number(pnl.net_margin_pct || 0).toFixed(1)}%</Text>
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>FOOD COST %</Text>
                    <Text style={[styles.kpiVal, { color: fcColor }]}>{foodCostPct.toFixed(1)}%</Text>
                    <Text style={styles.kpiSub}>Target &lt; 40%</Text>
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>WASTE LOSS (₹)</Text>
                    <Text style={[styles.kpiVal, { color: '#b91c1c' }]}>{fmtCurrency(waste.total_loss)}</Text>
                    <Text style={styles.kpiSub}>{waste.entries} entries · {Number(waste.pct_of_expense || 0).toFixed(1)}%</Text>
                  </View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Revenue Sources</Text>
                  <View style={styles.rowBetween}><Text style={styles.subText}>Orders ({pnl.orders_count || 0})</Text><Text style={styles.amountText}>{fmtCurrency(pnl.orders_revenue)}</Text></View>
                  <View style={styles.rowBetween}><Text style={styles.subText}>Admin Orders ({pnl.admin_count || 0})</Text><Text style={styles.amountText}>{fmtCurrency(pnl.admin_revenue)}</Text></View>
                  <View style={styles.rowBetween}><Text style={styles.subText}>Meal Plans ({pnl.meal_count || 0})</Text><Text style={styles.amountText}>{fmtCurrency(pnl.meal_revenue)}</Text></View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Dish-Level Costing</Text>
                  {(!insights?.dish_costing || insights.dish_costing.length === 0) ? (
                    <Text style={styles.subText}>Link menu items in Menu Links to calculate plate costs.</Text>
                  ) : (
                    insights.dish_costing.map((d) => (
                      <View key={d.menu_item_id} style={styles.weekRow}>
                        <Text style={styles.cardTitle}>{d.name}</Text>
                        <Text style={styles.subText}>Sell {fmtCurrency(d.selling_price)} · Cost {fmtCurrency(d.plate_cost)}</Text>
                        <Text style={[styles.amountText, { color: Number(d.profit_per_plate) >= 0 ? '#15803d' : '#b91c1c' }]}>
                          Profit: {fmtCurrency(d.profit_per_plate)} ({Number(d.margin_pct).toFixed(1)}%)
                        </Text>
                      </View>
                    ))
                  )}
                </View>

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Top Wasted Ingredients</Text>
                  {(!waste.by_item || waste.by_item.length === 0) ? (
                    <Text style={styles.subText}>No waste logged in this period.</Text>
                  ) : (
                    waste.by_item.map((w) => (
                      <View key={w.item_id} style={styles.rowBetween}>
                        <Text style={styles.subText}>{w.item_name} ({fmtQty(w.qty_wasted)} {w.unit})</Text>
                        <Text style={[styles.amountText, { color: '#b91c1c' }]}>{fmtCurrency(w.cost_lost)}</Text>
                      </View>
                    ))
                  )}
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* ── Three-dot Action Menu ── */}
      <ActionMenuModal
        visible={!!actionItem}
        title={actionItem?.name || ''}
        subtitle={actionItem ? `${actionItem.category} · ${fmtQty(actionItem.current_qty)} ${actionItem.unit} left` : ''}
        meta={actionItem ? `Min: ${fmtQty(actionItem.min_stock_level)} ${actionItem.unit} · Avg: ${fmtCurrency(actionItem.avg_unit_cost)}` : ''}
        onClose={() => setActionItem(null)}
        actions={actionItem ? [
          { label: 'Add Weekly Purchase', icon: 'plus', onPress: () => openPurchaseFor(actionItem) },
          { label: 'Log Food Preparing', icon: 'utensils', onPress: () => openUsageFor(actionItem) },
          { label: 'Edit Item Details', icon: 'edit', onPress: () => openEditItem(actionItem) },
          { label: 'Remove Item', icon: 'trash', tone: 'danger', onPress: () => removeItem(actionItem) },
        ] : []}
      />

      {/* ── Add / Edit Item Modal ── */}
      <Modal visible={!!itemModal} transparent animationType="slide" onRequestClose={() => !submitting && setItemModal(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <Text style={styles.modalTitle}>{itemModal?.mode === 'edit' ? 'Edit Stock Item' : 'Add Stock Item'}</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Item Name *</Text>
              <TextInput style={styles.input} value={itemForm.name} onChangeText={(v) => setItemForm({ ...itemForm, name: v })} placeholder="e.g. Chicken Boneless" />
              <Text style={styles.label}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
                {CATEGORIES.map((c) => (
                  <TouchableOpacity key={c} style={[styles.chip, itemForm.category === c && styles.chipActive]} onPress={() => setItemForm({ ...itemForm, category: c })}>
                    <Text style={[styles.chipText, itemForm.category === c && styles.chipTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.label}>Unit</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
                {UNITS.map((u) => (
                  <TouchableOpacity key={u} style={[styles.chip, itemForm.unit === u && styles.chipActive]} onPress={() => setItemForm({ ...itemForm, unit: u })}>
                    <Text style={[styles.chipText, itemForm.unit === u && styles.chipTextActive]}>{u}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.label}>Min Stock Alert</Text>
              <TextInput style={styles.input} keyboardType="decimal-pad" value={itemForm.min_stock_level} onChangeText={(v) => setItemForm({ ...itemForm, min_stock_level: v })} />
              {itemModal?.mode === 'create' && (
                <>
                  <Text style={styles.label}>Opening Qty</Text>
                  <TextInput style={styles.input} keyboardType="decimal-pad" value={itemForm.opening_qty} onChangeText={(v) => setItemForm({ ...itemForm, opening_qty: v })} />
                  <Text style={styles.label}>Avg Cost / Unit (₹)</Text>
                  <TextInput style={styles.input} keyboardType="decimal-pad" value={itemForm.avg_unit_cost} onChangeText={(v) => setItemForm({ ...itemForm, avg_unit_cost: v })} />
                </>
              )}
              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.qBtn, styles.qBtnSecondary, { flex: 1 }]} onPress={() => setItemModal(null)}><Text style={styles.qBtnSecText}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.qBtn, styles.qBtnPrimary, { flex: 1 }]} disabled={submitting} onPress={saveItem}><Text style={styles.qBtnText}>{submitting ? 'Saving…' : 'Save'}</Text></TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Record Purchase Modal ── */}
      <Modal visible={purchaseModal} transparent animationType="slide" onRequestClose={() => !submitting && setPurchaseModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <Text style={styles.modalTitle}>Record Purchase</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Stock Item *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
                {items.map((i) => (
                  <TouchableOpacity key={i.id} style={[styles.chip, String(purchaseForm.item_id) === String(i.id) && styles.chipActive]} onPress={() => setPurchaseForm({ ...purchaseForm, item_id: String(i.id) })}>
                    <Text style={[styles.chipText, String(purchaseForm.item_id) === String(i.id) && styles.chipTextActive]}>{i.name} ({i.unit})</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.label}>Date (YYYY-MM-DD)</Text>
              <TextInput style={styles.input} value={purchaseForm.purchase_date} onChangeText={(v) => setPurchaseForm({ ...purchaseForm, purchase_date: v })} />
              <Text style={styles.label}>Quantity *</Text>
              <TextInput style={styles.input} keyboardType="decimal-pad" value={purchaseForm.quantity} onChangeText={(v) => setPurchaseForm({ ...purchaseForm, quantity: v })} />
              <Text style={styles.label}>Cost / Unit (₹)</Text>
              <TextInput style={styles.input} keyboardType="decimal-pad" value={purchaseForm.unit_cost} onChangeText={(v) => setPurchaseForm({ ...purchaseForm, unit_cost: v })} />
              <Text style={styles.label}>Supplier (Optional)</Text>
              <TextInput style={styles.input} value={purchaseForm.supplier} onChangeText={(v) => setPurchaseForm({ ...purchaseForm, supplier: v })} />
              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.qBtn, styles.qBtnSecondary, { flex: 1 }]} onPress={() => setPurchaseModal(false)}><Text style={styles.qBtnSecText}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.qBtn, styles.qBtnPrimary, { flex: 1 }]} disabled={submitting} onPress={savePurchase}><Text style={styles.qBtnText}>{submitting ? 'Saving…' : 'Save Purchase'}</Text></TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Log Food Prep Modal ── */}
      <Modal visible={usageModal} transparent animationType="slide" onRequestClose={() => !submitting && setUsageModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <Text style={styles.modalTitle}>Log Food Prep / Waste</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Stock Item *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
                {items.map((i) => (
                  <TouchableOpacity key={i.id} style={[styles.chip, String(usageForm.item_id) === String(i.id) && styles.chipActive]} onPress={() => setUsageForm({ ...usageForm, item_id: String(i.id) })}>
                    <Text style={[styles.chipText, String(usageForm.item_id) === String(i.id) && styles.chipTextActive]}>{i.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.label}>Entry Type</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
                {USAGE_TYPES.map((t) => (
                  <TouchableOpacity key={t.id} style={[styles.chip, usageForm.usage_type === t.id && styles.chipActive]} onPress={() => setUsageForm({ ...usageForm, usage_type: t.id })}>
                    <Text style={[styles.chipText, usageForm.usage_type === t.id && styles.chipTextActive]}>{t.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.label}>Meal Type</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
                {MEAL_TYPES.map((m) => (
                  <TouchableOpacity key={m} style={[styles.chip, usageForm.meal_type === m && styles.chipActive]} onPress={() => setUsageForm({ ...usageForm, meal_type: m })}>
                    <Text style={[styles.chipText, usageForm.meal_type === m && styles.chipTextActive]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.label}>Dish / Reason *</Text>
              <TextInput style={styles.input} value={usageForm.dish_name} onChangeText={(v) => setUsageForm({ ...usageForm, dish_name: v })} placeholder="e.g. Chicken Biryani" />
              <Text style={styles.label}>Quantity Used *</Text>
              <TextInput style={styles.input} keyboardType="decimal-pad" value={usageForm.quantity_used} onChangeText={(v) => setUsageForm({ ...usageForm, quantity_used: v })} />
              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.qBtn, styles.qBtnSecondary, { flex: 1 }]} onPress={() => setUsageModal(false)}><Text style={styles.qBtnSecText}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.qBtn, styles.qBtnSuccess, { flex: 1 }]} disabled={submitting} onPress={saveUsage}><Text style={styles.qBtnText}>{submitting ? 'Saving…' : 'Log & Deduct'}</Text></TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Apply Recipe Modal ── */}
      <Modal visible={!!applyModal} transparent animationType="slide" onRequestClose={() => !submitting && setApplyModal(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <Text style={styles.modalTitle}>Apply: {applyModal?.name}</Text>
            <Text style={styles.label}>Batch Multiplier</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              {['0.5', '1', '1.5', '2'].map((m) => (
                <TouchableOpacity key={m} style={[styles.chip, String(applyForm.multiplier) === m && styles.chipActive]} onPress={() => setApplyForm({ ...applyForm, multiplier: m })}>
                  <Text style={[styles.chipText, String(applyForm.multiplier) === m && styles.chipTextActive]}>{m}×</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.qBtn, styles.qBtnSecondary, { flex: 1 }]} onPress={() => setApplyModal(null)}><Text style={styles.qBtnSecText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.qBtn, styles.qBtnSuccess, { flex: 1 }]} disabled={submitting} onPress={doApplyRecipe}><Text style={styles.qBtnText}>{submitting ? 'Deducting…' : 'Confirm Deduct'}</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Menu Link Modal ── */}
      <Modal visible={!!linkModal} transparent animationType="slide" onRequestClose={() => !submitting && setLinkModal(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <Text style={styles.modalTitle}>Links: {linkModal?.name}</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              {linkRows.map((row, idx) => (
                <View key={idx} style={styles.linkRowCard}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
                    {items.map((i) => (
                      <TouchableOpacity key={i.id} style={[styles.chip, String(row.item_id) === String(i.id) && styles.chipActive]} onPress={() => setLinkRows((prev) => prev.map((x, k) => (k === idx ? { ...x, item_id: String(i.id) } : x)))}>
                        <Text style={[styles.chipText, String(row.item_id) === String(i.id) && styles.chipTextActive]}>{i.name} ({i.unit})</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                  <View style={styles.rowBetween}>
                    <TextInput
                      style={[styles.input, { flex: 1, marginRight: 8 }]}
                      keyboardType="decimal-pad"
                      placeholder="Qty per 1 unit"
                      value={row.qty_per_unit}
                      onChangeText={(v) => setLinkRows((prev) => prev.map((x, k) => (k === idx ? { ...x, qty_per_unit: v } : x)))}
                    />
                    <TouchableOpacity onPress={() => setLinkRows((prev) => prev.filter((_, k) => k !== idx))} style={styles.delIcon}>
                      <AppIcon name="trash" size={15} color="#dc2626" />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
              <TouchableOpacity style={[styles.qBtn, styles.qBtnSecondary, { marginTop: 8 }]} onPress={() => setLinkRows((prev) => [...prev, { item_id: items[0]?.id ? String(items[0].id) : '', qty_per_unit: '' }])}>
                <AppIcon name="plus" size={14} color={Colors.primary} />
                <Text style={styles.qBtnSecText}>Add Ingredient Row</Text>
              </TouchableOpacity>
              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.qBtn, styles.qBtnSecondary, { flex: 1 }]} onPress={() => setLinkModal(null)}><Text style={styles.qBtnSecText}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.qBtn, styles.qBtnPrimary, { flex: 1 }]} disabled={submitting} onPress={saveLinks}><Text style={styles.qBtnText}>{submitting ? 'Saving…' : 'Save Links'}</Text></TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  refreshBtn: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: 'rgba(214,236,244,0.16)',
    alignItems: 'center', justifyContent: 'center',
  },
  body: { flex: 1, paddingHorizontal: 14, paddingTop: 12 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  kpiCard: {
    width: '48.2%', backgroundColor: Colors.white, borderRadius: 14,
    padding: 13, borderWidth: 1, borderColor: Colors.border,
  },
  kpiAccent: { backgroundColor: Colors.hero, borderColor: Colors.hero },
  kpiLabel: { fontSize: 10, fontWeight: '800', color: Colors.subtext, letterSpacing: 0.5 },
  kpiLabelAccent: { fontSize: 10, fontWeight: '800', color: '#a8dde5', letterSpacing: 0.5 },
  kpiVal: { fontSize: 19, fontWeight: '900', color: Colors.text, marginTop: 3 },
  kpiValAccent: { fontSize: 19, fontWeight: '900', color: Colors.white, marginTop: 3 },
  kpiSub: { fontSize: 11, color: Colors.subtext, marginTop: 2 },
  kpiSubAccent: { fontSize: 11, color: '#cde6ea', marginTop: 2 },
  tabScroll: { marginBottom: 10, flexGrow: 0 },
  tabPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10,
    backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, marginRight: 8,
  },
  tabPillActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: 12.5, fontWeight: '700', color: Colors.primary },
  tabTextActive: { color: Colors.white },
  quickRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  qBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 5, paddingVertical: 10, borderRadius: 10,
  },
  qBtnPrimary: { backgroundColor: Colors.primary },
  qBtnSecondary: { backgroundColor: '#e6f3f5', borderWidth: 1, borderColor: '#c7e0e4' },
  qBtnSuccess: { backgroundColor: '#1b7a46' },
  qBtnText: { color: Colors.white, fontSize: 13, fontWeight: '700' },
  qBtnSecText: { color: Colors.primary, fontSize: 13, fontWeight: '700' },
  searchInput: {
    backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 11, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14,
    color: Colors.text, marginBottom: 8,
  },
  filterRow: { marginBottom: 10, flexGrow: 0 },
  chip: {
    paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999,
    backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, marginRight: 7,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipDark: { backgroundColor: Colors.dark, borderColor: Colors.dark },
  chipText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  chipTextActive: { color: Colors.white },
  card: {
    backgroundColor: Colors.white, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: Colors.border, marginBottom: 10,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: Colors.text },
  subText: { fontSize: 12.5, color: Colors.subtext, marginTop: 2 },
  badgeLine: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  pill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  pillText: { fontSize: 11, fontWeight: '700' },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  metaBox: { width: '48%', backgroundColor: Colors.surface, borderRadius: 9, padding: 8 },
  metaLbl: { fontSize: 10.5, fontWeight: '700', color: Colors.subtext },
  metaVal: { fontSize: 13.5, fontWeight: '800', color: Colors.text, marginTop: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  amountText: { fontSize: 14, fontWeight: '800', color: Colors.text },
  delIcon: { width: 32, height: 32, borderRadius: 8, backgroundColor: '#fee2e2', alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: Colors.text, marginBottom: 10 },
  barLabel: { fontSize: 12.5, fontWeight: '700', color: Colors.text },
  barTrack: { height: 9, borderRadius: 999, backgroundColor: '#e6f2f4', overflow: 'hidden', marginTop: 4 },
  barFill: { height: '100%', borderRadius: 999 },
  weekRow: { borderTopWidth: 1, borderTopColor: '#edf4f5', paddingTop: 8, marginTop: 8 },
  emptyCard: { backgroundColor: Colors.white, borderRadius: 14, padding: 32, alignItems: 'center', borderWidth: 1, borderColor: Colors.border },
  emptyText: { fontSize: 13.5, color: Colors.subtext, fontWeight: '600', textAlign: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11,45,51,0.55)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: Colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, maxHeight: '88%' },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Colors.text, marginBottom: 10 },
  label: { fontSize: 11.5, fontWeight: '700', color: Colors.primary, marginTop: 8, marginBottom: 4, textTransform: 'uppercase' },
  input: {
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: Colors.text,
  },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  linkRowCard: { backgroundColor: Colors.surface, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.border, marginBottom: 8 },
});
