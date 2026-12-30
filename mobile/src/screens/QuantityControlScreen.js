import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, StatusBar, TextInput, Modal, Alert
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import AdminShell from '../components/AdminShell';
import AppIcon from '../components/AppIcon';

export default function QuantityControlScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState([]);
  const [editItem, setEditItem] = useState(null);
  const [isUnlimited, setIsUnlimited] = useState(true);
  const [dailyQty, setDailyQty] = useState('');
  const [restock, setRestock] = useState({ item: null, qty: '' });

  useEffect(() => {
    fetchItems();
  }, []);

  const fetchItems = async () => {
    const res = await API.get('/quantity');
    setItems(res.data);
  };

  const openEdit = (item) => {
    setEditItem(item);
    setIsUnlimited(item.is_unlimited !== false);
    setDailyQty(item.daily_quantity ? String(item.daily_quantity) : '');
  };

  const saveQuantity = async () => {
    try {
      await API.patch(`/quantity/${editItem.id}/set`, {
        is_unlimited: isUnlimited,
        daily_quantity: isUnlimited ? null : parseInt(dailyQty),
      });
      setEditItem(null);
      fetchItems();
      Alert.alert('Success', 'Quantity updated!');
    } catch {
      Alert.alert('Error', 'Failed to update');
    }
  };

  const doRestock = async () => {
    if (!restock.qty || parseInt(restock.qty) <= 0) {
      return Alert.alert('Error', 'Enter a valid quantity');
    }
    try {
      await API.patch(`/quantity/${restock.item.id}/restock`, { quantity: parseInt(restock.qty) });
      setRestock({ item: null, qty: '' });
      fetchItems();
      Alert.alert('Success', `Stock added successfully!`);
    } catch {
      Alert.alert('Error', 'Failed to restock');
    }
  };

  const categories = [...new Set(items.map(i => i.category))];

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="QuantityControl"
      title="Quantity Control"
      subtitle="Daily Stock Limits & Restock">

      <View style={styles.infoBar}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <Ionicons name="information-circle-outline" size={16} color={Colors.primary} />
          <Text style={[styles.infoText, { flex: 1 }]}>Set daily limits. Resets at midnight automatically.</Text>
        </View>
      </View>

      <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
        {categories.map(cat => (
          <View key={cat} style={styles.section}>
            <Text style={styles.catTitle}>{cat}</Text>
            {items.filter(i => i.category === cat).map(item => (
              <View key={item.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>{item.name}</Text>
                    <Text style={styles.itemPrice}>₹{item.price}</Text>
                  </View>
                  <View style={styles.cardRight}>
                    <View style={[styles.typeBadge, { backgroundColor: item.is_unlimited !== false ? Colors.medium : Colors.primary, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                      {item.is_unlimited === false && <AppIcon name="box" size={11} color={Colors.white} />}
                      <Text style={styles.typeBadgeText}>{item.is_unlimited !== false ? '∞ Unlimited' : 'Limited'}</Text>
                    </View>
                    <View style={[styles.availBadge, { backgroundColor: item.is_available ? '#4caf50' : '#e53935' }]}>
                      <Text style={styles.availBadgeText}>{item.is_available ? 'Available' : 'Sold Out'}</Text>
                    </View>
                  </View>
                </View>

                {item.is_unlimited === false && (
                  <View style={styles.qtyRow}>
                    <Text style={styles.qtyLabel}>Daily: {item.daily_quantity || '—'}</Text>
                    <Text style={[styles.qtyLabel, {
                      color: item.remaining_quantity === 0 ? '#e53935' : item.remaining_quantity < 10 ? '#ff9800' : '#4caf50'
                    }]}>
                      Remaining: {item.remaining_quantity ?? '—'}
                    </Text>
                  </View>
                )}

                <View style={styles.cardActions}>
                  <TouchableOpacity style={styles.setBtn} onPress={() => openEdit(item)}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Ionicons name="settings-outline" size={13} color={Colors.white} />
                      <Text style={styles.setBtnText}>Set</Text>
                    </View>
                  </TouchableOpacity>
                  {item.is_unlimited === false && !!item.daily_quantity && (
                    <TouchableOpacity style={styles.restockBtn} onPress={() => setRestock({ item, qty: '' })}>
                      <Text style={styles.restockBtnText}>+ Restock</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))}
          </View>
        ))}
        <View style={{ height: insets.bottom + 20 }} />
      </ScrollView>

      {/* Edit Modal */}
      <Modal visible={!!editItem} animationType="slide" transparent>
        <View style={styles.modal}>
          <View style={styles.modalContent}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 6 }}>
              <Ionicons name="settings-outline" size={18} color={Colors.primary} />
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>{editItem?.name}</Text>
            </View>

            <Text style={styles.label}>Select Type:</Text>
            <View style={styles.typeSelector}>
              <TouchableOpacity
                style={[styles.typeOption, isUnlimited && styles.typeOptionActive]}
                onPress={() => setIsUnlimited(true)}>
                <Text style={styles.typeOptionIcon}>∞</Text>
                <Text style={[styles.typeOptionTitle, isUnlimited && { color: Colors.white }]}>Unlimited</Text>
                <Text style={[styles.typeOptionDesc, isUnlimited && { color: Colors.light }]}>Always available</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.typeOption, !isUnlimited && styles.typeOptionActive]}
                onPress={() => setIsUnlimited(false)}>
                <View style={{ marginBottom: 4 }}>
                  <AppIcon name="box" size={22} color={!isUnlimited ? Colors.white : Colors.primary} />
                </View>
                <Text style={[styles.typeOptionTitle, !isUnlimited && { color: Colors.white }]}>Limited</Text>
                <Text style={[styles.typeOptionDesc, !isUnlimited && { color: Colors.light }]}>Set daily qty</Text>
              </TouchableOpacity>
            </View>

            {!isUnlimited && (
              <View>
                <Text style={styles.label}>Daily Quantity</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. 100"
                  placeholderTextColor={Colors.light}
                  keyboardType="numeric"
                  value={dailyQty}
                  onChangeText={setDailyQty}
                />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Ionicons name="time-outline" size={13} color={Colors.subtext} />
                  <Text style={styles.hint}>Resets automatically at midnight</Text>
                </View>
              </View>
            )}

            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.saveBtn} onPress={saveQuantity}>
                <Text style={styles.saveBtnText}>Save</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditItem(null)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Restock Modal */}
      <Modal visible={!!restock.item} animationType="slide" transparent>
        <View style={styles.modal}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>+ Restock — {restock.item?.name}</Text>
            <Text style={styles.hint}>Current remaining: {restock.item?.remaining_quantity}</Text>
            <Text style={styles.label}>Add Quantity</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 50"
              placeholderTextColor={Colors.light}
              keyboardType="numeric"
              value={restock.qty}
              onChangeText={v => setRestock({ ...restock, qty: v })}
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.saveBtn} onPress={doRestock}>
                <Text style={styles.saveBtnText}>Add Stock</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setRestock({ item: null, qty: '' })}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { backgroundColor: Colors.hero, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backBtn: { backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 10, padding: 8 },
  backText: { color: Colors.white, fontSize: 14 },
  headerTitle: { fontSize: 18, color: Colors.white, fontWeight: 'bold' },
  infoBar: { backgroundColor: Colors.primary, padding: 10, paddingHorizontal: 20 },
  infoText: { color: Colors.light, fontSize: 13 },
  body: { flex: 1, padding: 16 },
  section: { marginBottom: 24 },
  catTitle: { fontSize: 16, fontWeight: 'bold', color: Colors.dark, marginBottom: 10 },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border, elevation: 2 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  itemName: { fontSize: 15, fontWeight: '600', color: Colors.dark, marginBottom: 2 },
  itemPrice: { fontSize: 13, color: Colors.subtext },
  cardRight: { alignItems: 'flex-end', gap: 4 },
  typeBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20 },
  typeBadgeText: { color: Colors.white, fontSize: 11, fontWeight: 'bold' },
  availBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20 },
  availBadgeText: { color: Colors.white, fontSize: 11, fontWeight: 'bold' },
  qtyRow: { flexDirection: 'row', gap: 16, marginBottom: 10 },
  qtyLabel: { fontSize: 13, color: Colors.subtext, fontWeight: '500' },
  cardActions: { flexDirection: 'row', gap: 8 },
  setBtn: { backgroundColor: Colors.primary, borderRadius: 8, padding: 8, paddingHorizontal: 14 },
  setBtnText: { color: Colors.white, fontSize: 13, fontWeight: 'bold' },
  restockBtn: { backgroundColor: '#4caf50', borderRadius: 8, padding: 8, paddingHorizontal: 14 },
  restockBtnText: { color: Colors.white, fontSize: 13, fontWeight: 'bold' },
  modal: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalContent: { backgroundColor: Colors.white, borderRadius: 16, padding: 24, width: '90%' },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: Colors.dark, marginBottom: 20 },
  label: { fontSize: 13, color: Colors.primary, fontWeight: '600', marginBottom: 8, marginTop: 12 },
  typeSelector: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  typeOption: { flex: 1, padding: 14, borderRadius: 12, borderWidth: 1.5, borderColor: Colors.pale, alignItems: 'center' },
  typeOptionActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  typeOptionIcon: { fontSize: 22, marginBottom: 4 },
  typeOptionTitle: { fontSize: 14, fontWeight: 'bold', color: Colors.dark, marginBottom: 2 },
  typeOptionDesc: { fontSize: 11, color: Colors.subtext },
  input: { borderWidth: 1.5, borderColor: Colors.pale, borderRadius: 12, padding: 12, fontSize: 15, color: Colors.dark, backgroundColor: '#f8fbfc' },
  hint: { fontSize: 12, color: Colors.subtext, marginTop: 6 },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 20 },
  saveBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: 10, padding: 14, alignItems: 'center' },
  saveBtnText: { color: Colors.white, fontSize: 15, fontWeight: 'bold' },
  cancelBtn: { flex: 1, borderWidth: 1.5, borderColor: Colors.primary, borderRadius: 10, padding: 14, alignItems: 'center' },
  cancelBtnText: { color: Colors.primary, fontSize: 15 },
});