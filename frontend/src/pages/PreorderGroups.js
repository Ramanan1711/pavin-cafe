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
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [itemSearch, setItemSearch] = useState('');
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
    setItemSearch('');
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
  const filteredAvailableItems = availableItems.filter(i =>
    !itemSearch.trim() ||
    i.name.toLowerCase().includes(itemSearch.trim().toLowerCase()) ||
    (i.category || '').toLowerCase().includes(itemSearch.trim().toLowerCase())
  );

  const activeCount = groups.filter(g => g.is_active).length;
  const liveCount = groups.filter(g => g.live_active).length;
  const totalMappedItems = groups.reduce((sum, g) => sum + Number(g.item_count || 0), 0);

  const filteredGroups = groups.filter(g => {
    if (statusFilter === 'active' && !g.is_active) return false;
    if (statusFilter === 'inactive' && g.is_active) return false;
    if (statusFilter === 'live' && !g.live_active) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        (g.name || '').toLowerCase().includes(q) ||
        (g.day_of_week || '').toLowerCase().includes(q) ||
        (g.meal_slot || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openNewGroup = () => {
    setEditGroup(null);
    setForm({
      name: '', day_of_week: 'Monday', meal_slot: SLOTS[0],
      preorder_start: '', preorder_end: '', pickup_date: '', pickup_slot: SLOTS[1],
      live_start: '', live_end: ''
    });
    setShowForm(true);
  };

  return (
    <div style={s.container}>
      <div style={s.header}>
        <div style={s.headerBrand}>
          <div style={s.logoBadge}>
            <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" style={s.logoImg} />
          </div>
          <div>
            <p style={s.headerKicker}>Pavin Cafeteria</p>
            <h1 style={s.headerTitle}>Pre-order Groups</h1>
          </div>
        </div>
        <div style={s.headerRight}>
          <button style={s.addBtn} onClick={openNewGroup}>+ New Group</button>
          <button style={s.backBtn} onClick={() => navigate('/admin')}>← Admin</button>
        </div>
      </div>

      <div style={s.body}>
        <div style={s.statsGrid}>
          <div style={s.statCard}>
            <span style={s.statLabel}>Total Groups</span>
            <span style={s.statValue}>{groups.length}</span>
          </div>
          <div style={s.statCard}>
            <span style={s.statLabel}>Active Groups</span>
            <span style={{ ...s.statValue, color: '#1b656e' }}>{activeCount}</span>
          </div>
          <div style={s.statCard}>
            <span style={s.statLabel}>Live Now</span>
            <span style={{ ...s.statValue, color: '#1b7a46' }}>{liveCount}</span>
          </div>
          <div style={s.statCard}>
            <span style={s.statLabel}>Mapped Menu Items</span>
            <span style={s.statValue}>{totalMappedItems}</span>
          </div>
        </div>

        <div style={s.toolbar}>
          <input
            style={s.searchInput}
            placeholder="Search by group name, day, or meal slot..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div style={s.filterPills}>
            {[
              { id: 'all', label: `All (${groups.length})` },
              { id: 'active', label: `Active (${activeCount})` },
              { id: 'live', label: `Live (${liveCount})` },
              { id: 'inactive', label: `Inactive (${groups.length - activeCount})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                style={statusFilter === f.id ? s.filterPillActive : s.filterPill}
                onClick={() => setStatusFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredGroups.length === 0 ? (
          <div style={s.empty}>
            <p style={s.emptyText}>
              {groups.length === 0 ? 'No pre-order groups yet. Create your first group!' : 'No groups match your current filter.'}
            </p>
          </div>
        ) : (
          <div style={s.tableWrap}>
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
                {filteredGroups.map(group => (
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
                            <span style={{...s.badge, background: '#1b7a46', marginLeft: '6px', display: 'inline-block'}}>LIVE</span>
                          )}
                        </span>
                      ) : <span style={s.notSet}>Not set</span>}
                    </td>
                    <td style={s.td}>
                      <span style={s.itemCount}>{group.item_count} items</span>
                    </td>
                    <td style={s.td}>
                      <span style={{...s.badge, background: group.is_active ? '#1b7a46' : '#c62828'}}>
                        {group.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={s.td}>
                      <div style={s.actionsWrap}>
                        <button style={s.actionBtn} onClick={() => openItems(group)}>📝 Items</button>
                        <button style={s.actionBtn} onClick={() => openEdit(group)}>✏️ Edit</button>
                        <button style={{...s.actionBtn, background: group.is_active ? '#c62828' : '#1b7a46'}} onClick={() => toggleGroup(group.id)}>
                          {group.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                        <button style={{...s.actionBtn, background: '#c62828'}} onClick={() => deleteGroup(group.id)} title="Delete group">🗑️</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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

            <h3 style={s.subTitle}>Add Items ({filteredAvailableItems.length})</h3>
            <input
              style={{ ...s.input, marginBottom: '10px' }}
              placeholder="Search menu items by name or category..."
              value={itemSearch}
              onChange={(e) => setItemSearch(e.target.value)}
            />
            <div style={s.itemList}>
              {filteredAvailableItems.map(item => (
                <div key={item.id} style={s.itemRow}>
                  <span style={s.itemName}>{item.name} — ₹{item.price} ({item.category})</span>
                  <button style={s.addItemBtn} onClick={() => addItem(item.id)}>+ Add</button>
                </div>
              ))}
              {filteredAvailableItems.length === 0 && <p style={{ ...s.notSet, padding: '12px' }}>No matching items available</p>}
            </div>

            <button style={s.cancelBtn} onClick={() => setShowItems(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  container: { minHeight: '100vh', background: '#edf5f6' },
  header: {
    background: 'linear-gradient(145deg, #0b2d33 0%, #154d55 52%, #237882 100%)',
    padding: '16px 24px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
    boxShadow: '0 8px 24px rgba(7, 30, 34, 0.18)',
  },
  headerBrand: { display: 'flex', alignItems: 'center', gap: '14px' },
  logoBadge: {
    background: '#ffffff',
    borderRadius: '12px',
    padding: '5px 11px',
    boxShadow: '0 6px 16px rgba(6, 28, 32, 0.24)',
    display: 'inline-flex',
    alignItems: 'center',
  },
  logoImg: { height: '32px', width: 'auto', display: 'block', objectFit: 'contain' },
  headerKicker: {
    margin: '0 0 2px',
    fontSize: '11px',
    fontWeight: '700',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: '#b6e2e6',
  },
  headerTitle: { margin: 0, fontSize: '21px', color: 'white', fontWeight: '700' },
  headerRight: { display: 'flex', gap: '10px', alignItems: 'center' },
  addBtn: {
    padding: '9px 16px',
    background: 'linear-gradient(135deg, #218852 0%, #2da464 100%)',
    color: 'white',
    border: 'none',
    borderRadius: '10px',
    fontSize: '14px',
    fontWeight: '700',
    cursor: 'pointer',
    boxShadow: '0 4px 12px rgba(27, 122, 70, 0.28)',
  },
  backBtn: {
    padding: '9px 16px',
    background: 'rgba(255,255,255,0.14)',
    color: 'white',
    border: '1px solid rgba(255,255,255,0.28)',
    borderRadius: '10px',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  body: { padding: '24px', maxWidth: '1400px', margin: '0 auto' },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: '14px',
    marginBottom: '18px',
  },
  statCard: {
    background: 'white',
    border: '1px solid #d5e8eb',
    borderRadius: '14px',
    padding: '14px 18px',
    boxShadow: '0 4px 14px rgba(11, 45, 51, 0.05)',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  statLabel: { fontSize: '12px', fontWeight: '600', color: '#4c757d', textTransform: 'uppercase', letterSpacing: '0.04em' },
  statValue: { fontSize: '24px', fontWeight: '800', color: '#0e3b43' },
  toolbar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '12px',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '18px',
  },
  searchInput: {
    flex: '1 1 280px',
    maxWidth: '420px',
    padding: '10px 14px',
    borderRadius: '10px',
    border: '1.5px solid #cde2e6',
    background: 'white',
    color: '#0e3b43',
    fontSize: '14px',
    outline: 'none',
  },
  filterPills: { display: 'flex', flexWrap: 'wrap', gap: '8px' },
  filterPill: {
    padding: '7px 14px',
    borderRadius: '999px',
    border: '1px solid #cde2e6',
    background: 'white',
    color: '#154d55',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  filterPillActive: {
    padding: '7px 14px',
    borderRadius: '999px',
    border: 'none',
    background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)',
    color: 'white',
    fontSize: '13px',
    fontWeight: '700',
    cursor: 'pointer',
    boxShadow: '0 4px 10px rgba(27, 101, 110, 0.22)',
  },
  empty: {
    textAlign: 'center',
    padding: '60px',
    background: 'white',
    borderRadius: '16px',
    border: '1px solid #d5e8eb',
  },
  emptyText: { color: '#1b656e', fontSize: '15px', fontWeight: '600' },
  tableWrap: {
    overflowX: 'auto',
    background: 'white',
    borderRadius: '16px',
    border: '1px solid #d5e8eb',
    boxShadow: '0 6px 20px rgba(11, 45, 51, 0.06)',
  },
  table: { width: '100%', borderCollapse: 'collapse' },
  tableHeader: { background: 'linear-gradient(135deg, #154d55 0%, #247b84 100%)' },
  th: { padding: '14px 16px', textAlign: 'left', color: 'white', fontWeight: '700', fontSize: '12px', letterSpacing: '0.04em', textTransform: 'uppercase' },
  tr: { borderBottom: '1px solid #e6f1f3' },
  td: { padding: '13px 16px', fontSize: '13px', color: '#0e3b43', verticalAlign: 'middle' },
  timeText: { fontSize: '12px', color: '#154d55', lineHeight: '1.6' },
  notSet: { fontSize: '12px', color: '#83aab0' },
  itemCount: { background: '#e5f3f5', color: '#154d55', padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: '700', whiteSpace: 'nowrap' },
  badge: { padding: '4px 10px', borderRadius: '999px', color: 'white', fontSize: '11px', fontWeight: '700', letterSpacing: '0.02em', whiteSpace: 'nowrap' },
  actionsWrap: { display: 'flex', flexWrap: 'wrap', gap: '6px' },
  actionBtn: { padding: '6px 10px', background: '#1b656e', color: 'white', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: '600', cursor: 'pointer', whiteSpace: 'nowrap' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(9, 36, 41, 0.58)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' },
  modalContent: { background: 'white', borderRadius: '18px', padding: '28px', width: '100%', maxWidth: '580px', maxHeight: '90vh', overflowY: 'auto', border: '1px solid #d5e8eb', boxShadow: '0 20px 50px rgba(9, 36, 41, 0.25)' },
  modalTitle: { fontSize: '20px', fontWeight: '700', color: '#0e3b43', margin: '0 0 18px' },
  subTitle: { fontSize: '14px', fontWeight: '700', color: '#154d55', margin: '16px 0 10px' },
  sectionBox: { background: '#f5fafb', borderRadius: '12px', padding: '16px', marginTop: '14px', marginBottom: '8px', border: '1px solid #d5e8eb' },
  sectionBoxTitle: { fontSize: '14px', fontWeight: '700', color: '#0e3b43', margin: '0 0 10px' },
  label: { display: 'block', fontSize: '13px', color: '#154d55', fontWeight: '600', marginBottom: '6px', marginTop: '10px' },
  input: { width: '100%', padding: '10px 12px', border: '1.5px solid #cde2e6', borderRadius: '9px', fontSize: '14px', display: 'block', color: '#0e3b43', marginBottom: '4px', boxSizing: 'border-box' },
  hint: { fontSize: '12px', color: '#618c92', marginTop: '6px' },
  modalBtns: { display: 'flex', gap: '10px', marginTop: '20px' },
  saveBtn: { flex: 1, padding: '12px', background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)', color: 'white', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: '700', cursor: 'pointer' },
  cancelBtn: { flex: 1, padding: '12px', background: 'white', color: '#154d55', border: '1.5px solid #1b656e', borderRadius: '10px', fontSize: '15px', fontWeight: '600', cursor: 'pointer' },
  itemList: { border: '1px solid #d5e8eb', borderRadius: '12px', overflow: 'hidden', marginBottom: '12px', maxHeight: '240px', overflowY: 'auto' },
  itemRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid #e6f1f3' },
  itemName: { fontSize: '14px', color: '#0e3b43' },
  removeBtn: { padding: '5px 11px', background: '#c62828', color: 'white', border: 'none', borderRadius: '7px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' },
  addItemBtn: { padding: '5px 11px', background: '#1b7a46', color: 'white', border: 'none', borderRadius: '7px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' },
};