import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';
import AdminReports from '../components/AdminReports';
import AdminFeedback from '../components/AdminFeedback';

export default function Admin() {
  const [menuItems, setMenuItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [tab, setTab] = useState('menu');
  const [newItem, setNewItem] = useState({ name: '', description: '', price: '', category: '' });
  const [editItem, setEditItem] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', description: '', price: '', category: '' });
  const navigate = useNavigate();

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

  const logout = () => { localStorage.clear(); navigate('/login'); };

  const statusColor = (status) => {
    if (status === 'pending') return '#ff9800';
    if (status === 'preparing') return '#018ABE';
    if (status === 'ready') return '#4caf50';
    return '#9e9e9e';
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h1 style={styles.headerTitle}>⚙️ Admin Panel</h1>
                <div style={styles.headerRight}>
          <button style={styles.kitchenBtn} onClick={() => navigate('/preorder-groups')}>📦 Pre-order Groups</button>
          <button style={styles.kitchenBtn} onClick={() => navigate('/quantity-control')}>📊 Quantity</button>
          <button style={styles.kitchenBtn} onClick={() => navigate('/customers')}>👥 Customers</button>
          <button style={styles.kitchenBtn} onClick={() => navigate('/kitchen')}>Kitchen</button>
          <button style={styles.kitchenBtn} onClick={() => navigate('/billing')}>Billing</button>
          <button style={styles.outlineBtn} onClick={logout}>Logout</button>
          <button style={styles.kitchenBtn} onClick={() => navigate('/slots')}>🕐 Slots</button>
          <button style={styles.kitchenBtn} onClick={() => navigate('/meal-plans')}>🍽️ Meal Plans</button>
        </div>
      </div>

      <div style={styles.tabs}>
        <button style={tab === 'menu' ? styles.activeTab : styles.tab} onClick={() => setTab('menu')}>Menu</button>
        <button style={tab === 'orders' ? styles.activeTab : styles.tab} onClick={() => setTab('orders')}>Orders</button>
        <button style={tab === 'add' ? styles.activeTab : styles.tab} onClick={() => setTab('add')}>Add Item</button>
        <button style={tab === 'reports' ? styles.activeTab : styles.tab} onClick={() => setTab('reports')}>Reports</button>
        <button style={tab === 'feedback' ? styles.activeTab : styles.tab} onClick={() => setTab('feedback')}>Feedback</button>
      </div>

      <div style={styles.toggleBar}>
        <span style={styles.toggleBarTitle}>Entire Menu</span>
        <div style={styles.toggleBarBtns}>
          <button style={styles.turnOnBtn} onClick={turnOnAll}>✅ Turn On All</button>
          <button style={styles.turnOffBtn} onClick={turnOffAll}>🔴 Turn Off All</button>
        </div>
      </div>

      {tab === 'menu' && (
        <div style={styles.menuHint}>
          ℹ️ Live timings for the Breakfast / Lunch / Dinner tabs are set in Pre-order Groups
        </div>
      )}

      <div style={styles.body}>
        {tab === 'menu' && (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeader}>
                <th style={styles.th}>Name</th>
                <th style={styles.th}>Category</th>
                <th style={styles.th}>Price</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {menuItems.map(item => (
                <tr key={item.id} style={styles.tr}>
                  <td style={styles.td}>{item.name}</td>
                  <td style={styles.td}>{item.category}</td>
                  <td style={styles.td}>₹{item.price}</td>
                  <td style={styles.td}>
                    <span style={{...styles.badge, background: item.is_available ? '#4caf50' : '#e53935'}}>
                      {item.is_available ? 'Available' : 'Unavailable'}
                    </span>
                  </td>
                  <td style={styles.td}>
                    <button style={styles.toggleBtn} onClick={() => toggleItem(item.id)}>
                      {item.is_available ? 'Turn Off' : 'Turn On'}
                    </button>
                    <button style={styles.editBtn} onClick={() => {
                      setEditItem(item);
                      setEditForm({ name: item.name, description: item.description || '', price: item.price, category: item.category });
                    }}>Edit</button>
                    <button style={styles.deleteBtn} onClick={() => deleteItem(item.id)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'orders' && (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeader}>
                <th style={styles.th}>Bill No</th>
                <th style={styles.th}>Customer</th>
                <th style={styles.th}>Amount</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Time</th>
              </tr>
            </thead>
            <tbody>
              {orders.map(order => (
                <tr key={order.id} style={styles.tr}>
                  <td style={styles.td}>{order.bill_number}</td>
                  <td style={styles.td}>{order.customer_name}</td>
                  <td style={styles.td}>₹{order.total_amount}</td>
                  <td style={styles.td}>
                    <span style={{...styles.badge, background: statusColor(order.status)}}>
                      {order.status}
                    </span>
                  </td>
                  <td style={styles.td}>{new Date(order.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'add' && (
          <div style={styles.addForm}>
            <h2 style={styles.addFormTitle}>Add New Menu Item</h2>
            <form onSubmit={addItem}>
              <input style={styles.input} placeholder="Item Name" value={newItem.name}
                onChange={e => setNewItem({...newItem, name: e.target.value})} required />
              <input style={styles.input} placeholder="Description" value={newItem.description}
                onChange={e => setNewItem({...newItem, description: e.target.value})} />
              <input style={styles.input} placeholder="Price (₹)" type="number" value={newItem.price}
                onChange={e => setNewItem({...newItem, price: e.target.value})} required />
              <select style={styles.input} value={newItem.category}
                onChange={e => setNewItem({...newItem, category: e.target.value})} required>
                <option value="">Select Category</option>
                <option value="Breakfast">Breakfast</option>
                <option value="Lunch">Lunch</option>
                <option value="Snacks">Snacks</option>
                <option value="Beverages">Beverages</option>
                <option value="Desserts">Desserts</option>
              </select>
              <button style={styles.addBtn} type="submit">Add to Menu</button>
            </form>
          </div>
        )}

        {tab === 'reports' && <AdminReports />}
        {tab === 'feedback' && <AdminFeedback />}
      </div>

      {editItem && (
        <div style={styles.modal}>
          <div style={styles.modalContent}>
            <h2 style={styles.modalTitle}>Edit Menu Item</h2>
            <input style={styles.input} placeholder="Item Name" value={editForm.name}
              onChange={e => setEditForm({...editForm, name: e.target.value})} required />
            <input style={styles.input} placeholder="Description" value={editForm.description}
              onChange={e => setEditForm({...editForm, description: e.target.value})} />
            <input style={styles.input} placeholder="Price (₹)" type="number" value={editForm.price}
              onChange={e => setEditForm({...editForm, price: e.target.value})} required />
            <input style={styles.input} placeholder="Category" value={editForm.category}
              onChange={e => setEditForm({...editForm, category: e.target.value})} required />
            <div style={styles.modalActions}>
              <button style={styles.cancelBtn} onClick={() => setEditItem(null)}>Cancel</button>
              <button style={styles.saveBtn} onClick={saveEdit}>Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: { minHeight: '100vh', background: '#D6EBEE' },
  header: { background: '#001B48', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { fontSize: '22px', color: 'white', fontWeight: 'bold' },
  headerRight: { display: 'flex', gap: '10px' },
  kitchenBtn: { padding: '8px 16px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' },
  outlineBtn: { padding: '8px 16px', border: '1px solid #97CADB', background: 'transparent', color: '#97CADB', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' },
  tabs: { background: 'white', padding: '0 24px', display: 'flex', gap: '4px', borderBottom: '1px solid #D6EBEE' },
  tab: { padding: '16px 20px', border: 'none', background: 'none', color: '#018ABE', fontSize: '15px', cursor: 'pointer' },
  activeTab: { padding: '16px 20px', border: 'none', background: 'none', color: '#02457A', fontSize: '15px', fontWeight: 'bold', borderBottom: '3px solid #02457A', cursor: 'pointer' },
  toggleBar: { background: 'white', padding: '12px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #D6EBEE' },
  toggleBarTitle: { fontSize: '15px', fontWeight: 'bold', color: '#001B48' },
  toggleBarBtns: { display: 'flex', gap: '8px' },
  menuHint: { background: '#D6EBEE', color: '#02457A', padding: '8px 24px', fontSize: '12px', fontWeight: '600' },
  turnOnBtn: { padding: '8px 14px', background: '#4caf50', color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: 'bold' },
  turnOffBtn: { padding: '8px 14px', background: '#e53935', color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', fontWeight: 'bold' },
  body: { padding: '24px', maxWidth: '1100px', margin: '0 auto' },
  table: { width: '100%', borderCollapse: 'collapse', background: 'white', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  tableHeader: { background: '#02457A' },
  th: { padding: '14px 16px', textAlign: 'left', color: 'white', fontWeight: 'bold' },
  tr: { borderBottom: '1px solid #D6EBEE' },
  td: { padding: '14px 16px', fontSize: '14px', color: '#001B48' },
  badge: { padding: '4px 10px', borderRadius: '20px', color: 'white', fontSize: '12px', fontWeight: 'bold' },
  toggleBtn: { padding: '6px 12px', background: '#018ABE', color: 'white', border: 'none', borderRadius: '6px', fontSize: '13px', marginRight: '8px', cursor: 'pointer' },
  editBtn: { padding: '6px 12px', background: '#018ABE', color: 'white', border: 'none', borderRadius: '6px', fontSize: '13px', marginRight: '8px', cursor: 'pointer' },
  deleteBtn: { padding: '6px 12px', background: '#e53935', color: 'white', border: 'none', borderRadius: '6px', fontSize: '13px', cursor: 'pointer' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  modalContent: { background: 'white', borderRadius: '16px', padding: '28px', width: '90%', maxWidth: '440px' },
  modalTitle: { fontSize: '20px', fontWeight: 'bold', color: '#001B48', marginBottom: '20px' },
  modalActions: { display: 'flex', gap: '10px', marginTop: '4px' },
  cancelBtn: { flex: 1, padding: '12px', background: '#D6EBEE', color: '#02457A', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  saveBtn: { flex: 1, padding: '12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  addForm: { background: 'white', padding: '32px', borderRadius: '12px', maxWidth: '500px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  addFormTitle: { fontSize: '20px', fontWeight: 'bold', color: '#001B48', marginBottom: '20px' },
  input: { width: '100%', padding: '12px', marginBottom: '16px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '16px', display: 'block', color: '#001B48' },
  addBtn: { width: '100%', padding: '12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '16px', fontWeight: 'bold', cursor: 'pointer' },
};