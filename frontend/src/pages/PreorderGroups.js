import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SLOTS = ['Breakfast (8AM - 10AM)', 'Lunch (12PM - 2PM)', 'Snacks (4PM - 6PM)', 'Dinner (7PM - 9PM)'];

// The backend's preorder_start / preorder_end / live_start / live_end columns are
// naive `timestamp` values holding IST wall-clock, and the live-menu cron compares
// them to `now() AT TIME ZONE 'Asia/Kolkata'`. The API serialises them with a
// trailing "Z" only because the server runs in UTC — the digits ARE the intended
// IST wall-clock. So the datetime-local value is just those digits: never apply a
// timezone offset on read or on write, or the stored window shifts by 5.5h.
const toFormValue = (v) => (v ? String(v).slice(0, 16) : '');
const toFormDate = (v) => (v ? String(v).slice(0, 10) : '');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Render a "YYYY-MM-DD[THH:mm...]" wall-clock string for display without letting
// the browser timezone move it.
const fmtWallClock = (str) => {
  if (!str) return '';
  const [datePart, timePart] = String(str).slice(0, 16).split('T');
  const [y, mo, d] = datePart.split('-');
  if (!y || !mo || !d) return String(str);
  const label = `${d} ${MONTHS[Number(mo) - 1] || mo} ${y}`;
  return timePart ? `${label}, ${timePart}` : label;
};

// Format pickup_date (might come as a timestamp or a plain date string)
const formatPickupDate = (dateStr) => toFormDate(dateStr);

export default function PreorderGroups() {
  const [groups, setGroups] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [showItems, setShowItems] = useState(null);
  const [groupItems, setGroupItems] = useState([]);
  const [editGroup, setEditGroup] = useState(null);
  const [form, setForm] = useState({
    name: '', day_of_week: 'Monday', meal_slot: SLOTS[0],
    preorder_start: '', preorder_end: '', pickup_date: '', pickup_slot: SLOTS[1],
    live_start: '', live_end: ''
  });
  const navigate = useNavigate();

  useEffect(() => {
    fetchGroups();
    API.get('/menu/admin').then(res => setMenuItems(res.data));
  }, []);

  const fetchGroups = async () => {
    const res = await API.get('/preorder-groups');
    setGroups(res.data);
  };

  const fetchGroupItems = async (groupId) => {
    const res = await API.get(`/preorder-groups/${groupId}/items`);
    setGroupItems(res.data);
  };

  const openItems = async (group) => {
    setShowItems(group);
    await fetchGroupItems(group.id);
  };

  const saveGroup = async () => {
    try {
      // Send the wall-clock strings exactly as entered — the backend stores them
      // verbatim as IST wall-clock. Converting to UTC here would shift every
      // window 5.5h and make the live-menu cron fire early.
      if (editGroup) {
        await API.put(`/preorder-groups/${editGroup.id}`, form);
        toast.success('Group updated!');
      } else {
        await API.post('/preorder-groups', form);
        toast.success('Group created!');
      }
      setShowForm(false);
      setEditGroup(null);
      setForm({ name: '', day_of_week: 'Monday', meal_slot: SLOTS[0], preorder_start: '', preorder_end: '', pickup_date: '', pickup_slot: SLOTS[1], live_start: '', live_end: '' });
      fetchGroups();
    } catch { toast.error('Failed to save group'); }
  };

  const toggleGroup = async (id) => {
    await API.patch(`/preorder-groups/${id}/toggle`);
    fetchGroups();
    toast.success('Group updated!');
  };

  const deleteGroup = async (id) => {
    if (!window.confirm('Delete this group?')) return;
    await API.delete(`/preorder-groups/${id}`);
    fetchGroups();
    toast.success('Group deleted');
  };

  const addItem = async (menuItemId) => {
    await API.post(`/preorder-groups/${showItems.id}/items`, { menu_item_id: menuItemId });
    fetchGroupItems(showItems.id);
    toast.success('Item added');
  };

  const removeItem = async (menuItemId) => {
    await API.delete(`/preorder-groups/${showItems.id}/items/${menuItemId}`);
    fetchGroupItems(showItems.id);
    toast.success('Item removed');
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
      pickup_slot: group.pickup_slot || SLOTS[1],
      live_start: toFormValue(group.live_start),
      live_end: toFormValue(group.live_end),
    });
    setShowForm(true);
  };

  const groupItemIds = groupItems.map(i => i.id);
  const availableItems = menuItems.filter(i => !groupItemIds.includes(i.id));

  return (
    <div style={s.container}>
      <div style={s.header}>
        <h1 style={s.headerTitle}>📦 Pre-order Groups</h1>
        <div style={s.headerRight}>
          <button style={s.addBtn} onClick={() => { setEditGroup(null); setShowForm(true); }}>+ New Group</button>
          <button style={s.backBtn} onClick={() => navigate('/admin')}>← Admin</button>
        </div>
      </div>

      <div style={s.body}>
        {groups.length === 0 ? (
          <div style={s.empty}>
            <p style={s.emptyText}>No pre-order groups yet. Create your first group!</p>
          </div>
        ) : (
          <table style={s.table}>
            <thead>
              <tr style={s.tableHeader}>
                <th style={s.th}>Group Name</th>
                <th style={s.th}>Day</th>
                <th style={s.th}>Meal</th>
                <th style={s.th}>Pre-order Window</th>
                <th style={s.th}>Pickup</th>
                <th style={s.th}>Live Timing</th>
                <th style={s.th}>Items</th>
                <th style={s.th}>Status</th>
                <th style={s.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(group => (
                <tr key={group.id} style={s.tr}>
                  <td style={s.td}><strong>{group.name}</strong></td>
                  <td style={s.td}>{group.day_of_week}</td>
                  <td style={s.td}>{group.meal_slot}</td>
                  <td style={s.td}>
                    {group.preorder_start ? (
                      <span style={s.timeText}>
                        {fmtWallClock(group.preorder_start)}<br/>
                        → {fmtWallClock(group.preorder_end)}
                      </span>
                    ) : <span style={s.notSet}>Not set</span>}
                  </td>
                  <td style={s.td}>
                    {group.pickup_date ? (
                      <span style={s.timeText}>{formatPickupDate(group.pickup_date)}<br/>{group.pickup_slot}</span>
                    ) : <span style={s.notSet}>Not set</span>}
                  </td>
                  <td style={s.td}>
                    {group.live_start ? (
                      <span style={s.timeText}>
                        {fmtWallClock(group.live_start)}<br/>
                        → {fmtWallClock(group.live_end)}
                        {group.live_active && (
                          <span style={{...s.badge, background: '#4caf50', marginLeft: '4px', display: 'inline-block'}}>🟢 LIVE</span>
                        )}
                      </span>
                    ) : <span style={s.notSet}>Not set</span>}
                  </td>
                  <td style={s.td}>
                    <span style={s.itemCount}>{group.item_count} items</span>
                  </td>
                  <td style={s.td}>
                    <span style={{...s.badge, background: group.is_active ? '#4caf50' : '#e53935'}}>
                      {group.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td style={s.td}>
                    <button style={s.actionBtn} onClick={() => openItems(group)}>📝 Items</button>
                    <button style={s.actionBtn} onClick={() => openEdit(group)}>✏️ Edit</button>
                    <button style={{...s.actionBtn, background: group.is_active ? '#e53935' : '#4caf50'}} onClick={() => toggleGroup(group.id)}>
                      {group.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button style={{...s.actionBtn, background: '#e53935'}} onClick={() => deleteGroup(group.id)}>🗑️</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showForm && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <h2 style={s.modalTitle}>{editGroup ? 'Edit Group' : 'Create Pre-order Group'}</h2>

            <label style={s.label}>Group Name</label>
            <input style={s.input} placeholder="e.g. Monday Lunch Special"
              value={form.name} onChange={e => setForm({...form, name: e.target.value})} />

            <label style={s.label}>Day of Week</label>
            <select style={s.input} value={form.day_of_week} onChange={e => setForm({...form, day_of_week: e.target.value})}>
              {DAYS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>

            <label style={s.label}>Meal Slot</label>
            <select style={s.input} value={form.meal_slot} onChange={e => setForm({...form, meal_slot: e.target.value})}>
              {SLOTS.map(sl => <option key={sl} value={sl}>{sl}</option>)}
            </select>

            <div style={s.sectionBox}>
              <p style={s.sectionBoxTitle}>📦 Pre-order Settings</p>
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
                {SLOTS.map(sl => <option key={sl} value={sl}>{sl}</option>)}
              </select>
            </div>

            <div style={s.sectionBox}>
              <p style={s.sectionBoxTitle}>🟢 Live Counter Menu Timing</p>
              <label style={s.label}>Live Menu Start</label>
              <input style={s.input} type="datetime-local" value={form.live_start}
                onChange={e => setForm({...form, live_start: e.target.value})} />

              <label style={s.label}>Live Menu End</label>
              <input style={s.input} type="datetime-local" value={form.live_end}
                onChange={e => setForm({...form, live_end: e.target.value})} />
              <p style={s.hint}>Items will automatically turn ON/OFF based on this timing</p>
            </div>

            <div style={s.modalBtns}>
              <button style={s.saveBtn} onClick={saveGroup}>{editGroup ? 'Update Group' : 'Create Group'}</button>
              <button style={s.cancelBtn} onClick={() => { setShowForm(false); setEditGroup(null); }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {showItems && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <h2 style={s.modalTitle}>📝 {showItems.name} — Items</h2>

            <h3 style={s.subTitle}>Current Items ({groupItems.length})</h3>
            {groupItems.length === 0 ? (
              <p style={s.notSet}>No items added yet</p>
            ) : (
              <div style={s.itemList}>
                {groupItems.map(item => (
                  <div key={item.id} style={s.itemRow}>
                    <span style={s.itemName}>{item.name} — ₹{item.price}</span>
                    <button style={s.removeBtn} onClick={() => removeItem(item.id)}>Remove</button>
                  </div>
                ))}
              </div>
            )}

            <h3 style={s.subTitle}>Add Items</h3>
            <div style={s.itemList}>
              {availableItems.map(item => (
                <div key={item.id} style={s.itemRow}>
                  <span style={s.itemName}>{item.name} — ₹{item.price} ({item.category})</span>
                  <button style={s.addItemBtn} onClick={() => addItem(item.id)}>+ Add</button>
                </div>
              ))}
              {availableItems.length === 0 && <p style={s.notSet}>All items already added</p>}
            </div>

            <button style={s.cancelBtn} onClick={() => setShowItems(null)}>Close</button>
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
  addBtn: { padding: '8px 16px', background: '#4caf50', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' },
  backBtn: { padding: '8px 16px', background: 'rgba(255,255,255,0.15)', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' },
  body: { padding: '24px', overflowX: 'auto' },
  empty: { textAlign: 'center', padding: '60px' },
  emptyText: { color: '#018ABE', fontSize: '16px' },
  table: { width: '100%', borderCollapse: 'collapse', background: 'white', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  tableHeader: { background: '#02457A' },
  th: { padding: '14px 16px', textAlign: 'left', color: 'white', fontWeight: 'bold', fontSize: '13px' },
  tr: { borderBottom: '1px solid #D6EBEE' },
  td: { padding: '12px 16px', fontSize: '13px', color: '#001B48' },
  timeText: { fontSize: '12px', color: '#02457A', lineHeight: '1.6' },
  notSet: { fontSize: '12px', color: '#97CADB' },
  itemCount: { background: '#D6EBEE', color: '#02457A', padding: '3px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' },
  badge: { padding: '4px 10px', borderRadius: '20px', color: 'white', fontSize: '12px', fontWeight: 'bold' },
  actionBtn: { padding: '5px 10px', background: '#02457A', color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', marginRight: '4px', marginBottom: '4px' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  modalContent: { background: 'white', borderRadius: '16px', padding: '32px', width: '560px', maxHeight: '90vh', overflowY: 'auto' },
  modalTitle: { fontSize: '20px', fontWeight: 'bold', color: '#001B48', marginBottom: '20px' },
  subTitle: { fontSize: '15px', fontWeight: 'bold', color: '#02457A', margin: '16px 0 10px' },
  sectionBox: { background: '#f8fbfc', borderRadius: '10px', padding: '16px', marginTop: '12px', marginBottom: '8px', border: '1px solid #D6EBEE' },
  sectionBoxTitle: { fontSize: '14px', fontWeight: 'bold', color: '#001B48', marginBottom: '12px' },
  label: { display: 'block', fontSize: '13px', color: '#02457A', fontWeight: '600', marginBottom: '6px', marginTop: '10px' },
  input: { width: '100%', padding: '10px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '14px', display: 'block', color: '#001B48', marginBottom: '4px' },
  hint: { fontSize: '12px', color: '#97CADB', marginTop: '6px' },
  modalBtns: { display: 'flex', gap: '10px', marginTop: '20px' },
  saveBtn: { flex: 1, padding: '12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  cancelBtn: { flex: 1, padding: '12px', background: 'white', color: '#02457A', border: '1.5px solid #02457A', borderRadius: '8px', fontSize: '15px', cursor: 'pointer' },
  itemList: { border: '1px solid #D6EBEE', borderRadius: '10px', overflow: 'hidden', marginBottom: '12px' },
  itemRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid #D6EBEE' },
  itemName: { fontSize: '14px', color: '#001B48' },
  removeBtn: { padding: '4px 10px', background: '#e53935', color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' },
  addItemBtn: { padding: '4px 10px', background: '#4caf50', color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' },
};