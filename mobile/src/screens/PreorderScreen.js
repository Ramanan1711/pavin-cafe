import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Modal, FlatList, StatusBar, Alert
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { openRazorpayCheckout, formatRazorpayError } from '../razorpay';
import Toast from 'react-native-toast-message';
import { getUser } from '../session';
import API from '../api';
import { Colors } from '../colors';
import AppIcon from '../components/AppIcon';
import CustomerBottomNav from '../components/CustomerBottomNav';

export default function PreorderScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [groups, setGroups] = useState([]);
  const [cart, setCart] = useState([]);
  const [showCart, setShowCart] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [user, setUser] = useState({});
  const [ordering, setOrdering] = useState(false);

  useEffect(() => {
    loadUser();
    fetchGroups();
  }, []);

  const loadUser = async () => {
    setUser(await getUser());
  };

  const fetchGroups = async () => {
    try {
      const res = await API.get('/preorder-groups/active');
      const allGroups = Array.isArray(res.data) ? res.data : [];

      let liveMeal = null;
      try {
        const statusRes = await API.get('/menu/meal-status');
        if (statusRes.data?.breakfast?.is_live) liveMeal = 'breakfast';
        else if (statusRes.data?.lunch?.is_live) liveMeal = 'lunch';
        else if (statusRes.data?.dinner?.is_live) liveMeal = 'dinner';
      } catch {}

      setGroups(
        liveMeal
          ? allGroups.filter((g) => g.meal_slot?.toLowerCase().includes(liveMeal))
          : allGroups
      );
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
      Alert.alert('Error', 'You can only order from one group at a time');
      return;
    }
    if (!selectedGroup) {
      setSelectedGroup(group);
      fetchSlotsForGroup(group.meal_slot);
    }
    const existing = cart.find(c => c.id === item.id);
    if (existing) setCart(cart.map(c => c.id === item.id ? {...c, quantity: c.quantity + 1} : c));
    else setCart([...cart, {...item, quantity: 1}]);
    Toast.show({ type: 'success', text1: `${item.name} added`, position: 'bottom' });
  };

  const removeFromCart = (itemId) => {
    const existing = cart.find(c => c.id === itemId);
    if (existing.quantity === 1) {
      const newCart = cart.filter(c => c.id !== itemId);
      setCart(newCart);
      if (newCart.length === 0) {
        setSelectedGroup(null);
        setSelectedSlot(null);
        setSlots([]);
      }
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

  const resetCart = () => {
    setCart([]);
    setShowCart(false);
    setSelectedGroup(null);
    setSelectedSlot(null);
    setSlots([]);
  };

  const placePreorder = async () => {
    if (!selectedGroup) return Alert.alert('Error', 'No group selected');
    if (cart.length === 0) return Alert.alert('Error', 'Your cart is empty');
    if (!selectedSlot) return Alert.alert('Error', 'Please select a pickup slot');
    if (ordering) return;
    setOrdering(true);

    try {
      // 1. Create the pre-order (status pending, payment_status pending).
      let order;
      try {
        const items = cart.map(i => ({ menu_item_id: i.id, quantity: i.quantity }));
        const res = await API.post('/preorder-groups/place', {
          group_id: selectedGroup.id,
          items,
          slot_id: selectedSlot.id,
          slot_name: `${selectedSlot.slot_name} (${selectedSlot.start_time} - ${selectedSlot.end_time})`,
        });
        order = res.data.order;
      } catch (err) {
        return Alert.alert('Error', err.response?.data?.message || 'Pre-order failed');
      }

      // 2. Open a Razorpay order (amount comes from the DB order).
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
          err.response?.data?.message || 'Could not start payment. Your pre-order is saved as pending — pay at the counter.'
        );
      }

      // 3. Launch the Razorpay checkout sheet.
      const options = {
        description: `Pavin Cafeteria Pre-order — Bill #${order.bill_number}`,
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
        // 4. Verify server-side before confirming.
        await API.post('/payment/verify', {
          razorpay_order_id: result.razorpay_order_id,
          razorpay_payment_id: result.razorpay_payment_id,
          razorpay_signature: result.razorpay_signature,
          order_id: order.id,
        });
        Alert.alert('Pre-order Placed', `Bill Number: ${order.bill_number}`);
        resetCart();
        navigation.navigate('Orders');
      } catch (err) {
        // Same cleanup pattern as MenuScreen.js: the RN SDK's open() promise
        // rejects for both a dismissed sheet and a genuine failure, so wait
        // 3s (verify-payment above may still be landing), recheck, and only
        // cancel if it's still actually unpaid.
        await new Promise((resolve) => setTimeout(resolve, 3000));
        try {
          const check = await API.get(`/orders/${order.id}/details`);
          if (check.data?.order?.payment_status === 'paid') {
            Alert.alert('Pre-order Placed', `Bill Number: ${order.bill_number}`);
            resetCart();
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

  const catIcon = { Breakfast: 'sunny-outline', Lunch: 'restaurant-outline', Snacks: 'fast-food-outline', Beverages: 'cafe-outline', Desserts: 'ice-cream-outline' };

  if (loading) return (
    <View style={styles.container}>
      <View style={styles.center}><Text style={styles.loadingText}>Loading pre-orders...</Text></View>
    </View>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.dark} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <AppIcon name="box" size={18} color={Colors.white} />
            <Text style={styles.headerTitle}>Pre-order</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Text style={styles.headerSub}>Hi, {user.name}</Text>
            <AppIcon name="wave" size={13} color={Colors.pale} />
          </View>
        </View>
      </View>

      <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 150 }} showsVerticalScrollIndicator={false}>
        {groups.length === 0 ? (
          <View style={styles.empty}>
            <View style={{ marginBottom: 10 }}>
              <AppIcon name="box" size={44} color={Colors.light} />
            </View>
            <Text style={styles.emptyText}>No pre-orders available right now</Text>
            <Text style={styles.emptySub}>Check back later</Text>
            <TouchableOpacity style={styles.menuBtn} onPress={() => navigation.navigate('Menu')}>
              <Text style={styles.menuBtnText}>Go to Menu</Text>
            </TouchableOpacity>
          </View>
        ) : (
          groups.map(group => (
            <View key={group.id} style={styles.groupCard}>
              <View style={styles.groupHeader}>
                <View style={{flex: 1}}>
                  <Text style={styles.groupName}>{group.name}</Text>
                  <Text style={styles.groupInfo}>{group.day_of_week} · {group.meal_slot}</Text>
                </View>
                <View style={[styles.pickupBadge, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                  <AppIcon name="calendar" size={12} color={Colors.primary} />
                  <Text style={styles.pickupDate}>{group.pickup_date}</Text>
                </View>
              </View>
              {Array.isArray(group.items) && group.items.map(item => (
                <View key={item.id} style={styles.card}>
                  <Ionicons name={catIcon[item.category] || 'restaurant-outline'} size={24} color={Colors.primary} />
                  <View style={styles.cardInfo}>
                    <Text style={styles.itemName}>{item.name}</Text>
                    <Text style={styles.itemDesc}>{item.description}</Text>
                    <Text style={styles.price}>₹{item.price}</Text>
                  </View>
                  <View>
                    {getQty(item.id) === 0 ? (
                      <TouchableOpacity style={styles.addBtn} onPress={() => addToCart(item, group)}>
                        <Text style={styles.addBtnText}>ADD</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.qtyControl}>
                        <TouchableOpacity style={styles.qtyBtn} onPress={() => removeFromCart(item.id)}>
                          <Text style={styles.qtyBtnText}>−</Text>
                        </TouchableOpacity>
                        <Text style={styles.qty}>{getQty(item.id)}</Text>
                        <TouchableOpacity style={styles.qtyBtn} onPress={() => addToCart(item, group)}>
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

      {totalItems > 0 && (
        <TouchableOpacity
          style={[styles.cartBar, { bottom: insets.bottom + 88 }]}
          onPress={() => setShowCart(true)}>
          <Text style={styles.cartCount}>{totalItems} items</Text>
          <Text style={styles.cartLabel}>View Cart & Select Slot</Text>
          <Text style={styles.cartTotal}>₹{total.toFixed(0)}</Text>
        </TouchableOpacity>
      )}

      <Modal visible={showCart} animationType="slide">
        <View style={[styles.modal, { paddingBottom: insets.bottom }]}>
          <View style={[styles.modalHeader, { paddingTop: insets.top + 16 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Ionicons name="cube-outline" size={19} color={Colors.primary} />
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>Pre-order Cart</Text>
            </View>
            <TouchableOpacity onPress={() => setShowCart(false)}>
              <Ionicons name="close" size={22} color={Colors.subtext} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody}>
            {!!selectedGroup && (
              <View style={styles.pickupBox}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="cube-outline" size={15} color={Colors.primary} />
                  <Text style={styles.pickupBoxText}>{selectedGroup.name}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                  <Ionicons name="calendar-outline" size={15} color={Colors.primary} />
                  <Text style={styles.pickupBoxText}>Pickup: {selectedGroup.pickup_date}</Text>
                </View>
              </View>
            )}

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
                  <TouchableOpacity style={styles.qtyBtn} onPress={() => addToCart(item, selectedGroup)}>
                    <Text style={styles.qtyBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}

            <View style={styles.cartTotalRow}>
              <Text style={styles.cartTotalLabel}>Total</Text>
              <Text style={styles.cartTotalAmount}>₹{total.toFixed(0)}</Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <Ionicons name="time-outline" size={16} color={Colors.primary} />
              <Text style={[styles.slotTitle, { marginBottom: 0 }]}>Select Pickup Slot</Text>
            </View>
            {slots.length === 0 ? (
              <Text style={styles.noSlots}>No slots available for this meal</Text>
            ) : (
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
            )}
          </ScrollView>

          <View style={styles.cartFooter}>
            <TouchableOpacity
              style={[styles.orderBtn, ordering && styles.orderBtnDisabled]}
              onPress={placePreorder}
              disabled={ordering}
            >
              <Text style={styles.orderBtnText}>
                {ordering ? 'Placing Order...' : selectedSlot ? `Place Pre-order — ${selectedSlot.slot_name}` : 'Select a slot to continue'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <CustomerBottomNav navigation={navigation} activeRoute="Preorder" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: Colors.primary, fontSize: 16 },
  header: { backgroundColor: Colors.hero, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { fontSize: 20, color: Colors.white, fontWeight: 'bold' },
  headerSub: { fontSize: 13, color: Colors.light, marginTop: 2 },
  headerRight: { flexDirection: 'row', gap: 8 },
  iconBtn: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 10, padding: 10 },
  body: { flex: 1, padding: 16 },
  empty: { alignItems: 'center', paddingTop: 80 },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyText: { fontSize: 18, color: Colors.dark, fontWeight: 'bold', marginBottom: 8 },
  emptySub: { fontSize: 14, color: Colors.subtext, marginBottom: 24 },
  menuBtn: { backgroundColor: Colors.primary, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 32 },
  menuBtnText: { color: Colors.white, fontSize: 16, fontWeight: 'bold' },
  groupCard: { backgroundColor: Colors.white, borderRadius: 16, marginBottom: 20, overflow: 'hidden', elevation: 3 },
  groupHeader: { backgroundColor: Colors.primary, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  groupName: { fontSize: 17, color: Colors.white, fontWeight: 'bold', marginBottom: 4 },
  groupInfo: { fontSize: 13, color: Colors.light },
  pickupBadge: { alignItems: 'flex-end' },
  pickupDate: { fontSize: 13, color: Colors.white, fontWeight: 'bold' },
  card: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: Colors.pale },
  cardEmoji: { fontSize: 32, width: 44, textAlign: 'center' },
  cardInfo: { flex: 1 },
  itemName: { fontSize: 15, fontWeight: '600', marginBottom: 3, color: Colors.dark },
  itemDesc: { fontSize: 12, color: Colors.subtext, marginBottom: 4 },
  price: { fontSize: 15, fontWeight: 'bold', color: Colors.primary },
  addBtn: { borderWidth: 1.5, borderColor: Colors.primary, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 16 },
  addBtnText: { color: Colors.primary, fontWeight: 'bold', fontSize: 13 },
  qtyControl: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  qtyBtn: { width: 32, height: 32, borderWidth: 1.5, borderColor: Colors.primary, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  qtyBtnText: { color: Colors.primary, fontSize: 18, fontWeight: 'bold' },
  qty: { fontSize: 15, fontWeight: 'bold', minWidth: 20, textAlign: 'center', color: Colors.dark },
  cartBar: { position: 'absolute', left: 16, right: 16, backgroundColor: Colors.dark, borderRadius: 14, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', elevation: 8 },
  cartCount: { backgroundColor: 'rgba(255,255,255,0.2)', color: Colors.white, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, fontSize: 13, fontWeight: 'bold' },
  cartLabel: { color: Colors.white, fontWeight: 'bold', fontSize: 14 },
  cartTotal: { color: Colors.light, fontWeight: 'bold', fontSize: 16 },
  modal: { flex: 1, backgroundColor: Colors.white },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: Colors.pale },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: Colors.dark },
  closeBtn: { fontSize: 20, color: Colors.subtext, padding: 4 },
  modalBody: { flex: 1, padding: 16 },
  pickupBox: { backgroundColor: Colors.pale, borderRadius: 10, padding: 12, marginBottom: 16 },
  pickupBoxText: { fontSize: 13, color: Colors.primary, fontWeight: '600', marginBottom: 4 },
  cartItem: { padding: 12, borderBottomWidth: 1, borderBottomColor: Colors.pale },
  cartItemInfo: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  cartItemName: { fontSize: 15, fontWeight: '500', color: Colors.dark },
  cartItemPrice: { fontSize: 15, fontWeight: 'bold', color: Colors.primary },
  cartTotalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderTopWidth: 2, borderTopColor: Colors.pale, marginBottom: 16 },
  cartTotalLabel: { fontSize: 18, fontWeight: 'bold', color: Colors.dark },
  cartTotalAmount: { fontSize: 18, fontWeight: 'bold', color: Colors.primary },
  slotTitle: { fontSize: 15, fontWeight: 'bold', color: Colors.dark, marginBottom: 12 },
  noSlots: { color: Colors.subtext, fontSize: 14, marginBottom: 12 },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  slotCard: { width: '47%', borderWidth: 1.5, borderColor: Colors.pale, borderRadius: 10, padding: 12, alignItems: 'center' },
  slotCardSelected: { borderColor: Colors.primary, backgroundColor: '#f0f6ff' },
  slotName: { fontSize: 14, fontWeight: 'bold', color: Colors.dark, marginBottom: 4 },
  slotNameSelected: { color: Colors.primary },
  slotTime: { fontSize: 12, color: Colors.subtext },
  slotTimeSelected: { color: Colors.medium },
  cartFooter: { padding: 16, borderTopWidth: 1, borderTopColor: Colors.pale },
  orderBtn: { backgroundColor: Colors.dark, borderRadius: 12, padding: 16, alignItems: 'center', elevation: 4 },
  orderBtnDisabled: { opacity: 0.6 },
  orderBtnText: { color: Colors.white, fontSize: 15, fontWeight: 'bold' },
});