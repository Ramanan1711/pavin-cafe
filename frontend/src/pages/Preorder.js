import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';
import AppIcon from '../components/AppIcon';
import './Preorder.css';

export default function Preorder() {
  const [groups, setGroups] = useState([]);
  const [cart, setCart] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCart, setShowCart] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [ordering, setOrdering] = useState(false);
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('user') || '{}');

  useEffect(() => {
    fetchGroups();
  }, []);

  const fetchGroups = async () => {
    try {
      const res = await API.get('/preorder-groups/active');
      const allGroups = res.data;

      // meal_slot is a descriptive string like "Breakfast (8AM - 10AM)" (same
      // field fetchSlotsForGroup already parses below) - a plain case-
      // insensitive substring match is enough to tell which group it's for.
      // If meal-status can't be determined, fall back to showing everything
      // rather than failing the whole fetch, same as "no meal is live".
      let liveMeal = null;
      try {
        const statusRes = await API.get('/menu/meal-status');
        if (statusRes.data.breakfast?.is_live) liveMeal = 'breakfast';
        else if (statusRes.data.lunch?.is_live) liveMeal = 'lunch';
        else if (statusRes.data.dinner?.is_live) liveMeal = 'dinner';
      } catch {}

      setGroups(liveMeal ? allGroups.filter(g => g.meal_slot?.toLowerCase().includes(liveMeal)) : allGroups);
      setLoading(false);
    } catch {
      setLoading(false);
    }
  };

  const fetchSlotsForGroup = async (mealSlot) => {
    try {
      const mealType = mealSlot.split(' ')[0];
      const res = await API.get(`/slots/${mealType}`);
      setSlots(res.data);
    } catch {
      setSlots([]);
    }
  };

  const addToCart = (item, group) => {
    if (selectedGroup && selectedGroup.id !== group.id) {
      toast.error('You can only order from one group at a time');
      return;
    }
    if (!selectedGroup) {
      setSelectedGroup(group);
      fetchSlotsForGroup(group.meal_slot);
    }
    const existing = cart.find(c => c.id === item.id);
    if (existing) setCart(cart.map(c => c.id === item.id ? {...c, quantity: c.quantity + 1} : c));
    else setCart([...cart, {...item, quantity: 1}]);
    toast.success(`${item.name} added`);
  };

  const removeFromCart = (itemId) => {
    const existing = cart.find(c => c.id === itemId);
    if (existing.quantity === 1) {
      const newCart = cart.filter(c => c.id !== itemId);
      setCart(newCart);
      if (newCart.length === 0) { setSelectedGroup(null); setSelectedSlot(null); setSlots([]); }
    } else {
      setCart(cart.map(c => c.id === itemId ? {...c, quantity: c.quantity - 1} : c));
    }
  };

  const getQty = (id) => {
    const item = cart.find(c => c.id === id);
    return item ? item.quantity : 0;
  };

  const total = cart.reduce((sum, i) => sum + parseFloat(i.price) * i.quantity, 0);
  const totalItems = cart.reduce((sum, i) => sum + i.quantity, 0);

  const placePreorder = async () => {
    if (!selectedGroup) return toast.error('No group selected');
    if (cart.length === 0) return toast.error('Your cart is empty');
    if (!selectedSlot) return toast.error('Please select a pickup slot');
    if (ordering) return;
    setOrdering(true);
    try {
      const items = cart.map(i => ({ menu_item_id: i.id, quantity: i.quantity }));

      const orderRes = await API.post('/preorder-groups/place', {
        group_id: selectedGroup.id,
        items,
        slot_id: selectedSlot.id,
        slot_name: `${selectedSlot.slot_name} (${selectedSlot.start_time} - ${selectedSlot.end_time})`,
      });

      const order = orderRes.data.order;

      const paymentRes = await API.post('/payment/create-order', {
        amount: order.total_amount,
        order_id: order.id,
      });

      const options = {
        key: paymentRes.data.key_id,
        amount: paymentRes.data.amount,
        currency: 'INR',
        name: 'Pavin Cafeteria',
        description: `Pre-order #${order.bill_number}`,
        order_id: paymentRes.data.razorpay_order_id,
        handler: async (response) => {
          try {
            await API.post('/payment/verify', {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              order_id: order.id,
            });
            toast.success(`Pre-order placed & paid! Bill: ${order.bill_number}`);
            setCart([]);
            setShowCart(false);
            setSelectedGroup(null);
            setSelectedSlot(null);
            window.location.href = '/orders';
          } catch (err) {
            console.error('Payment verify error:', err);
            toast.error('Payment received but verification failed. Please contact support.');
            window.location.href = '/orders';
          }
        },
        prefill: {
          name: user.name,
          email: user.email,
        },
        modal: {
          ondismiss: async () => {
            // Wait 3 seconds to allow verifyPayment to complete first
            // on mobile browsers that fire ondismiss after successful payment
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
        theme: { color: '#154d55' },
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
      toast.error(err.response?.data?.message || 'Pre-order failed');
    } finally {
      setOrdering(false);
    }
  };

  const categoryIcon = { Breakfast: 'sunrise', Lunch: 'utensils', Snacks: 'flame', Beverages: 'sparkles', Desserts: 'star' };

  if (loading) {
    return (
      <div className="po-loading">
        <div className="po-spinner" />
        <span>Loading pre-orders...</span>
      </div>
    );
  }

  return (
    <div className="po-page">
      <header className="po-hero">
        <div className="po-hero-inner">
          <div className="po-brand-group">
            <div className="po-logo-badge">
              <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" className="po-logo-img" />
            </div>
            <div>
              <p className="po-kicker">Sorgavasal · Pavin Cafeteria</p>
              <h1 className="po-title">Pre-order Menu</h1>
              <p className="po-subtitle">Hi, {user.name || 'Guest'} — reserve your meal ahead</p>
            </div>
          </div>
          <nav className="po-nav-actions" aria-label="Customer navigation">
            <button type="button" className="po-nav-btn" onClick={() => navigate('/menu')}><AppIcon name="utensils" size={14} />Menu</button>
            <button type="button" className="po-nav-btn" onClick={() => navigate('/orders')}><AppIcon name="clipboard" size={14} />Orders</button>
          </nav>
        </div>
      </header>

      <main className="po-body">
        {groups.length > 0 && (
          <div className="po-info-strip">
            <span>{groups.length} active pre-order {groups.length === 1 ? 'group' : 'groups'} available</span>
            {selectedGroup ? (
              <span className="po-info-pill">Selected: {selectedGroup.name}</span>
            ) : (
              <span className="po-info-pill">Pick items from one group per order</span>
            )}
          </div>
        )}

        {groups.length === 0 ? (
          <div className="po-empty">
            <div className="po-empty-icon"><AppIcon name="box" size={34} color="#154d55" /></div>
            <h2 className="po-empty-title">No pre-orders available right now</h2>
            <p className="po-empty-sub">Check back later for upcoming meal schedules or order directly from today's live menu.</p>
            <button type="button" className="po-primary-btn" onClick={() => navigate('/menu')}>Go to Menu →</button>
          </div>
        ) : (
          groups.map(group => (
            <section key={group.id} className="po-group-card">
              <div className="po-group-header">
                <div>
                  <h2 className="po-group-name">{group.name}</h2>
                  <p className="po-group-meta">{group.day_of_week} · {group.meal_slot}</p>
                </div>
                <div className="po-pickup-pill">
                  <AppIcon name="calendar" size={13} />
                  <span>Pickup: {group.pickup_date}</span>
                </div>
              </div>
              <div className="po-items-grid">
                {group.items && group.items.map(item => (
                  <div key={item.id} className="po-item-card">
                    <div className="po-item-emoji">
                      <AppIcon name={categoryIcon[item.category] || 'utensils'} size={22} color="#154d55" />
                    </div>
                    <div className="po-item-info">
                      <h3 className="po-item-name">{item.name}</h3>
                      {item.description && <p className="po-item-desc">{item.description}</p>}
                      <span className="po-item-price">₹{item.price}</span>
                    </div>
                    <div>
                      {getQty(item.id) === 0 ? (
                        <button type="button" className="po-add-btn" onClick={() => addToCart(item, group)}>ADD</button>
                      ) : (
                        <div className="po-qty-control">
                          <button type="button" className="po-qty-btn" onClick={() => removeFromCart(item.id)}>−</button>
                          <span className="po-qty-val">{getQty(item.id)}</span>
                          <button type="button" className="po-qty-btn" onClick={() => addToCart(item, group)}>+</button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </main>

      {totalItems > 0 && (
        <div className="po-cart-bar" role="button" tabIndex={0} onClick={() => setShowCart(true)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setShowCart(true); }}>
          <span className="po-cart-count">{totalItems} {totalItems === 1 ? 'item' : 'items'}</span>
          <span className="po-cart-label">View Cart &amp; Select Slot</span>
          <span className="po-cart-total">₹{total.toFixed(0)}</span>
        </div>
      )}

      {showCart && (
        <div className="po-modal" onClick={(e) => { if (e.target === e.currentTarget) setShowCart(false); }}>
          <div className="po-modal-sheet">
            <div className="po-modal-header">
              <h2 className="po-modal-title">Pre-order Cart</h2>
              <button type="button" className="po-close-btn" aria-label="Close cart" onClick={() => setShowCart(false)}>✕</button>
            </div>

            {selectedGroup && (
              <div className="po-pickup-box">
                <p className="po-pickup-box-title"><AppIcon name="box" size={14} style={{ marginRight: 6 }} />{selectedGroup.name}</p>
                <p className="po-pickup-box-sub"><AppIcon name="calendar" size={13} style={{ marginRight: 6 }} />Pickup: {selectedGroup.pickup_date} · {selectedGroup.meal_slot}</p>
              </div>
            )}

            {cart.map(item => (
              <div key={item.id} className="po-cart-row">
                <div className="po-cart-row-info">
                  <span className="po-cart-row-name">{item.name} × {item.quantity}</span>
                  <span className="po-cart-row-price">₹{(parseFloat(item.price) * item.quantity).toFixed(0)}</span>
                </div>
                <div className="po-qty-control">
                  <button type="button" className="po-qty-btn" onClick={() => removeFromCart(item.id)}>−</button>
                  <span className="po-qty-val">{item.quantity}</span>
                  <button type="button" className="po-qty-btn" onClick={() => addToCart(item, selectedGroup)}>+</button>
                </div>
              </div>
            ))}

            <div className="po-total-row">
              <span>Total</span>
              <span>₹{total.toFixed(0)}</span>
            </div>

            <div className="po-slot-section">
              <p className="po-slot-title"><AppIcon name="clock" size={14} style={{ marginRight: 6 }} />Select Pickup Slot</p>
              {slots.length === 0 ? (
                <p className="po-no-slots">No slots available for this meal</p>
              ) : (
                <div className="po-slot-grid">
                  {slots.map(slot => (
                    <button
                      type="button"
                      key={slot.id}
                      className={`po-slot-card ${selectedSlot?.id === slot.id ? 'is-selected' : ''}`}
                      onClick={() => setSelectedSlot(slot)}
                    >
                      <p className="po-slot-name">
                        {selectedSlot?.id === slot.id ? '✓ ' : ''}{slot.slot_name}
                      </p>
                      <p className="po-slot-time">{slot.start_time} — {slot.end_time}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              className="po-order-btn"
              onClick={placePreorder}
              disabled={ordering}
            >
              {ordering ? 'Placing Order...' : (selectedSlot ? `Place Pre-order — ${selectedSlot.slot_name}` : 'Select a slot to continue')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}