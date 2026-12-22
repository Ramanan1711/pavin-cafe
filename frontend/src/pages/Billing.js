import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import AdminShell from '../components/AdminShell';
import toast from 'react-hot-toast';
import './Billing.css';

const CategoryIcon = ({ category }) => {
  const props = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.9',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  switch (category) {
    case 'Breakfast':
      return (
        <svg {...props}>
          <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
          <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
          <line x1="6" y1="2" x2="6" y2="4" />
          <line x1="10" y1="2" x2="10" y2="4" />
          <line x1="14" y1="2" x2="14" y2="4" />
        </svg>
      );
    case 'Beverages':
      return (
        <svg {...props}>
          <path d="M17 3H7l2 18h6l2-18Z" />
          <path d="M5 3h14" />
        </svg>
      );
    case 'Snacks':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 10h.01M15 9h.01M12 15h.01M10 14h.01" />
        </svg>
      );
    case 'Desserts':
      return (
        <svg {...props}>
          <path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8" />
          <path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1" />
          <path d="M2 21h20" />
          <path d="M12 3v4" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
          <path d="M7 2v20" />
          <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
        </svg>
      );
  }
};

const PayIcon = ({ id }) => {
  const props = {
    width: 15,
    height: 15,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '2',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  if (id === 'cash') {
    return (
      <svg {...props}>
        <rect x="2" y="6" width="20" height="12" rx="2" />
        <circle cx="12" cy="12" r="2.5" />
      </svg>
    );
  }
  if (id === 'upi') {
    return (
      <svg {...props}>
        <rect x="6" y="2" width="12" height="20" rx="2" />
        <line x1="12" y1="18" x2="12.01" y2="18" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <line x1="2" y1="10" x2="22" y2="10" />
    </svg>
  );
};

export default function Billing() {
  const [menuItems, setMenuItems] = useState([]);
  const [cart, setCart] = useState([]);
  const [paymentMode, setPaymentMode] = useState('cash');
  const [billGenerated, setBillGenerated] = useState(null);
  const [categories, setCategories] = useState([]);
  const [activeCategory, setActiveCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    if (!user.role) navigate('/login');
    fetchMenu();
  }, [navigate]);

  const fetchMenu = async () => {
    try {
      const res = await API.get('/menu');
      const available = res.data.filter((i) => i.is_available);
      setMenuItems(available);
      const cats = ['All', ...new Set(available.map((i) => i.category))];
      setCategories(cats);
    } catch {
      toast.error('Could not load menu items');
    }
  };

  const addToCart = (item) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) return prev.map((c) => (c.id === item.id ? { ...c, quantity: c.quantity + 1 } : c));
      return [...prev, { ...item, quantity: 1 }];
    });
  };

  const removeFromCart = (itemId) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === itemId);
      if (!existing) return prev;
      if (existing.quantity === 1) return prev.filter((c) => c.id !== itemId);
      return prev.map((c) => (c.id === itemId ? { ...c, quantity: c.quantity - 1 } : c));
    });
  };

  const clearCart = () => setCart([]);

  const getQty = (id) => {
    const item = cart.find((c) => c.id === id);
    return item ? item.quantity : 0;
  };

  const total = cart.reduce((sum, i) => sum + parseFloat(i.price) * i.quantity, 0);
  const totalUnits = cart.reduce((sum, i) => sum + i.quantity, 0);

  const placeBillingOrder = async () => {
    if (cart.length === 0) return toast.error('Cart is empty');
    if (submitting) return;
    setSubmitting(true);
    try {
      const items = cart.map((i) => ({ menu_item_id: i.id, quantity: i.quantity }));
      const res = await API.post('/orders', { items, payment_mode: paymentMode });
      setBillGenerated({ ...res.data, paymentMode, cartSnapshot: [...cart] });
      setCart([]);
      toast.success(`Bill ${res.data.order.bill_number} generated!`);
    } catch {
      toast.error('Failed to generate bill');
    } finally {
      setSubmitting(false);
    }
  };

  const printBill = () => window.print();
  const newBill = () => setBillGenerated(null);

  const countByCategory = useMemo(() => {
    const counts = { All: menuItems.length };
    menuItems.forEach((i) => {
      counts[i.category] = (counts[i.category] || 0) + 1;
    });
    return counts;
  }, [menuItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((i) => {
      if (activeCategory !== 'All' && i.category !== activeCategory) return false;
      if (q && !`${i.name} ${i.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [menuItems, activeCategory, search]);

  return (
    <AdminShell title="Counter Billing" flush>
      <div className="pos-wrap">
        {/* LEFT — MENU */}
        <div className="pos-left">
          <div className="pos-toolbar">
            <div className="pos-search-wrap">
              <span className="pos-search-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                type="text"
                className="pos-search"
                placeholder="Search items or category..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="pos-search-clear"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          <div className="pos-cat-bar">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`pos-cat ${activeCategory === cat ? 'is-active' : ''}`}
                onClick={() => setActiveCategory(cat)}
              >
                <span>{cat}</span>
                <span className="pos-cat-count">{countByCategory[cat] || 0}</span>
              </button>
            ))}
          </div>

          <div className="pos-menu-grid">
            {filteredItems.length === 0 ? (
              <div className="pos-empty-menu">
                <strong>No matching items found</strong>
                <p style={{ margin: '6px 0 0', fontSize: '13px' }}>Try another search term or category.</p>
              </div>
            ) : (
              filteredItems.map((item) => {
                const qty = getQty(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`pos-item-card ${qty > 0 ? 'in-cart' : ''}`}
                    onClick={() => addToCart(item)}
                  >
                    <div className="pos-item-top">
                      <span className="pos-item-icon">
                        <CategoryIcon category={item.category} />
                      </span>
                      {qty > 0 && <span className="pos-qty-badge">{qty}</span>}
                    </div>
                    <div className="pos-item-name">{item.name}</div>
                    <div className="pos-item-bottom">
                      <span className="pos-item-cat">{item.category}</span>
                      <span className="pos-item-price">₹{Number(item.price).toFixed(0)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT — BILL / RECEIPT */}
        <div className="pos-right">
          {!billGenerated ? (
            <>
              <div className="pos-bill-head">
                <div>
                  <h2 className="pos-bill-title">Current Bill</h2>
                  <p className="pos-bill-sub">Walk-in Counter Order</p>
                </div>
                <span className="pos-unit-pill">
                  {totalUnits} {totalUnits === 1 ? 'item' : 'items'}
                </span>
              </div>

              <div className="pos-cart-list">
                {cart.length === 0 ? (
                  <div className="pos-empty-cart">
                    <div className="pos-empty-circle" aria-hidden="true">
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="9" cy="21" r="1" />
                        <circle cx="20" cy="21" r="1" />
                        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                      </svg>
                    </div>
                    <p className="pos-empty-title">No items added yet</p>
                    <p className="pos-empty-desc">Tap any menu card to build the bill.</p>
                  </div>
                ) : (
                  cart.map((item) => (
                    <div key={item.id} className="pos-cart-row">
                      <div className="pos-cart-info">
                        <div className="pos-cart-name">{item.name}</div>
                        <div className="pos-cart-rate">₹{Number(item.price).toFixed(0)} each</div>
                      </div>
                      <div className="pos-qty-wrap">
                        <button type="button" className="pos-qty-btn" onClick={() => removeFromCart(item.id)}>−</button>
                        <span className="pos-qty-num">{item.quantity}</span>
                        <button type="button" className="pos-qty-btn" onClick={() => addToCart(item)}>+</button>
                      </div>
                      <div className="pos-cart-line-total">
                        ₹{(parseFloat(item.price) * item.quantity).toFixed(0)}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {cart.length > 0 && (
                <div className="pos-checkout">
                  <div className="pos-total-card">
                    <div>
                      <div className="pos-total-label">Total Payable</div>
                      <div className="pos-total-items">
                        {cart.length} line{cart.length === 1 ? '' : 's'} · {totalUnits} qty
                      </div>
                    </div>
                    <div className="pos-total-amount">₹{total.toFixed(0)}</div>
                  </div>

                  <p className="pos-pay-label">Payment Mode</p>
                  <div className="pos-pay-grid">
                    {[
                      { id: 'cash', label: 'Cash' },
                      { id: 'upi', label: 'UPI' },
                      { id: 'card', label: 'Card' },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`pos-pay-btn ${paymentMode === p.id ? 'is-active' : ''}`}
                        onClick={() => setPaymentMode(p.id)}
                      >
                        <PayIcon id={p.id} />
                        <span>{p.label}</span>
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className="pos-generate-btn"
                    onClick={placeBillingOrder}
                    disabled={submitting}
                  >
                    {submitting ? 'Generating Bill...' : 'Generate Bill & Send KOT'}
                  </button>
                  <button type="button" className="pos-clear-btn" onClick={clearCart}>
                    Clear Bill
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="pos-receipt-wrap">
              <div className="pos-receipt-scroll">
                <div className="pos-receipt-card" id="printBill">
                  <div className="pos-receipt-head">
                    <div className="pos-receipt-logo-badge">
                      <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" className="pos-receipt-logo-img" />
                    </div>
                    <h2 className="pos-receipt-title">Pavin Cafeteria</h2>
                    <p className="pos-receipt-sub">Kitchen Order Token</p>
                  </div>
                  <hr className="pos-receipt-divider" />
                  <div className="pos-meta-row">
                    <span className="pos-meta-label">Bill No</span>
                    <span className="pos-meta-value">{billGenerated.order.bill_number}</span>
                  </div>
                  <div className="pos-meta-row">
                    <span className="pos-meta-label">Date</span>
                    <span className="pos-meta-value">
                      {new Date(billGenerated.order.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </span>
                  </div>
                  <div className="pos-meta-row">
                    <span className="pos-meta-label">Payment</span>
                    <span className="pos-pay-tag">{billGenerated.paymentMode.toUpperCase()}</span>
                  </div>
                  <hr className="pos-receipt-divider" />
                  <table className="pos-receipt-table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Qty</th>
                        <th>Rate</th>
                        <th style={{ textAlign: 'right' }}>Amt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {billGenerated.cartSnapshot.map((item, i) => (
                        <tr key={i}>
                          <td>{item.name}</td>
                          <td>{item.quantity}</td>
                          <td>₹{Number(item.price).toFixed(0)}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>
                            ₹{(parseFloat(item.price) * item.quantity).toFixed(0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <hr className="pos-receipt-divider" />
                  <div className="pos-receipt-total">
                    <span>TOTAL</span>
                    <span>₹{Number(billGenerated.order.total_amount).toFixed(0)}</span>
                  </div>
                  <p className="pos-receipt-foot">
                    Thank you for dining with us! Please collect your order when your token is called.
                  </p>
                </div>
              </div>
              <div className="pos-receipt-actions">
                <button type="button" className="pos-print-btn" onClick={printBill}>Print Bill</button>
                <button type="button" className="pos-new-btn" onClick={newBill}>+ New Bill</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
