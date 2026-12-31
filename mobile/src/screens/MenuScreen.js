import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Modal, StatusBar, Alert, KeyboardAvoidingView, Platform, AppState
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { openRazorpayCheckout, formatRazorpayError } from '../razorpay';
import { getUser, clearSession } from '../session';
import API from '../api';
import { Colors } from '../colors';
import AppIcon from '../components/AppIcon';
import CustomerBottomNav from '../components/CustomerBottomNav';

// Breakfast and Dinner are their own meal group; every other category
// (Lunch, Chinese, Starters, Beverages, Snacks, ...) belongs to the Lunch tab.
const mealGroupOf = (category) => {
  if (category === 'Breakfast') return 'Breakfast';
  if (category === 'Dinner') return 'Dinner';
  return 'Lunch';
};

export default function MenuScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const isGuest = route?.params?.guest === true;
  const [menuItems, setMenuItems] = useState([]);
  const [cart, setCart] = useState([]);
  const [showCart, setShowCart] = useState(false);
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [user, setUser] = useState({});
  const [ordering, setOrdering] = useState(false);
  const [walletAvailable, setWalletAvailable] = useState(0);
  const [useWallet, setUseWallet] = useState(false);
  const [activeMeal, setActiveMeal] = useState('Lunch');
  const [mealStatus, setMealStatus] = useState({});

  const lastRefreshRef = useRef(0);

  const fetchWallet = useCallback(async () => {
    try {
      const res = await API.get('/meal-plans/my-wallet');
      setWalletAvailable(Number(res.data?.available_balance || 0));
    } catch {}
  }, []);

  const loadUser = useCallback(async () => {
    const u = await getUser();
    setUser(u);
    if (u?.role === 'customer') fetchWallet();
  }, [fetchWallet]);

  // Guests can look at the menu but every account action bounces them to login.
  const requireLogin = () => {
    Alert.alert(
      'Login Required',
      'Please login or create an account to place orders',
      [
        { text: 'Login', onPress: () => navigation.navigate('Login') },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  const fetchMenu = useCallback(async () => {
    try {
      const res = await API.get('/menu');
      setMenuItems(isGuest ? res.data : res.data.filter(i => i.is_available));
    } catch {}
  }, [isGuest]);

  const fetchSlotsForMeal = useCallback(async (meal) => {
    if (isGuest) return;
    try {
      const res = await API.get(`/slots/${meal}`);
      setSlots(res.data.filter(s => s.is_active));
      setSelectedSlot(null);
    } catch {}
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
        await fetchSlotsForMeal(meal);
      }
    } catch {}
  }, [fetchSlotsForMeal]);

  useEffect(() => {
    lastRefreshRef.current = Date.now();
    if (!isGuest) loadUser();
    fetchMenu();
    fetchMealStatus(true);
  }, [isGuest, loadUser, fetchMenu, fetchMealStatus]);

  // Refresh availability & live status when navigating back to Menu or
  // returning the app from background (throttled to avoid duplicate bursts).
  useFocusEffect(
    useCallback(() => {
      const now = Date.now();
      if (now - lastRefreshRef.current >= 5000) {
        lastRefreshRef.current = now;
        fetchMenu();
        fetchMealStatus(false);
        if (!isGuest) fetchWallet();
      }
    }, [fetchMenu, fetchMealStatus, fetchWallet, isGuest])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      const now = Date.now();
      if (now - lastRefreshRef.current < 5000) return;
      lastRefreshRef.current = now;
      fetchMenu();
      fetchMealStatus(false);
      if (!isGuest) fetchWallet();
    });
    return () => sub.remove();
  }, [fetchMenu, fetchMealStatus, fetchWallet, isGuest]);

  const addToCart = (item) => {
    if (isGuest) return requireLogin();
    // Re-check live status here too, not just at the closed-state screen
    // level — guards against stale UI state (e.g. the meal window closing
    // in the background while this screen is already showing items).
    if (!mealStatus[activeMeal.toLowerCase()]?.is_live) {
      return Alert.alert('Closed', `${activeMeal} ordering is currently closed`);
    }
    if (cart.length > 0 && mealGroupOf(cart[0].category) !== mealGroupOf(item.category)) {
      return Alert.alert(
        'Different Meal',
        `Your cart has ${mealGroupOf(cart[0].category)} items — clear it before ordering from a different meal`
      );
    }
    const existing = cart.find(c => c.id === item.id);
    if (existing) setCart(cart.map(c => c.id === item.id ? {...c, quantity: c.quantity + 1} : c));
    else setCart([...cart, {...item, quantity: 1}]);
  };

  const removeFromCart = (itemId) => {
    const existing = cart.find(c => c.id === itemId);
    if (existing.quantity === 1) setCart(cart.filter(c => c.id !== itemId));
    else setCart(cart.map(c => c.id === itemId ? {...c, quantity: c.quantity - 1} : c));
  };

  const getQty = (id) => {
    const item = cart.find(c => c.id === id);
    return item ? item.quantity : 0;
  };

  const total = cart.reduce((sum, i) => sum + parseFloat(i.price) * i.quantity, 0);
  const totalItems = cart.reduce((sum, i) => sum + i.quantity, 0);

  const placeOrder = async () => {
    if (isGuest) return requireLogin();
    if (cart.length === 0) return Alert.alert('Error', 'Your cart is empty');
    if (slots.length > 0 && !selectedSlot) return Alert.alert('Error', 'Please select a pickup slot');
    if (ordering) return;
    setOrdering(true);

    try {
      // 1. Create the order in our system (status pending, payment_status pending).
      let order;
      try {
        const items = cart.map(i => ({ menu_item_id: i.id, quantity: i.quantity }));
        const canPayWithWallet = useWallet && walletAvailable >= total;
        const res = await API.post('/orders', {
          items,
          slot_id: selectedSlot?.id || null,
          slot_name: selectedSlot ? `${selectedSlot.slot_name} (${selectedSlot.start_time} - ${selectedSlot.end_time})` : null,
          use_wallet: canPayWithWallet,
        });
        order = res.data.order;
        if (res.data.paid_by_wallet) {
          Alert.alert('Order Placed', `Paid via wallet! Bill Number: ${order.bill_number}`);
          setCart([]);
          setShowCart(false);
          setSelectedSlot(null);
          setUseWallet(false);
          fetchWallet();
          fetchMenu();
          navigation.navigate('Orders');
          return;
        }
      } catch (err) {
        return Alert.alert('Error', err.response?.data?.message || 'Order failed');
      }

      // 2. Ask the backend to open a Razorpay order (amount is taken from the DB).
      let payment;
      try {
        const payRes = await API.post('/payment/create-order', {
          amount: order.total_amount,
          order_id: order.id,
        });
        payment = payRes.data;
      } catch (err) {
        return Alert.alert(
          'Payment Failed',
          err.response?.data?.message || 'Could not start payment. Your order is saved as pending — pay at the counter.'
        );
      }

      // 3. Launch the Razorpay checkout sheet.
      const options = {
        description: `Pavin Cafeteria — Bill #${order.bill_number}`,
        currency: 'INR',
        key: payment.key_id,
        amount: payment.amount,
        order_id: payment.razorpay_order_id,
        name: 'Pavin Cafeteria',
        prefill: {
          email: user.email || '',
          contact: user.phone || '',
          name: user.name || '',
        },
        theme: { color: Colors.primary },
      };

      try {
        const result = await openRazorpayCheckout(options);
        // 4. Verify the payment server-side before confirming to the user.
        await API.post('/payment/verify', {
          razorpay_order_id: result.razorpay_order_id,
          razorpay_payment_id: result.razorpay_payment_id,
          razorpay_signature: result.razorpay_signature,
          order_id: order.id,
        });
        Alert.alert('Order Placed', `Bill Number: ${order.bill_number}`);
        setCart([]);
        setShowCart(false);
        setSelectedSlot(null);
        navigation.navigate('Orders');
      } catch (err) {
        // The RN SDK's open() promise rejects for both a user-dismissed sheet
        // and a genuine payment failure, so this one catch covers what web's
        // Menu.js needs two separate handlers for (ondismiss + payment.failed).
        // Wait 3s first — verify-payment above may still be landing — then
        // recheck before cancelling, so a stale/successful payment never gets
        // cancelled out from under the customer.
        await new Promise((resolve) => setTimeout(resolve, 3000));
        try {
          const check = await API.get(`/orders/${order.id}/details`);
          if (check.data?.order?.payment_status === 'paid') {
            // Actually went through despite the rejected promise.
            Alert.alert('Order Placed', `Bill Number: ${order.bill_number}`);
            setCart([]);
            setShowCart(false);
            setSelectedSlot(null);
            navigation.navigate('Orders');
            return;
          }
          await API.post(`/orders/${order.id}/cancel`);
        } catch (_) {}
        const { title, message } = formatRazorpayError(err, 'Payment was not completed. Please try again.');
        Alert.alert(title, message);
      }
    } finally {
      setOrdering(false);
    }
  };

  const logout = async () => {
    await clearSession();
    navigation.replace('Login');
  };

  // Breakfast: category === 'Breakfast'; Dinner: category === 'Dinner'; Lunch: everything else.
  const filteredByMeal = menuItems.filter(item => {
    if (activeMeal === 'Breakfast') return item.category === 'Breakfast';
    if (activeMeal === 'Dinner') return item.category === 'Dinner';
    return item.category !== 'Breakfast' && item.category !== 'Dinner';
  });
  const categories = [...new Set(filteredByMeal.map(i => i.category))];
  const activeMealStatus = mealStatus[activeMeal.toLowerCase()];
  const mealLive = !!activeMealStatus?.is_live;
  const catIcon = { 'Quick Bites': 'fast-food-outline', Lunch: 'restaurant-outline', 'Egg Starter': 'ellipse-outline', 'Chicken Starter': 'flame-outline', 'Veg Starter': 'leaf-outline', 'Indian Breads': 'layers-outline', Beverages: 'cafe-outline', Breakfast: 'sunny-outline', Snacks: 'fast-food-outline', Desserts: 'ice-cream-outline' };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.primary} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View>
          <Text style={styles.headerTitle}>Pavin Cafeteria</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Text style={styles.headerSub}>{isGuest ? 'Browsing as Guest' : `Hi, ${user.name || ''}`}</Text>
            {!isGuest && <AppIcon name="wave" size={14} color="#d6ecf4" />}
          </View>
        </View>
        <View style={styles.headerRight}>
          {isGuest ? (
            <TouchableOpacity style={styles.loginPill} onPress={() => navigation.navigate('Login')}>
              <Text style={styles.loginPillText}>Login</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.iconBtn} onPress={logout}>
              <Ionicons name="log-out-outline" size={20} color={Colors.white} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {isGuest ? (
        <TouchableOpacity style={[styles.guestBanner, { flexDirection: 'row', justifyContent: 'center', gap: 7 }]} onPress={() => navigation.navigate('Login')}>
          <AppIcon name="wave" size={15} color="#9c5700" />
          <Text style={styles.guestBannerText}>Browsing as Guest — Login to order</Text>
        </TouchableOpacity>
      ) : null}

      {!isGuest && (
        <View style={styles.quickNav}>
          <TouchableOpacity style={styles.quickNavBtn} onPress={() => navigation.navigate('Preorder')}>
            <Ionicons name="cube-outline" size={18} color={Colors.primary} />
            <Text style={styles.quickNavText}>Pre-Order</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.quickNavBtn, styles.quickNavBtnRight]} onPress={() => navigation.navigate('MealPlan')}>
            <Ionicons name="restaurant-outline" size={18} color={Colors.primary} />
            <Text style={styles.quickNavText}>Meal Plan</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.mealTabs}>
        {['Breakfast', 'Lunch', 'Dinner'].map(meal => {
          const status = mealStatus[meal.toLowerCase()];
          return (
            <TouchableOpacity
              key={meal}
              style={[styles.mealTab, activeMeal === meal && styles.mealTabActive]}
              onPress={() => { setActiveMeal(meal); fetchSlotsForMeal(meal); }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <AppIcon
                  name={meal === 'Breakfast' ? 'sunrise' : meal === 'Lunch' ? 'bento' : 'moon'}
                  size={15}
                  color={activeMeal === meal ? Colors.white : Colors.primary}
                />
                <Text style={[styles.mealTabText, activeMeal === meal && styles.mealTabTextActive]}>
                  {meal}
                </Text>
              </View>
              {!!status?.is_live && <View style={styles.liveDot} />}
            </TouchableOpacity>
          );
        })}
      </View>

      {(() => {
        const status = mealStatus[activeMeal.toLowerCase()];
        if (status?.is_live) {
          return (
            <View style={[styles.mealBanner, styles.mealBannerOpen, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]}>
              <AppIcon name="dot-live" size={13} color="#15803d" />
              <Text style={{ color: '#15803d', fontSize: 12.5, fontWeight: '700' }}>{activeMeal} is now open</Text>
            </View>
          );
        }
        if (status?.live_start) {
          const startIST = new Date(status.live_start.replace(' ', 'T') + '+05:30');
          if (startIST < new Date()) {
            return (
              <View style={[styles.mealBanner, styles.mealBannerClosed, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]}>
                <AppIcon name="dot-live" size={13} color="#b91c1c" />
                <Text style={{ color: '#b91c1c', fontSize: 12.5, fontWeight: '700' }}>{activeMeal} is closed for today</Text>
              </View>
            );
          }
          const timeStr = startIST.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
          return (
            <View style={[styles.mealBanner, styles.mealBannerClosed, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]}>
              <AppIcon name="dot-live" size={13} color="#b91c1c" />
              <Text style={{ color: '#b91c1c', fontSize: 12.5, fontWeight: '700' }}>{activeMeal} opens today at {timeStr}</Text>
            </View>
          );
        }
        return (
          <View style={[styles.mealBanner, styles.mealBannerDefault, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }]}>
            <AppIcon name="clock" size={13} color={Colors.primary} />
            <Text style={{ color: Colors.primary, fontSize: 12.5, fontWeight: '600' }}>Items available: 10:00 AM – 3:00 PM on all weekdays</Text>
          </View>
        );
      })()}

      <ScrollView
        style={styles.body}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {!isGuest && !mealLive ? (
          <View style={styles.mealClosedState}>
            <View style={{ marginBottom: 10 }}>
              <AppIcon name="dot-live" size={44} color="#dc2626" />
            </View>
            <Text style={styles.mealClosedTitle}>{activeMeal} is closed for today</Text>
            <Text style={styles.mealClosedSub}>Come back during meal hours to order</Text>
          </View>
        ) : filteredByMeal.length === 0 ? (
          <View style={styles.empty}>
            <View style={{ marginBottom: 10 }}>
              <AppIcon name="utensils" size={42} color={Colors.light} />
            </View>
            <Text style={styles.emptyText}>No {activeMeal.toLowerCase()} items available right now</Text>
            <Text style={styles.emptySub}>Check back later</Text>
          </View>
        ) : (
          categories.map(cat => (
            <View key={cat} style={styles.section}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Ionicons name={catIcon[cat] || 'restaurant-outline'} size={17} color={Colors.primary} />
                <Text style={[styles.catTitle, { marginBottom: 0 }]}>{cat}</Text>
              </View>
              {filteredByMeal.filter(i => i.category === cat).map(item => (
                <View
                  key={item.id}
                  style={[styles.card, isGuest && !item.is_available && styles.cardUnavailable]}
                >
                  <Ionicons name={catIcon[item.category] || 'restaurant-outline'} size={24} color={Colors.primary} />
                  <View style={styles.cardInfo}>
                    <Text style={styles.itemName}>{item.name}</Text>
                    <Text style={styles.price}>₹{item.price}</Text>
                  </View>
                  <View>
                    {isGuest && !item.is_available ? (
                      <Text style={styles.unavailableLabel}>Unavailable</Text>
                    ) : getQty(item.id) === 0 ? (
                      <TouchableOpacity style={styles.addBtn} onPress={() => addToCart(item)}>
                        <Text style={styles.addBtnText}>ADD</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.qtyControl}>
                        <TouchableOpacity style={styles.qtyBtn} onPress={() => removeFromCart(item.id)}>
                          <Text style={styles.qtyBtnText}>−</Text>
                        </TouchableOpacity>
                        <Text style={styles.qty}>{getQty(item.id)}</Text>
                        <TouchableOpacity style={styles.qtyBtn} onPress={() => addToCart(item)}>
                          <Text style={styles.qtyBtnText}>+</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                </View>
              ))}
            </View>
          ))
        )}
        <View style={{height: insets.bottom + 100}} />
      </ScrollView>

      {totalItems > 0 && !isGuest && (
        <TouchableOpacity
          style={[styles.cartBar, { bottom: insets.bottom + 88 }]}
          onPress={() => setShowCart(true)}>
          <Text style={styles.cartCount}>{totalItems} items</Text>
          <Text style={styles.cartLabel}>View Cart</Text>
          <Text style={styles.cartTotal}>₹{total.toFixed(0)}</Text>
        </TouchableOpacity>
      )}

      <Modal visible={showCart} animationType="slide">
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={[styles.modal, { paddingBottom: insets.bottom }]}>
            <View style={[styles.modalHeader, { paddingTop: insets.top + 16 }]}>
              <Text style={styles.modalTitle}>Your Cart</Text>
              <TouchableOpacity onPress={() => setShowCart(false)}>
                <Ionicons name="close" size={22} color={Colors.subtext} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              {cart.map(item => (
                <View key={item.id} style={styles.cartItem}>
                  <View style={styles.cartItemInfo}>
                    <Text style={styles.cartItemName}>{item.name}</Text>
                    <Text style={styles.cartItemPrice}>₹{(parseFloat(item.price) * item.quantity).toFixed(0)}</Text>
                  </View>
                  <View style={styles.qtyControl}>
                    <TouchableOpacity style={styles.qtyBtn} onPress={() => removeFromCart(item.id)}>
                      <Text style={styles.qtyBtnText}>−</Text>
                    </TouchableOpacity>
                    <Text style={styles.qty}>{item.quantity}</Text>
                    <TouchableOpacity style={styles.qtyBtn} onPress={() => addToCart(item)}>
                      <Text style={styles.qtyBtnText}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}

              <View style={styles.cartTotalRow}>
                <Text style={styles.cartTotalLabel}>Total</Text>
                <Text style={styles.cartTotalAmount}>₹{total.toFixed(0)}</Text>
              </View>

              {!isGuest && user.role === 'customer' && walletAvailable > 0 && (
                <TouchableOpacity
                  style={styles.walletPayBox}
                  activeOpacity={0.8}
                  disabled={walletAvailable < total}
                  onPress={() => setUseWallet((prev) => !prev)}>
                  <View style={styles.walletPayRow}>
                    <View style={[
                      styles.walletCheckbox,
                      useWallet && walletAvailable >= total && styles.walletCheckboxActive,
                      walletAvailable < total && { opacity: 0.5 },
                    ]}>
                      {useWallet && walletAvailable >= total ? <Ionicons name="checkmark" size={14} color={Colors.white} /> : null}
                    </View>
                    <Text style={[styles.walletPayText, walletAvailable < total && { color: Colors.subtext }]}>
                      Pay with Wallet (₹{walletAvailable.toFixed(2)} available)
                    </Text>
                  </View>
                  {walletAvailable < total && (
                    <Text style={styles.walletShortNote}>
                      Need ₹{(total - walletAvailable).toFixed(2)} more in available wallet to pay via wallet.
                    </Text>
                  )}
                </TouchableOpacity>
              )}

              {slots.length > 0 && (
                <View style={styles.slotSection}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                    <Ionicons name="time-outline" size={16} color={Colors.primary} />
                    <Text style={[styles.slotTitle, { marginBottom: 0 }]}>Select Pickup Slot</Text>
                  </View>
                  <View style={styles.slotGrid}>
                    {slots.map(slot => (
                      <TouchableOpacity
                        key={slot.id}
                        style={[styles.slotCard, selectedSlot?.id === slot.id && styles.slotCardSelected]}
                        onPress={() => setSelectedSlot(slot)}>
                        <Text style={[styles.slotName, selectedSlot?.id === slot.id && styles.slotNameSelected]}>
                          {slot.slot_name}
                        </Text>
                        <Text style={[styles.slotTime, selectedSlot?.id === slot.id && styles.slotTimeSelected]}>
                          {slot.start_time} — {slot.end_time}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
            </ScrollView>

            <View style={styles.cartFooter}>
              <TouchableOpacity
                style={[styles.orderBtn, { opacity: ordering ? 0.6 : 1 }]}
                onPress={placeOrder}
                disabled={ordering}
              >
                <Text style={styles.orderBtnText}>
                  {ordering ? 'Placing Order...' : (slots.length > 0 && !selectedSlot ? 'Select a slot to continue' : 'Place Order')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <CustomerBottomNav navigation={navigation} activeRoute="Menu" isGuest={isGuest} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { backgroundColor: Colors.hero, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { fontSize: 20, color: Colors.white, fontWeight: 'bold' },
  headerSub: { fontSize: 13, color: Colors.light, marginTop: 2 },
  headerRight: { flexDirection: 'row', gap: 8 },
  iconBtn: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 10, padding: 10 },
  loginPill: { backgroundColor: Colors.white, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 9 },
  loginPillText: { color: Colors.primary, fontWeight: 'bold', fontSize: 14 },
  guestBanner: { backgroundColor: '#FFF3E0', paddingVertical: 10, paddingHorizontal: 20, alignItems: 'center' },
  guestBannerText: { color: '#9c5700', fontSize: 13, fontWeight: '600' },
  mealTabs: { flexDirection: 'row', backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  mealTab: { flex: 1, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  mealTabActive: { borderBottomWidth: 3, borderBottomColor: Colors.primary },
  mealTabText: { fontSize: 14, color: Colors.medium },
  mealTabTextActive: { color: Colors.dark, fontWeight: 'bold' },
  liveDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#4caf50', position: 'absolute', top: 6, right: 12 },
  mealBanner: { textAlign: 'center', fontSize: 13, fontWeight: '600', paddingVertical: 8, paddingHorizontal: 16 },
  mealBannerOpen: { backgroundColor: '#e8f5e9', color: '#2e7d32' },
  mealBannerClosed: { backgroundColor: '#f5f5f5', color: '#757575' },
  mealBannerDefault: { backgroundColor: Colors.pale, color: Colors.dark },
  mealClosedState: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 20 },
  mealClosedIcon: { fontSize: 48, marginBottom: 16 },
  mealClosedTitle: { fontSize: 18, fontWeight: 'bold', color: Colors.dark, marginBottom: 8 },
  mealClosedSub: { fontSize: 14, color: Colors.subtext },
  walletPayBox: {
    marginTop: 12,
    marginBottom: 4,
    padding: 12,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  walletPayRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  walletCheckbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.white,
  },
  walletCheckboxActive: { backgroundColor: Colors.primary },
  walletCheck: { color: Colors.white, fontSize: 12, fontWeight: 'bold' },
  walletPayText: { fontSize: 13.5, fontWeight: '700', color: Colors.dark, flex: 1 },
  walletShortNote: { fontSize: 11.5, color: Colors.subtext, marginTop: 5, marginLeft: 30 },
  body: { flex: 1, padding: 16 },
  empty: { alignItems: 'center', paddingTop: 80 },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyText: { fontSize: 18, color: Colors.dark, fontWeight: 'bold', marginBottom: 8 },
  emptySub: { fontSize: 14, color: Colors.subtext },
  section: { marginBottom: 24 },
  catTitle: { fontSize: 17, fontWeight: 'bold', marginBottom: 12, color: Colors.dark },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 14, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12, elevation: 2 },
  cardUnavailable: { opacity: 0.5 },
  unavailableLabel: { color: '#9e9e9e', fontSize: 12, fontWeight: '600' },
  cardEmoji: { fontSize: 36, width: 52, textAlign: 'center' },
  cardInfo: { flex: 1 },
  itemName: { fontSize: 15, fontWeight: '600', marginBottom: 3, color: Colors.dark },
  price: { fontSize: 15, fontWeight: 'bold', color: Colors.primary },
  addBtn: { borderWidth: 1.5, borderColor: Colors.primary, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 16 },
  addBtnText: { color: Colors.primary, fontWeight: 'bold', fontSize: 13 },
  qtyControl: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  qtyBtn: { width: 32, height: 32, borderWidth: 1.5, borderColor: Colors.primary, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  qtyBtnText: { color: Colors.primary, fontSize: 18, fontWeight: 'bold' },
  qty: { fontSize: 15, fontWeight: 'bold', minWidth: 20, textAlign: 'center', color: Colors.dark },
  cartBar: { position: 'absolute', left: 16, right: 16, backgroundColor: Colors.primary, borderRadius: 14, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', elevation: 8 },
  cartCount: { backgroundColor: 'rgba(255,255,255,0.25)', color: Colors.white, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, fontSize: 13, fontWeight: 'bold' },
  cartLabel: { color: Colors.white, fontWeight: 'bold', fontSize: 16 },
  cartTotal: { color: Colors.white, fontWeight: 'bold', fontSize: 16 },
  modal: { flex: 1, backgroundColor: Colors.white },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: Colors.pale },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: Colors.dark },
  closeBtn: { fontSize: 20, color: Colors.subtext, padding: 4 },
  modalBody: { flex: 1, padding: 16 },
  cartItem: { marginBottom: 16, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: Colors.pale },
  cartItemInfo: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  cartItemName: { fontSize: 15, fontWeight: '500', color: Colors.dark },
  cartItemPrice: { fontSize: 15, fontWeight: 'bold', color: Colors.primary },
  cartTotalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderTopWidth: 2, borderTopColor: Colors.pale, marginBottom: 8 },
  cartTotalLabel: { fontSize: 18, fontWeight: 'bold', color: Colors.dark },
  cartTotalAmount: { fontSize: 18, fontWeight: 'bold', color: Colors.primary },
  slotSection: { marginTop: 8, marginBottom: 16 },
  slotTitle: { fontSize: 15, fontWeight: 'bold', color: Colors.dark, marginBottom: 12 },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slotCard: { width: '47%', borderWidth: 1.5, borderColor: Colors.pale, borderRadius: 10, padding: 12, alignItems: 'center' },
  slotCardSelected: { borderColor: Colors.primary, backgroundColor: '#f0f6ff' },
  slotName: { fontSize: 14, fontWeight: 'bold', color: Colors.dark, marginBottom: 4 },
  slotNameSelected: { color: Colors.primary },
  slotTime: { fontSize: 12, color: Colors.subtext },
  slotTimeSelected: { color: Colors.medium },
  cartFooter: { padding: 16, borderTopWidth: 1, borderTopColor: Colors.pale },
  orderBtn: { backgroundColor: Colors.primary, borderRadius: 12, padding: 16, alignItems: 'center', elevation: 4 },
  orderBtnText: { color: Colors.white, fontSize: 17, fontWeight: 'bold' },
  quickNav: { flexDirection: 'row', backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.pale },
  quickNavBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 11 },
  quickNavBtnRight: { borderLeftWidth: 1, borderLeftColor: Colors.pale },
  quickNavIcon: { fontSize: 18 },
  quickNavText: { fontSize: 13.5, fontWeight: '600', color: Colors.primary },
});