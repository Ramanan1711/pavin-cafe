import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Switch, Alert, StatusBar, Modal, TextInput, ActivityIndicator
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import AdminShell from '../components/AdminShell';
import ActionMenuModal, { KebabButton } from '../components/ActionMenu';
import { getUser, canAccessSubPage } from '../session';

const emptyItemForm = { id: null, name: '', description: '', price: '', category: '' };

export default function AdminScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [menuItems, setMenuItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [tab, setTab] = useState('menu');
  const [sessionUser, setSessionUser] = useState({ role: 'admin', is_super_admin: true });
  const canTab = (id) => canAccessSubPage(sessionUser, '/admin', id);

  useEffect(() => {
    getUser().then((u) => {
      if (!u?.id) return;
      setSessionUser(u);
      const order = ['menu', 'orders', 'feedback'];
      const firstAllowed = order.find((t) => canAccessSubPage(u, '/admin', t));
      if (firstAllowed) setTab(firstAllowed);
    });
  }, []);

  // Menu search / category filter
  const [menuSearch, setMenuSearch] = useState('');
  const [menuCategory, setMenuCategory] = useState('All');

  // Menu item add/edit modal
  const [showItemModal, setShowItemModal] = useState(false);
  const [itemForm, setItemForm] = useState(emptyItemForm);
  const [savingItem, setSavingItem] = useState(false);
  const [menuActionItem, setMenuActionItem] = useState(null);

  // Feedback tab
  const [fbType, setFbType] = useState('order'); // 'order' | 'subsidy'
  const [fbRating, setFbRating] = useState('');
  const [fbFrom, setFbFrom] = useState('');
  const [fbTo, setFbTo] = useState('');
  const [feedbackSummary, setFeedbackSummary] = useState(null);
  const [feedbackList, setFeedbackList] = useState([]);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [selectedFeedback, setSelectedFeedback] = useState(null);
  const [selectedItems, setSelectedItems] = useState([]);
  const [selectedItemsLoading, setSelectedItemsLoading] = useState(false);
  const [selectedItemsError, setSelectedItemsError] = useState('');

  useEffect(() => {
    fetchMenu();
    fetchOrders();
  }, []);

  useEffect(() => {
    if (tab === 'feedback') fetchFeedback(fbType, fbRating, fbFrom, fbTo);
  }, [tab, fbType, fbRating, fbFrom, fbTo]);

  const fetchMenu = async () => {
    const res = await API.get('/menu/admin');
    setMenuItems(Array.isArray(res.data) ? res.data : []);
  };

  const fetchOrders = async () => {
    const res = await API.get('/orders/all');
    setOrders(Array.isArray(res.data) ? res.data : []);
  };

  const fetchFeedback = async (type = fbType, rating = fbRating, from = fbFrom, to = fbTo) => {
    setFeedbackLoading(true);
    const summaryUrl = type === 'subsidy' ? '/feedback/subsidy/summary' : '/feedback/summary';
    const listUrl = type === 'subsidy' ? '/feedback/subsidy/all' : '/feedback/all';
    const params = {};
    if (rating) params.rating = rating;
    if (from.trim()) params.from = from.trim();
    if (to.trim()) params.to = to.trim();
    try {
      const [summaryRes, listRes] = await Promise.all([
        API.get(summaryUrl),
        API.get(listUrl, { params }),
      ]);
      setFeedbackSummary(summaryRes.data);
      setFeedbackList(Array.isArray(listRes.data) ? listRes.data : []);
    } catch (_) {
    } finally {
      setFeedbackLoading(false);
    }
  };

  const openFeedbackItems = async (f) => {
    setSelectedFeedback(f);
    setSelectedItemsError('');

    // Fast path: backend already attached items to /feedback/all
    if (Array.isArray(f.items) && f.items.length > 0) {
      setSelectedItems(f.items);
      setSelectedItemsLoading(false);
      return;
    }

    // Fallback: look up the order by bill_number (or order_id) and load items via /orders/scan/:token
    setSelectedItems([]);
    setSelectedItemsLoading(true);
    try {
      let poolOrders = orders;
      const findOrder = (list) =>
        list.find(
          (o) =>
            (f.bill_number && String(o.bill_number) === String(f.bill_number)) ||
            (f.order_id && Number(o.id) === Number(f.order_id))
        );

      let matched = findOrder(poolOrders);
      if (!matched) {
        const allRes = await API.get('/orders/all');
        poolOrders = Array.isArray(allRes.data) ? allRes.data : [];
        setOrders(poolOrders);
        matched = findOrder(poolOrders);
      }

      if (!matched?.public_token) {
        setSelectedItemsError('Could not find order details for this bill.');
        return;
      }

      const scanRes = await API.get(`/orders/scan/${encodeURIComponent(matched.public_token)}`);
      setSelectedItems(Array.isArray(scanRes.data?.items) ? scanRes.data.items : []);
    } catch (err) {
      setSelectedItemsError(err.response?.data?.message || 'Could not load ordered items.');
    } finally {
      setSelectedItemsLoading(false);
    }
  };

  const toggleItem = async (id) => {
    const res = await API.patch(`/menu/${id}/toggle`);
    setMenuItems(menuItems.map(i => i.id === id ? res.data : i));
  };

  const openAddItem = () => { setItemForm(emptyItemForm); setShowItemModal(true); };
  const openEditItem = (item) => {
    setItemForm({ id: item.id, name: item.name, description: item.description || '', price: String(item.price), category: item.category || '' });
    setShowItemModal(true);
  };

  const saveItem = async () => {
    if (!itemForm.name.trim()) return Alert.alert('Required', 'Enter an item name.');
    if (!itemForm.price || Number.isNaN(Number(itemForm.price))) return Alert.alert('Required', 'Enter a valid price.');
    setSavingItem(true);
    try {
      const body = { name: itemForm.name, description: itemForm.description, price: Number(itemForm.price), category: itemForm.category };
      if (itemForm.id) {
        await API.put(`/menu/${itemForm.id}`, body);
      } else {
        await API.post('/menu', body);
      }
      setShowItemModal(false);
      await fetchMenu();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not save item.');
    } finally {
      setSavingItem(false);
    }
  };

  const deleteItem = (item) => {
    Alert.alert('Delete Item', `Delete "${item.name}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/menu/${item.id}`);
            setMenuItems(menuItems.filter((i) => i.id !== item.id));
          } catch (err) {
            Alert.alert('Error', err.response?.data?.message || 'Could not delete item.');
          }
        },
      },
    ]);
  };

  const turnOnAll = async () => {
    await API.post('/menu/turnon-all');
    fetchMenu();
    Alert.alert('Done', 'All items turned ON');
  };

  const turnOffAll = async () => {
    await API.post('/menu/turnoff-all');
    fetchMenu();
    Alert.alert('Done', 'All items turned OFF');
  };

  const statusColor = (s) => {
    if (s === 'pending') return '#ff9800';
    if (s === 'preparing') return Colors.medium;
    if (s === 'ready') return '#4caf50';
    return '#9e9e9e';
  };

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="Admin"
      title="Admin Dashboard"
      subtitle="Menu, Orders & Feedback">

      <View style={styles.tabs}>
        {canTab('menu') && (
          <TouchableOpacity style={tab === 'menu' ? styles.activeTab : styles.tab} onPress={() => setTab('menu')}>
            <Text style={tab === 'menu' ? styles.activeTabText : styles.tabText}>Menu</Text>
          </TouchableOpacity>
        )}
        {canTab('orders') && (
          <TouchableOpacity style={tab === 'orders' ? styles.activeTab : styles.tab} onPress={() => setTab('orders')}>
            <Text style={tab === 'orders' ? styles.activeTabText : styles.tabText}>Orders</Text>
          </TouchableOpacity>
        )}
        {canTab('feedback') && (
          <TouchableOpacity style={tab === 'feedback' ? styles.activeTab : styles.tab} onPress={() => setTab('feedback')}>
            <Text style={tab === 'feedback' ? styles.activeTabText : styles.tabText}>Feedback</Text>
          </TouchableOpacity>
        )}
      </View>

      {tab === 'menu' && (
        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          <View style={styles.toggleAllBar}>
            <Text style={styles.toggleAllTitle}>Entire Menu</Text>
            <View style={styles.toggleAllBtns}>
              <TouchableOpacity style={[styles.turnOnBtn, styles.inlineBtn]} onPress={turnOnAll}>
                <Ionicons name="checkmark-circle-outline" size={16} color={Colors.white} />
                <Text style={styles.turnOnText}>All On</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.turnOffBtn, styles.inlineBtn]} onPress={turnOffAll}>
                <Ionicons name="close-circle-outline" size={16} color={Colors.white} />
                <Text style={styles.turnOffText}>All Off</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity style={[styles.addItemBtn, styles.inlineBtn]} onPress={openAddItem}>
            <Ionicons name="add" size={18} color={Colors.white} />
            <Text style={styles.addItemBtnText}>Add Item</Text>
          </TouchableOpacity>
          <TextInput
            style={styles.filterInput}
            placeholder="Search menu items..."
            placeholderTextColor={Colors.light}
            value={menuSearch}
            onChangeText={setMenuSearch}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
            {['All', ...new Set(menuItems.map((i) => i.category).filter(Boolean))].map((cat) => (
              <TouchableOpacity
                key={cat}
                style={[styles.catChip, menuCategory === cat && styles.catChipActive]}
                onPress={() => setMenuCategory(cat)}>
                <Text style={[styles.catChipText, menuCategory === cat && styles.catChipTextActive]}>{cat}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          {menuItems
            .filter((item) => {
              const matchesCat = menuCategory === 'All' || item.category === menuCategory;
              const matchesQ = !menuSearch.trim() || `${item.name} ${item.category || ''}`.toLowerCase().includes(menuSearch.trim().toLowerCase());
              return matchesCat && matchesQ;
            })
            .map(item => (
            <View key={item.id} style={styles.menuCard}>
              <View style={styles.menuCardInfo}>
                <Text style={styles.menuItemName}>{item.name}</Text>
                <Text style={styles.menuItemCat}>{item.category} · ₹{item.price}</Text>
              </View>
              <View style={styles.menuCardActions}>
                <Switch
                  value={item.is_available}
                  onValueChange={() => toggleItem(item.id)}
                  trackColor={{ false: '#ccc', true: Colors.medium }}
                  thumbColor={Colors.white}
                />
                <KebabButton
                  accessibilityLabel={`Actions for ${item.name}`}
                  onPress={() => setMenuActionItem(item)}
                />
              </View>
            </View>
          ))}
          <View style={{height: insets.bottom + 20}} />
        </ScrollView>
      )}

      {tab === 'orders' && (
        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          {orders.map(order => (
            <View key={order.id} style={styles.orderCard}>
              <View style={styles.orderCardTop}>
                <Text style={styles.billNo}>{order.bill_number}</Text>
                <View style={[styles.statusBadge, {backgroundColor: statusColor(order.status)}]}>
                  <Text style={styles.statusText}>{order.status}</Text>
                </View>
              </View>
              <Text style={styles.customerName}>{order.customer_name}</Text>
              <View style={styles.orderCardBottom}>
                <Text style={styles.orderTotal}>₹{order.total_amount}</Text>
                <Text style={styles.orderDate}>{new Date(order.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</Text>
              </View>
            </View>
          ))}
          <View style={{height: insets.bottom + 20}} />
        </ScrollView>
      )}

      {tab === 'feedback' && (
        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          <View style={styles.fbToggleRow}>
            <TouchableOpacity
              style={[styles.fbToggleBtn, fbType === 'order' && styles.fbToggleBtnActive]}
              onPress={() => setFbType('order')}>
              <Text style={[styles.fbToggleText, fbType === 'order' && styles.fbToggleTextActive]}>
                Order Feedback
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.fbToggleBtn, fbType === 'subsidy' && styles.fbToggleBtnActive]}
              onPress={() => setFbType('subsidy')}>
              <Text style={[styles.fbToggleText, fbType === 'subsidy' && styles.fbToggleTextActive]}>
                Subsidy Feedback
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
            {['', '5', '4', '3', '2', '1'].map((r) => (
              <TouchableOpacity
                key={r || 'all'}
                style={[styles.catChip, fbRating === r && styles.catChipActive]}
                onPress={() => setFbRating(r)}>
                <Text style={[styles.catChipText, fbRating === r && styles.catChipTextActive]}>
                  {r ? `${r}/5` : 'All Ratings'}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={styles.fbDateRow}>
            <TextInput
              style={[styles.filterInput, { flex: 1, marginBottom: 0 }]}
              placeholder="From YYYY-MM-DD"
              placeholderTextColor={Colors.light}
              value={fbFrom}
              onChangeText={setFbFrom}
            />
            <TextInput
              style={[styles.filterInput, { flex: 1, marginBottom: 0 }]}
              placeholder="To YYYY-MM-DD"
              placeholderTextColor={Colors.light}
              value={fbTo}
              onChangeText={setFbTo}
            />
            {(fbRating || fbFrom || fbTo) ? (
              <TouchableOpacity
                style={styles.resetFilterBtn}
                onPress={() => { setFbRating(''); setFbFrom(''); setFbTo(''); }}>
                <Text style={styles.resetFilterText}>Reset</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {feedbackLoading || !feedbackSummary ? (
            <ActivityIndicator color={Colors.primary} style={{ marginTop: 24 }} />
          ) : (
            <>
              <View style={styles.feedbackSummaryCard}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Ionicons name="star" size={20} color="#f59e0b" />
                  <Text style={styles.feedbackAvg}>{feedbackSummary.averageRating.toFixed(1)}</Text>
                </View>
                <Text style={styles.feedbackTotal}>{feedbackSummary.totalCount} review{feedbackSummary.totalCount === 1 ? '' : 's'}</Text>
              </View>
              {[5, 4, 3, 2, 1].map((star) => {
                const count = feedbackSummary.countByRating[star] || 0;
                const pct = feedbackSummary.totalCount ? (count / feedbackSummary.totalCount) * 100 : 0;
                return (
                  <View key={star} style={styles.peakRow}>
                    <Text style={styles.peakHour}>{star}/5</Text>
                    <View style={styles.peakBarBg}>
                      <View style={[styles.peakBar, { width: `${pct}%` }]} />
                    </View>
                    <Text style={styles.peakCount}>{count}</Text>
                  </View>
                );
              })}
              <Text style={styles.toggleAllTitle}>All Feedback</Text>
              {feedbackList.length === 0 ? (
                <Text style={styles.menuItemCat}>No feedback yet.</Text>
              ) : (
                feedbackList.map((f) => (
                  <View key={f.id} style={styles.orderCard}>
                    <View style={styles.orderCardTop}>
                      {fbType === 'subsidy' ? (
                        <Text style={styles.billNo}>
                          {[f.pis_id, f.plan_name].filter(Boolean).join(' · ') || 'General Subsidy'}
                        </Text>
                      ) : (
                        <TouchableOpacity
                          style={styles.billLinkBtn}
                          activeOpacity={0.7}
                          onPress={() => openFeedbackItems(f)}>
                          <Text style={styles.billLinkText}>{f.bill_number}</Text>
                          <Ionicons name="chevron-forward" size={14} color={Colors.primary} />
                        </TouchableOpacity>
                      )}
                      <Text style={styles.feedbackStars}>{`${f.rating}/5`}</Text>
                    </View>
                    <Text style={styles.customerName}>{f.customer_name}</Text>
                    {f.comment ? <Text style={styles.menuItemCat}>{f.comment}</Text> : null}
                    <Text style={styles.orderDate}>{new Date(f.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</Text>
                  </View>
                ))
              )}
            </>
          )}
          <View style={{height: insets.bottom + 20}} />
        </ScrollView>
      )}

      {/* Add/Edit Menu Item Modal */}
      <Modal visible={showItemModal} animationType="slide" transparent onRequestClose={() => setShowItemModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>{itemForm.id ? 'Edit Item' : 'Add Item'}</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Name</Text>
              <TextInput style={styles.input} value={itemForm.name} onChangeText={(v) => setItemForm({ ...itemForm, name: v })} placeholder="e.g. Veg Biryani" placeholderTextColor={Colors.light} />
              <Text style={styles.fieldLabel}>Description</Text>
              <TextInput style={styles.input} value={itemForm.description} onChangeText={(v) => setItemForm({ ...itemForm, description: v })} placeholder="Optional" placeholderTextColor={Colors.light} />
              <Text style={styles.fieldLabel}>Price (₹)</Text>
              <TextInput style={styles.input} value={itemForm.price} onChangeText={(v) => setItemForm({ ...itemForm, price: v })} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={Colors.light} />
              <Text style={styles.fieldLabel}>Category</Text>
              <TextInput style={styles.input} value={itemForm.category} onChangeText={(v) => setItemForm({ ...itemForm, category: v })} placeholder="e.g. Lunch" placeholderTextColor={Colors.light} />
              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowItemModal(false)} disabled={savingItem}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.saveBtn, savingItem && { opacity: 0.6 }]} onPress={saveItem} disabled={savingItem}>
                  <Text style={styles.saveBtnText}>{savingItem ? 'Saving...' : 'Save'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Order Feedback Items Modal */}
      <Modal
        visible={!!selectedFeedback}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedFeedback(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            {selectedFeedback ? (
              <>
                <View style={styles.fbModalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalTitle}>Order {selectedFeedback.bill_number}</Text>
                    <Text style={styles.fbModalMeta}>
                      {selectedFeedback.customer_name} · {new Date(selectedFeedback.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.fbCloseIcon}
                    onPress={() => setSelectedFeedback(null)}>
                    <Ionicons name="close" size={20} color={Colors.dark} />
                  </TouchableOpacity>
                </View>

                <View style={styles.fbRatingBox}>
                  <Text style={styles.feedbackStars}>{`${selectedFeedback.rating}/5`}</Text>
                  {selectedFeedback.comment ? (
                    <Text style={styles.fbCommentText}>“{selectedFeedback.comment}”</Text>
                  ) : null}
                </View>

                <Text style={styles.fieldLabel}>Ordered Items</Text>
                <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator={false}>
                  {selectedItemsLoading ? (
                    <ActivityIndicator color={Colors.primary} style={{ marginVertical: 24 }} />
                  ) : selectedItemsError ? (
                    <Text style={styles.fbEmptyText}>{selectedItemsError}</Text>
                  ) : selectedItems.length > 0 ? (
                    selectedItems.map((item, idx) => (
                      <View key={`${item.id || idx}`} style={styles.fbItemRow}>
                        <View style={{ flex: 1, paddingRight: 10 }}>
                          <Text style={styles.fbItemName}>{item.name || item.item_name || 'Item'}</Text>
                          {item.category ? (
                            <Text style={styles.fbItemCat}>{item.category}</Text>
                          ) : null}
                        </View>
                        <Text style={styles.fbItemQty}>× {item.quantity}</Text>
                        <Text style={styles.fbItemPrice}>
                          ₹{(Number(item.price || 0) * Number(item.quantity || 0)).toFixed(2)}
                        </Text>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.fbEmptyText}>
                      No ordered items found for this bill.
                    </Text>
                  )}
                </ScrollView>

                <View style={styles.fbTotalRow}>
                  <Text style={styles.fbTotalLabel}>Order Total</Text>
                  <Text style={styles.fbTotalVal}>
                    ₹{Number(selectedFeedback.total_amount || 0).toFixed(2)}
                  </Text>
                </View>

                <TouchableOpacity
                  style={[styles.saveBtn, { flex: 0, marginTop: 14, marginBottom: insets.bottom || 8 }]}
                  onPress={() => setSelectedFeedback(null)}>
                  <Text style={styles.saveBtnText}>Close</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
      <ActionMenuModal
        visible={!!menuActionItem}
        title={menuActionItem?.name || ''}
        subtitle={menuActionItem ? `${menuActionItem.category || 'Menu'} · ₹${menuActionItem.price}` : ''}
        meta={menuActionItem ? (menuActionItem.is_available ? 'Status: Available on live menu' : 'Status: Turned off (hidden)') : ''}
        onClose={() => setMenuActionItem(null)}
        actions={menuActionItem ? [
          {
            label: menuActionItem.is_available ? 'Turn Off' : 'Turn On',
            description: menuActionItem.is_available ? 'Hide from customer menu' : 'Make available for ordering',
            icon: menuActionItem.is_available ? 'pause' : 'play',
            tone: menuActionItem.is_available ? 'default' : 'success',
            onPress: () => toggleItem(menuActionItem.id),
          },
          {
            label: 'Edit Item',
            description: 'Update name, price, category, or description',
            icon: 'edit',
            onPress: () => openEditItem(menuActionItem),
          },
          {
            label: 'Delete Item',
            description: 'Remove this item permanently',
            icon: 'trash',
            tone: 'danger',
            onPress: () => deleteItem(menuActionItem),
          },
        ] : []}
      />
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { backgroundColor: Colors.hero, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { fontSize: 18, color: Colors.white, fontWeight: 'bold' },
  logoutBtn: { backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 10, padding: 8 },
  logoutText: { color: Colors.white, fontSize: 13 },
  quickActions: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.pale, flexGrow: 0, flexShrink: 0 },
  quickActionsContent: { paddingHorizontal: 12, paddingVertical: 12, gap: 10, alignItems: 'center' },
  quickBtn: { width: 92, height: 92, backgroundColor: Colors.pale, borderRadius: 14, alignItems: 'center', justifyContent: 'center', padding: 8 },
  quickBtnIcon: { fontSize: 22 },
  quickBtnText: { fontSize: 12, color: Colors.dark, fontWeight: '600', marginTop: 6, textAlign: 'center' },
  tabs: { flexDirection: 'row', backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.pale },
  tab: { flex: 1, padding: 14, alignItems: 'center' },
  activeTab: { flex: 1, padding: 14, alignItems: 'center', borderBottomWidth: 3, borderBottomColor: Colors.primary },
  tabText: { color: Colors.subtext, fontSize: 15 },
  activeTabText: { color: Colors.primary, fontSize: 15, fontWeight: 'bold' },
  body: { flex: 1, padding: 16 },
  toggleAllBar: { backgroundColor: Colors.white, borderRadius: 14, padding: 16, marginBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', elevation: 2 },
  toggleAllTitle: { fontSize: 16, fontWeight: 'bold', color: Colors.dark },
  toggleAllBtns: { flexDirection: 'row', gap: 8 },
  turnOnBtn: { backgroundColor: '#4caf50', borderRadius: 10, padding: 10 },
  turnOnText: { color: Colors.white, fontWeight: 'bold', fontSize: 13 },
  turnOffBtn: { backgroundColor: '#e53935', borderRadius: 10, padding: 10 },
  turnOffText: { color: Colors.white, fontWeight: 'bold', fontSize: 13 },
  inlineBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  menuCard: { backgroundColor: Colors.white, borderRadius: 14, padding: 16, marginBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', elevation: 2 },
  menuCardInfo: { flex: 1 },
  menuItemName: { fontSize: 15, fontWeight: '600', marginBottom: 4, color: Colors.dark },
  menuItemCat: { fontSize: 13, color: Colors.subtext },
  menuCardActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addItemBtn: { backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginBottom: 14 },
  filterInput: {
    backgroundColor: Colors.white,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
    color: Colors.dark,
    marginBottom: 10,
  },
  catRow: { gap: 8, marginBottom: 12 },
  catChip: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  catChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  catChipText: { fontSize: 12, fontWeight: '600', color: Colors.subtext },
  catChipTextActive: { color: Colors.white },
  fbDateRow: { flexDirection: 'row', gap: 8, marginBottom: 12, alignItems: 'center' },
  resetFilterBtn: { backgroundColor: Colors.pale, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  resetFilterText: { fontSize: 12.5, fontWeight: '700', color: Colors.primary },
  addItemBtnText: { color: Colors.white, fontWeight: 'bold', fontSize: 14 },
  smallBtn: { backgroundColor: Colors.medium, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  smallBtnDanger: { backgroundColor: '#e53935', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  smallBtnText: { color: Colors.white, fontSize: 11, fontWeight: 'bold' },
  orderCard: { backgroundColor: Colors.white, borderRadius: 14, padding: 16, marginBottom: 10, elevation: 2 },
  orderCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  billNo: { fontSize: 16, fontWeight: 'bold', color: Colors.dark },
  statusBadge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20 },
  statusText: { color: Colors.white, fontSize: 12, fontWeight: 'bold' },
  customerName: { fontSize: 14, color: Colors.subtext, marginBottom: 8 },
  orderCardBottom: { flexDirection: 'row', justifyContent: 'space-between' },
  orderTotal: { fontSize: 16, fontWeight: 'bold', color: Colors.primary },
  orderDate: { fontSize: 12, color: Colors.subtext },

  // Feedback tab
  fbToggleRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  fbToggleBtn: {
    flex: 1,
    backgroundColor: Colors.white,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  fbToggleBtnActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  fbToggleText: { fontSize: 13, fontWeight: '700', color: Colors.subtext },
  fbToggleTextActive: { color: Colors.white },
  feedbackSummaryCard: { backgroundColor: Colors.white, borderRadius: 14, padding: 24, alignItems: 'center', marginBottom: 16, elevation: 2 },
  feedbackAvg: { fontSize: 32, fontWeight: 'bold', color: Colors.primary },
  feedbackTotal: { fontSize: 13, color: Colors.subtext, marginTop: 4 },
  feedbackStars: { fontSize: 13 },
  peakRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  peakHour: { width: 40, fontSize: 12, color: Colors.dark },
  peakBarBg: { flex: 1, backgroundColor: Colors.pale, borderRadius: 4, height: 20 },
  peakBar: { backgroundColor: Colors.primary, borderRadius: 4, height: 20 },
  peakCount: { width: 30, fontSize: 12, color: Colors.subtext, textAlign: 'right' },

  // Add/Edit item modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: Colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, maxHeight: '85%' },
  modalTitle: { fontSize: 19, fontWeight: 'bold', color: Colors.dark, marginBottom: 14 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: Colors.primary, marginBottom: 6, marginTop: 12 },
  input: { borderWidth: 1.5, borderColor: Colors.pale, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: Colors.dark, backgroundColor: '#fafafa' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 20, marginBottom: 10 },
  cancelBtn: { flex: 1, backgroundColor: Colors.pale, borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  cancelBtnText: { color: Colors.primary, fontWeight: 'bold', fontSize: 15 },
  saveBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  saveBtnText: { color: Colors.white, fontWeight: 'bold', fontSize: 15 },

  // Feedback bill link & order items modal
  billLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: Colors.pale,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  billLinkText: { fontSize: 14, fontWeight: '800', color: Colors.primary },
  fbModalHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 10 },
  fbModalMeta: { fontSize: 13, color: Colors.subtext, marginTop: -8 },
  fbCloseIcon: { padding: 6, borderRadius: 999, backgroundColor: Colors.surface },
  fbRatingBox: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  fbCommentText: { fontSize: 13.5, color: Colors.dark, marginTop: 6, fontStyle: 'italic' },
  fbItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.pale,
  },
  fbItemName: { fontSize: 14.5, fontWeight: '700', color: Colors.dark },
  fbItemCat: { fontSize: 12, color: Colors.subtext, marginTop: 2 },
  fbItemQty: { fontSize: 13.5, fontWeight: '700', color: Colors.medium, marginRight: 14 },
  fbItemPrice: { fontSize: 14, fontWeight: '700', color: Colors.dark, minWidth: 70, textAlign: 'right' },
  fbEmptyText: { fontSize: 13.5, color: Colors.subtext, textAlign: 'center', paddingVertical: 18 },
  fbTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1.5,
    borderTopColor: Colors.border,
    paddingTop: 12,
    marginTop: 6,
  },
  fbTotalLabel: { fontSize: 14, fontWeight: '700', color: Colors.subtext },
  fbTotalVal: { fontSize: 17, fontWeight: '800', color: Colors.primary },
});
