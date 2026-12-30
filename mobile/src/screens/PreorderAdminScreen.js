import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, StatusBar, Modal, TextInput, Alert, Platform
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import API from '../api';
import { Colors } from '../colors';
import AdminShell from '../components/AdminShell';
import ActionMenuModal, { KebabButton } from '../components/ActionMenu';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MEAL_TYPES = ['Breakfast', 'Lunch', 'Snacks', 'Dinner'];

// The backend's preorder_start / preorder_end / live_start / live_end columns are
// naive `timestamp` values holding IST wall-clock, and the cron compares them to
// `now() AT TIME ZONE 'Asia/Kolkata'`. The API serialises them with a trailing
// "Z" only because the server runs in UTC — the digits ARE the intended IST
// wall-clock. So the form value is just those digits: never apply a timezone
// offset on read or on write, or the stored window shifts by 5.5h.
const toFormValue = (value) => (value ? String(value).slice(0, 16) : '');
const toFormDate = (value) => (value ? String(value).slice(0, 10) : '');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Render a "YYYY-MM-DD[THH:mm...]" wall-clock string for display without letting
// the device timezone move it.
const fmtWallClock = (str) => {
  if (!str) return '';
  const [datePart, timePart] = String(str).slice(0, 16).split('T');
  const [y, mo, d] = datePart.split('-');
  if (!y || !mo || !d) return String(str);
  const label = `${d} ${MONTHS[Number(mo) - 1] || mo} ${y}`;
  return timePart ? `${label}, ${timePart}` : label;
};

export default function PreorderAdminScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [groups, setGroups] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [preorders, setPreorders] = useState([]);
  const [tab, setTab] = useState('groups');
  const [groupSearch, setGroupSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive' | 'live'
  const [itemSearch, setItemSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [groupActionItem, setGroupActionItem] = useState(null);
  const [showItems, setShowItems] = useState(null);
  const [groupItems, setGroupItems] = useState([]);
  const [editGroup, setEditGroup] = useState(null);
  const [editItemWindow, setEditItemWindow] = useState(null);
  const [itemWinForm, setItemWinForm] = useState({
    item_type: 'regular',
    preorder_available: false,
    preorder_start: '',
    preorder_end: '',
    pickup_date: '',
    pickup_slot: '',
  });
  const [showPicker, setShowPicker] = useState(false);
  const [pickerField, setPickerField] = useState(null);
  const [pickerMode, setPickerMode] = useState('date');
  const [tempDate, setTempDate] = useState(null);
  const [iosPickerDate, setIosPickerDate] = useState(new Date());
  const [form, setForm] = useState({
    name: '',
    day_of_week: 'Monday',
    meal_slot: 'Lunch',
    preorder_start: '',
    preorder_end: '',
    pickup_date: '',
    pickup_slot: 'Lunch',
    live_start: '',
    live_end: '',
  });

  useEffect(() => {
    fetchGroups();
    fetchMenuItems();
    fetchPreorders();
  }, []);

  const fetchGroups = async () => {
    const res = await API.get('/preorder-groups');
    setGroups(res.data);
  };

  const fetchMenuItems = async () => {
    const res = await API.get('/menu/admin');
    setMenuItems(res.data);
  };

  const fetchPreorders = async () => {
    const res = await API.get('/preorder/all');
    setPreorders(res.data);
  };

  const fetchGroupItems = async (groupId) => {
    const res = await API.get(`/preorder-groups/${groupId}/items`);
    setGroupItems(res.data);
  };

  const openItems = async (group) => {
    setShowItems(group);
    await fetchGroupItems(group.id);
  };

  const openPicker = (field, mode) => {
    setPickerField(field);
    if (Platform.OS === 'ios') {
      // iOS uses a single inline datetime spinner in a modal, seeded with the
      // field's current value (parsed as device-local wall-clock).
      const existing = form[field];
      let seed = new Date();
      if (existing) {
        const parsed = new Date(field === 'pickup_date' ? `${existing}T00:00` : existing);
        if (!isNaN(parsed.getTime())) seed = parsed;
      }
      setIosPickerDate(seed);
      setShowPicker(true);
      return;
    }
    // Android: two-step (date, then time) native dialogs, driven by onPickerChange.
    setPickerMode('date');
    setTempDate(null);
    setShowPicker(true);
  };

  // iOS "Done" — write the spinner's value back into the form in the same
  // string shape the Android path and the backend expect. The picker runs in the
  // device's local zone; admins operate on-site (IST), so the local wall-clock
  // components are the IST wall-clock the backend stores.
  const confirmIosPicker = () => {
    if (!iosPickerDate) { setShowPicker(false); return; }
    const d = iosPickerDate;
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    if (pickerField === 'pickup_date') {
      setForm({ ...form, pickup_date: `${year}-${month}-${day}` });
    } else {
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      setForm({ ...form, [pickerField]: `${year}-${month}-${day}T${hours}:${minutes}` });
    }
    setShowPicker(false);
  };

  const onPickerChange = (event, selectedDate) => {
  if (event.type === 'dismissed') {
    setShowPicker(false);
    return;
  }
  if (!selectedDate) { setShowPicker(false); return; }

  if (pickerField === 'pickup_date') {
    // For date only - format as YYYY-MM-DD in local time
    const year = selectedDate.getFullYear();
    const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
    const day = String(selectedDate.getDate()).padStart(2, '0');
    setForm({...form, pickup_date: `${year}-${month}-${day}`});
    setShowPicker(false);
  } else if (pickerMode === 'date') {
    setTempDate(selectedDate);
    setPickerMode('time');
  } else if (pickerMode === 'time') {
    const combined = new Date(tempDate);
    combined.setHours(selectedDate.getHours());
    combined.setMinutes(selectedDate.getMinutes());
    combined.setSeconds(0);

    // Format in local time instead of UTC
    const year = combined.getFullYear();
    const month = String(combined.getMonth() + 1).padStart(2, '0');
    const day = String(combined.getDate()).padStart(2, '0');
    const hours = String(combined.getHours()).padStart(2, '0');
    const minutes = String(combined.getMinutes()).padStart(2, '0');
    const localStr = `${year}-${month}-${day}T${hours}:${minutes}`;

    setForm({...form, [pickerField]: localStr});
    setShowPicker(false);
    setTempDate(null);
  }
};

  const saveGroup = async () => {
    if (!form.name) return Alert.alert('Error', 'Group name is required');
    try {
      // Send the wall-clock strings exactly as entered — the backend stores them
      // verbatim as IST wall-clock. Converting to UTC here would shift every
      // window 5.5h and break the live-menu cron.
      if (editGroup) {
        await API.put(`/preorder-groups/${editGroup.id}`, form);
      } else {
        await API.post('/preorder-groups', form);
      }
      setShowForm(false);
      setEditGroup(null);
      setForm({ name: '', day_of_week: 'Monday', meal_slot: 'Lunch', preorder_start: '', preorder_end: '', pickup_date: '', pickup_slot: 'Lunch', live_start: '', live_end: '' });
      fetchGroups();
    } catch {
      Alert.alert('Error', 'Failed to save group');
    }
  };

  const toggleGroup = async (id) => {
    await API.patch(`/preorder-groups/${id}/toggle`);
    fetchGroups();
  };

  const deleteGroup = async (id) => {
    Alert.alert('Delete', 'Delete this group?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await API.delete(`/preorder-groups/${id}`);
        fetchGroups();
      }},
    ]);
  };

  const addItem = async (menuItemId) => {
    await API.post(`/preorder-groups/${showItems.id}/items`, { menu_item_id: menuItemId });
    fetchGroupItems(showItems.id);
  };

  const removeItem = async (menuItemId) => {
    await API.delete(`/preorder-groups/${showItems.id}/items/${menuItemId}`);
    fetchGroupItems(showItems.id);
  };

  const openEdit = (group) => {
    setEditGroup(group);
    setForm({
      name: group.name,
      day_of_week: group.day_of_week,
      meal_slot: group.meal_slot,
      preorder_start: toFormValue(group.preorder_start),
      preorder_end: toFormValue(group.preorder_end),
      pickup_date: toFormDate(group.pickup_date),
      pickup_slot: group.pickup_slot || 'Lunch',
      live_start: toFormValue(group.live_start),
      live_end: toFormValue(group.live_end),
    });
    setShowForm(true);
  };

  const groupItemIds = groupItems.map(i => i.id);
  const availableItems = menuItems.filter(
    i => !groupItemIds.includes(i.id) && `${i.name} ${i.category || ''}`.toLowerCase().includes(itemSearch.toLowerCase())
  );
  const filteredGroups = groups.filter((g) => {
    const q = groupSearch.trim().toLowerCase();
    const matchesQ = !q || `${g.name} ${g.day_of_week} ${g.meal_slot}`.toLowerCase().includes(q);
    if (!matchesQ) return false;
    if (statusFilter === 'active') return !!g.is_active;
    if (statusFilter === 'inactive') return !g.is_active;
    if (statusFilter === 'live') return !!g.live_active;
    return true;
  });

  const statusColor = (s) => {
    if (s === 'pending') return '#ff9800';
    if (s === 'preparing') return Colors.medium;
    if (s === 'ready') return '#4caf50';
    return '#9e9e9e';
  };

  const formatDateTime = (str) => (str ? fmtWallClock(str) : 'Select date & time');
  const formatDate = (str) => (str ? fmtWallClock(str) : 'Select date');

  const toggleItemPreorder = async (id) => {
    try {
      await API.patch(`/preorder/menu/${id}/toggle`);
      fetchMenuItems();
    } catch {
      Alert.alert('Error', 'Failed to update item');
    }
  };

  const openItemWindow = (item) => {
    setEditItemWindow(item);
    setItemWinForm({
      item_type: item.item_type || 'regular',
      preorder_available: !!item.preorder_available,
      preorder_start: toFormValue(item.preorder_start).replace('T', ' '),
      preorder_end: toFormValue(item.preorder_end).replace('T', ' '),
      pickup_date: toFormDate(item.pickup_date),
      pickup_slot: item.pickup_slot || '',
    });
  };

  const saveItemWindow = async () => {
    if (!editItemWindow) return;
    try {
      await API.patch(`/preorder/menu/${editItemWindow.id}/window`, {
        ...itemWinForm,
        preorder_start: itemWinForm.preorder_start ? itemWinForm.preorder_start.replace(' ', 'T') : '',
        preorder_end: itemWinForm.preorder_end ? itemWinForm.preorder_end.replace(' ', 'T') : '',
      });
      setEditItemWindow(null);
      fetchMenuItems();
      Alert.alert('Saved', 'Preorder window updated!');
    } catch {
      Alert.alert('Error', 'Failed to save preorder window');
    }
  };

  const activeGroupsCount = groups.filter((g) => g.is_active).length;
  const liveGroupsCount = groups.filter((g) => g.live_active).length;
  const totalGroupItems = groups.reduce((sum, g) => sum + Number(g.item_count || 0), 0);

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="PreorderAdmin"
      title="Pre-order Groups"
      subtitle="Groups, Windows & Orders"
      headerRight={(
        <TouchableOpacity style={[styles.addBtn, { flexDirection: 'row', alignItems: 'center', gap: 4 }]} onPress={() => { setEditGroup(null); setShowForm(true); }}>
          <Ionicons name="add" size={16} color={Colors.white} />
          <Text style={styles.addBtnText}>New</Text>
        </TouchableOpacity>
      )}>

      <View style={styles.tabs}>
        <TouchableOpacity style={tab === 'groups' ? styles.activeTab : styles.tab} onPress={() => setTab('groups')}>
          <Text style={tab === 'groups' ? styles.activeTabText : styles.tabText}>Groups</Text>
        </TouchableOpacity>
        <TouchableOpacity style={tab === 'orders' ? styles.activeTab : styles.tab} onPress={() => setTab('orders')}>
          <Text style={tab === 'orders' ? styles.activeTabText : styles.tabText}>Orders</Text>
        </TouchableOpacity>
        <TouchableOpacity style={tab === 'items' ? styles.activeTab : styles.tab} onPress={() => setTab('items')}>
          <Text style={tab === 'items' ? styles.activeTabText : styles.tabText}>Item Windows</Text>
        </TouchableOpacity>
      </View>

      {tab === 'groups' && (
        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          <View style={styles.statsGrid}>
            <View style={styles.statMini}>
              <Text style={styles.statMiniVal}>{groups.length}</Text>
              <Text style={styles.statMiniLbl}>Total Groups</Text>
            </View>
            <View style={styles.statMini}>
              <Text style={styles.statMiniVal}>{activeGroupsCount}</Text>
              <Text style={styles.statMiniLbl}>Active</Text>
            </View>
            <View style={styles.statMini}>
              <Text style={[styles.statMiniVal, { color: '#2e7d32' }]}>{liveGroupsCount}</Text>
              <Text style={styles.statMiniLbl}>Live Now</Text>
            </View>
            <View style={styles.statMini}>
              <Text style={styles.statMiniVal}>{totalGroupItems}</Text>
              <Text style={styles.statMiniLbl}>Total Items</Text>
            </View>
          </View>
          <TextInput
            style={styles.searchInput}
            placeholder="Search groups by name, day, or slot..."
            placeholderTextColor={Colors.light}
            value={groupSearch}
            onChangeText={setGroupSearch}
          />
          <View style={styles.filterRow}>
            {['all', 'active', 'live', 'inactive'].map((st) => (
              <TouchableOpacity
                key={st}
                style={[styles.filterChip, statusFilter === st && styles.filterChipActive]}
                onPress={() => setStatusFilter(st)}>
                <Text style={[styles.filterChipText, statusFilter === st && styles.filterChipTextActive]}>
                  {st.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {filteredGroups.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="cube-outline" size={44} color={Colors.light} style={{ marginBottom: 10 }} />
              <Text style={styles.emptyText}>No matching groups</Text>
              <Text style={styles.emptySub}>Tap + New to create a group</Text>
            </View>
          ) : (
            filteredGroups.map(group => (
              <View key={group.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{flex: 1}}>
                    <Text style={styles.groupName}>{group.name}</Text>
                    <Text style={styles.groupInfo}>{group.day_of_week} · {group.meal_slot}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={[styles.statusBadge, {backgroundColor: group.is_active ? '#4caf50' : '#e53935'}]}>
                      <Text style={styles.statusText}>{group.is_active ? 'Active' : 'Inactive'}</Text>
                    </View>
                    <KebabButton
                      accessibilityLabel={`Actions for ${group.name}`}
                      onPress={() => setGroupActionItem(group)}
                    />
                  </View>
                </View>
                {!!group.pickup_date && (
                  <Text style={styles.pickupInfo}>Pickup: {fmtWallClock(group.pickup_date)}</Text>
                )}
                {!!group.preorder_start && (
                  <Text style={styles.windowInfo}>
                    Pre-order: {fmtWallClock(group.preorder_start)} → {fmtWallClock(group.preorder_end)}
                  </Text>
                )}
                {!!group.live_start && (
                  <Text style={styles.liveInfo}>
                    Live: {fmtWallClock(group.live_start)} → {fmtWallClock(group.live_end)}
                    {group.live_active ? ' · LIVE NOW' : ''}
                  </Text>
                )}
                <Text style={styles.itemCount}>{group.item_count || 0} items</Text>
              </View>
            ))
          )}
          <View style={{height: insets.bottom + 20}} />
        </ScrollView>
      )}

      {tab === 'orders' && (
        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          {preorders.map(order => (
            <View key={order.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.billNo}>#{order.bill_number}</Text>
                <View style={[styles.statusBadge, {backgroundColor: statusColor(order.status)}]}>
                  <Text style={styles.statusText}>{order.status}</Text>
                </View>
              </View>
              <Text style={styles.groupInfo}>{order.customer_name}</Text>
              {!!order.slot_name && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name="time-outline" size={13} color={Colors.subtext} />
                  <Text style={styles.pickupInfo}>{order.slot_name}</Text>
                </View>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="calendar-outline" size={13} color={Colors.subtext} />
                <Text style={styles.pickupInfo}>{fmtWallClock(order.pickup_date)}</Text>
              </View>
              <View style={styles.cardBottom}>
                <Text style={styles.orderTotal}>₹{order.total_amount}</Text>
                <Text style={styles.orderDate}>{new Date(order.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</Text>
              </View>
            </View>
          ))}
          <View style={{height: insets.bottom + 20}} />
        </ScrollView>
      )}

      {/* Create/Edit Group Modal */}
      <Modal visible={showForm} animationType="slide">
        <View style={[styles.modal, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{editGroup ? 'Edit Group' : 'New Group'}</Text>
            <TouchableOpacity onPress={() => { setShowForm(false); setEditGroup(null); }}>
              <Ionicons name="close" size={20} color={Colors.subtext} />
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">

            <Text style={styles.label}>Group Name</Text>
            <TextInput style={styles.input} placeholder="e.g. Monday Lunch Special"
              placeholderTextColor={Colors.light}
              value={form.name} onChangeText={v => setForm({...form, name: v})} />

            <Text style={styles.label}>Day of Week</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom: 16}}>
              <View style={{flexDirection: 'row', gap: 8}}>
                {DAYS.map(d => (
                  <TouchableOpacity key={d}
                    style={[styles.optionChip, form.day_of_week === d && styles.optionChipActive]}
                    onPress={() => setForm({...form, day_of_week: d})}>
                    <Text style={[styles.optionChipText, form.day_of_week === d && styles.optionChipTextActive]}>
                      {d.slice(0, 3)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <Text style={styles.label}>Meal Type</Text>
            <View style={{flexDirection: 'row', gap: 8, marginBottom: 16}}>
              {MEAL_TYPES.map(m => (
                <TouchableOpacity key={m}
                  style={[styles.optionChip, form.meal_slot === m && styles.optionChipActive]}
                  onPress={() => setForm({...form, meal_slot: m, pickup_slot: m})}>
                  <Text style={[styles.optionChipText, form.meal_slot === m && styles.optionChipTextActive]}>{m}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.sectionBox}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <Ionicons name="cube-outline" size={16} color={Colors.primary} />
                <Text style={[styles.sectionBoxTitle, { marginBottom: 0 }]}>Pre-order Settings</Text>
              </View>

              <Text style={styles.label}>Pre-order Window Start</Text>
              <TouchableOpacity style={styles.dateBtn} onPress={() => openPicker('preorder_start', 'datetime')}>
                <Text style={styles.dateBtnText}>{formatDateTime(form.preorder_start)}</Text>
                <Ionicons name="calendar-outline" size={16} color={Colors.primary} />
              </TouchableOpacity>

              <Text style={styles.label}>Pre-order Window End</Text>
              <TouchableOpacity style={styles.dateBtn} onPress={() => openPicker('preorder_end', 'datetime')}>
                <Text style={styles.dateBtnText}>{formatDateTime(form.preorder_end)}</Text>
                <Ionicons name="calendar-outline" size={16} color={Colors.primary} />
              </TouchableOpacity>

              <Text style={styles.label}>Pickup Date</Text>
              <TouchableOpacity style={styles.dateBtn} onPress={() => openPicker('pickup_date', 'date')}>
                <Text style={styles.dateBtnText}>{formatDate(form.pickup_date)}</Text>
                <Ionicons name="calendar-outline" size={16} color={Colors.primary} />
              </TouchableOpacity>
            </View>

            <View style={styles.sectionBox}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <Ionicons name="radio-button-on-outline" size={16} color={Colors.success} />
                <Text style={[styles.sectionBoxTitle, { marginBottom: 0 }]}>Live Counter Menu Timing</Text>
              </View>

              <Text style={styles.label}>Live Menu Start</Text>
              <TouchableOpacity style={styles.dateBtn} onPress={() => openPicker('live_start', 'datetime')}>
                <Text style={styles.dateBtnText}>{formatDateTime(form.live_start)}</Text>
                <Ionicons name="calendar-outline" size={16} color={Colors.primary} />
              </TouchableOpacity>

              <Text style={styles.label}>Live Menu End</Text>
              <TouchableOpacity style={styles.dateBtn} onPress={() => openPicker('live_end', 'datetime')}>
                <Text style={styles.dateBtnText}>{formatDateTime(form.live_end)}</Text>
                <Ionicons name="calendar-outline" size={16} color={Colors.primary} />
              </TouchableOpacity>
              <Text style={styles.hint}>Items turn ON/OFF automatically based on this timing</Text>
            </View>

            <TouchableOpacity style={styles.saveBtn} onPress={saveGroup}>
              <Text style={styles.saveBtnText}>{editGroup ? 'Update Group' : 'Create Group'}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        {!!showPicker && Platform.OS === 'android' && (
          <DateTimePicker
            value={tempDate || new Date()}
            mode={pickerMode}
            display="default"
            onChange={onPickerChange}
          />
        )}

        {!!showPicker && Platform.OS === 'ios' && (
          <Modal transparent animationType="fade" visible onRequestClose={() => setShowPicker(false)}>
            <View style={styles.iosPickerBackdrop}>
              <View style={[styles.iosPickerSheet, { paddingBottom: insets.bottom + 12 }]}>
                <View style={styles.iosPickerBar}>
                  <TouchableOpacity onPress={() => setShowPicker(false)}>
                    <Text style={styles.iosPickerCancel}>Cancel</Text>
                  </TouchableOpacity>
                  <Text style={styles.iosPickerTitle}>
                    {pickerField === 'pickup_date' ? 'Pickup Date' : 'Select Date & Time'}
                  </Text>
                  <TouchableOpacity onPress={confirmIosPicker}>
                    <Text style={styles.iosPickerDone}>Done</Text>
                  </TouchableOpacity>
                </View>
                <DateTimePicker
                  value={iosPickerDate}
                  mode={pickerField === 'pickup_date' ? 'date' : 'datetime'}
                  display="spinner"
                  themeVariant="light"
                  onChange={(_event, selectedDate) => {
                    if (selectedDate) setIosPickerDate(selectedDate);
                  }}
                  style={styles.iosPicker}
                />
              </View>
            </View>
          </Modal>
        )}
      </Modal>

      {/* Manage Items Modal */}
      <Modal visible={!!showItems} animationType="slide">
        <View style={[styles.modal, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.modalHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <Ionicons name="create-outline" size={18} color={Colors.primary} />
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>{showItems?.name}</Text>
            </View>
            <TouchableOpacity onPress={() => setShowItems(null)}>
              <Ionicons name="close" size={20} color={Colors.subtext} />
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.modalBody}>
            <Text style={styles.subTitle}>Current Items ({groupItems.length})</Text>
            {groupItems.map(item => (
              <View key={item.id} style={styles.itemRow}>
                <Text style={styles.itemRowName}>{item.name} — ₹{item.price}</Text>
                <TouchableOpacity style={styles.removeBtn} onPress={() => removeItem(item.id)}>
                  <Text style={styles.removeBtnText}>Remove</Text>
                </TouchableOpacity>
              </View>
            ))}

            <Text style={[styles.subTitle, {marginTop: 20}]}>Add Items</Text>
            <TextInput
              style={styles.searchInput}
              placeholder="Search menu items to add..."
              placeholderTextColor={Colors.light}
              value={itemSearch}
              onChangeText={setItemSearch}
            />
            {availableItems.map(item => (
              <View key={item.id} style={styles.itemRow}>
                <Text style={styles.itemRowName}>{item.name} — ₹{item.price}</Text>
                <TouchableOpacity style={styles.addItemBtn} onPress={() => addItem(item.id)}>
                  <Text style={styles.addItemBtnText}>+ Add</Text>
                </TouchableOpacity>
              </View>
            ))}
            {availableItems.length === 0 && <Text style={styles.emptySub}>All items added</Text>}
          </ScrollView>
        </View>
      </Modal>

      {tab === 'items' && (
        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          {menuItems.map((item) => (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.groupName}>{item.name}</Text>
                  <Text style={styles.groupInfo}>{item.category} · ₹{item.price}</Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: item.preorder_available ? '#4caf50' : '#9e9e9e' }]}>
                  <Text style={styles.statusText}>{item.preorder_available ? 'Pre-order ON' : 'OFF'}</Text>
                </View>
              </View>
              {item.pickup_date ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name="calendar-outline" size={13} color={Colors.subtext} />
                  <Text style={styles.pickupInfo}>Pickup: {fmtWallClock(item.pickup_date)} · {item.pickup_slot || '-'}</Text>
                </View>
              ) : null}
              <View style={styles.cardActions}>
                <TouchableOpacity style={styles.actionBtn} onPress={() => openItemWindow(item)}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Ionicons name="timer-outline" size={14} color={Colors.white} />
                    <Text style={styles.actionBtnText}>Window</Text>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: item.preorder_available ? '#e53935' : '#4caf50' }]}
                  onPress={() => toggleItemPreorder(item.id)}>
                  <Text style={styles.actionBtnText}>{item.preorder_available ? 'Disable' : 'Enable'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
          <View style={{ height: insets.bottom + 20 }} />
        </ScrollView>
      )}

      {/* Item Preorder Window Modal */}
      <Modal visible={!!editItemWindow} animationType="slide" transparent onRequestClose={() => setEditItemWindow(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(11,45,51,0.55)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: Colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: insets.bottom + 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="timer-outline" size={18} color={Colors.primary} />
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>{editItemWindow?.name}</Text>
            </View>
            <Text style={styles.groupInfo}>Preorder Start (YYYY-MM-DD HH:MM)</Text>
            <TextInput
              style={[styles.searchInput, { marginTop: 4 }]}
              value={itemWinForm.preorder_start}
              onChangeText={(v) => setItemWinForm((f) => ({ ...f, preorder_start: v }))}
              placeholder="2026-12-18 08:00"
              placeholderTextColor={Colors.light}
            />
            <Text style={styles.groupInfo}>Preorder End (YYYY-MM-DD HH:MM)</Text>
            <TextInput
              style={[styles.searchInput, { marginTop: 4 }]}
              value={itemWinForm.preorder_end}
              onChangeText={(v) => setItemWinForm((f) => ({ ...f, preorder_end: v }))}
              placeholder="2026-12-18 20:00"
              placeholderTextColor={Colors.light}
            />
            <Text style={styles.groupInfo}>Pickup Date (YYYY-MM-DD)</Text>
            <TextInput
              style={[styles.searchInput, { marginTop: 4 }]}
              value={itemWinForm.pickup_date}
              onChangeText={(v) => setItemWinForm((f) => ({ ...f, pickup_date: v }))}
              placeholder="2026-12-19"
              placeholderTextColor={Colors.light}
            />
            <Text style={styles.groupInfo}>Pickup Slot</Text>
            <TextInput
              style={[styles.searchInput, { marginTop: 4 }]}
              value={itemWinForm.pickup_slot}
              onChangeText={(v) => setItemWinForm((f) => ({ ...f, pickup_slot: v }))}
              placeholder="Lunch (12PM - 2PM)"
              placeholderTextColor={Colors.light}
            />
            <View style={styles.cardActions}>
              <TouchableOpacity style={[styles.actionBtn, { backgroundColor: Colors.pale }]} onPress={() => setEditItemWindow(null)}>
                <Text style={[styles.actionBtnText, { color: Colors.primary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actionBtn} onPress={saveItemWindow}>
                <Text style={styles.actionBtnText}>Save Window</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <ActionMenuModal
        visible={!!groupActionItem}
        title={groupActionItem?.name || ''}
        subtitle={groupActionItem ? `${groupActionItem.day_of_week} · ${groupActionItem.meal_slot} · ${groupActionItem.item_count || 0} items` : ''}
        meta={groupActionItem ? (groupActionItem.is_active ? 'Status: Active' : 'Status: Inactive') : ''}
        onClose={() => setGroupActionItem(null)}
        actions={groupActionItem ? [
          {
            label: 'Manage Items',
            description: 'Add or remove menu items in this group',
            icon: 'clipboard',
            onPress: () => openItems(groupActionItem),
          },
          {
            label: 'Edit Group',
            description: 'Update schedule, windows, or name',
            icon: 'edit',
            onPress: () => openEdit(groupActionItem),
          },
          {
            label: groupActionItem.is_active ? 'Deactivate Group' : 'Activate Group',
            icon: groupActionItem.is_active ? 'pause' : 'play',
            tone: groupActionItem.is_active ? 'default' : 'success',
            onPress: () => toggleGroup(groupActionItem.id),
          },
          {
            label: 'Delete Group',
            description: 'Remove this pre-order group permanently',
            icon: 'trash',
            tone: 'danger',
            onPress: () => deleteGroup(groupActionItem.id),
          },
        ] : []}
      />
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { backgroundColor: Colors.hero, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backBtn: { backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 10, padding: 8 },
  statsGrid: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  statMini: {
    flex: 1,
    backgroundColor: Colors.white,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statMiniVal: { fontSize: 18, fontWeight: '800', color: Colors.primary },
  statMiniLbl: { fontSize: 10, fontWeight: '600', color: Colors.subtext, marginTop: 2, textAlign: 'center' },
  searchInput: {
    backgroundColor: Colors.white,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: Colors.dark,
    marginBottom: 10,
  },
  filterRow: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  filterChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterChipText: { fontSize: 11, fontWeight: '700', color: Colors.subtext },
  filterChipTextActive: { color: Colors.white },
  backText: { color: Colors.white, fontSize: 14 },
  headerTitle: { fontSize: 18, color: Colors.white, fontWeight: 'bold' },
  addBtn: { backgroundColor: '#4caf50', borderRadius: 10, padding: 8, paddingHorizontal: 14 },
  addBtnText: { color: Colors.white, fontSize: 13, fontWeight: 'bold' },
  tabs: { flexDirection: 'row', backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  tab: { flex: 1, padding: 14, alignItems: 'center' },
  activeTab: { flex: 1, padding: 14, alignItems: 'center', borderBottomWidth: 3, borderBottomColor: Colors.primary },
  tabText: { color: Colors.subtext, fontSize: 14 },
  activeTabText: { color: Colors.primary, fontSize: 14, fontWeight: 'bold' },
  body: { flex: 1, padding: 16 },
  empty: { alignItems: 'center', paddingTop: 60 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyText: { fontSize: 18, color: Colors.dark, fontWeight: 'bold', marginBottom: 8 },
  emptySub: { fontSize: 14, color: Colors.subtext },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: Colors.border, elevation: 2 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  groupName: { fontSize: 16, fontWeight: 'bold', color: Colors.dark, marginBottom: 4 },
  groupInfo: { fontSize: 13, color: Colors.subtext },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  statusText: { color: Colors.white, fontSize: 11, fontWeight: 'bold' },
  pickupInfo: { fontSize: 13, color: Colors.primary, marginBottom: 4 },
  windowInfo: { fontSize: 11, color: Colors.medium, marginBottom: 4 },
  liveInfo: { fontSize: 11, color: '#4caf50', marginBottom: 4 },
  itemCount: { fontSize: 12, color: Colors.subtext, marginBottom: 10 },
  cardActions: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  actionBtn: { backgroundColor: Colors.primary, borderRadius: 8, padding: 8, paddingHorizontal: 12 },
  actionBtnText: { color: Colors.white, fontSize: 12, fontWeight: 'bold' },
  billNo: { fontSize: 16, fontWeight: 'bold', color: Colors.dark },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  orderTotal: { fontSize: 16, fontWeight: 'bold', color: Colors.primary },
  orderDate: { fontSize: 12, color: Colors.subtext },
  modal: { flex: 1, backgroundColor: Colors.white },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.pale },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: Colors.dark, flex: 1 },
  closeBtn: { fontSize: 20, color: Colors.subtext, padding: 4 },
  modalBody: { flex: 1, padding: 20 },
  label: { fontSize: 13, color: Colors.primary, fontWeight: '600', marginBottom: 8, marginTop: 12 },
  input: { borderWidth: 1.5, borderColor: Colors.pale, borderRadius: 12, padding: 12, fontSize: 14, color: Colors.dark, backgroundColor: '#f8fbfc', marginBottom: 4 },
  dateBtn: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1.5, borderColor: Colors.pale, borderRadius: 12, padding: 12, marginBottom: 4, backgroundColor: '#f8fbfc' },
  dateBtnText: { fontSize: 14, color: Colors.dark, flex: 1 },
  sectionBox: { backgroundColor: '#f8fbfc', borderRadius: 12, padding: 16, marginTop: 12, marginBottom: 8, borderWidth: 1, borderColor: Colors.pale },
  sectionBoxTitle: { fontSize: 14, fontWeight: 'bold', color: Colors.dark, marginBottom: 4 },
  hint: { fontSize: 12, color: Colors.subtext, marginTop: 6 },
  optionChip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, borderWidth: 1.5, borderColor: Colors.pale, backgroundColor: Colors.white },
  optionChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  optionChipText: { fontSize: 13, color: Colors.subtext, fontWeight: '500' },
  optionChipTextActive: { color: Colors.white, fontWeight: 'bold' },
  saveBtn: { backgroundColor: Colors.primary, borderRadius: 14, padding: 16, alignItems: 'center', marginTop: 24, marginBottom: 20, elevation: 4 },
  saveBtnText: { color: Colors.white, fontSize: 17, fontWeight: 'bold' },
  subTitle: { fontSize: 15, fontWeight: 'bold', color: Colors.dark, marginBottom: 12 },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderBottomWidth: 1, borderBottomColor: Colors.pale },
  itemRowName: { fontSize: 14, color: Colors.dark, flex: 1 },
  removeBtn: { backgroundColor: '#e53935', borderRadius: 8, padding: 6, paddingHorizontal: 12 },
  removeBtnText: { color: Colors.white, fontSize: 12, fontWeight: 'bold' },
  addItemBtn: { backgroundColor: '#4caf50', borderRadius: 8, padding: 6, paddingHorizontal: 12 },
  addItemBtnText: { color: Colors.white, fontSize: 12, fontWeight: 'bold' },
  iosPickerBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  iosPickerSheet: { backgroundColor: Colors.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 8 },
  iosPickerBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.pale },
  iosPickerTitle: { fontSize: 14, fontWeight: '600', color: Colors.dark },
  iosPickerCancel: { fontSize: 15, color: Colors.subtext },
  iosPickerDone: { fontSize: 15, color: Colors.primary, fontWeight: 'bold' },
  iosPicker: { alignSelf: 'stretch' },
});