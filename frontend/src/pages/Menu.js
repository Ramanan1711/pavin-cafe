import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';
import AppIcon from '../components/AppIcon';

const getMealBanner = (meal, status) => {
  if (!status) return null;
  if (status.is_live) {
    const endTime = status.live_end ? status.live_end.slice(11, 16) : '';
    return { text: `${meal} is now open — Order before ${endTime}`, style: 'open' };
  }
  if (status.live_start) {
    const startIST = new Date(status.live_start.replace(' ', 'T') + '+05:30');
    const now = new Date();
    if (startIST < now) {
      return { text: `${meal} is closed for today`, style: 'closed' };
    }
    const timeStr = startIST.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
    return { text: `${meal} opens today at ${timeStr}`, style: 'closed' };
  }
  return { text: 'Items available: 10:00 AM – 3:00 PM on all weekdays', style: 'default' };
};

const mealGroupOf = (category) => {
  if (category === 'Breakfast') return 'Breakfast';
  if (category === 'Dinner') return 'Dinner';
  return 'Lunch';
};

export default function Menu() {
  const [menuItems, setMenuItems] = useState([]);
  const [cart, setCart] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCart, setShowCart] = useState(false);
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [walletAvailable, setWalletAvailable] = useState(0);
  const [useWallet, setUseWallet] = useState(false);
  const [activeMeal, setActiveMeal] = useState('Lunch');
  const [mealStatus, setMealStatus] = useState({});
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const isGuest = !localStorage.getItem('token') && localStorage.getItem('guestMode') === 'true';

  const lastRefreshRef = useRef(0);

  const fetchMenu = useCallback(() => {
    API.get('/menu')
      .then(res => {
        setMenuItems(res.data.filter(item => item.is_available));
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
      });
  }, []);

  // GET /slots/:meal_type matches meal_type exactly against what's stored in
  // meal_slots ("Breakfast"/"Lunch"/"Dinner", capitalized) - no case-folding
  // on the backend - so this must be called with the meal name as-is, not
  // lowercased, or it silently returns zero slots for every meal.
  const fetchSlotsForMeal = useCallback((meal) => {
    if (isGuest) return;
    API.get(`/slots/${meal}`)
      .then(res => setSlots(res.data.filter(s => s.is_active)))
      .catch(() => setSlots([]));
  }, [isGuest]);

  const fetchMealStatus = useCallback(async (autoSelectMeal = true) => {
    try {
      const res = await API.get('/menu/meal-status');
      setMealStatus(res.data);
      if (autoSelectMeal) {
        let meal = 'Lunch';
        if (res.data.breakfast?.is_live) meal = 'Breakfast';
        else if (res.data.lunch?.is_live) meal = 'Lunch';
        else if (res.data.dinner?.is_live) meal = 'Dinner';
        setActiveMeal(meal);
        fetchSlotsForMeal(meal);
      }
    } catch {}
  }, [fetchSlotsForMeal]);

  const fetchWallet = useCallback(() => {
    if (localStorage.getItem('token') && user.role === 'customer') {
      API.get('/meal-plans/my-wallet')
        .then(res => setWalletAvailable(Number(res.data.available_balance || 0)))
        .catch(() => {});
    }
  }, [user.role]);

  useEffect(() => {
    lastRefreshRef.current = Date.now();
    fetchMenu();
    fetchMealStatus(true);
    fetchWallet();
  }, [fetchMenu, fetchMealStatus, fetchWallet]);

  // Refresh availability & live status whenever the customer returns to this
  // tab/window (throttled to avoid duplicate bursts from focus + visibilitychange).
  useEffect(() => {
    const refreshOnReturn = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastRefreshRef.current < 5000) return;
      lastRefreshRef.current = now;
      fetchMenu();
      fetchMealStatus(false);
      fetchWallet();
    };
    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, [fetchMenu, fetchMealStatus, fetchWallet]);

  const addToCart = (item) => {
    if (isGuest) { setShowLoginPrompt(true); return; }
    if (!mealStatus[activeMeal.toLowerCase()]?.is_live) {
      toast.error(`${activeMeal} ordering is currently closed`);
      return;
    }
    if (cart.length > 0 && mealGroupOf(cart[0].category) !== mealGroupOf(item.category)) {
      toast.error(`Your cart has ${mealGroupOf(cart[0].category)} items — clear it before ordering from a different meal`);
      return;
    }
    const existing = cart.find(c => c.id === item.id);
    if (existing) setCart(cart.map(c => c.id === item.id ? {...c, quantity: c.quantity + 1} : c));
    else setCart([...cart, {...item, quantity: 1}]);
    toast.success(`${item.name} added`);
  };

  const removeFromCart = (itemId) => {
    const existing = cart.find(c => c.id === itemId);
    if (existing.quantity === 1) setCart(cart.filter(c => c.id !== itemId));
    else setCart(cart.map(c => c.id === itemId ? {...c, quantity: c.quantity - 1} : c));
  };

  const getQuantity = (itemId) => {
    const item = cart.find(c => c.id === itemId);
    return item ? item.quantity : 0;
  };

  const totalAmount = cart.reduce((sum, item) => sum + parseFloat(item.price) * item.quantity, 0);
  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  const placeOrder = async () => {
    if (cart.length === 0) return toast.error('Your cart is empty');
    if (slots.length > 0 && !selectedSlot) return toast.error('Please select a pickup slot');
    if (ordering) return;
    setOrdering(true);
    try {
      const items = cart.map(item => ({ menu_item_id: item.id, quantity: item.quantity }));
      const canPayWithWallet = useWallet && walletAvailable >= totalAmount;
      const orderRes = await API.post('/orders', {
        items,
        slot_id: selectedSlot?.id || null,
        slot_name: selectedSlot ? `${selectedSlot.slot_name} (${selectedSlot.start_time} - ${selectedSlot.end_time})` : null,
        use_wallet: canPayWithWallet,
      });
      const order = orderRes.data.order;
      if (orderRes.data.paid_by_wallet) {
        toast.success(`Order placed & paid via wallet! Bill: ${order.bill_number}`);
        setCart([]);
        setShowCart(false);
        setSelectedSlot(null);
        setUseWallet(false);
        window.location.href = '/orders';
        return;
      }
      const paymentRes = await API.post('/payment/create-order', {
        amount: order.total_amount,
        order_id: order.id,
      });
      if (!window.Razorpay) {
        toast.error('Payment gateway not loaded. Please refresh and try again.');
        return;
      }
      const options = {
        key: paymentRes.data.key_id,
        amount: paymentRes.data.amount,
        currency: 'INR',
        name: 'Pavin Cafeteria',
        description: `Order #${order.bill_number}`,
        order_id: paymentRes.data.razorpay_order_id,
        handler: async (response) => {
          try {
            await API.post('/payment/verify', {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              order_id: order.id,
            });
            toast.success(`Order placed & paid! Bill: ${order.bill_number}`);
            setCart([]);
            setShowCart(false);
            setSelectedSlot(null);
            window.location.href = '/orders';
          } catch (err) {
            console.error('Payment verify error:', err);
            toast.error('Payment received but verification failed. Please contact support.');
            window.location.href = '/orders';
          }
        },
        modal: {
          ondismiss: async () => {
            await new Promise(resolve => setTimeout(resolve, 3000));
            try {
              const orderCheck = await API.get(`/orders/${order.id}/details`);
              if (orderCheck.data?.order?.payment_status === 'paid') return;
              toast.error('Payment cancelled');
              await API.post(`/orders/${order.id}/cancel`);
            } catch {
              toast.error('Payment cancelled');
            }
          },
        },
        prefill: {
          name: user.name,
          email: user.email,
        },
        theme: { color: '#31929b' },
      };
      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', async () => {
        toast.error('Payment failed. Please try again.');
        try {
          await API.post(`/orders/${order.id}/cancel`);
        } catch {}
      });
      rzp.open();
    } catch (err) {
      console.error('Order error:', err.response?.data || err.message);
      toast.error(err.response?.data?.message || 'Order failed');
    } finally {
      setOrdering(false);
    }
  };

  const logout = () => { localStorage.clear(); navigate('/login'); };
  const filteredByMeal = menuItems.filter(item => mealGroupOf(item.category) === activeMeal);
  const categories = [...new Set(filteredByMeal.map(item => item.category))];
  const activeMealStatus = mealStatus[activeMeal.toLowerCase()];
  const mealBanner = getMealBanner(activeMeal, activeMealStatus);
  const mealLive = !!activeMealStatus?.is_live;
  const categoryEmoji = {
    'Breakfast': '🌅',
    'Lunch': '🍱',
    'Chinese': '🥢',
    'Egg Starter': '🥚',
    'Chicken Starter': '🍗',
    'Seafood Starter': '🦐',
    'Veg Starter': '🥗',
    'Indian Breads': '🫓',
    'Beverages': '🥤',
    'Snacks': '🍿',
    'Desserts': '🍮',
    'Quick Bites': '🌮',
  };

  if (loading) return (
    <div style={styles.loadingScreen}>
      <div style={styles.loadingSpinner}></div>
      <p style={styles.loadingText}>Loading menu...</p>
    </div>
  );

  return (
    <div style={styles.container}>
      <style>{`
        @keyframes menuLiveDot {
          0% { box-shadow: 0 0 0 0 rgba(76,175,80,.6); }
          70% { box-shadow: 0 0 0 6px rgba(76,175,80,0); }
          100% { box-shadow: 0 0 0 0 rgba(76,175,80,0); }
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        * { box-sizing: border-box; }
        body { margin: 0; background: #edf5f6; }
      `}</style>

      {/* ── HEADER ── */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <div style={styles.logoBadge}>
            <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" style={styles.logoImg} />
          </div>
          <div>
            <h1 style={styles.headerTitle}>Pavin Cafeteria</h1>
            <p style={styles.headerSub}>
              {isGuest ? <><AppIcon name="user" size={13} style={{ marginRight: 5 }} />Browsing as Guest</> : `Hi, ${user.name?.split(' ')[0] || 'there'}`}
            </p>
          </div>
        </div>
        <div style={styles.headerActions}>
          {isGuest ? (
            <button style={styles.loginHeaderBtn} onClick={() => navigate('/login')}>Login</button>
          ) : (
            <>
              <button style={styles.headerIconBtn} title="My Orders" onClick={() => navigate('/orders')}><AppIcon name="clipboard" size={18} /></button>
              <button style={styles.headerIconBtn} title="Profile" onClick={() => navigate('/profile')}><AppIcon name="user" size={18} /></button>
              <button style={styles.logoutHeaderBtn} title="Logout" onClick={logout}>Logout</button>
            </>
          )}
        </div>
      </div>

      {/* ── QUICK NAV ── */}
      {!isGuest && (
        <div style={styles.quickNav}>
          <button style={styles.quickNavBtn} onClick={() => navigate('/preorder')}>
            <span style={styles.quickNavIcon}><AppIcon name="box" size={18} color="#154d55" /></span>
            <span style={styles.quickNavLabel}>Pre-Order</span>
          </button>
          <button style={styles.quickNavBtn} onClick={() => navigate('/meal-plan-subscribe')}>
            <span style={styles.quickNavIcon}><AppIcon name="utensils" size={18} color="#154d55" /></span>
            <span style={styles.quickNavLabel}>Meal Plan</span>
          </button>
        </div>
      )}

      {/* ── GUEST BANNER ── */}
      {isGuest && (
        <div style={styles.guestBanner} onClick={() => navigate('/login')}>
          <span><AppIcon name="sparkles" size={14} style={{ marginRight: 6 }} />Browsing as guest — <strong>Login to order</strong></span>
        </div>
      )}

      {/* ── MEAL TABS ── */}
      <div style={styles.mealTabsWrap}>
        {['Breakfast', 'Lunch', 'Dinner'].map(meal => {
          const isActive = activeMeal === meal;
          const isLive = mealStatus[meal.toLowerCase()]?.is_live;
          const iconName = meal === 'Breakfast' ? 'sunrise' : meal === 'Lunch' ? 'utensils' : 'moon';
          return (
            <button
              key={meal}
              style={isActive ? styles.mealTabActive : styles.mealTab}
              onClick={() => {
                setActiveMeal(meal);
                setSelectedSlot(null);
                fetchSlotsForMeal(meal);
              }}
            >
              <AppIcon name={iconName} size={15} style={{ marginRight: 6 }} />{meal}
              {isLive && <span style={styles.liveDot} />}
            </button>
          );
        })}
      </div>

      {/* ── MEAL STATUS BANNER ── */}
      {mealBanner && (
        <div style={{
          ...styles.mealBanner,
          ...(mealBanner.style === 'open' ? styles.mealBannerOpen :
              mealBanner.style === 'closed' ? styles.mealBannerClosed :
              styles.mealBannerDefault)
        }}>
          {mealBanner.text}
        </div>
      )}

      {/* ── BODY ── */}
      <div style={styles.body}>
        {!isGuest && !mealLive ? (
          <div style={styles.closedState}>
            <div style={styles.closedEmoji}><AppIcon name="power" size={38} color="#dc2626" /></div>
            <p style={styles.closedTitle}>{activeMeal} is closed</p>
            <p style={styles.closedSub}>Come back during meal hours to order</p>
          </div>
        ) : filteredByMeal.length === 0 ? (
          <div style={styles.emptyState}>
            <div style={styles.emptyEmoji}><AppIcon name="utensils" size={38} color="#154d55" /></div>
            <p style={styles.emptyTitle}>No {activeMeal.toLowerCase()} items right now</p>
          </div>
        ) : (
          categories.map(category => (
            <div key={category} style={styles.section}>
              <h2 style={styles.categoryTitle}>
                {categoryEmoji[category] || '🍽️'} {category}
              </h2>
              {filteredByMeal.filter(item => item.category === category).map(item => {
                const qty = getQuantity(item.id);
                return (
                  <div key={item.id} style={{ ...styles.card, ...(!mealLive ? styles.cardDisabled : {}) }}>
                    <div style={styles.cardEmoji}>{categoryEmoji[item.category] || '🍽️'}</div>
                    <div style={styles.cardInfo}>
                      <p style={styles.itemName}>{item.name}</p>
                      <p style={styles.itemPrice}>₹{item.price}</p>
                    </div>
                    <div style={styles.cardAction}>
                      {!mealLive ? (
                        <span style={styles.closedLabel} onClick={() => toast.error(`${activeMeal} ordering is currently closed`)}>
                          Closed
                        </span>
                      ) : qty === 0 ? (
                        <button style={styles.addBtn} onClick={() => addToCart(item)}>ADD</button>
                      ) : (
                        <div style={styles.qtyRow}>
                          <button style={styles.qtyBtn} onClick={() => removeFromCart(item.id)}>−</button>
                          <span style={styles.qtyNum}>{qty}</span>
                          <button style={styles.qtyBtn} onClick={() => addToCart(item)}>+</button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}
        <div style={{ height: '100px' }} />
      </div>

      {/* ── CART BAR ── */}
      {totalItems > 0 && !isGuest && (
        <div style={styles.cartBar} onClick={() => setShowCart(true)}>
          <div style={styles.cartBadge}>{totalItems}</div>
          <span style={styles.cartBarLabel}>View Cart</span>
          <span style={styles.cartBarTotal}>₹{totalAmount.toFixed(0)}</span>
        </div>
      )}

      {/* ── LOGIN PROMPT MODAL ── */}
      {showLoginPrompt && (
        <div style={styles.overlay}>
          <div style={styles.promptBox}>
            <div style={styles.promptEmoji}>🔒</div>
            <h2 style={styles.promptTitle}>Login to Order</h2>
            <p style={styles.promptSub}>Create a free account or login to add items and place orders.</p>
            <button style={styles.promptLoginBtn} onClick={() => navigate('/login')}>Login / Sign Up</button>
            <button style={styles.promptCancelBtn} onClick={() => setShowLoginPrompt(false)}>Keep Browsing</button>
          </div>
        </div>
      )}

      {/* ── CART MODAL ── */}
      {showCart && !isGuest && (
        <div style={styles.overlay}>
          <div style={styles.cartModal}>
            <div style={styles.cartModalHandle} />
            <div style={styles.cartModalHeader}>
              <h2 style={styles.cartModalTitle}>🛒 Your Cart</h2>
              <button style={styles.closeBtn} onClick={() => setShowCart(false)}>✕</button>
            </div>

            <div style={styles.cartItems}>
              {cart.map(item => (
                <div key={item.id} style={styles.cartItem}>
                  <div style={styles.cartItemLeft}>
                    <span style={styles.cartItemName}>{item.name}</span>
                    <span style={styles.cartItemPrice}>₹{(parseFloat(item.price) * item.quantity).toFixed(0)}</span>
                  </div>
                  <div style={styles.qtyRow}>
                    <button style={styles.qtyBtn} onClick={() => removeFromCart(item.id)}>−</button>
                    <span style={styles.qtyNum}>{item.quantity}</span>
                    <button style={styles.qtyBtn} onClick={() => addToCart(item)}>+</button>
                  </div>
                </div>
              ))}
            </div>

            <div style={styles.cartTotalRow}>
              <span style={styles.cartTotalLabel}>Total</span>
              <span style={styles.cartTotalAmount}>₹{totalAmount.toFixed(0)}</span>
            </div>

            {!isGuest && user.role === 'customer' && walletAvailable > 0 && (
              <div style={{ margin: '10px 0 14px', padding: '10px 12px', background: '#f0f6f8', borderRadius: '8px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: '600', color: '#001B48', cursor: walletAvailable >= totalAmount ? 'pointer' : 'not-allowed' }}>
                  <input
                    type="checkbox"
                    checked={useWallet && walletAvailable >= totalAmount}
                    disabled={walletAvailable < totalAmount}
                    onChange={(e) => setUseWallet(e.target.checked)}
                  />
                  Pay with Wallet (₹{walletAvailable.toFixed(2)} available)
                </label>
                {walletAvailable < totalAmount && (
                  <p style={{ margin: '4px 0 0 24px', fontSize: '11px', color: '#888' }}>
                    Need ₹{(totalAmount - walletAvailable).toFixed(2)} more in available wallet to pay via wallet.
                  </p>
                )}
              </div>
            )}

            {slots.length > 0 && (
              <div style={styles.slotSection}>
                <p style={styles.slotTitle}>🕐 Pick a Pickup Slot</p>
                <div style={styles.slotGrid}>
                  {slots.map(slot => (
                    <div
                      key={slot.id}
                      style={{
                        ...styles.slotCard,
                        ...(selectedSlot?.id === slot.id ? styles.slotCardActive : {}),
                      }}
                      onClick={() => setSelectedSlot(slot)}
                    >
                      <p style={styles.slotName}>{slot.slot_name}</p>
                      <p style={styles.slotTime}>{slot.start_time} – {slot.end_time}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              style={{ ...styles.placeOrderBtn, opacity: ordering ? 0.6 : 1 }}
              onClick={placeOrder}
              disabled={ordering}
            >
              {ordering ? '⏳ Placing Order...' : (slots.length > 0 && !selectedSlot ? 'Select a slot to continue' : '✅ Place Order')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    minHeight: '100vh',
    background: '#f0f4f8',
    fontFamily: 'var(--app-font)',
  },

  /* Loading */
  loadingScreen: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#edf5f6',
    gap: '16px',
  },
  loadingSpinner: {
    width: '40px',
    height: '40px',
    border: '4px solid #cde4e8',
    borderTop: '4px solid #31929b',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  loadingText: { color: '#175963', fontWeight: '600', fontSize: '15px' },

  /* Header */
  header: {
    background: 'linear-gradient(145deg, #0b2d33 0%, #154d55 55%, #237882 100%)',
    padding: '16px 20px 14px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
  },
  headerLeft: { display: 'flex', alignItems: 'center', gap: '12px' },
  logoBadge: {
    background: '#ffffff',
    borderRadius: '12px',
    padding: '5px 10px',
    boxShadow: '0 4px 12px rgba(6, 28, 32, 0.24)',
    display: 'inline-flex',
    alignItems: 'center',
    flexShrink: 0,
  },
  logoImg: { height: '30px', width: 'auto', display: 'block', objectFit: 'contain' },
  headerTitle: {
    fontSize: '19px',
    color: 'white',
    fontWeight: '800',
    margin: 0,
    letterSpacing: '-0.2px',
  },
  headerSub: {
    fontSize: '12px',
    color: '#c4eaee',
    margin: '2px 0 0',
  },
  headerActions: { display: 'flex', gap: '8px', alignItems: 'center' },
  headerIconBtn: {
    background: 'rgba(255,255,255,0.14)',
    border: '1px solid rgba(214,236,244,0.28)',
    borderRadius: '10px',
    width: '38px',
    height: '38px',
    fontSize: '18px',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutHeaderBtn: {
    background: 'rgba(255,255,255,0.12)',
    color: '#ffffff',
    border: '1px solid rgba(214,236,244,0.35)',
    borderRadius: '10px',
    padding: '8px 12px',
    fontSize: '12px',
    fontWeight: '700',
    cursor: 'pointer',
  },
  loginHeaderBtn: {
    background: 'white',
    color: '#0e3b43',
    border: 'none',
    borderRadius: '10px',
    padding: '8px 18px',
    fontSize: '14px',
    fontWeight: '700',
    cursor: 'pointer',
  },

  /* Quick Nav */
  quickNav: {
    background: 'linear-gradient(180deg, #16525a 0%, #1b656e 100%)',
    padding: '2px 16px 16px',
    display: 'flex',
    gap: '12px',
  },
  quickNavBtn: {
    flex: 1,
    background: 'rgba(255,255,255,0.14)',
    border: '1px solid rgba(214,236,244,0.28)',
    borderRadius: '14px',
    padding: '12px 8px',
    cursor: 'pointer',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '4px',
    transition: 'background 0.15s',
  },
  quickNavIcon: { fontSize: '24px' },
  quickNavLabel: { fontSize: '12px', color: 'white', fontWeight: '600', letterSpacing: '0.2px' },

  /* Guest Banner */
  guestBanner: {
    background: '#FFF3E0',
    padding: '11px 20px',
    fontSize: '13px',
    textAlign: 'center',
    cursor: 'pointer',
    color: '#E65100',
  },

  /* Meal Tabs */
  mealTabsWrap: {
    display: 'flex',
    background: 'white',
    borderBottom: '2px solid #d8ebee',
    padding: '0 16px',
    boxShadow: '0 2px 10px rgba(14,59,67,0.06)',
  },
  mealTab: {
    flex: 1,
    padding: '14px 6px',
    border: 'none',
    background: 'none',
    color: '#6b888e',
    fontSize: '14px',
    fontWeight: '500',
    cursor: 'pointer',
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '5px',
  },
  mealTabActive: {
    flex: 1,
    padding: '14px 6px',
    border: 'none',
    background: 'none',
    color: '#0e3b43',
    fontSize: '14px',
    fontWeight: '700',
    borderBottom: '3px solid #31929b',
    cursor: 'pointer',
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '5px',
    marginBottom: '-2px',
  },
  liveDot: {
    width: '7px',
    height: '7px',
    borderRadius: '50%',
    background: '#4caf50',
    display: 'inline-block',
    animation: 'menuLiveDot 1.5s infinite',
  },

  /* Meal Banner */
  mealBanner: {
    padding: '10px 16px',
    textAlign: 'center',
    fontSize: '13px',
    fontWeight: '600',
  },
  mealBannerOpen: { background: '#e8f5e9', color: '#2e7d32' },
  mealBannerClosed: { background: '#f5f5f5', color: '#757575' },
  mealBannerDefault: { background: '#e4f3f5', color: '#175963' },

  /* Body */
  body: {
    padding: '16px',
    maxWidth: '540px',
    margin: '0 auto',
  },

  /* Empty / Closed states */
  closedState: { textAlign: 'center', padding: '70px 20px' },
  closedEmoji: { fontSize: '52px', marginBottom: '16px' },
  closedTitle: { fontSize: '20px', fontWeight: '700', color: '#0e3b43', margin: '0 0 8px' },
  closedSub: { fontSize: '14px', color: '#537178' },
  emptyState: { textAlign: 'center', padding: '70px 20px' },
  emptyEmoji: { fontSize: '52px', marginBottom: '16px' },
  emptyTitle: { fontSize: '18px', fontWeight: '700', color: '#0e3b43' },

  /* Menu sections */
  section: { marginBottom: '24px' },
  categoryTitle: {
    fontSize: '16px',
    fontWeight: '700',
    color: '#0e3b43',
    margin: '0 0 10px',
    paddingLeft: '4px',
  },
  card: {
    background: 'white',
    borderRadius: '16px',
    padding: '14px 16px',
    marginBottom: '10px',
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
    border: '1px solid #d5e8eb',
    boxShadow: '0 4px 14px rgba(14,59,67,0.06)',
  },
  cardDisabled: { opacity: 0.5 },
  cardEmoji: {
    fontSize: '30px',
    width: '50px',
    height: '50px',
    borderRadius: '14px',
    background: '#edf7f8',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardInfo: { flex: 1, minWidth: 0 },
  itemName: {
    fontSize: '15px',
    fontWeight: '600',
    color: '#0e3b43',
    margin: '0 0 4px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  itemPrice: { fontSize: '15px', fontWeight: '700', color: '#1b656e', margin: 0 },
  cardAction: { flexShrink: 0 },
  closedLabel: {
    fontSize: '11px',
    color: '#9eb3b7',
    fontWeight: '600',
    border: '1.5px solid #d8ebee',
    borderRadius: '8px',
    padding: '6px 8px',
    cursor: 'pointer',
  },
  addBtn: {
    background: '#f3fafb',
    color: '#1b656e',
    border: '2px solid #31929b',
    borderRadius: '10px',
    padding: '7px 16px',
    fontSize: '13px',
    fontWeight: '700',
    cursor: 'pointer',
    letterSpacing: '0.5px',
  },
  qtyRow: { display: 'flex', alignItems: 'center', gap: '10px' },
  qtyBtn: {
    width: '30px',
    height: '30px',
    border: '2px solid #31929b',
    background: 'white',
    color: '#1b656e',
    borderRadius: '50%',
    fontSize: '18px',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    lineHeight: 1,
    fontWeight: '700',
  },
  qtyNum: { fontSize: '16px', fontWeight: '700', color: '#0e3b43', minWidth: '18px', textAlign: 'center' },

  /* Cart Bar */
  cartBar: {
    position: 'fixed',
    bottom: '20px',
    left: '50%',
    transform: 'translateX(-50%)',
    width: 'calc(100% - 32px)',
    maxWidth: '488px',
    background: 'linear-gradient(135deg, #0e3b43 0%, #1b656e 55%, #31929b 100%)',
    borderRadius: '16px',
    padding: '16px 20px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    cursor: 'pointer',
    boxShadow: '0 10px 26px rgba(14,59,67,0.38)',
  },
  cartBadge: {
    background: 'rgba(255,255,255,0.25)',
    color: 'white',
    borderRadius: '20px',
    padding: '4px 12px',
    fontSize: '13px',
    fontWeight: '700',
    minWidth: '32px',
    textAlign: 'center',
  },
  cartBarLabel: { color: 'white', fontWeight: '700', fontSize: '16px' },
  cartBarTotal: { color: 'white', fontWeight: '700', fontSize: '16px' },

  /* Overlays / Modals */
  overlay: {
    position: 'fixed',
    top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.55)',
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    zIndex: 200,
  },
  promptBox: {
    background: 'white',
    borderRadius: '24px 24px 0 0',
    padding: '32px 24px 36px',
    width: '100%',
    maxWidth: '520px',
    textAlign: 'center',
  },
  promptEmoji: { fontSize: '40px', marginBottom: '12px' },
  promptTitle: { fontSize: '22px', fontWeight: '800', color: '#0e3b43', margin: '0 0 8px' },
  promptSub: { fontSize: '14px', color: '#537178', margin: '0 0 24px', lineHeight: 1.5 },
  promptLoginBtn: {
    width: '100%',
    padding: '14px',
    background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)',
    color: 'white',
    border: 'none',
    borderRadius: '12px',
    fontSize: '16px',
    fontWeight: '700',
    cursor: 'pointer',
    marginBottom: '10px',
  },
  promptCancelBtn: {
    width: '100%',
    padding: '13px',
    background: '#f0f0f0',
    color: '#333',
    border: 'none',
    borderRadius: '12px',
    fontSize: '15px',
    cursor: 'pointer',
  },

  /* Cart Modal */
  cartModal: {
    background: 'white',
    borderRadius: '24px 24px 0 0',
    padding: '12px 20px 32px',
    width: '100%',
    maxWidth: '520px',
    maxHeight: '88vh',
    overflowY: 'auto',
  },
  cartModalHandle: {
    width: '40px',
    height: '4px',
    background: '#e0e0e0',
    borderRadius: '2px',
    margin: '0 auto 16px',
  },
  cartModalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '20px',
  },
  cartModalTitle: { fontSize: '20px', fontWeight: '800', color: '#0e3b43', margin: 0 },
  closeBtn: {
    background: '#edf5f6',
    border: 'none',
    borderRadius: '50%',
    width: '34px',
    height: '34px',
    fontSize: '14px',
    cursor: 'pointer',
    fontWeight: '700',
    color: '#175963',
  },
  cartItems: { marginBottom: '4px' },
  cartItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: '14px',
    marginBottom: '14px',
    borderBottom: '1px solid #e6f2f4',
  },
  cartItemLeft: { flex: 1 },
  cartItemName: { display: 'block', fontSize: '15px', fontWeight: '600', color: '#0e3b43', marginBottom: '4px' },
  cartItemPrice: { display: 'block', fontSize: '14px', fontWeight: '700', color: '#1b656e' },
  cartTotalRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '14px 0',
    borderTop: '2px solid #d8ebee',
    marginBottom: '4px',
  },
  cartTotalLabel: { fontSize: '17px', fontWeight: '700', color: '#0e3b43' },
  cartTotalAmount: { fontSize: '20px', fontWeight: '800', color: '#1b656e' },
  slotSection: { marginTop: '16px', marginBottom: '4px' },
  slotTitle: { fontSize: '15px', fontWeight: '700', color: '#0e3b43', margin: '0 0 10px' },
  slotGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' },
  slotCard: {
    borderRadius: '12px',
    padding: '12px',
    cursor: 'pointer',
    border: '2px solid #d8ebee',
    textAlign: 'center',
  },
  slotCardActive: { border: '2px solid #31929b', background: '#edf7f8' },
  slotName: { fontSize: '14px', fontWeight: '700', color: '#0e3b43', margin: '0 0 4px' },
  slotTime: { fontSize: '12px', color: '#267b84', margin: 0 },
  placeOrderBtn: {
    width: '100%',
    padding: '15px',
    background: 'linear-gradient(135deg, #0e3b43 0%, #1b656e 55%, #31929b 100%)',
    color: 'white',
    border: 'none',
    borderRadius: '14px',
    fontSize: '16px',
    fontWeight: '700',
    cursor: 'pointer',
    marginTop: '16px',
    letterSpacing: '0.3px',
  },
};