import React, { useState, useEffect, useMemo } from 'react';
import API from '../api';
import AdminShell from '../components/AdminShell';
import toast from 'react-hot-toast';
import './QuantityControl.css';

const BoxIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
    <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
  </svg>
);

const ClockIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

export default function QuantityControl() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // 'all' | 'limited' | 'unlimited' | 'low'

  const [editItem, setEditItem] = useState(null);
  const [isUnlimited, setIsUnlimited] = useState(true);
  const [dailyQty, setDailyQty] = useState('');
  const [saving, setSaving] = useState(false);

  const [restock, setRestock] = useState({ item: null, qty: '' });
  const [restocking, setRestocking] = useState(false);

  useEffect(() => {
    fetchItems();
  }, []);

  useEffect(() => {
    if (!editItem && !restock.item) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setEditItem(null);
        setRestock({ item: null, qty: '' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editItem, restock.item]);

  const fetchItems = async () => {
    setLoading(true);
    try {
      const res = await API.get('/quantity');
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch {
      toast.error('Could not load inventory');
    } finally {
      setLoading(false);
    }
  };

  const openEdit = (item) => {
    setEditItem(item);
    setIsUnlimited(item.is_unlimited !== false);
    setDailyQty(item.daily_quantity ? String(item.daily_quantity) : '');
  };

  const saveQuantity = async (e) => {
    if (e) e.preventDefault();
    if (!isUnlimited && (!dailyQty || parseInt(dailyQty, 10) < 1)) {
      return toast.error('Enter a valid daily quantity');
    }
    setSaving(true);
    try {
      await API.patch(`/quantity/${editItem.id}/set`, {
        is_unlimited: isUnlimited,
        daily_quantity: isUnlimited ? null : parseInt(dailyQty, 10),
      });
      toast.success('Quantity updated!');
      setEditItem(null);
      fetchItems();
    } catch {
      toast.error('Failed to update');
    } finally {
      setSaving(false);
    }
  };

  const doRestock = async (e) => {
    if (e) e.preventDefault();
    const qty = parseInt(restock.qty, 10);
    if (!qty || qty <= 0) return toast.error('Enter a valid quantity');
    setRestocking(true);
    try {
      await API.patch(`/quantity/${restock.item.id}/restock`, { quantity: qty });
      toast.success(`Added ${qty} to ${restock.item.name}`);
      setRestock({ item: null, qty: '' });
      fetchItems();
    } catch {
      toast.error('Failed to restock');
    } finally {
      setRestocking(false);
    }
  };

  const stats = useMemo(() => {
    const unlimited = items.filter((i) => i.is_unlimited !== false).length;
    const limited = items.length - unlimited;
    const low = items.filter(
      (i) => i.is_unlimited === false && Number(i.remaining_quantity ?? 0) < 10
    ).length;
    return { total: items.length, unlimited, limited, low };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'unlimited' && item.is_unlimited === false) return false;
      if (filter === 'limited' && item.is_unlimited !== false) return false;
      if (filter === 'low' && !(item.is_unlimited === false && Number(item.remaining_quantity ?? 0) < 10)) {
        return false;
      }
      if (q && !`${item.name} ${item.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, filter, search]);

  const categories = useMemo(
    () => [...new Set(filteredItems.map((i) => i.category))],
    [filteredItems]
  );

  const stockColor = (rem, daily) => {
    if (rem === 0) return '#c62828';
    if (rem < 10 || (daily > 0 && rem / daily < 0.25)) return '#d97706';
    return '#167a4b';
  };

  return (
    <AdminShell title="Quantity Control" flush>
      <div className="qc-wrap">
        {/* KPI Strip */}
        <section className="qc-kpi-grid" aria-label="Stock metrics">
          <div className="qc-kpi-card">
            <span className="qc-kpi-label">Total Items</span>
            <span className="qc-kpi-value">{stats.total}</span>
          </div>
          <div className="qc-kpi-card is-teal">
            <span className="qc-kpi-label">Unlimited</span>
            <span className="qc-kpi-value" style={{ color: '#154d55' }}>{stats.unlimited}</span>
          </div>
          <div className="qc-kpi-card">
            <span className="qc-kpi-label">Limited Stock</span>
            <span className="qc-kpi-value" style={{ color: '#b45309' }}>{stats.limited}</span>
          </div>
          <div className="qc-kpi-card is-warn">
            <span className="qc-kpi-label">Low / Sold Out</span>
            <span className="qc-kpi-value" style={{ color: stats.low > 0 ? '#c62828' : '#167a4b' }}>
              {stats.low}
            </span>
          </div>
        </section>

        {/* Search & Filter */}
        <div className="qc-toolbar">
          <div className="qc-search-wrap">
            <span className="qc-search-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              type="text"
              className="qc-search"
              placeholder="Search item or category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button type="button" className="qc-search-clear" onClick={() => setSearch('')} aria-label="Clear">
                ✕
              </button>
            )}
          </div>

          <div className="qc-filter-pills">
            {[
              { id: 'all', label: 'All', count: stats.total },
              { id: 'limited', label: 'Limited', count: stats.limited },
              { id: 'unlimited', label: 'Unlimited', count: stats.unlimited },
              { id: 'low', label: 'Low / Out', count: stats.low },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                className={`qc-pill ${filter === p.id ? 'is-active' : ''}`}
                onClick={() => setFilter(p.id)}
              >
                <span>{p.label}</span>
                <span className="qc-pill-count">{p.count}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="qc-info-banner">
          <ClockIcon />
          <span>Set daily limits for limited-batch items. Stock automatically resets every midnight (IST).</span>
        </div>

        {loading ? (
          <div className="qc-empty">Loading inventory...</div>
        ) : categories.length === 0 ? (
          <div className="qc-empty">No items match your current filter.</div>
        ) : (
          categories.map((cat) => {
            const catItems = filteredItems.filter((i) => i.category === cat);
            return (
              <section key={cat} className="qc-section">
                <div className="qc-section-head">
                  <h2 className="qc-cat-title">{cat}</h2>
                  <span className="qc-cat-badge">
                    {catItems.length} {catItems.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                <div className="qc-table-wrap">
                  <table className="qc-table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Price</th>
                        <th>Type</th>
                        <th>Daily Limit</th>
                        <th>Remaining</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {catItems.map((item) => {
                        const limited = item.is_unlimited === false;
                        const daily = Number(item.daily_quantity || 0);
                        const rem = Number(item.remaining_quantity ?? 0);
                        const pct = daily > 0 ? Math.min(100, Math.max(0, (rem / daily) * 100)) : 0;
                        const color = stockColor(rem, daily);

                        return (
                          <tr key={item.id}>
                            <td><strong>{item.name}</strong></td>
                            <td className="qc-price">₹{Number(item.price).toFixed(0)}</td>
                            <td>
                              <span className={`qc-type-pill ${limited ? 'is-limited' : 'is-unlimited'}`}>
                                {limited ? 'Limited' : '∞ Unlimited'}
                              </span>
                            </td>
                            <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                              {limited ? (daily || '—') : '—'}
                            </td>
                            <td className="qc-stock-cell">
                              {!limited ? (
                                <span style={{ color: '#154d55', fontWeight: 700, fontSize: '16px' }}>∞</span>
                              ) : (
                                <div>
                                  <div className="qc-stock-top" style={{ color }}>
                                    <span>{rem}</span>
                                    {daily > 0 && <span style={{ color: '#6b8b90', fontWeight: 600 }}>{Math.round(pct)}%</span>}
                                  </div>
                                  <div className="qc-stock-track">
                                    <div className="qc-stock-fill" style={{ width: `${pct}%`, background: color }} />
                                  </div>
                                </div>
                              )}
                            </td>
                            <td>
                              <span className={`qc-status-pill ${item.is_available ? 'is-on' : 'is-off'}`}>
                                <span className="qc-status-dot" />
                                {item.is_available ? 'Available' : 'Sold Out'}
                              </span>
                            </td>
                            <td>
                              <div className="qc-actions">
                                <button type="button" className="qc-btn-set" onClick={() => openEdit(item)}>
                                  Set Limit
                                </button>
                                {limited && item.daily_quantity && (
                                  <button
                                    type="button"
                                    className="qc-btn-restock"
                                    onClick={() => setRestock({ item, qty: '' })}
                                  >
                                    + Restock
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })
        )}
      </div>

      {/* Configure Quantity Modal */}
      {editItem && (
        <div className="qc-modal-backdrop" onClick={() => setEditItem(null)}>
          <div className="qc-modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="qc-modal-head">
              <div>
                <h2 className="qc-modal-title">{editItem.name}</h2>
                <p className="qc-modal-sub">{editItem.category} · ₹{Number(editItem.price).toFixed(0)}</p>
              </div>
              <button type="button" className="qc-modal-close" onClick={() => setEditItem(null)} aria-label="Close">✕</button>
            </div>

            <form className="qc-modal-body" onSubmit={saveQuantity}>
              <span className="qc-label">Availability Mode</span>
              <div className="qc-option-row">
                <button
                  type="button"
                  className={`qc-option-card ${isUnlimited ? 'is-selected' : ''}`}
                  onClick={() => setIsUnlimited(true)}
                >
                  <div className="qc-option-icon">∞</div>
                  <p className="qc-option-title">Unlimited</p>
                  <p className="qc-option-desc">Available all day</p>
                </button>
                <button
                  type="button"
                  className={`qc-option-card ${!isUnlimited ? 'is-selected' : ''}`}
                  onClick={() => setIsUnlimited(false)}
                >
                  <div className="qc-option-icon"><BoxIcon /></div>
                  <p className="qc-option-title">Limited</p>
                  <p className="qc-option-desc">Cap daily quantity</p>
                </button>
              </div>

              {!isUnlimited && (
                <div style={{ marginTop: '18px' }}>
                  <label className="qc-label">Daily Quantity</label>
                  <input
                    className="qc-input"
                    type="number"
                    placeholder="e.g. 100"
                    value={dailyQty}
                    onChange={(e) => setDailyQty(e.target.value)}
                    min="1"
                    required
                  />
                  <p className="qc-hint">Resets automatically every day at midnight (IST).</p>
                </div>
              )}

              <div className="qc-modal-actions">
                <button type="submit" className="qc-save-btn" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Settings'}
                </button>
                <button type="button" className="qc-cancel-btn" onClick={() => setEditItem(null)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Restock Modal */}
      {restock.item && (
        <div className="qc-modal-backdrop" onClick={() => setRestock({ item: null, qty: '' })}>
          <div className="qc-modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="qc-modal-head">
              <div>
                <h2 className="qc-modal-title">Restock — {restock.item.name}</h2>
                <p className="qc-modal-sub">Current remaining: {restock.item.remaining_quantity ?? 0}</p>
              </div>
              <button
                type="button"
                className="qc-modal-close"
                onClick={() => setRestock({ item: null, qty: '' })}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <form className="qc-modal-body" onSubmit={doRestock}>
              <label className="qc-label">Add Quantity</label>
              <input
                className="qc-input"
                type="number"
                placeholder="e.g. 50"
                min="1"
                value={restock.qty}
                onChange={(e) => setRestock({ ...restock, qty: e.target.value })}
                required
              />
              <div className="qc-preset-row">
                {[10, 25, 50, 100].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className="qc-preset-chip"
                    onClick={() => setRestock({ ...restock, qty: String(amt) })}
                  >
                    +{amt}
                  </button>
                ))}
              </div>

              <div className="qc-modal-actions">
                <button type="submit" className="qc-save-btn" disabled={restocking}>
                  {restocking ? 'Updating...' : 'Add Stock'}
                </button>
                <button
                  type="button"
                  className="qc-cancel-btn"
                  onClick={() => setRestock({ item: null, qty: '' })}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
