import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import API from '../api';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { QRCodeSVG } from 'qrcode.react';
import StarRating from '../components/StarRating';
import AppIcon from '../components/AppIcon';
import './Orders.css';

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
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
    doc.setTextColor(14, 59, 67);
    doc.text('Pavin Cafeteria', 105, 20, { align: 'center' });
    doc.setFontSize(12);
    doc.setTextColor(35, 120, 130);
    doc.text('Invoice / Receipt', 105, 28, { align: 'center' });
    doc.setDrawColor(21, 77, 85);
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
      headStyles: { fillColor: [21, 77, 85] },
      footStyles: { fillColor: [230, 243, 245], textColor: [14, 59, 67], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [244, 250, 251] },
    });

    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(10);
    doc.setTextColor(35, 120, 130);
    doc.text('Thank you for ordering from Pavin Cafeteria!', 105, finalY, { align: 'center' });
    doc.save(`Invoice_${order.bill_number}.pdf`);
  };

  const statusClass = (s) => {
    if (s === 'pending') return 'ord-status-pending';
    if (s === 'preparing') return 'ord-status-preparing';
    if (s === 'ready') return 'ord-status-ready';
    if (s === 'completed') return 'ord-status-completed';
    if (s === 'cancelled') return 'ord-status-cancelled';
    return 'ord-status-completed';
  };

  const isOpen = (status) => ['pending', 'preparing', 'ready'].includes(status);

  const activeOrdersCount = orders.filter(o => isOpen(o.status)).length;
  const completedOrdersCount = orders.filter(o => o.status === 'completed').length;
  const filteredOrders = orders.filter(o => {
    if (filter === 'active') return isOpen(o.status);
    if (filter === 'completed') return o.status === 'completed';
    return true;
  });

  if (loading) {
    return (
      <div className="ord-loading">
        <div className="ord-spinner" />
        <span>Loading your orders...</span>
      </div>
    );
  }

  return (
    <div className="ord-page">
      <header className="ord-hero">
        <div className="ord-hero-inner">
          <div className="ord-brand-group">
            <div className="ord-logo-badge">
              <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" className="ord-logo-img" />
            </div>
            <div>
              <p className="ord-kicker">Sorgavasal · Pavin Cafeteria</p>
              <h1 className="ord-title">My Orders</h1>
              <p className="ord-subtitle">Track status, show QR pickup codes &amp; download invoices</p>
            </div>
          </div>
          <nav className="ord-nav-actions" aria-label="Customer navigation">
            <button type="button" className="ord-nav-btn" onClick={() => navigate('/menu')}><AppIcon name="utensils" size={14} />Menu</button>
            <button type="button" className="ord-nav-btn" onClick={() => navigate('/preorder')}><AppIcon name="box" size={14} />Pre-order</button>
          </nav>
        </div>
      </header>

      <main className="ord-body">
        <section className="ord-stats-grid" aria-label="Order summary">
          <div className="ord-stat-card">
            <span className="ord-stat-label">Total Orders</span>
            <span className="ord-stat-value">{orders.length}</span>
          </div>
          <div className="ord-stat-card">
            <span className="ord-stat-label">Active Now</span>
            <span className={`ord-stat-value ${activeOrdersCount > 0 ? 'is-live' : ''}`}>{activeOrdersCount}</span>
          </div>
          <div className="ord-stat-card">
            <span className="ord-stat-label">Completed</span>
            <span className="ord-stat-value">{completedOrdersCount}</span>
          </div>
        </section>

        {orders.length > 0 && (
          <div className="ord-filters" role="tablist">
            <button
              type="button"
              className={`ord-filter-pill ${filter === 'all' ? 'is-active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All ({orders.length})
            </button>
            <button
              type="button"
              className={`ord-filter-pill ${filter === 'active' ? 'is-active' : ''}`}
              onClick={() => setFilter('active')}
            >
              Active ({activeOrdersCount})
            </button>
            <button
              type="button"
              className={`ord-filter-pill ${filter === 'completed' ? 'is-active' : ''}`}
              onClick={() => setFilter('completed')}
            >
              Completed ({completedOrdersCount})
            </button>
          </div>
        )}

        {filteredOrders.length === 0 ? (
          <div className="ord-empty">
            <div className="ord-empty-icon"><AppIcon name="bag" size={34} color="#154d55" /></div>
            <h2 className="ord-empty-title">
              {orders.length === 0 ? 'No orders yet' : 'No orders in this filter'}
            </h2>
            <p className="ord-empty-sub">
              {orders.length === 0
                ? 'Browse today’s menu and place your first order.'
                : 'Switch filter tabs to view your other orders.'}
            </p>
            <button type="button" className="ord-primary-btn" onClick={() => navigate('/menu')}>
              Order Now →
            </button>
          </div>
        ) : (
          filteredOrders.map(order => (
            <article key={order.id} className="ord-card">
              <div className="ord-card-top">
                <div>
                  <p className="ord-bill-no">Bill {order.bill_number}</p>
                  <p className="ord-date">
                    {new Date(order.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                  </p>
                  {order.slot_name && <span className="ord-slot-pill"><AppIcon name="clock" size={12} />{order.slot_name}</span>}
                </div>
                <span className={`ord-status-badge ${statusClass(order.status)}`}>
                  ● {order.status}
                </span>
              </div>

              <div className="ord-card-bottom">
                <span className="ord-total">₹{order.total_amount}</span>
                <div className="ord-actions">
                  {isOpen(order.status) && (
                    <button type="button" className="ord-btn ord-btn-qr" onClick={() => setShowQR(order)}>
                      <AppIcon name="qr" size={13} />QR
                    </button>
                  )}
                  <button type="button" className="ord-btn ord-btn-details" onClick={() => toggleOrder(order.id)}>
                    <AppIcon name={expandedOrder === order.id ? 'chevron-up' : 'chevron-down'} size={13} />
                    {expandedOrder === order.id ? 'Hide' : 'Details'}
                  </button>
                  {orderDetails[order.id] && (
                    <button type="button" className="ord-btn ord-btn-pdf" onClick={() => downloadInvoice(order.id)}>
                      <AppIcon name="file-text" size={13} />Invoice
                    </button>
                  )}
                  {order.status === 'completed' && (
                    feedbackByOrder[order.id] ? (
                      <div className="ord-rated-pill">
                        <AppIcon name="check-circle" size={13} />
                        <span>Rated</span>
                        <StarRating value={feedbackByOrder[order.id].rating} size={13} />
                      </div>
                    ) : (
                      <button type="button" className="ord-btn ord-btn-rate" onClick={() => openRatingModal(order)}>
                        <AppIcon name="star" size={13} />Rate
                      </button>
                    )
                  )}
                </div>
              </div>

              {expandedOrder === order.id && orderDetails[order.id] && (
                <div className="ord-items-panel">
                  <div className="ord-items-header">
                    <span>Item</span>
                    <span style={{ textAlign: 'center' }}>Qty</span>
                    <span style={{ textAlign: 'right' }}>Amount</span>
                  </div>
                  {orderDetails[order.id].items.map(item => (
                    <div key={item.id} className="ord-item-row">
                      <span className="ord-item-name">{item.name}</span>
                      <span className="ord-item-qty">×{item.quantity}</span>
                      <span className="ord-item-amt">₹{(item.quantity * parseFloat(item.price)).toFixed(0)}</span>
                    </div>
                  ))}
                  <div className="ord-item-total">
                    <span>Total</span>
                    <span>₹{parseFloat(order.total_amount).toFixed(0)}</span>
                  </div>
                </div>
              )}
            </article>
          ))
        )}
      </main>

      {showQR && (
        <div className="ord-modal" onClick={(e) => { if (e.target === e.currentTarget) setShowQR(null); }}>
          <div className="ord-modal-card">
            <h2 className="ord-modal-title">Order QR Code</h2>
            <p className="ord-modal-sub">Bill {showQR.bill_number}</p>
            <p className="ord-modal-sub">₹{showQR.total_amount}</p>
            <div className="ord-qr-frame">
              <QRCodeSVG
                value={String(showQR.public_token)}
                size={210}
                level="H"
                includeMargin={true}
                fgColor="#0e3b43"
              />
            </div>
            <p className="ord-qr-hint">Show this QR to the staff at the counter</p>
            <button type="button" className="ord-btn-primary-modal" style={{ width: '100%' }} onClick={() => setShowQR(null)}>
              Close
            </button>
          </div>
        </div>
      )}

      {ratingOrder && (
        <div className="ord-modal" onClick={(e) => { if (e.target === e.currentTarget && !submittingRating) setRatingOrder(null); }}>
          <div className="ord-modal-card">
            <h2 className="ord-modal-title">Rate Your Order</h2>
            <p className="ord-modal-sub">Bill {ratingOrder.bill_number}</p>
            <div className="ord-star-picker">
              <StarRating value={ratingValue} onChange={setRatingValue} size={36} interactive />
            </div>
            <textarea
              className="ord-comment-box"
              placeholder="Anything you'd like to share? (optional)"
              maxLength={500}
              value={ratingComment}
              onChange={e => setRatingComment(e.target.value)}
              rows={3}
            />
            <p className="ord-char-count">{ratingComment.length}/500</p>
            <div className="ord-modal-actions">
              <button type="button" className="ord-btn-secondary" onClick={() => setRatingOrder(null)} disabled={submittingRating}>
                Cancel
              </button>
              <button
                type="button"
                className="ord-btn-primary-modal"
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