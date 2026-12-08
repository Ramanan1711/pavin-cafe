import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';

const MEAL_TYPES = ['Breakfast', 'Lunch', 'Snacks', 'Dinner'];

export default function SlotManagement() {
  const [slots, setSlots] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editSlot, setEditSlot] = useState(null);
  const [form, setForm] = useState({
    meal_type: 'Lunch',
    slot_name: '',
    start_time: '',
    end_time: '',
    is_active: true,
  });
  const navigate = useNavigate();

  useEffect(() => {
    fetchSlots();
  }, []);

  const fetchSlots = async () => {
    const res = await API.get('/slots');
    setSlots(res.data);
  };

  const openEdit = (slot) => {
    setEditSlot(slot);
    setForm({
      meal_type: slot.meal_type,
      slot_name: slot.slot_name,
      start_time: slot.start_time,
      end_time: slot.end_time,
      is_active: slot.is_active,
    });
    setShowForm(true);
  };

  const saveSlot = async () => {
    if (!form.slot_name || !form.start_time || !form.end_time) {
      return toast.error('Fill all fields');
    }
    try {
      if (editSlot) {
        await API.put(`/slots/${editSlot.id}`, form);
        toast.success('Slot updated!');
      } else {
        await API.post('/slots', form);
        toast.success('Slot created!');
      }
      setShowForm(false);
      setEditSlot(null);
      setForm({ meal_type: 'Lunch', slot_name: '', start_time: '', end_time: '', is_active: true });
      fetchSlots();
    } catch { toast.error('Failed to save slot'); }
  };

  const deleteSlot = async (id) => {
    if (!window.confirm('Delete this slot?')) return;
    await API.delete(`/slots/${id}`);
    fetchSlots();
    toast.success('Slot deleted');
  };

  const toggleActive = async (slot) => {
    await API.put(`/slots/${slot.id}`, { ...slot, is_active: !slot.is_active });
    fetchSlots();
  };

  const groupedSlots = MEAL_TYPES.reduce((acc, type) => {
    acc[type] = slots.filter(s => s.meal_type === type);
    return acc;
  }, {});

  return (
    <div style={s.container}>
      <div style={s.header}>
        <h1 style={s.headerTitle}>🕐 Slot Management</h1>
        <div style={s.headerRight}>
          <button style={s.addBtn} onClick={() => { setEditSlot(null); setShowForm(true); }}>+ New Slot</button>
          <button style={s.backBtn} onClick={() => navigate('/admin')}>← Admin</button>
        </div>
      </div>

      <div style={s.infoBar}>
        💡 Create pickup slots for each meal type. Customers select their slot when pre-ordering.
      </div>

      <div style={s.body}>
        {MEAL_TYPES.map(type => (
          <div key={type} style={s.section}>
            <h2 style={s.sectionTitle}>
              {type === 'Breakfast' ? '🌅' : type === 'Lunch' ? '🍱' : type === 'Snacks' ? '🍔' : '🌙'} {type}
              <span style={s.slotCount}>{groupedSlots[type].length} slots</span>
            </h2>
            {groupedSlots[type].length === 0 ? (
              <p style={s.noSlots}>No slots created yet</p>
            ) : (
              <div style={s.slotGrid}>
                {groupedSlots[type].map(slot => (
                  <div key={slot.id} style={{...s.slotCard, opacity: slot.is_active ? 1 : 0.6}}>
                    <div style={s.slotTop}>
                      <span style={s.slotName}>{slot.slot_name}</span>
                      <span style={{...s.activeBadge, background: slot.is_active ? '#4caf50' : '#e53935'}}>
                        {slot.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p style={s.slotTime}>{slot.start_time} — {slot.end_time}</p>
                    <div style={s.slotActions}>
                      <button style={s.editBtn} onClick={() => openEdit(slot)}>✏️ Edit</button>
                      <button style={{...s.toggleBtn, background: slot.is_active ? '#ff9800' : '#4caf50'}}
                        onClick={() => toggleActive(slot)}>
                        {slot.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      <button style={s.deleteBtn} onClick={() => deleteSlot(slot.id)}>🗑️</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {showForm && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <h2 style={s.modalTitle}>{editSlot ? 'Edit Slot' : 'Create New Slot'}</h2>

            <label style={s.label}>Meal Type</label>
            <select style={s.input} value={form.meal_type}
              onChange={e => setForm({...form, meal_type: e.target.value})}>
              {MEAL_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>

            <label style={s.label}>Slot Name</label>
            <input style={s.input} placeholder="e.g. Slot 1"
              value={form.slot_name}
              onChange={e => setForm({...form, slot_name: e.target.value})} />

            <label style={s.label}>Start Time</label>
            <input style={s.input} placeholder="e.g. 1:00 PM"
              value={form.start_time}
              onChange={e => setForm({...form, start_time: e.target.value})} />

            <label style={s.label}>End Time</label>
            <input style={s.input} placeholder="e.g. 2:00 PM"
              value={form.end_time}
              onChange={e => setForm({...form, end_time: e.target.value})} />

            {editSlot && (
              <div style={s.switchRow}>
                <label style={s.label}>Active</label>
                <input type="checkbox" checked={form.is_active}
                  onChange={e => setForm({...form, is_active: e.target.checked})}
                  style={{width: '20px', height: '20px'}} />
              </div>
            )}

            <div style={s.modalBtns}>
              <button style={s.saveBtn} onClick={saveSlot}>
                {editSlot ? 'Update Slot' : 'Create Slot'}
              </button>
              <button style={s.cancelBtn} onClick={() => { setShowForm(false); setEditSlot(null); }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  container: { minHeight: '100vh', background: '#D6EBEE', fontFamily: '-apple-system, sans-serif' },
  header: { background: '#001B48', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { fontSize: '22px', color: 'white', fontWeight: 'bold' },
  headerRight: { display: 'flex', gap: '10px' },
  addBtn: { padding: '8px 16px', background: '#4caf50', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' },
  backBtn: { padding: '8px 16px', background: 'rgba(255,255,255,0.15)', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' },
  infoBar: { background: '#02457A', padding: '10px 24px', color: '#97CADB', fontSize: '13px' },
  body: { padding: '24px' },
  section: { marginBottom: '32px' },
  sectionTitle: { fontSize: '18px', fontWeight: 'bold', color: '#001B48', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '10px' },
  slotCount: { background: '#D6EBEE', color: '#02457A', padding: '3px 10px', borderRadius: '20px', fontSize: '13px', fontWeight: 'normal' },
  noSlots: { color: '#97CADB', fontSize: '14px', padding: '16px', background: 'white', borderRadius: '10px' },
  slotGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px' },
  slotCard: { background: 'white', borderRadius: '12px', padding: '16px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  slotTop: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' },
  slotName: { fontSize: '16px', fontWeight: 'bold', color: '#001B48' },
  activeBadge: { padding: '3px 10px', borderRadius: '20px', color: 'white', fontSize: '11px', fontWeight: 'bold' },
  slotTime: { fontSize: '14px', color: '#02457A', fontWeight: '500', marginBottom: '12px' },
  slotActions: { display: 'flex', gap: '6px' },
  editBtn: { padding: '5px 10px', background: '#02457A', color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' },
  toggleBtn: { padding: '5px 10px', color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' },
  deleteBtn: { padding: '5px 10px', background: '#e53935', color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  modalContent: { background: 'white', borderRadius: '16px', padding: '32px', width: '440px', maxHeight: '90vh', overflowY: 'auto' },
  modalTitle: { fontSize: '20px', fontWeight: 'bold', color: '#001B48', marginBottom: '20px' },
  label: { display: 'block', fontSize: '13px', color: '#02457A', fontWeight: '600', marginBottom: '6px', marginTop: '12px' },
  input: { width: '100%', padding: '10px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '14px', color: '#001B48', boxSizing: 'border-box' },
  switchRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px' },
  modalBtns: { display: 'flex', gap: '10px', marginTop: '24px' },
  saveBtn: { flex: 1, padding: '12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  cancelBtn: { flex: 1, padding: '12px', background: 'white', color: '#02457A', border: '1.5px solid #02457A', borderRadius: '8px', fontSize: '15px', cursor: 'pointer' },
};