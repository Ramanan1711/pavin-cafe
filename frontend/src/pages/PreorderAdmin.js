import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';
import AppIcon from '../components/AppIcon';

// preorder_start/preorder_end are `timestamp without time zone` columns
// holding naive IST wall-clock values (same convention as
// preorder_groups.live_start/live_end). menuController.js's getAllMenuAdmin
// selects them uncast, so node-postgres hands back a real UTC-correct
// instant (verified against live data) — this just needs to be read back out
// as IST wall-clock for the datetime-local input, same as MealPlans.js's
// isoToLocalIST, duplicated here rather than cross-importing since every
// page in this codebase keeps its own small set of date helpers.
const isoToLocalIST = (isoValue) => {
  if (!isoValue) return '';
  const d = new Date(isoValue);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
};

export default function PreorderAdmin() {
  const [menuItems, setMenuItems] = useState([]);
  const [preorders, setPreorders] = useState([]);
  const [tab, setTab] = useState('items');
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState({
    item_type: 'regular',
    preorder_available: false,
    preorder_start: '',
    preorder_end: '',
    pickup_date: '',
    pickup_slot: '',
  });
  const navigate = useNavigate();

  useEffect(() => {
    fetchItems();
    fetchPreorders();
  }, []);

  const fetchItems = async () => {
    const res = await API.get('/menu/admin');
    setMenuItems(res.data);
  };

  const fetchPreorders = async () => {
    const res = await API.get('/preorder/all');
    setPreorders(res.data);
  };

  const openEdit = (item) => {
    setEditItem(item);
    setForm({
      item_type: item.item_type || 'regular',
      preorder_available: item.preorder_available || false,
      preorder_start: isoToLocalIST(item.preorder_start),
      preorder_end: isoToLocalIST(item.preorder_end),
      pickup_date: item.pickup_date || '',
      pickup_slot: item.pickup_slot || '',
    });
  };

  const saveWindow = async () => {
    try {
      await API.patch(`/preorder/menu/${editItem.id}/window`, form);
      toast.success('Preorder settings saved!');
      setEditItem(null);
      fetchItems();
    } catch {
      toast.error('Failed to save');
    }
  };

  const togglePreorder = async (id) => {
    try {
      await API.patch(`/preorder/menu/${id}/toggle`);
      fetchItems();
      toast.success('Updated!');
    } catch {
      toast.error('Failed to update');
    }
  };

  const statusColor = (s) => {
    if (s === 'pending') return '#ff9800';
    if (s === 'preparing') return '#018ABE';
    if (s === 'ready') return '#4caf50';
    return '#9e9e9e';
  };

  return (
    <div style={s.container}>
      <div style={s.header}>
        <h1 style={s.headerTitle}><AppIcon name="box" size={20} style={{ marginRight: 8 }} />Pre-order Management</h1>
        <div style={s.headerRight}>
          <button style={s.backBtn} onClick={() => navigate('/admin')}>← Admin Panel</button>
        </div>
      </div>

      <div style={s.tabs}>
        <button style={tab === 'items' ? s.activeTab : s.tab} onClick={() => setTab('items')}>Menu Items</button>
        <button style={tab === 'orders' ? s.activeTab : s.tab} onClick={() => setTab('orders')}>Pre-orders</button>
      </div>

      <div style={s.body}>
        {tab === 'items' && (
          <div>
            <p style={s.hint}>Set which items are available for pre-order and their ordering window.</p>
            <table style={s.table}>
              <thead>
                <tr style={s.tableHeader}>
                  <th style={s.th}>Item</th>
                  <th style={s.th}>Category</th>
                  <th style={s.th}>Type</th>
                  <th style={s.th}>Pre-order Window</th>
                  <th style={s.th}>Pickup</th>
                  <th style={s.th}>Status</th>
                  <th style={s.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {menuItems.map(item => (
                  <tr key={item.id} style={s.tr}>
                    <td style={s.td}>{item.name}</td>
                    <td style={s.td}>{item.category}</td>
                    <td style={s.td}>
                      <span style={{...s.typeBadge, background: item.item_type === 'preorder' ? '#02457A' : item.item_type === 'both' ? '#018ABE' : '#97CADB'}}>
                        {item.item_type || 'regular'}
                      </span>
                    </td>
                    <td style={s.td}>
                      {item.preorder_start ? (
  <span style={s.timeText}>
    From: {new Date(item.preorder_start).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}<br/>
    To: {new Date(item.preorder_end).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
  </span>
) : <span style={s.notSet}>Not set</span>}
                    </td>
                    <td style={s.td}>
                      {item.pickup_date ? (
  <span style={s.timeText}>
    {new Date(item.pickup_date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}<br/>
    {item.pickup_slot}
  </span>
) : <span style={s.notSet}>Not set</span>}
                    </td>
                    <td style={s.td}>
                      <span style={{...s.badge, background: item.preorder_available ? '#4caf50' : '#e53935'}}>
                        {item.preorder_available ? 'Open' : 'Closed'}
                      </span>
                    </td>
                    <td style={s.td}>
                      <button style={s.editBtn} onClick={() => openEdit(item)}>⚙️ Set Window</button>
                      {(item.item_type === 'preorder' || item.item_type === 'both') && (
                        <button style={{...s.toggleBtn, background: item.preorder_available ? '#e53935' : '#4caf50'}}
                          onClick={() => togglePreorder(item.id)}>
                          {item.preorder_available ? 'Close' : 'Open'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'orders' && (
          <div>
            <table style={s.table}>
              <thead>
                <tr style={s.tableHeader}>
                  <th style={s.th}>Bill No</th>
                  <th style={s.th}>Customer</th>
                  <th style={s.th}>Amount</th>
                  <th style={s.th}>Pickup Date</th>
                  <th style={s.th}>Pickup Slot</th>
                  <th style={s.th}>Status</th>
                  <th style={s.th}>Ordered At</th>
                </tr>
              </thead>
              <tbody>
                {preorders.map(order => (
                  <tr key={order.id} style={s.tr}>
                    <td style={s.td}>{order.bill_number}</td>
                    <td style={s.td}>{order.customer_name}</td>
                    <td style={s.td}>₹{order.total_amount}</td>
                    <td style={s.td}>{order.pickup_date}</td>
                    <td style={s.td}>{order.pickup_slot}</td>
                    <td style={s.td}>
                      <span style={{...s.badge, background: statusColor(order.status)}}>
                        {order.status}
                      </span>
                    </td>
                    <td style={s.td}>{new Date(order.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editItem && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <h2 style={s.modalTitle}>⚙️ Pre-order Settings — {editItem.name}</h2>

            <label style={s.label}>Item Type</label>
            <select style={s.input} value={form.item_type} onChange={e => setForm({...form, item_type: e.target.value})}>
              <option value="regular">Regular only</option>
              <option value="preorder">Pre-order only</option>
              <option value="both">Both (Regular + Pre-order)</option>
            </select>

            {(form.item_type === 'preorder' || form.item_type === 'both') && (
              <>
                <label style={s.label}>Pre-order Window Start</label>
                <input style={s.input} type="datetime-local" value={form.preorder_start}
                  onChange={e => setForm({...form, preorder_start: e.target.value})} />

                <label style={s.label}>Pre-order Window End</label>
                <input style={s.input} type="datetime-local" value={form.preorder_end}
                  onChange={e => setForm({...form, preorder_end: e.target.value})} />

                <label style={s.label}>Pickup Date</label>
                <input style={s.input} type="date" value={form.pickup_date}
                  onChange={e => setForm({...form, pickup_date: e.target.value})} />

                <label style={s.label}>Pickup Slot</label>
                <select style={s.input} value={form.pickup_slot} onChange={e => setForm({...form, pickup_slot: e.target.value})}>
                  <option value="">Select slot</option>
                  <option value="Breakfast (8AM - 10AM)">Breakfast (8AM - 10AM)</option>
                  <option value="Lunch (12PM - 2PM)">Lunch (12PM - 2PM)</option>
                  <option value="Snacks (4PM - 6PM)">Snacks (4PM - 6PM)</option>
                  <option value="Dinner (7PM - 9PM)">Dinner (7PM - 9PM)</option>
                </select>

                <div style={s.toggleRow}>
                  <label style={s.label}>Pre-order Open Now</label>
                  <input type="checkbox" checked={form.preorder_available}
                    onChange={e => setForm({...form, preorder_available: e.target.checked})} />
                </div>
              </>
            )}

            <div style={s.modalBtns}>
              <button style={s.saveBtn} onClick={saveWindow}>Save Settings</button>
              <button style={s.cancelBtn} onClick={() => setEditItem(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  container: { minHeight: '100vh', background: '#D6EBEE' },
  header: { background: '#001B48', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { fontSize: '22px', color: 'white', fontWeight: 'bold' },
  headerRight: { display: 'flex', gap: '10px' },
  backBtn: { padding: '8px 16px', background: 'rgba(255,255,255,0.15)', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' },
  tabs: { background: 'white', padding: '0 24px', display: 'flex', borderBottom: '1px solid #D6EBEE' },
  tab: { padding: '16px 20px', border: 'none', background: 'none', color: '#018ABE', fontSize: '15px', cursor: 'pointer' },
  activeTab: { padding: '16px 20px', border: 'none', background: 'none', color: '#02457A', fontSize: '15px', fontWeight: 'bold', borderBottom: '3px solid #02457A', cursor: 'pointer' },
  body: { padding: '24px' },
  hint: { color: '#018ABE', marginBottom: '16px', fontSize: '14px' },
  table: { width: '100%', borderCollapse: 'collapse', background: 'white', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  tableHeader: { background: '#02457A' },
  th: { padding: '14px 16px', textAlign: 'left', color: 'white', fontWeight: 'bold', fontSize: '13px' },
  tr: { borderBottom: '1px solid #D6EBEE' },
  td: { padding: '12px 16px', fontSize: '13px', color: '#001B48' },
  typeBadge: { padding: '3px 10px', borderRadius: '20px', color: 'white', fontSize: '11px', fontWeight: 'bold' },
  badge: { padding: '4px 10px', borderRadius: '20px', color: 'white', fontSize: '12px', fontWeight: 'bold' },
  timeText: { fontSize: '12px', color: '#02457A', lineHeight: '1.6' },
  notSet: { fontSize: '12px', color: '#97CADB' },
  editBtn: { padding: '6px 12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', marginRight: '6px' },
  toggleBtn: { padding: '6px 12px', color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  modalContent: { background: 'white', borderRadius: '16px', padding: '32px', width: '480px', maxHeight: '90vh', overflowY: 'auto' },
  modalTitle: { fontSize: '18px', fontWeight: 'bold', color: '#001B48', marginBottom: '20px' },
  label: { display: 'block', fontSize: '13px', color: '#02457A', fontWeight: '600', marginBottom: '6px' },
  input: { width: '100%', padding: '10px', marginBottom: '16px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '14px', display: 'block', color: '#001B48' },
  toggleRow: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' },
  modalBtns: { display: 'flex', gap: '10px' },
  saveBtn: { flex: 1, padding: '12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  cancelBtn: { flex: 1, padding: '12px', background: 'white', color: '#02457A', border: '1.5px solid #02457A', borderRadius: '8px', fontSize: '15px', cursor: 'pointer' },
};