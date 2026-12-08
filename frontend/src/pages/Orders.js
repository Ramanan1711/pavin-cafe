import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import API from '../api';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { QRCodeSVG } from 'qrcode.react';
import StarRating from '../components/StarRating';

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedOrder, setExpandedOrder] = useState(null);
  const [orderDetails, setOrderDetails] = useState({});
  const [showQR, setShowQR] = useState(null);
  const [feedbackByOrder, setFeedbackByOrder] = useState({});
  const [ratingOrder, setRatingOrder] = useState(null);
  const [ratingValue, setRatingValue] = useState(0);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const navigate = useNavigate();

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
    if (!ratingValue) return toast.error('Please select a star rating');
    setSubmittingRating(true);
    try {
      const res = await API.post('/feedback', {
        order_id: ratingOrder.id,
        rating: ratingValue,
        comment: ratingComment.trim(),
      });
      setFeedbackByOrder(prev => ({ ...prev, [ratingOrder.id]: res.data }));
      toast.success('Thanks for your feedback!');
      setRatingOrder(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not submit feedback');
    } finally {
      setSubmittingRating(false);
    }
  };

  const fetchOrders = async () => {
    const res = await API.get('/orders/my');
    setOrders(prev => {
      prev.forEach(old => {
        const updated = res.data.find(o => o.id === old.id);
        if (updated && old.status !== 'completed' && updated.status === 'completed') {
          alert(`✅ Your order #${updated.bill_number} has been delivered!`);
        }
      });
      return res.data;
    });
    setLoading(false);
  };

  const toggleOrder = async (orderId) => {
    if (expandedOrder === orderId) { setExpandedOrder(null); return; }
    setExpandedOrder(orderId);
    if (!orderDetails[orderId]) {
      const res = await API.get(`/orders/${orderId}/details`);
      setOrderDetails(prev => ({...prev, [orderId]: res.data}));
    }
  };

  const downloadInvoice = (orderId) => {
    const details = orderDetails[orderId];
    if (!details) return;
    const { order, items } = details;
    const doc = new jsPDF();

    doc.setFontSize(20);
    doc.setTextColor(0, 27, 72);
    doc.text('Pavin Cafeteria', 105, 20, { align: 'center' });
    doc.setFontSize(12);
    doc.setTextColor(1, 138, 190);
    doc.text('Invoice / Receipt', 105, 28, { align: 'center' });
    doc.setDrawColor(2, 69, 122);
    doc.line(14, 32, 196, 32);
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text(`Bill Number: ${order.bill_number}`, 14, 40);
    doc.text(`Date: ${new Date(order.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`, 14, 47);
    doc.text(`Payment Status: ${order.payment_status}`, 14, 54);
    if (order.slot_name) doc.text(`Pickup Slot: ${order.slot_name}`, 14, 61);

    autoTable(doc, {
      startY: order.slot_name ? 68 : 62,
      head: [['Item', 'Qty', 'Rate (₹)', 'Amount (₹)']],
      body: items.map(item => [item.name, item.quantity, parseFloat(item.price).toFixed(2), (item.quantity * parseFloat(item.price)).toFixed(2)]),
      foot: [['', '', 'Total', `₹${parseFloat(order.total_amount).toFixed(2)}`]],
      headStyles: { fillColor: [2, 69, 122] },
      footStyles: { fillColor: [214, 235, 238], textColor: [0, 27, 72], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [240, 246, 248] },
    });

    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(10);
    doc.setTextColor(1, 138, 190);
    doc.text('Thank you for ordering from Pavin Cafeteria!', 105, finalY, { align: 'center' });
    doc.save(`Invoice_${order.bill_number}.pdf`);
  };

  const statusColor = (s) => {
    if (s === 'pending') return '#ff9800';
    if (s === 'preparing') return '#018ABE';
    if (s === 'ready') return '#4caf50';
    if (s === 'completed') return '#9e9e9e';
    return '#9e9e9e';
  };

  const isOpen = (status) => ['pending', 'preparing', 'ready'].includes(status);

  if (loading) return <div style={styles.loading}>Loading orders...</div>;

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <button style={styles.backBtn} onClick={() => navigate('/menu')}>← Back</button>
        <h1 style={styles.headerTitle}>My Orders</h1>
        <div style={{width: '60px'}} />
      </div>

      <div style={styles.body}>
        {orders.length === 0 ? (
          <div style={styles.empty}>
            <div style={styles.emptyIcon}>🛍️</div>
            <p style={styles.emptyText}>No orders yet</p>
            <button style={styles.orderNowBtn} onClick={() => navigate('/menu')}>Order Now</button>
          </div>
        ) : (
          orders.map(order => (
            <div key={order.id} style={styles.card}>
              <div style={styles.cardTop}>
                <div>
                  <p style={styles.billNo}>Bill #{order.bill_number}</p>
                  <p style={styles.date}>{new Date(order.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
                  {order.slot_name && <p style={styles.slotInfo}>🕐 {order.slot_name}</p>}
                </div>
                <div style={{...styles.statusBadge, background: statusColor(order.status)}}>
                  <span>{order.status}</span>
                </div>
              </div>

              <div style={styles.cardBottom}>
                <span style={styles.total}>₹{order.total_amount}</span>
                <div style={styles.cardActions}>
                  {isOpen(order.status) && (
                    <button style={styles.qrBtn} onClick={() => setShowQR(order)}>
                      📱 QR
                    </button>
                  )}
                  <button style={styles.detailsBtn} onClick={() => toggleOrder(order.id)}>
                    {expandedOrder === order.id ? '▲ Hide' : '▼ Details'}
                  </button>
                  {orderDetails[order.id] && (
                    <button style={styles.pdfBtn} onClick={() => downloadInvoice(order.id)}>
                      📄 Invoice
                    </button>
                  )}
                  {order.status === 'completed' && (
                    feedbackByOrder[order.id] ? (
                      <div style={styles.ratedBadge}>
                        ✅ Rated <StarRating value={feedbackByOrder[order.id].rating} size={13} />
                      </div>
                    ) : (
                      <button style={styles.rateBtn} onClick={() => openRatingModal(order)}>
                        ⭐ Rate
                      </button>
                    )
                  )}
                </div>
              </div>

              {expandedOrder === order.id && orderDetails[order.id] && (
                <div style={styles.itemsList}>
                  <div style={styles.itemsHeader}>
                    <span style={styles.itemsHeaderText}>Item</span>
                    <span style={styles.itemsHeaderText}>Qty</span>
                    <span style={styles.itemsHeaderText}>Amount</span>
                  </div>
                  {orderDetails[order.id].items.map(item => (
                    <div key={item.id} style={styles.itemRow}>
                      <span style={styles.itemName}>{item.name}</span>
                      <span style={styles.itemQty}>×{item.quantity}</span>
                      <span style={styles.itemAmount}>₹{(item.quantity * parseFloat(item.price)).toFixed(0)}</span>
                    </div>
                  ))}
                  <div style={styles.itemTotal}>
                    <span>Total</span>
                    <span>₹{parseFloat(order.total_amount).toFixed(0)}</span>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {showQR && (
        <div style={styles.modal}>
          <div style={styles.modalContent}>
            <h2 style={styles.modalTitle}>📱 Order QR Code</h2>
            <p style={styles.modalSubtitle}>Bill #{showQR.bill_number}</p>
            <p style={styles.modalSubtitle}>₹{showQR.total_amount}</p>
            <div style={styles.qrContainer}>
              <QRCodeSVG
                value={String(showQR.public_token)}
                size={220}
                level="H"
                includeMargin={true}
                fgColor="#001B48"
              />
            </div>
            <p style={styles.qrHint}>Show this QR to the staff at the counter</p>
            <button style={styles.closeBtn} onClick={() => setShowQR(null)}>Close</button>
          </div>
        </div>
      )}

      {ratingOrder && (
        <div style={styles.modal}>
          <div style={styles.modalContent}>
            <h2 style={styles.modalTitle}>⭐ Rate Your Order</h2>
            <p style={styles.modalSubtitle}>Bill #{ratingOrder.bill_number}</p>
            <div style={styles.starPicker}>
              <StarRating value={ratingValue} onChange={setRatingValue} size={36} interactive />
            </div>
            <textarea
              style={styles.commentBox}
              placeholder="Anything you'd like to share? (optional)"
              maxLength={500}
              value={ratingComment}
              onChange={e => setRatingComment(e.target.value)}
              rows={3}
            />
            <p style={styles.charCount}>{ratingComment.length}/500</p>
            <div style={styles.ratingModalActions}>
              <button style={styles.cancelRatingBtn} onClick={() => setRatingOrder(null)} disabled={submittingRating}>
                Cancel
              </button>
              <button
                style={{ ...styles.submitRatingBtn, opacity: submittingRating ? 0.6 : 1 }}
                onClick={submitRating}
                disabled={submittingRating}
              >
                {submittingRating ? 'Submitting...' : 'Submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: { minHeight: '100vh', background: '#D6EBEE' },
  loading: { display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' },
  header: { background: '#02457A', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  backBtn: { background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: '10px', padding: '8px 14px', color: 'white', fontSize: '14px', cursor: 'pointer' },
  headerTitle: { fontSize: '20px', color: 'white', fontWeight: 'bold' },
  body: { padding: '16px', maxWidth: '480px', margin: '0 auto' },
  empty: { textAlign: 'center', padding: '80px 20px' },
  emptyIcon: { fontSize: '64px', marginBottom: '16px' },
  emptyText: { fontSize: '18px', color: '#018ABE', marginBottom: '24px' },
  orderNowBtn: { padding: '14px 32px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '16px', fontWeight: 'bold', cursor: 'pointer' },
  card: { background: 'white', borderRadius: '14px', padding: '16px', marginBottom: '12px', boxShadow: '0 1px 6px rgba(0,0,0,0.07)' },
  cardTop: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' },
  billNo: { fontSize: '16px', fontWeight: 'bold', marginBottom: '4px', color: '#001B48' },
  date: { fontSize: '12px', color: '#018ABE', marginBottom: '2px' },
  slotInfo: { fontSize: '12px', color: '#02457A', fontWeight: '500' },
  statusBadge: { padding: '6px 12px', borderRadius: '20px', color: 'white', fontSize: '12px', fontWeight: 'bold' },
  cardBottom: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '12px', borderTop: '1px solid #D6EBEE' },
  total: { fontSize: '18px', fontWeight: 'bold', color: '#02457A' },
  cardActions: { display: 'flex', gap: '6px' },
  qrBtn: { padding: '6px 12px', background: '#001B48', color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  detailsBtn: { padding: '6px 12px', background: '#D6EBEE', color: '#02457A', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  pdfBtn: { padding: '6px 12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  rateBtn: { padding: '6px 12px', background: '#FFB800', color: '#001B48', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  ratedBadge: { display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 10px', background: '#f0f6f8', borderRadius: '8px', fontSize: '12px', fontWeight: 'bold', color: '#4caf50' },
  starPicker: { display: 'flex', justifyContent: 'center', margin: '16px 0' },
  commentBox: { width: '100%', padding: '12px', border: '1.5px solid #D6EBEE', borderRadius: '10px', fontSize: '14px', color: '#001B48', fontFamily: 'inherit', resize: 'none', boxSizing: 'border-box' },
  charCount: { fontSize: '11px', color: '#97CADB', textAlign: 'right', margin: '4px 0 16px' },
  ratingModalActions: { display: 'flex', gap: '10px' },
  cancelRatingBtn: { flex: 1, padding: '12px', background: '#D6EBEE', color: '#02457A', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  submitRatingBtn: { flex: 1, padding: '12px', background: '#001B48', color: 'white', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  itemsList: { marginTop: '12px', borderTop: '1px solid #D6EBEE', paddingTop: '12px' },
  itemsHeader: { display: 'flex', justifyContent: 'space-between', marginBottom: '8px' },
  itemsHeaderText: { fontSize: '12px', color: '#018ABE', fontWeight: 'bold', flex: 1, textAlign: 'center' },
  itemRow: { display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f6f8' },
  itemName: { fontSize: '14px', color: '#001B48', flex: 2 },
  itemQty: { fontSize: '14px', color: '#018ABE', flex: 1, textAlign: 'center' },
  itemAmount: { fontSize: '14px', fontWeight: 'bold', color: '#02457A', flex: 1, textAlign: 'right' },
  itemTotal: { display: 'flex', justifyContent: 'space-between', padding: '10px 0 0', fontWeight: 'bold', fontSize: '15px', color: '#001B48' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  modalContent: { background: 'white', borderRadius: '20px', padding: '32px', textAlign: 'center', maxWidth: '340px', width: '90%' },
  modalTitle: { fontSize: '22px', fontWeight: 'bold', color: '#001B48', marginBottom: '8px' },
  modalSubtitle: { fontSize: '14px', color: '#018ABE', marginBottom: '4px' },
  qrContainer: { display: 'flex', justifyContent: 'center', margin: '20px 0', padding: '16px', background: '#f8fbfc', borderRadius: '16px' },
  qrHint: { fontSize: '13px', color: '#97CADB', marginBottom: '20px' },
  closeBtn: { padding: '12px 32px', background: '#001B48', color: 'white', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
};