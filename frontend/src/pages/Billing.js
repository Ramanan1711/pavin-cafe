import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';

export default function Billing() {
  const [menuItems, setMenuItems] = useState([]);
  const [cart, setCart] = useState([]);
  const [paymentMode, setPaymentMode] = useState('cash');
  const [billGenerated, setBillGenerated] = useState(null);
  const [categories, setCategories] = useState([]);
  const [activeCategory, setActiveCategory] = useState('All');
  const navigate = useNavigate();

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    if (!user.role) navigate('/login');
    fetchMenu();
  }, [navigate]);

  const fetchMenu = async () => {
    const res = await API.get('/menu');
    const available = res.data.filter(i => i.is_available);
    setMenuItems(available);
    const cats = ['All', ...new Set(available.map(i => i.category))];
    setCategories(cats);
  };

  const addToCart = (item) => {
    const existing = cart.find(c => c.id === item.id);
    if (existing) setCart(cart.map(c => c.id === item.id ? {...c, quantity: c.quantity + 1} : c));
    else setCart([...cart, {...item, quantity: 1}]);
  };

  const removeFromCart = (itemId) => {
    const existing = cart.find(c => c.id === itemId);
    if (existing.quantity === 1) setCart(cart.filter(c => c.id !== itemId));
    else setCart(cart.map(c => c.id === itemId ? {...c, quantity: c.quantity - 1} : c));
  };

  const clearCart = () => setCart([]);

  const getQty = (id) => {
    const item = cart.find(c => c.id === id);
    return item ? item.quantity : 0;
  };

  const total = cart.reduce((sum, i) => sum + parseFloat(i.price) * i.quantity, 0);

  const placeBillingOrder = async () => {
    if (cart.length === 0) return toast.error('Cart is empty');
    try {
      const items = cart.map(i => ({ menu_item_id: i.id, quantity: i.quantity }));
      const res = await API.post('/orders', { items, payment_mode: paymentMode });
      setBillGenerated({ ...res.data, paymentMode, cartSnapshot: [...cart] });
      setCart([]);
      toast.success(`Bill #${res.data.order.bill_number} generated!`);
    } catch (err) {
      toast.error('Failed to generate bill');
    }
  };

  const printBill = () => window.print();
  const newBill = () => setBillGenerated(null);

  const filteredItems = activeCategory === 'All'
    ? menuItems
    : menuItems.filter(i => i.category === activeCategory);

  const categoryEmoji = { Breakfast: '🌅', Lunch: '🍱', Snacks: '🍔', Beverages: '🥤', Desserts: '🍰' };

  return (
    <div style={s.root}>
      {/* TOP BAR */}
      <div style={s.topBar}>
        <div style={s.topBarLeft}>
          <span style={s.logo}>🍽️</span>
          <div>
            <div style={s.appName}>Pavin Cafeteria</div>
            <div style={s.appSub}>Billing Desk</div>
          </div>
        </div>
        <div style={s.topBarRight}>
          <span style={s.clock}>{new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Kolkata' })}</span>
          <button style={s.logoutBtn} onClick={() => { localStorage.clear(); navigate('/login'); }}>Logout</button>
        </div>
      </div>

      {/* MAIN BODY */}
      <div style={s.body}>

        {/* LEFT — MENU */}
        <div style={s.left}>
          {/* Category Tabs */}
          <div style={s.catBar}>
            {categories.map(cat => (
              <button key={cat} style={activeCategory === cat ? s.activeCat : s.cat}
                onClick={() => setActiveCategory(cat)}>
                {cat}
              </button>
            ))}
          </div>

          {/* Menu Grid */}
          <div style={s.menuGrid}>
            {filteredItems.map(item => (
              <div key={item.id} style={s.menuCard} onClick={() => addToCart(item)}>
                {getQty(item.id) > 0 && <div style={s.badge}>{getQty(item.id)}</div>}
                <div style={s.menuEmoji}>{categoryEmoji[item.category] || '🍽️'}</div>
                <div style={s.menuName}>{item.name}</div>
                <div style={s.menuPrice}>₹{item.price}</div>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT — BILL */}
        <div style={s.right}>
          {!billGenerated ? (
            <>
              <div style={s.billHeader}>
                <h2 style={s.billTitle}>Current Bill</h2>
                <span style={s.itemCount}>{cart.length} items</span>
              </div>

              {/* Cart Items */}
              <div style={s.cartList}>
                {cart.length === 0 ? (
                  <div style={s.emptyCart}>
                    <div style={s.emptyIcon}>🛒</div>
                    <p style={s.emptyText}>Click on menu items to add</p>
                  </div>
                ) : (
                  cart.map(item => (
                    <div key={item.id} style={s.cartRow}>
                      <div style={s.cartInfo}>
                        <div style={s.cartName}>{item.name}</div>
                        <div style={s.cartPrice}>₹{(parseFloat(item.price) * item.quantity).toFixed(0)}</div>
                      </div>
                      <div style={s.cartControls}>
                        <button style={s.qtyBtn} onClick={() => removeFromCart(item.id)}>−</button>
                        <span style={s.qtyNum}>{item.quantity}</span>
                        <button style={s.qtyBtn} onClick={() => addToCart(item)}>+</button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Total */}
              {cart.length > 0 && (
                <div style={s.bottomSection}>
                  <div style={s.totalRow}>
                    <span style={s.totalLabel}>Total Amount</span>
                    <span style={s.totalAmount}>₹{total.toFixed(0)}</span>
                  </div>

                  {/* Payment Mode */}
                  <div style={s.paySection}>
                    <p style={s.payLabel}>Payment Mode</p>
                    <div style={s.payBtns}>
                      {[
                        { id: 'cash', label: '💵 Cash' },
                        { id: 'upi', label: '📱 UPI' },
                        { id: 'card', label: '💳 Card' },
                      ].map(p => (
                        <button key={p.id}
                          style={paymentMode === p.id ? s.activePayBtn : s.payBtn}
                          onClick={() => setPaymentMode(p.id)}>
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button style={s.generateBtn} onClick={placeBillingOrder}>
                    ✅ Generate Bill & Send KOT
                  </button>
                  <button style={s.clearBtn} onClick={clearCart}>
                    🗑️ Clear Bill
                  </button>
                </div>
              )}
            </>
          ) : (
            /* BILL RECEIPT */
            <div style={s.receipt}>
              <div style={s.receiptInner} id="printBill">
                <div style={s.receiptHeader}>
                  <div style={s.receiptLogo}>🍽️</div>
                  <h2 style={s.receiptTitle}>Pavin Cafeteria</h2>
                  <p style={s.receiptSub}>Kitchen Order Token</p>
                </div>
                <div style={s.receiptDivider} />
                <div style={s.receiptMeta}>
                  <div style={s.metaRow}>
                    <span style={s.metaLabel}>Bill No</span>
                    <span style={s.metaValue}>#{billGenerated.order.bill_number}</span>
                  </div>
                  <div style={s.metaRow}>
                    <span style={s.metaLabel}>Date</span>
                    <span style={s.metaValue}>{new Date(billGenerated.order.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</span>
                  </div>
                  <div style={s.metaRow}>
                    <span style={s.metaLabel}>Payment</span>
                    <span style={s.metaValue}>{billGenerated.paymentMode.toUpperCase()}</span>
                  </div>
                </div>
                <div style={s.receiptDivider} />
                <table style={s.receiptTable}>
                  <thead>
                    <tr>
                      <th style={s.rth}>Item</th>
                      <th style={s.rth}>Qty</th>
                      <th style={s.rth}>Rate</th>
                      <th style={s.rth}>Amt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {billGenerated.cartSnapshot.map((item, i) => (
                      <tr key={i}>
                        <td style={s.rtd}>{item.name}</td>
                        <td style={s.rtd}>{item.quantity}</td>
                        <td style={s.rtd}>₹{item.price}</td>
                        <td style={s.rtd}>₹{(parseFloat(item.price) * item.quantity).toFixed(0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={s.receiptDivider} />
                <div style={s.receiptTotal}>
                  <span>TOTAL</span>
                  <span>₹{billGenerated.order.total_amount}</span>
                </div>
                <p style={s.receiptFooter}>Thank you! Please collect your order when called. 😊</p>
              </div>
              <div style={s.receiptBtns}>
                <button style={s.printBtn} onClick={printBill}>🖨️ Print Bill</button>
                <button style={s.newBillBtn} onClick={newBill}>+ New Bill</button>
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @media print {
          body * { visibility: hidden; }
          #printBill, #printBill * { visibility: visible; }
          #printBill { position: absolute; left: 0; top: 0; width: 100%; }
        }
      `}</style>
    </div>
  );
}

const s = {
  root: { height: '100vh', display: 'flex', flexDirection: 'column', background: '#f0f6f8', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif', overflow: 'hidden' },
  topBar: { background: '#001B48', padding: '12px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 },
  topBarLeft: { display: 'flex', alignItems: 'center', gap: '12px' },
  logo: { fontSize: '28px' },
  appName: { color: 'white', fontSize: '18px', fontWeight: 'bold', lineHeight: '1.2' },
  appSub: { color: '#97CADB', fontSize: '12px' },
  topBarRight: { display: 'flex', alignItems: 'center', gap: '16px' },
  clock: { color: '#97CADB', fontSize: '13px' },
  logoutBtn: { padding: '6px 14px', background: 'rgba(255,255,255,0.1)', color: 'white', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '6px', cursor: 'pointer', fontSize: '13px' },
  body: { display: 'flex', flex: 1, overflow: 'hidden' },
  left: { flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '16px', gap: '12px' },
  catBar: { display: 'flex', gap: '8px', flexWrap: 'wrap', flexShrink: 0 },
  cat: { padding: '8px 18px', background: 'white', border: '1.5px solid #97CADB', borderRadius: '20px', cursor: 'pointer', fontSize: '13px', color: '#02457A', fontWeight: '500' },
  activeCat: { padding: '8px 18px', background: '#02457A', border: 'none', borderRadius: '20px', cursor: 'pointer', fontSize: '13px', color: 'white', fontWeight: 'bold' },
  menuGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '12px', overflowY: 'auto', paddingBottom: '8px' },
  menuCard: { background: 'white', borderRadius: '12px', padding: '16px', textAlign: 'center', cursor: 'pointer', position: 'relative', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', border: '2px solid transparent', transition: 'all 0.15s' },
  badge: { position: 'absolute', top: '8px', right: '8px', background: '#02457A', color: 'white', borderRadius: '50%', width: '22px', height: '22px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 'bold' },
  menuEmoji: { fontSize: '40px', marginBottom: '8px' },
  menuName: { fontSize: '13px', fontWeight: '600', color: '#001B48', marginBottom: '4px' },
  menuPrice: { fontSize: '15px', fontWeight: 'bold', color: '#02457A' },
  right: { width: '360px', background: 'white', borderLeft: '1px solid #D6EBEE', display: 'flex', flexDirection: 'column', overflow: 'hidden' },
  billHeader: { padding: '16px 20px', borderBottom: '1px solid #D6EBEE', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 },
  billTitle: { fontSize: '18px', fontWeight: 'bold', color: '#001B48', margin: 0 },
  itemCount: { background: '#D6EBEE', color: '#02457A', padding: '4px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 'bold' },
  cartList: { flex: 1, overflowY: 'auto', padding: '12px 20px' },
  emptyCart: { textAlign: 'center', paddingTop: '60px' },
  emptyIcon: { fontSize: '48px', marginBottom: '12px' },
  emptyText: { color: '#97CADB', fontSize: '14px' },
  cartRow: { marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid #f0f6f8' },
  cartInfo: { display: 'flex', justifyContent: 'space-between', marginBottom: '6px' },
  cartName: { fontSize: '14px', fontWeight: '500', color: '#001B48' },
  cartPrice: { fontSize: '14px', fontWeight: 'bold', color: '#02457A' },
  cartControls: { display: 'flex', alignItems: 'center', gap: '8px' },
  qtyBtn: { width: '28px', height: '28px', border: '1.5px solid #02457A', background: 'white', color: '#02457A', borderRadius: '50%', cursor: 'pointer', fontSize: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  qtyNum: { fontSize: '15px', fontWeight: 'bold', minWidth: '24px', textAlign: 'center', color: '#001B48' },
  bottomSection: { padding: '16px 20px', borderTop: '1px solid #D6EBEE', flexShrink: 0 },
  totalRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' },
  totalLabel: { fontSize: '16px', fontWeight: 'bold', color: '#001B48' },
  totalAmount: { fontSize: '24px', fontWeight: 'bold', color: '#02457A' },
  paySection: { marginBottom: '16px' },
  payLabel: { fontSize: '12px', color: '#018ABE', fontWeight: '600', marginBottom: '8px' },
  payBtns: { display: 'flex', gap: '8px' },
  payBtn: { flex: 1, padding: '10px', background: '#f0f6f8', border: '1.5px solid #D6EBEE', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', color: '#02457A', fontWeight: '500' },
  activePayBtn: { flex: 1, padding: '10px', background: '#02457A', border: 'none', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', color: 'white', fontWeight: 'bold' },
  generateBtn: { width: '100%', padding: '14px', background: '#02457A', color: 'white', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer', marginBottom: '8px' },
  clearBtn: { width: '100%', padding: '10px', background: 'white', color: '#e53935', border: '1.5px solid #e53935', borderRadius: '10px', fontSize: '13px', cursor: 'pointer' },
  receipt: { flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
  receiptInner: { flex: 1, overflowY: 'auto', padding: '24px' },
  receiptHeader: { textAlign: 'center', marginBottom: '16px' },
  receiptLogo: { fontSize: '40px', marginBottom: '8px' },
  receiptTitle: { fontSize: '20px', color: '#001B48', margin: '0 0 4px' },
  receiptSub: { color: '#018ABE', fontSize: '13px', margin: 0 },
  receiptDivider: { border: 'none', borderTop: '1px dashed #97CADB', margin: '12px 0' },
  receiptMeta: { fontSize: '13px' },
  metaRow: { display: 'flex', justifyContent: 'space-between', marginBottom: '6px' },
  metaLabel: { color: '#018ABE' },
  metaValue: { fontWeight: '600', color: '#001B48' },
  receiptTable: { width: '100%', borderCollapse: 'collapse', fontSize: '13px' },
  rth: { textAlign: 'left', padding: '6px 4px', color: '#018ABE', borderBottom: '1px solid #D6EBEE' },
  rtd: { padding: '6px 4px', color: '#333' },
  receiptTotal: { display: 'flex', justifyContent: 'space-between', fontSize: '18px', fontWeight: 'bold', color: '#02457A', padding: '8px 0' },
  receiptFooter: { textAlign: 'center', color: '#018ABE', fontSize: '13px', marginTop: '12px' },
  receiptBtns: { padding: '16px 20px', borderTop: '1px solid #D6EBEE', display: 'flex', gap: '10px', flexShrink: 0 },
  printBtn: { flex: 1, padding: '12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' },
  newBillBtn: { flex: 1, padding: '12px', background: 'white', color: '#02457A', border: '1.5px solid #02457A', borderRadius: '10px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' },
};