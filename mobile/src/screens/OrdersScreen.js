import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, StatusBar, Modal, Alert, TextInput
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import CustomerBottomNav from '../components/CustomerBottomNav';
import { clearSession } from '../session';

export default function OrdersScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [orders, setOrders] = useState([]);
  const [orderDetails, setOrderDetails] = useState({});
  const [expandedOrder, setExpandedOrder] = useState(null);
  const [showQR, setShowQR] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const prevOrdersRef = useRef([]);
  const [feedbackByOrder, setFeedbackByOrder] = useState({});
  const [ratingOrder, setRatingOrder] = useState(null);
  const [ratingValue, setRatingValue] = useState(0);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  useEffect(() => {
    fetchOrders();
    fetchMyFeedback();
    const interval = setInterval(fetchOrders, 30000);
    return () => clearInterval(interval);
  }, []);

  const fetchMyFeedback = async () => {
    try {
      const res = await API.get('/feedback/my');
      const map = {};
      res.data.forEach(f => { map[f.order_id] = f; });
      setFeedbackByOrder(map);
    } catch {}
  };

  const openRatingModal = (order) => {
    setRatingOrder(order);
    setRatingValue(0);
    setRatingComment('');
  };

  const submitRating = async () => {
    if (!ratingValue) return Alert.alert('Please select a star rating');
    setSubmittingRating(true);
    try {
      const res = await API.post('/feedback', {
        order_id: ratingOrder.id,
        rating: ratingValue,
        comment: ratingComment.trim(),
      });
      setFeedbackByOrder(prev => ({ ...prev, [ratingOrder.id]: res.data }));
      Alert.alert('Thanks for your feedback!');
      setRatingOrder(null);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not submit feedback');
    } finally {
      setSubmittingRating(false);
    }
  };

  const fetchOrders = async () => {
    try {
      const res = await API.get('/orders/my');
      const prev = prevOrdersRef.current;
      prev.forEach(old => {
        const updated = res.data.find(o => o.id === old.id);
        if (updated && old.status !== 'completed' && updated.status === 'completed') {
          Alert.alert('Order Delivered', `Your order #${updated.bill_number} has been delivered!`);
        }
      });
      prevOrdersRef.current = res.data;
      setOrders(res.data);
    } catch {}
  };

  const toggleOrder = async (orderId) => {
    if (expandedOrder === orderId) { setExpandedOrder(null); return; }
    setExpandedOrder(orderId);
    if (!orderDetails[orderId]) {
      try {
        const res = await API.get(`/orders/${orderId}/details`);
        setOrderDetails(prev => ({...prev, [orderId]: res.data}));
      } catch {}
    }
  };

  const downloadInvoice = async (orderId) => {
    const details = orderDetails[orderId];
    if (!details) return;
    const { order, items } = details;

    const itemRows = items.map(item => `
      <tr>
        <td>${item.name}</td>
        <td style="text-align:center">${item.quantity}</td>
        <td style="text-align:right">₹${parseFloat(item.price).toFixed(2)}</td>
        <td style="text-align:right">₹${(item.quantity * parseFloat(item.price)).toFixed(2)}</td>
      </tr>
    `).join('');

    const html = `
      <html><head><style>
        body { font-family: Arial; padding: 20px; color: #0b2d33; }
        h1 { text-align: center; color: #0b2d33; }
        h3 { text-align: center; color: #21737c; }
        hr { border-color: #154d55; }
        table { width: 100%; border-collapse: collapse; margin-top: 20px; }
        th { background: #154d55; color: white; padding: 10px; text-align: left; }
        td { padding: 8px 10px; border-bottom: 1px solid #d6e7ea; }
        .total { font-weight: bold; font-size: 16px; text-align: right; margin-top: 10px; }
        .footer { text-align: center; color: #21737c; margin-top: 30px; }
      </style></head><body>
        <h1>Pavin Cafeteria</h1>
        <h3>Invoice / Receipt</h3>
        <hr/>
        <p><strong>Bill Number:</strong> ${order.bill_number}</p>
        <p><strong>Date:</strong> ${new Date(order.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
        <p><strong>Payment:</strong> ${order.payment_status}</p>
        ${order.slot_name ? `<p><strong>Pickup Slot:</strong> ${order.slot_name}</p>` : ''}
        ${order.pickup_date ? `<p><strong>Pickup Date:</strong> ${order.pickup_date}</p>` : ''}
        <table>
          <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>${itemRows}</tbody>
        </table>
        <p class="total">Total: ₹${parseFloat(order.total_amount).toFixed(2)}</p>
        <p class="footer">Thank you for ordering from Pavin Cafeteria!</p>
      </body></html>
    `;

    try {
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Invoice' });
    } catch (err) {
      Alert.alert('Error', 'Could not generate invoice');
    }
  };

  const confirmDeleteAccount = () => {
    Alert.alert(
      'Delete Account?',
      'This cannot be undone. Your name, email, phone number and account access will be permanently removed, and any pending orders will be cancelled.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: runDeleteAccount },
      ],
    );
  };

  const runDeleteAccount = async () => {
    setDeleting(true);
    try {
      await API.delete('/auth/account');
      await clearSession();
      Alert.alert('Account Deleted', 'Your account and personal data have been removed.');
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    } catch (err) {
      setDeleting(false);
      Alert.alert('Error', err.response?.data?.message || 'Could not delete account');
    }
  };

  const isOpen = (status) => ['pending', 'preparing', 'ready'].includes(status);

  const statusColor = (s) => {
    if (s === 'pending') return '#ff9800';
    if (s === 'preparing') return Colors.medium;
    if (s === 'ready') return '#4caf50';
    return '#9e9e9e';
  };

  const statusEmoji = (s) => {
    if (s === 'pending') return <Ionicons name="hourglass-outline" size={14} color={Colors.warning} />;
    if (s === 'preparing') return <Ionicons name="flame-outline" size={14} color={Colors.medium} />;
    if (s === 'ready') return <Ionicons name="checkmark-circle-outline" size={14} color={Colors.success} />;
    return <Ionicons name="checkmark-done-outline" size={14} color={Colors.success} />;
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.primary} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={Colors.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Orders</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        {orders.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="bag-outline" size={44} color={Colors.light} style={{ marginBottom: 10 }} />
            <Text style={styles.emptyText}>No orders yet</Text>
            <TouchableOpacity style={styles.orderNowBtn} onPress={() => navigation.navigate('Menu')}>
              <Text style={styles.orderNowText}>Order Now</Text>
            </TouchableOpacity>
          </View>
        ) : (
          orders.map(order => (
            <View key={order.id} style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.billNo}>Bill #{order.bill_number}</Text>
                  <Text style={styles.date}>{new Date(order.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</Text>
                  {!!order.slot_name && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Ionicons name="time-outline" size={13} color={Colors.subtext} />
                      <Text style={styles.slotInfo}>{order.slot_name}</Text>
                    </View>
                  )}
                </View>
                <View style={[styles.statusBadge, { backgroundColor: statusColor(order.status) }]}>
                  <Text style={styles.statusText}>{statusEmoji(order.status)} {order.status}</Text>
                </View>
              </View>

              <View style={styles.cardBottom}>
                <Text style={styles.total}>₹{order.total_amount}</Text>
                <View style={styles.cardActions}>
                  {isOpen(order.status) && (
                    <TouchableOpacity style={[styles.qrBtn, styles.inlineBtn]} onPress={() => setShowQR(order)}>
                      <Ionicons name="qr-code-outline" size={14} color={Colors.white} />
                      <Text style={styles.btnText}>QR</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity style={styles.detailsBtn} onPress={() => toggleOrder(order.id)}>
                    <Text style={styles.detailsBtnText}>{expandedOrder === order.id ? '▲ Hide' : '▼ Details'}</Text>
                  </TouchableOpacity>
                  {order.status === 'completed' && (
                    feedbackByOrder[order.id] ? (
                      <View style={styles.ratedBadge}>
                        <Text style={styles.ratedBadgeText}>
                          {`${feedbackByOrder[order.id].rating}/5 Rated`}
                        </Text>
                      </View>
                    ) : (
                      <TouchableOpacity style={[styles.rateBtn, styles.inlineBtn]} onPress={() => openRatingModal(order)}>
                        <Ionicons name="star" size={14} color={Colors.dark} />
                        <Text style={styles.rateBtnText}>Rate</Text>
                      </TouchableOpacity>
                    )
                  )}
                </View>
              </View>

              {expandedOrder === order.id && !!orderDetails[order.id] && (
                <View style={styles.itemsList}>
                  {orderDetails[order.id].items.map(item => (
                    <View key={item.id} style={styles.itemRow}>
                      <Text style={styles.itemName}>{item.name}</Text>
                      <Text style={styles.itemQty}>×{item.quantity}</Text>
                      <Text style={styles.itemAmount}>₹{(item.quantity * parseFloat(item.price)).toFixed(0)}</Text>
                    </View>
                  ))}
                  <View style={styles.itemTotal}>
                    <Text style={styles.itemTotalLabel}>Total</Text>
                    <Text style={styles.itemTotalAmount}>₹{parseFloat(order.total_amount).toFixed(0)}</Text>
                  </View>
                  <TouchableOpacity style={[styles.invoiceBtn, styles.inlineBtn]} onPress={() => downloadInvoice(order.id)}>
                    <Ionicons name="document-text-outline" size={16} color={Colors.white} />
                    <Text style={styles.invoiceBtnText}>Download Invoice</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))
        )}

        <View style={styles.dangerZone}>
          <TouchableOpacity
            style={[styles.deleteAccountBtn, deleting && { opacity: 0.5 }]}
            onPress={confirmDeleteAccount}
            disabled={deleting}>
            <Text style={styles.deleteAccountText}>
              {deleting ? 'Deleting…' : 'Delete My Account'}
            </Text>
          </TouchableOpacity>
          <Text style={styles.dangerNote}>
            Permanently deletes your account and personal data. Pending orders are cancelled.
          </Text>
        </View>

        <View style={{ height: insets.bottom + 20 }} />
      </ScrollView>

      {/* Rating Modal */}
      <Modal visible={!!ratingOrder} animationType="slide" transparent>
        <View style={styles.modal}>
          <View style={styles.modalContent}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 10 }}>
              <Ionicons name="star-outline" size={20} color="#f59e0b" />
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>Rate Your Order</Text>
            </View>
            <Text style={styles.modalSub}>Bill #{ratingOrder?.bill_number}</Text>
            <View style={styles.starRow}>
              {[1, 2, 3, 4, 5].map(star => (
                <TouchableOpacity key={star} onPress={() => setRatingValue(star)} style={styles.starBtn}>
                  <Ionicons name={star <= ratingValue ? 'star' : 'star-outline'} size={30} color="#f59e0b" />
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.commentBox}
              placeholder="Anything you'd like to share? (optional)"
              placeholderTextColor={Colors.subtext}
              maxLength={500}
              value={ratingComment}
              onChangeText={setRatingComment}
              multiline
              numberOfLines={3}
            />
            <Text style={styles.charCount}>{ratingComment.length}/500</Text>
            <View style={styles.ratingActions}>
              <TouchableOpacity
                style={styles.cancelRatingBtn}
                onPress={() => setRatingOrder(null)}
                disabled={submittingRating}>
                <Text style={styles.cancelRatingText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.submitRatingBtn, submittingRating && { opacity: 0.6 }]}
                onPress={submitRating}
                disabled={submittingRating}>
                <Text style={styles.submitRatingText}>{submittingRating ? 'Submitting...' : 'Submit'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!showQR} animationType="slide" transparent>
        <View style={styles.modal}>
          <View style={styles.modalContent}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 10 }}>
              <Ionicons name="qr-code-outline" size={20} color={Colors.primary} />
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>Order QR Code</Text>
            </View>
            <Text style={styles.modalSub}>Bill #{showQR?.bill_number}</Text>
            <Text style={styles.modalSub}>₹{showQR?.total_amount}</Text>
            <View style={styles.qrContainer}>
              {!!showQR && (
                <QRCode value={String(showQR.public_token)} size={220} color={Colors.dark} backgroundColor="white" />
              )}
            </View>
            <Text style={styles.qrHint}>Show this QR to the staff at the counter</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={() => setShowQR(null)}>
              <Text style={styles.closeBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <CustomerBottomNav navigation={navigation} activeRoute="Orders" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { backgroundColor: Colors.hero, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backBtn: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 10, padding: 8 },
  backText: { color: Colors.white, fontSize: 14 },
  headerTitle: { fontSize: 20, color: Colors.white, fontWeight: 'bold' },
  body: { flex: 1, padding: 16 },
  empty: { alignItems: 'center', paddingTop: 80 },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyText: { fontSize: 18, color: Colors.subtext, marginBottom: 24 },
  orderNowBtn: { backgroundColor: Colors.primary, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 32 },
  orderNowText: { color: Colors.white, fontSize: 16, fontWeight: 'bold' },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 16, marginBottom: 12, elevation: 2 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  billNo: { fontSize: 16, fontWeight: 'bold', color: Colors.dark, marginBottom: 4 },
  date: { fontSize: 12, color: Colors.subtext, marginBottom: 2 },
  slotInfo: { fontSize: 12, color: Colors.primary, fontWeight: '500' },
  statusBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  statusText: { color: Colors.white, fontSize: 12, fontWeight: 'bold' },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTopWidth: 1, borderTopColor: Colors.pale },
  total: { fontSize: 18, fontWeight: 'bold', color: Colors.primary },
  cardActions: { flexDirection: 'row', gap: 8 },
  qrBtn: { backgroundColor: Colors.dark, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  btnText: { color: Colors.white, fontSize: 13, fontWeight: 'bold' },
  detailsBtn: { backgroundColor: Colors.pale, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  detailsBtnText: { color: Colors.primary, fontSize: 13, fontWeight: 'bold' },
  itemsList: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: Colors.pale },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: Colors.border },
  itemName: { fontSize: 14, color: Colors.dark, flex: 2 },
  itemQty: { fontSize: 14, color: Colors.subtext, flex: 1, textAlign: 'center' },
  itemAmount: { fontSize: 14, fontWeight: 'bold', color: Colors.primary, flex: 1, textAlign: 'right' },
  itemTotal: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 },
  itemTotalLabel: { fontSize: 15, fontWeight: 'bold', color: Colors.dark },
  itemTotalAmount: { fontSize: 15, fontWeight: 'bold', color: Colors.primary },
  invoiceBtn: { backgroundColor: Colors.primary, borderRadius: 10, padding: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  inlineBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  invoiceBtnText: { color: Colors.white, fontSize: 14, fontWeight: 'bold' },
  modal: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.7)' },
  modalContent: { backgroundColor: Colors.white, borderRadius: 20, padding: 28, alignItems: 'center', width: '85%' },
  modalTitle: { fontSize: 22, fontWeight: 'bold', color: Colors.dark, marginBottom: 6 },
  modalSub: { fontSize: 14, color: Colors.subtext, marginBottom: 2 },
  qrContainer: { margin: 20, padding: 16, backgroundColor: '#f8fbfc', borderRadius: 16 },
  qrHint: { fontSize: 13, color: Colors.subtext, textAlign: 'center', marginBottom: 20 },
  closeBtn: { backgroundColor: Colors.dark, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 32 },
  closeBtnText: { color: Colors.white, fontSize: 15, fontWeight: 'bold' },
  rateBtn: { backgroundColor: '#FFB800', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  rateBtnText: { color: Colors.dark, fontSize: 13, fontWeight: 'bold' },
  ratedBadge: { backgroundColor: Colors.surface, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10 },
  ratedBadgeText: { color: '#4caf50', fontSize: 12, fontWeight: 'bold' },
  starRow: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginVertical: 16 },
  starBtn: { padding: 4 },
  starIcon: { fontSize: 36 },
  commentBox: { borderWidth: 1.5, borderColor: Colors.pale, borderRadius: 10, padding: 12, fontSize: 14, color: Colors.dark, minHeight: 80, textAlignVertical: 'top', width: '100%', marginBottom: 4 },
  charCount: { fontSize: 11, color: Colors.subtext, textAlign: 'right', marginBottom: 16, alignSelf: 'flex-end' },
  ratingActions: { flexDirection: 'row', gap: 10, width: '100%' },
  cancelRatingBtn: { flex: 1, backgroundColor: Colors.pale, borderRadius: 10, padding: 12, alignItems: 'center' },
  cancelRatingText: { color: Colors.primary, fontSize: 15, fontWeight: 'bold' },
  submitRatingBtn: { flex: 1, backgroundColor: Colors.dark, borderRadius: 10, padding: 12, alignItems: 'center' },
  submitRatingText: { color: Colors.white, fontSize: 15, fontWeight: 'bold' },
  dangerZone: { marginTop: 28, paddingTop: 20, borderTopWidth: 1, borderTopColor: '#b9d7dc', alignItems: 'center' },
  deleteAccountBtn: { borderWidth: 1.5, borderColor: '#c62828', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 24, backgroundColor: Colors.white },
  deleteAccountText: { color: '#c62828', fontSize: 14, fontWeight: 'bold' },
  dangerNote: { fontSize: 11, color: '#6a8b91', textAlign: 'center', marginTop: 10, maxWidth: 300 },
});