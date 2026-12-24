import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Switch,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AppIcon from '../components/AppIcon';
import API from '../api';
import { Colors } from '../colors';
import AdminShell from '../components/AdminShell';

const MEAL_TYPES = ['Breakfast', 'Lunch', 'Snacks', 'Dinner'];
const EMPTY_FORM = { meal_type: 'Lunch', slot_name: '', start_time: '', end_time: '', is_active: true };

export default function SlotManagementScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadSlots = useCallback(() => {
    setLoading(true);
    API.get('/slots')
      .then((res) => setSlots(res.data || []))
      .catch(() => Alert.alert('Error', 'Could not load slots'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadSlots();
  }, [loadSlots]);

  const openCreate = () => {
    setEditId(null);
    setForm(EMPTY_FORM);
    setShowModal(true);
  };

  const openEdit = (slot) => {
    setEditId(slot.id);
    setForm({
      meal_type: slot.meal_type || 'Lunch',
      slot_name: slot.slot_name || '',
      start_time: slot.start_time || '',
      end_time: slot.end_time || '',
      is_active: !!slot.is_active,
    });
    setShowModal(true);
  };

  const saveSlot = async () => {
    if (!form.slot_name.trim() || !form.start_time.trim() || !form.end_time.trim()) {
      return Alert.alert('Required', 'Fill in slot name, start time, and end time.');
    }
    setSaving(true);
    try {
      if (editId) {
        await API.put(`/slots/${editId}`, form);
      } else {
        await API.post('/slots', form);
      }
      setShowModal(false);
      loadSlots();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not save slot');
    } finally {
      setSaving(false);
    }
  };

  const toggleSlot = async (slot) => {
    try {
      await API.put(`/slots/${slot.id}`, { ...slot, is_active: !slot.is_active });
      loadSlots();
    } catch {
      Alert.alert('Error', 'Could not update slot');
    }
  };

  const deleteSlot = (slot) => {
    Alert.alert('Delete Slot', `Delete "${slot.slot_name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/slots/${slot.id}`);
            loadSlots();
          } catch {
            Alert.alert('Error', 'Could not delete slot');
          }
        },
      },
    ]);
  };

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="SlotManagement"
      title="Pickup Slots"
      subtitle="Breakfast, Lunch, Snacks & Dinner"
      headerRight={(
        <TouchableOpacity style={[styles.addBtn, { flexDirection: 'row', alignItems: 'center', gap: 4 }]} onPress={openCreate}>
          <Ionicons name="add" size={16} color={Colors.white} />
          <Text style={styles.addBtnText}>New</Text>
        </TouchableOpacity>
      )}>

      <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
        {loading ? (
          <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 32 }} />
        ) : slots.length === 0 ? (
          <Text style={styles.emptyText}>No slots configured.</Text>
        ) : (
          slots.map((slot) => (
            <View key={slot.id} style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.slotName}>{slot.slot_name}</Text>
                  <Text style={styles.slotMeta}>
                    {slot.meal_type} · {slot.start_time} – {slot.end_time}
                  </Text>
                </View>
                <Switch
                  value={!!slot.is_active}
                  onValueChange={() => toggleSlot(slot)}
                  trackColor={{ false: '#ccc', true: Colors.medium }}
                  thumbColor={Colors.white}
                />
              </View>
              <View style={styles.actions}>
                <TouchableOpacity style={[styles.editBtn, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]} onPress={() => openEdit(slot)}>
                  <AppIcon name="edit" size={14} color={Colors.white} />
                  <Text style={styles.actionText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.delBtn, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]} onPress={() => deleteSlot(slot)}>
                  <AppIcon name="trash" size={14} color={Colors.white} />
                  <Text style={styles.actionText}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
        <View style={{ height: insets.bottom + 24 }} />
      </ScrollView>

      <Modal visible={showModal} animationType="slide" transparent onRequestClose={() => setShowModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.modalTitle}>{editId ? 'Edit Slot' : 'Create Slot'}</Text>
            <Text style={styles.label}>Meal Type</Text>
            <View style={styles.typeRow}>
              {MEAL_TYPES.map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[styles.typeChip, form.meal_type === t && styles.typeChipActive]}
                  onPress={() => setForm((f) => ({ ...f, meal_type: t }))}>
                  <Text style={[styles.typeText, form.meal_type === t && styles.typeTextActive]}>{t}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>Slot Name</Text>
            <TextInput
              style={styles.input}
              value={form.slot_name}
              onChangeText={(v) => setForm((f) => ({ ...f, slot_name: v }))}
              placeholder="e.g. Slot 1"
              placeholderTextColor={Colors.light}
            />
            <Text style={styles.label}>Start Time</Text>
            <TextInput
              style={styles.input}
              value={form.start_time}
              onChangeText={(v) => setForm((f) => ({ ...f, start_time: v }))}
              placeholder="e.g. 1:00 PM"
              placeholderTextColor={Colors.light}
            />
            <Text style={styles.label}>End Time</Text>
            <TextInput
              style={styles.input}
              value={form.end_time}
              onChangeText={(v) => setForm((f) => ({ ...f, end_time: v }))}
              placeholder="e.g. 2:00 PM"
              placeholderTextColor={Colors.light}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowModal(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, saving && { opacity: 0.6 }]}
                onPress={saveSlot}
                disabled={saving}>
                <Text style={styles.actionText}>{saving ? 'Saving...' : 'Save'}</Text>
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
  addBtn: { backgroundColor: Colors.medium, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  addBtnText: { color: Colors.white, fontSize: 13.5, fontWeight: '700' },
  body: { flex: 1, padding: 14 },
  card: {
    backgroundColor: Colors.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  slotName: { fontSize: 15.5, fontWeight: '700', color: Colors.dark },
  slotMeta: { fontSize: 12.5, color: Colors.subtext, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 8 },
  editBtn: { flex: 1, backgroundColor: Colors.medium, borderRadius: 8, paddingVertical: 8, alignItems: 'center' },
  delBtn: { flex: 1, backgroundColor: Colors.error, borderRadius: 8, paddingVertical: 8, alignItems: 'center' },
  actionText: { color: Colors.white, fontWeight: '700', fontSize: 13 },
  emptyText: { textAlign: 'center', color: Colors.subtext, marginTop: 32, fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11,45,51,0.55)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: Colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20 },
  modalTitle: { fontSize: 19, fontWeight: '800', color: Colors.dark, marginBottom: 12 },
  label: { fontSize: 12.5, fontWeight: '700', color: Colors.primary, marginBottom: 6, marginTop: 10 },
  typeRow: { flexDirection: 'row', gap: 6 },
  typeChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  typeChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  typeText: { fontSize: 11.5, fontWeight: '600', color: Colors.subtext },
  typeTextActive: { color: Colors.white },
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
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  cancelBtn: { flex: 1, backgroundColor: Colors.pale, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  cancelText: { color: Colors.primary, fontWeight: '700', fontSize: 14 },
  saveBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
});
