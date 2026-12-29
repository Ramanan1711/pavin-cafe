import React, { useState, useEffect, useRef } from 'react';
import API from '../api';
import toast from 'react-hot-toast';
import AdminReports from '../components/AdminReports';
import AdminFeedback from '../components/AdminFeedback';
import AdminShell, { canAccessSubPage, firstAllowedSubPage, getStoredAdminUser } from '../components/AdminShell';
import AppIcon from '../components/AppIcon';
import './Admin.css';

export default function Admin() {
  const [menuItems, setMenuItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const currentAdmin = getStoredAdminUser();
  const canTab = (id) => canAccessSubPage(currentAdmin, '/admin', id);
  const [tab, setTab] = useState(() => firstAllowedSubPage(currentAdmin, '/admin', 'menu'));
  const [newItem, setNewItem] = useState({ name: '', description: '', price: '', category: '' });
  const [editItem, setEditItem] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', description: '', price: '', category: '' });
  const [openMenu, setOpenMenu] = useState(null); // { item, top, left, openUp }
  const actionMenuRef = useRef(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e) => {
      if (actionMenuRef.current && actionMenuRef.current.contains(e.target)) return;
      if (e.target.closest && e.target.closest('.admin-kebab-btn')) return;
      setOpenMenu(null);
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    const handleScroll = () => setOpenMenu(null);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [openMenu]);

  const toggleActionMenu = (e, item) => {
    e.stopPropagation();
    if (openMenu?.item?.id === item.id) {
      setOpenMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 240;
    const approxHeight = 215;
    const openUp = window.innerHeight - rect.bottom < approxHeight && rect.top > approxHeight;
    const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12));
    const top = openUp ? rect.top - 8 : rect.bottom + 8;
    setOpenMenu({ item, top, left, openUp });
  };

  useEffect(() => {
    API.get('/menu/admin').then(res => setMenuItems(res.data));
    API.get('/orders/all').then(res => {
      const seen = new Set();
      const deduped = res.data.filter(order => {
        if (seen.has(order.id)) return false;
        seen.add(order.id);
        return true;
      });
      setOrders(deduped);
    });
  }, []);

  const toggleItem = async (id) => {
    try {
      const res = await API.patch(`/menu/${id}/toggle`);
      setMenuItems(menuItems.map(item => item.id === id ? res.data : item));
      toast.success('Menu item updated');
    } catch { toast.error('Failed to update item'); }
  };

  const addItem = async (e) => {
    e.preventDefault();
    try {
      const res = await API.post('/menu', newItem);
      setMenuItems([...menuItems, res.data]);
      setNewItem({ name: '', description: '', price: '', category: '' });
      toast.success('Item added to menu');
    } catch { toast.error('Failed to add item'); }
  };

  const saveEdit = async () => {
    try {
      const res = await API.put(`/menu/${editItem.id}`, editForm);
      setMenuItems(menuItems.map(i => i.id === editItem.id ? res.data : i));
      setEditItem(null);
      toast.success('Item updated');
    } catch { toast.error('Failed to update item'); }
  };

  const deleteItem = async (id) => {
    try {
      await API.delete(`/menu/${id}`);
      setMenuItems(menuItems.filter(item => item.id !== id));
      toast.success('Item removed');
    } catch { toast.error('Failed to delete item'); }
  };

  const turnOnAll = async () => {
    await API.post('/menu/turnon-all');
    const res = await API.get('/menu/admin');
    setMenuItems(res.data);
    toast.success('All items turned ON');
  };

  const turnOffAll = async () => {
    await API.post('/menu/turnoff-all');
    const res = await API.get('/menu/admin');
    setMenuItems(res.data);
    toast.success('All items turned OFF');
  };

  const statusColor = (status) => {
    if (status === 'pending') return '#ff9800';
    if (status === 'preparing') return '#31929b';
    if (status === 'ready') return '#2e7d32';
    return '#78909c';
  };

  const availableCount = menuItems.filter((i) => i.is_available).length;
  const totalOrderValue = orders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
  const currentUser = (() => {
    try { return JSON.parse(localStorage.getItem('user') || '{}'); } catch { return {}; }
  })();
  const isSuperAdmin = Boolean(
    currentUser?.role === 'admin' && (
      currentUser?.is_super_admin === true ||
      Number(currentUser?.id) === 24 ||
      String(currentUser?.email || '').toLowerCase() === 'admin@pavincafeteria.com'
    )
  );

  return (
    <AdminShell
      title="Admin Dashboard"
      subtitle={`Pavin Cafeteria${isSuperAdmin ? ' · Super Admin' : ''}`}
    >
      <div className="admin-main" style={{ padding: 0 }}>
        <section className="admin-kpi-grid" aria-label="Summary metrics">
          <div className="admin-kpi-card">
            <span className="admin-kpi-label">Menu Items</span>
            <span className="admin-kpi-value">{menuItems.length}</span>
          </div>
          <div className="admin-kpi-card">
            <span className="admin-kpi-label">Available Now</span>
            <span className="admin-kpi-value">{availableCount}</span>
          </div>
          <div className="admin-kpi-card">
            <span className="admin-kpi-label">Recent Orders</span>
            <span className="admin-kpi-value">{orders.length}</span>
          </div>
          <div className="admin-kpi-card">
            <span className="admin-kpi-label">Orders Value</span>
            <span className="admin-kpi-value">₹{totalOrderValue.toFixed(0)}</span>
          </div>
        </section>

        <div className="admin-toolbar-card">
          <div className="admin-tabs" role="tablist">
            {canTab('menu') && <button type="button" className={`admin-tab ${tab === 'menu' ? 'is-active' : ''}`} onClick={() => setTab('menu')}>Menu</button>}
            {canTab('orders') && <button type="button" className={`admin-tab ${tab === 'orders' ? 'is-active' : ''}`} onClick={() => setTab('orders')}>Orders</button>}
            {canTab('add') && <button type="button" className={`admin-tab ${tab === 'add' ? 'is-active' : ''}`} onClick={() => setTab('add')}>Add Item</button>}
            {canTab('reports') && <button type="button" className={`admin-tab ${tab === 'reports' ? 'is-active' : ''}`} onClick={() => setTab('reports')}>Reports</button>}
            {canTab('feedback') && <button type="button" className={`admin-tab ${tab === 'feedback' ? 'is-active' : ''}`} onClick={() => setTab('feedback')}>Feedback</button>}
          </div>

          <div className="admin-bulk-controls">
            <span className="admin-bulk-label">Entire Menu:</span>
            <button type="button" className="admin-btn-on" onClick={turnOnAll}>
              <AppIcon name="check-circle" size={14} style={{ marginRight: 6 }} />
              Turn On All
            </button>
            <button type="button" className="admin-btn-off" onClick={turnOffAll}>
              <AppIcon name="power" size={14} style={{ marginRight: 6 }} />
              Turn Off All
            </button>
          </div>
        </div>

        {tab === 'menu' && (
          <div className="admin-hint-banner">
            <AppIcon name="info" size={14} style={{ marginRight: 6 }} />
            Live timings for the Breakfast / Lunch / Dinner tabs are set in Pre-order Groups
          </div>
        )}

        {tab === 'menu' && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Status</th>
                  <th className="admin-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {menuItems.map(item => (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td>{item.category}</td>
                    <td>₹{item.price}</td>
                    <td>
                      <span className="admin-badge" style={{ background: item.is_available ? '#2e7d32' : '#e53935' }}>
                        {item.is_available ? 'Available' : 'Unavailable'}
                      </span>
                    </td>
                    <td className="admin-actions-col">
                      <button
                        type="button"
                        className={`admin-kebab-btn ${openMenu?.item?.id === item.id ? 'is-open' : ''}`}
                        aria-label={`Actions for ${item.name}`}
                        aria-haspopup="menu"
                        aria-expanded={openMenu?.item?.id === item.id}
                        onClick={(e) => toggleActionMenu(e, item)}
                      >
                        ⋮
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'orders' && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Bill No</th>
                  <th>Customer</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {orders.map(order => (
                  <tr key={order.id}>
                    <td>{order.bill_number}</td>
                    <td>{order.customer_name}</td>
                    <td>₹{order.total_amount}</td>
                    <td>
                      <span className="admin-badge" style={{ background: statusColor(order.status) }}>
                        {order.status}
                      </span>
                    </td>
                    <td>{new Date(order.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'add' && (
          <div className="admin-card-form">
            <h2 className="admin-card-title">Add New Menu Item</h2>
            <form onSubmit={addItem}>
              <input className="admin-input" placeholder="Item Name" value={newItem.name}
                onChange={e => setNewItem({ ...newItem, name: e.target.value })} required />
              <input className="admin-input" placeholder="Description" value={newItem.description}
                onChange={e => setNewItem({ ...newItem, description: e.target.value })} />
              <input className="admin-input" placeholder="Price (₹)" type="number" value={newItem.price}
                onChange={e => setNewItem({ ...newItem, price: e.target.value })} required />
              <select className="admin-input" value={newItem.category}
                onChange={e => setNewItem({ ...newItem, category: e.target.value })} required>
                <option value="">Select Category</option>
                <option value="Breakfast">Breakfast</option>
                <option value="Lunch">Lunch</option>
                <option value="Snacks">Snacks</option>
                <option value="Beverages">Beverages</option>
                <option value="Desserts">Desserts</option>
              </select>
              <button className="admin-primary-btn" type="submit">Add to Menu</button>
            </form>
          </div>
        )}

        {tab === 'reports' && <AdminReports />}
        {tab === 'feedback' && <AdminFeedback />}
      </div>

      {openMenu && (
        <div
          ref={actionMenuRef}
          className={`admin-kebab-menu ${openMenu.openUp ? 'is-up' : ''}`}
          style={{ top: openMenu.top, left: openMenu.left }}
          role="menu"
        >
          <div className="admin-kebab-header">
            <p className="admin-kebab-title">{openMenu.item.name}</p>
            <div className="admin-kebab-meta">
              <span>{openMenu.item.category} · ₹{openMenu.item.price}</span>
              <span className={`admin-kebab-status ${openMenu.item.is_available ? 'is-on' : 'is-off'}`}>
                {openMenu.item.is_available ? '● Available' : '● Off'}
              </span>
            </div>
            {openMenu.item.description && (
              <p className="admin-kebab-desc">{openMenu.item.description}</p>
            )}
          </div>
          <button
            type="button"
            role="menuitem"
            className={`admin-kebab-item ${openMenu.item.is_available ? '' : 'is-on'}`}
            onClick={() => {
              const target = openMenu.item;
              setOpenMenu(null);
              toggleItem(target.id);
            }}
          >
            <AppIcon name={openMenu.item.is_available ? 'power' : 'check-circle'} size={15} />
            <span>{openMenu.item.is_available ? 'Turn Off Item' : 'Turn On Item'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="admin-kebab-item"
            onClick={() => {
              const target = openMenu.item;
              setOpenMenu(null);
              setEditItem(target);
              setEditForm({
                name: target.name,
                description: target.description || '',
                price: target.price,
                category: target.category,
              });
            }}
          >
            <AppIcon name="edit" size={15} />
            <span>Edit Item Details</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="admin-kebab-item is-danger"
            onClick={() => {
              const target = openMenu.item;
              setOpenMenu(null);
              deleteItem(target.id);
            }}
          >
            <AppIcon name="trash" size={15} />
            <span>Delete Item</span>
          </button>
        </div>
      )}

      {editItem && (
        <div className="admin-modal">
          <div className="admin-modal-card">
            <h2 className="admin-card-title">Edit Menu Item</h2>
            <input className="admin-input" placeholder="Item Name" value={editForm.name}
              onChange={e => setEditForm({ ...editForm, name: e.target.value })} required />
            <input className="admin-input" placeholder="Description" value={editForm.description}
              onChange={e => setEditForm({ ...editForm, description: e.target.value })} />
            <input className="admin-input" placeholder="Price (₹)" type="number" value={editForm.price}
              onChange={e => setEditForm({ ...editForm, price: e.target.value })} required />
            <input className="admin-input" placeholder="Category" value={editForm.category}
              onChange={e => setEditForm({ ...editForm, category: e.target.value })} required />
            <div className="admin-modal-actions">
              <button type="button" className="admin-cancel-btn" onClick={() => setEditItem(null)}>Cancel</button>
              <button type="button" className="admin-save-btn" onClick={saveEdit}>Save</button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
