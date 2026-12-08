import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';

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
        theme: { color: '#001B48' },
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

  const categoryEmoji = { Breakfast: '🌅', Lunch: '🍱', Snacks: '🍔', Beverages: '🥤', Desserts: '🍰' };

  if (loading) return <div style={styles.loading}>Loading pre-orders...</div>;

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.headerTitle}>📦 Pre-order</h1>
          <p style={styles.headerSub}>Hi, {user.name} 👋</p>
        </div>
        <div style={styles.headerRight}>
          <button style={styles.iconBtn} onClick={() => navigate('/menu')}>🍽️ Menu</button>
          <button style={styles.iconBtn} onClick={() => navigate('/orders')}>📋 Orders</button>
        </div>
      </div>

      <div style={styles.body}>
        {groups.length === 0 ? (
          <div style={styles.empty}>
            <div style={styles.emptyIcon}>📦</div>
            <p style={styles.emptyText}>No pre-orders available right now</p>
            <p style={styles.emptySubtext}>Check back later or order from the regular menu</p>
            <button style={styles.menuBtn} onClick={() => navigate('/menu')}>Go to Menu</button>
          </div>
        ) : (
          groups.map(group => (
            <div key={group.id} style={styles.groupCard}>
              <div style={styles.groupHeader}>
                <div>
                  <h2 style={styles.groupName}>{group.name}</h2>
                  <p style={styles.groupInfo}>{group.day_of_week} · {group.meal_slot}</p>
                </div>
                <div style={styles.pickupBadge}>
                  <p style={styles.pickupDate}>📅 {group.pickup_date}</p>
                </div>
              </div>
              {group.items && group.items.map(item => (
                <div key={item.id} style={styles.card}>
                  <div style={styles.cardEmoji}>{categoryEmoji[item.category] || '🍽️'}</div>
                  <div style={styles.cardInfo}>
                    <h3 style={styles.itemName}>{item.name}</h3>
                    <p style={styles.itemDesc}>{item.description}</p>
                    <span style={styles.price}>₹{item.price}</span>
                  </div>
                  <div style={styles.cardAction}>
                    {getQty(item.id) === 0 ? (
                      <button style={styles.addBtn} onClick={() => addToCart(item, group)}>ADD</button>
                    ) : (
                      <div style={styles.qtyControl}>
                        <button style={styles.qtyBtn} onClick={() => removeFromCart(item.id)}>−</button>
                        <span style={styles.qty}>{getQty(item.id)}</span>
                        <button style={styles.qtyBtn} onClick={() => addToCart(item, group)}>+</button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))
        )}
        <div style={{height: '100px'}} />
      </div>

      {totalItems > 0 && (
        <div style={styles.cartBar} onClick={() => setShowCart(true)}>
          <span style={styles.cartCount}>{totalItems} items</span>
          <span style={styles.cartLabel}>View Cart & Select Slot</span>
          <span style={styles.cartTotal}>₹{total.toFixed(0)}</span>
        </div>
      )}

      {showCart && (
        <div style={styles.modal}>
          <div style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>📦 Pre-order Cart</h2>
              <button style={styles.closeBtn} onClick={() => setShowCart(false)}>✕</button>
            </div>

            {selectedGroup && (
              <div style={styles.pickupBox}>
                <p style={styles.pickupBoxText}>📦 {selectedGroup.name}</p>
                <p style={styles.pickupBoxText}>📅 Pickup: {selectedGroup.pickup_date}</p>
              </div>
            )}

            {cart.map(item => (
              <div key={item.id} style={styles.cartItem}>
                <div style={styles.cartItemInfo}>
                  <span style={styles.cartItemName}>{item.name} x{item.quantity}</span>
                  <span style={styles.cartItemPrice}>₹{(parseFloat(item.price) * item.quantity).toFixed(0)}</span>
                </div>
                <div style={styles.qtyControl}>
                  <button style={styles.qtyBtn} onClick={() => removeFromCart(item.id)}>−</button>
                  <span style={styles.qty}>{item.quantity}</span>
                  <button style={styles.qtyBtn} onClick={() => addToCart(item, selectedGroup)}>+</button>
                </div>
              </div>
            ))}

            <div style={styles.cartTotalRow}>
              <span style={styles.cartTotalLabel}>Total</span>
              <span style={styles.cartTotalAmount}>₹{total.toFixed(0)}</span>
            </div>

            <div style={styles.slotSection}>
              <p style={styles.slotTitle}>🕐 Select Pickup Slot</p>
              {slots.length === 0 ? (
                <p style={styles.noSlots}>No slots available for this meal</p>
              ) : (
                <div style={styles.slotGrid}>
                  {slots.map(slot => (
                    <div
                      key={slot.id}
                      style={{
                        ...styles.slotCard,
                        border: selectedSlot?.id === slot.id ? '2px solid #02457A' : '2px solid #D6EBEE',
                        background: selectedSlot?.id === slot.id ? '#f0f6ff' : 'white'
                      }}
                      onClick={() => setSelectedSlot(slot)}>
                      <p style={styles.slotName}>{slot.slot_name}</p>
                      <p style={styles.slotTime}>{slot.start_time} — {slot.end_time}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              style={{ ...styles.orderBtn, opacity: ordering ? 0.6 : 1 }}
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

const styles = {
  container: { minHeight: '100vh', background: '#D6EBEE' },
  loading: { display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' },
  header: { background: '#001B48', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { fontSize: '20px', color: 'white', fontWeight: 'bold' },
  headerSub: { fontSize: '13px', color: '#97CADB', marginTop: '2px' },
  headerRight: { display: 'flex', gap: '8px' },
  iconBtn: { background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '10px', padding: '8px 12px', fontSize: '13px', color: 'white', cursor: 'pointer' },
  body: { padding: '16px', maxWidth: '480px', margin: '0 auto' },
  empty: { textAlign: 'center', padding: '80px 20px' },
  emptyIcon: { fontSize: '64px', marginBottom: '16px' },
  emptyText: { fontSize: '18px', color: '#001B48', fontWeight: 'bold', marginBottom: '8px' },
  emptySubtext: { fontSize: '14px', color: '#018ABE', marginBottom: '24px' },
  menuBtn: { padding: '14px 32px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '16px', fontWeight: 'bold', cursor: 'pointer' },
  groupCard: { background: 'white', borderRadius: '16px', marginBottom: '20px', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  groupHeader: { background: '#02457A', padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' },
  groupName: { fontSize: '17px', color: 'white', fontWeight: 'bold', margin: '0 0 4px' },
  groupInfo: { fontSize: '13px', color: '#97CADB', margin: 0 },
  pickupBadge: { textAlign: 'right' },
  pickupDate: { fontSize: '13px', color: 'white', fontWeight: 'bold', margin: 0 },
  card: { padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px', borderBottom: '1px solid #f0f6f8' },
  cardEmoji: { fontSize: '32px', width: '44px', textAlign: 'center' },
  cardInfo: { flex: 1 },
  itemName: { fontSize: '15px', fontWeight: '600', marginBottom: '3px', color: '#001B48' },
  itemDesc: { fontSize: '12px', color: '#018ABE', marginBottom: '4px' },
  price: { fontSize: '15px', fontWeight: 'bold', color: '#02457A' },
  cardAction: { minWidth: '80px', display: 'flex', justifyContent: 'flex-end' },
  addBtn: { padding: '7px 16px', background: 'white', color: '#02457A', border: '1.5px solid #02457A', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  qtyControl: { display: 'flex', alignItems: 'center', gap: '8px' },
  qtyBtn: { width: '28px', height: '28px', border: '1.5px solid #02457A', background: 'white', color: '#02457A', borderRadius: '50%', fontSize: '16px', cursor: 'pointer' },
  qty: { fontSize: '15px', fontWeight: 'bold', minWidth: '16px', textAlign: 'center' },
  cartBar: { position: 'fixed', bottom: '20px', left: '50%', transform: 'translateX(-50%)', width: 'calc(100% - 32px)', maxWidth: '448px', background: '#001B48', borderRadius: '14px', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' },
  cartCount: { background: 'rgba(255,255,255,0.2)', color: 'white', padding: '4px 10px', borderRadius: '20px', fontSize: '13px', fontWeight: 'bold' },
  cartLabel: { color: 'white', fontWeight: 'bold', fontSize: '14px' },
  cartTotal: { color: '#97CADB', fontWeight: 'bold', fontSize: '16px' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'flex-end', zIndex: 100 },
  modalContent: { background: 'white', borderRadius: '24px 24px 0 0', padding: '24px', width: '100%', maxWidth: '480px', margin: '0 auto', maxHeight: '85vh', overflowY: 'auto' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' },
  modalTitle: { fontSize: '20px', fontWeight: 'bold', color: '#001B48' },
  closeBtn: { background: '#f0f0f0', border: 'none', borderRadius: '50%', width: '32px', height: '32px', fontSize: '16px', cursor: 'pointer' },
  pickupBox: { background: '#D6EBEE', borderRadius: '10px', padding: '12px', marginBottom: '16px' },
  pickupBoxText: { fontSize: '13px', color: '#02457A', fontWeight: '600', margin: '2px 0' },
  cartItem: { marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid #D6EBEE' },
  cartItemInfo: { display: 'flex', justifyContent: 'space-between', marginBottom: '6px' },
  cartItemName: { fontSize: '14px', fontWeight: '500', color: '#001B48' },
  cartItemPrice: { fontSize: '14px', fontWeight: 'bold', color: '#02457A' },
  cartTotalRow: { display: 'flex', justifyContent: 'space-between', fontSize: '18px', fontWeight: 'bold', padding: '12px 0', borderTop: '2px solid #D6EBEE', marginTop: '8px', color: '#001B48' },
  cartTotalLabel: { color: '#001B48' },
  cartTotalAmount: { color: '#02457A' },
  slotSection: { marginTop: '16px', marginBottom: '16px' },
  slotTitle: { fontSize: '15px', fontWeight: 'bold', color: '#001B48', marginBottom: '10px' },
  noSlots: { color: '#97CADB', fontSize: '14px' },
  slotGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' },
  slotCard: { borderRadius: '10px', padding: '12px', cursor: 'pointer', textAlign: 'center', transition: 'all 0.15s' },
  slotName: { fontSize: '14px', fontWeight: 'bold', color: '#001B48', margin: '0 0 4px' },
  slotTime: { fontSize: '12px', color: '#018ABE', margin: 0 },
  orderBtn: { width: '100%', padding: '14px', background: '#001B48', color: 'white', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
};