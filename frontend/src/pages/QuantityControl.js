import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';

export default function QuantityControl() {
  const [items, setItems] = useState([]);
  const [editItem, setEditItem] = useState(null);
  const [isUnlimited, setIsUnlimited] = useState(true);
  const [dailyQty, setDailyQty] = useState('');
  const [restock, setRestock] = useState({ item: null, qty: '' });
  const navigate = useNavigate();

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
    setDailyQty(item.daily_quantity || '');
  };

  const saveQuantity = async () => {
    try {
      await API.patch(`/quantity/${editItem.id}/set`, {
        is_unlimited: isUnlimited,
        daily_quantity: isUnlimited ? null : parseInt(dailyQty),
      });
      toast.success('Quantity updated!');
      setEditItem(null);
      fetchItems();
    } catch { toast.error('Failed to update'); }
  };

  const doRestock = async () => {
    if (!restock.qty || parseInt(restock.qty) <= 0) return toast.error('Enter a valid quantity');
    try {
      await API.patch(`/quantity/${restock.item.id}/restock`, { quantity: parseInt(restock.qty) });
      toast.success(`Added ${restock.qty} to ${restock.item.name}`);
      setRestock({ item: null, qty: '' });
      fetchItems();
    } catch { toast.error('Failed to restock'); }
  };

  const categories = [...new Set(items.map(i => i.category))];

  return (
    <div style={s.container}>
      <div style={s.header}>
        <h1 style={s.headerTitle}>📊 Quantity Control</h1>
        <button style={s.backBtn} onClick={() => navigate('/admin')}>← Admin</button>
      </div>

      <div style={s.infoBar}>
        💡 Set daily quantity for limited items. Quantities reset at midnight automatically.
      </div>

      <div style={s.body}>
        {categories.map(cat => (
          <div key={cat} style={s.section}>
            <h2 style={s.catTitle}>{cat}</h2>
            <table style={s.table}>
              <thead>
                <tr style={s.tableHeader}>
                  <th style={s.th}>Item</th>
                  <th style={s.th}>Price</th>
                  <th style={s.th}>Type</th>
                  <th style={s.th}>Daily Qty</th>
                  <th style={s.th}>Remaining</th>
                  <th style={s.th}>Status</th>
                  <th style={s.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.filter(i => i.category === cat).map(item => (
                  <tr key={item.id} style={s.tr}>
                    <td style={s.td}><strong>{item.name}</strong></td>
                    <td style={s.td}>₹{item.price}</td>
                    <td style={s.td}>
                      <span style={{...s.typeBadge, background: item.is_unlimited !== false ? '#018ABE' : '#02457A'}}>
                        {item.is_unlimited !== false ? '∞ Unlimited' : '📦 Limited'}
                      </span>
                    </td>
                    <td style={s.td}>{item.daily_quantity || '—'}</td>
                    <td style={s.td}>
                      {item.is_unlimited !== false ? '∞' : (
                        <span style={{color: item.remaining_quantity === 0 ? '#e53935' : item.remaining_quantity < 10 ? '#ff9800' : '#4caf50', fontWeight: 'bold'}}>
                          {item.remaining_quantity ?? '—'}
                        </span>
                      )}
                    </td>
                    <td style={s.td}>
                      <span style={{...s.badge, background: item.is_available ? '#4caf50' : '#e53935'}}>
                        {item.is_available ? 'Available' : 'Sold Out'}
                      </span>
                    </td>
                    <td style={s.td}>
                      <button style={s.editBtn} onClick={() => openEdit(item)}>⚙️ Set</button>
                      {item.is_unlimited === false && item.daily_quantity && (
                        <button style={s.restockBtn} onClick={() => setRestock({ item, qty: '' })}>+ Restock</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      {/* Edit Modal */}
      {editItem && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <h2 style={s.modalTitle}>⚙️ {editItem.name}</h2>

            <p style={s.label}>Select Type:</p>
            <div style={s.optionRow}>
              <div
                style={{...s.optionCard, border: isUnlimited ? '2px solid #02457A' : '2px solid #D6EBEE', background: isUnlimited ? '#f0f6ff' : 'white'}}
                onClick={() => setIsUnlimited(true)}>
                <p style={s.optionIcon}>∞</p>
                <p style={s.optionTitle}>Unlimited</p>
                <p style={s.optionDesc}>Always available all day</p>
              </div>
              <div
                style={{...s.optionCard, border: !isUnlimited ? '2px solid #02457A' : '2px solid #D6EBEE', background: !isUnlimited ? '#f0f6ff' : 'white'}}
                onClick={() => setIsUnlimited(false)}>
                <p style={s.optionIcon}>📦</p>
                <p style={s.optionTitle}>Limited</p>
                <p style={s.optionDesc}>Set a daily quantity</p>
              </div>
            </div>

            {!isUnlimited && (
              <div style={{marginTop: '20px'}}>
                <label style={s.label}>Daily Quantity</label>
                <input
                  style={s.input}
                  type="number"
                  placeholder="e.g. 100"
                  value={dailyQty}
                  onChange={e => setDailyQty(e.target.value)}
                  min="1"
                />
                <p style={s.hint}>⏰ Resets automatically every day at midnight</p>
              </div>
            )}

            <div style={s.modalBtns}>
              <button style={s.saveBtn} onClick={saveQuantity}>Save Settings</button>
              <button style={s.cancelBtn} onClick={() => setEditItem(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Restock Modal */}
      {restock.item && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <h2 style={s.modalTitle}>+ Restock — {restock.item.name}</h2>
            <p style={s.hint}>Current remaining: <strong style={{color: '#02457A'}}>{restock.item.remaining_quantity}</strong></p>
            <label style={s.label}>Add Quantity</label>
            <input style={s.input} type="number" placeholder="e.g. 50" min="1"
              value={restock.qty}
              onChange={e => setRestock({...restock, qty: e.target.value})} />
            <div style={s.modalBtns}>
              <button style={s.saveBtn} onClick={doRestock}>Add Stock</button>
              <button style={s.cancelBtn} onClick={() => setRestock({ item: null, qty: '' })}>Cancel</button>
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
  backBtn: { padding: '8px 16px', background: 'rgba(255,255,255,0.15)', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' },
  infoBar: { background: '#02457A', padding: '10px 24px', color: '#97CADB', fontSize: '13px' },
  body: { padding: '24px' },
  section: { marginBottom: '32px' },
  catTitle: { fontSize: '18px', fontWeight: 'bold', color: '#001B48', marginBottom: '12px' },
  table: { width: '100%', borderCollapse: 'collapse', background: 'white', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  tableHeader: { background: '#02457A' },
  th: { padding: '12px 16px', textAlign: 'left', color: 'white', fontWeight: 'bold', fontSize: '13px' },
  tr: { borderBottom: '1px solid #D6EBEE' },
  td: { padding: '12px 16px', fontSize: '13px', color: '#001B48' },
  typeBadge: { padding: '3px 10px', borderRadius: '20px', color: 'white', fontSize: '11px', fontWeight: 'bold' },
  badge: { padding: '4px 10px', borderRadius: '20px', color: 'white', fontSize: '12px', fontWeight: 'bold' },
  editBtn: { padding: '5px 10px', background: '#02457A', color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', marginRight: '4px' },
  restockBtn: { padding: '5px 10px', background: '#4caf50', color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  modalContent: { background: 'white', borderRadius: '16px', padding: '32px', width: '480px', maxHeight: '90vh', overflowY: 'auto' },
  modalTitle: { fontSize: '20px', fontWeight: 'bold', color: '#001B48', marginBottom: '20px' },
  optionRow: { display: 'flex', gap: '12px', marginBottom: '8px' },
  optionCard: { flex: 1, padding: '16px', borderRadius: '12px', cursor: 'pointer', textAlign: 'center', transition: 'all 0.2s' },
  optionIcon: { fontSize: '24px', margin: '0 0 8px', fontWeight: 'bold', color: '#02457A' },
  optionTitle: { fontSize: '15px', fontWeight: 'bold', color: '#001B48', margin: '0 0 4px' },
  optionDesc: { fontSize: '12px', color: '#97CADB', margin: 0 },
  label: { display: 'block', fontSize: '13px', color: '#02457A', fontWeight: '600', marginBottom: '8px' },
  input: { width: '100%', padding: '12px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '15px', color: '#001B48', boxSizing: 'border-box' },
  hint: { fontSize: '12px', color: '#97CADB', marginTop: '8px' },
  modalBtns: { display: 'flex', gap: '10px', marginTop: '24px' },
  saveBtn: { flex: 1, padding: '12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  cancelBtn: { flex: 1, padding: '12px', background: 'white', color: '#02457A', border: '1.5px solid #02457A', borderRadius: '8px', fontSize: '15px', cursor: 'pointer' },
};