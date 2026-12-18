import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';
import { Html5QrcodeScanner } from 'html5-qrcode';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

const fmtIST = (date, opts) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', ...opts }).format(date);
const formatPickupDate = (value) =>
  value ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value)) : '';
// Assembled manually (not via a single Intl call) so the field order ("DD Mon
// YYYY") and 3-letter month stay fixed regardless of locale conventions -
// en-GB/en-IN give the right order but a 4-letter month ("Sept"), en-US gives
// the right month but month-first order.
const formatGeneratedAt = () => {
  const now = new Date();
  const day = fmtIST(now, { day: '2-digit' });
  const month = fmtIST(now, { month: 'short' });
  const year = fmtIST(now, { year: 'numeric' });
  const time = fmtIST(now, { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${day} ${month} ${year}, ${time}`;
};

// The kitchen counter uses a TVS BS i201s WL scanner in HID keyboard mode: it
// "types" the QR payload then presses Enter. The payload is the order's public
// UUID token (it may arrive bare or embedded in a URL).
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const isTypingTarget = (el) =>
  el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

export default function Kitchen() {
  const [tab, setTab] = useState('live');

  // --- Live Orders (KOT) ---
  const [orders, setOrders] = useState([]);
  const [lastCount, setLastCount] = useState(0);
  const [showScanner, setShowScanner] = useState(false);
  const [scannedOrder, setScannedOrder] = useState(null);
  const [scannedAdminOrder, setScannedAdminOrder] = useState(null);
  const [scanLoading, setScanLoading] = useState(false);
  const [slotFilter, setSlotFilter] = useState('All');
  const [showLiveSummary, setShowLiveSummary] = useState(true);
  const [mealFilter, setMealFilter] = useState('all');
  const scannerRef = useRef(null);
  const navigate = useNavigate();

  // --- Hardware (HID) QR scanner ---
  const hidInputRef = useRef(null);
  const [hidFocused, setHidFocused] = useState(false);

  // --- Pre-orders ---
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const fetchKOT = async () => {
    const res = await API.get('/orders/kot', { params: mealFilter !== 'all' ? { meal_type: mealFilter } : {} });
    if (res.data.length > lastCount) toast.success('New order received!');
    setLastCount(res.data.length);
    setOrders(res.data);
  };

  useEffect(() => {
    fetchKOT();
    const interval = setInterval(fetchKOT, 10000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mealFilter]);

  useEffect(() => {
    if (showScanner) {
      setTimeout(() => {
        const scanner = new Html5QrcodeScanner('qr-reader', { fps: 10, qrbox: 250 });
        scanner.render(async (decodedText) => {
          scanner.clear();
          setShowScanner(false);
          await processScannedToken(decodedText);
        }, () => {});
        scannerRef.current = scanner;
      }, 300);
    }
    return () => {
      if (scannerRef.current) {
        try { scannerRef.current.clear(); } catch {}
      }
    };
  }, [showScanner]);

  const fetchTomorrowGroups = async () => {
    try {
      const res = await API.get('/kitchen/preorder-groups-today', { params: mealFilter !== 'all' ? { meal_type: mealFilter } : {} });
      setGroups(res.data);
      setSelectedGroupId((prev) => {
        if (prev && res.data.some((g) => String(g.id) === prev)) return prev;
        return res.data.length ? String(res.data[0].id) : '';
      });
    } catch {
      toast.error('Could not load tomorrow\'s pre-order groups');
    }
  };

  useEffect(() => {
    if (tab === 'preorders') fetchTomorrowGroups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, mealFilter]);

  const fetchSummary = async (groupId) => {
    if (!groupId) { setSummary(null); return; }
    setSummaryLoading(true);
    try {
      const res = await API.get(`/kitchen/preorder-summary?group_id=${groupId}`);
      setSummary(res.data);
    } catch {
      toast.error('Could not load preorder summary');
      setSummary(null);
    }
    setSummaryLoading(false);
  };

  useEffect(() => {
    fetchSummary(selectedGroupId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroupId]);

  const markDelivered = async (order) => {
    try {
      if (order.is_admin_order || order.order_type === 'admin_order') {
        await API.post(`/orders/admin-orders/${order.id}/collect`);
      } else {
        await API.patch(`/orders/${order.id}/deliver`);
      }
      toast.success(`Delivered: ${order.customer_name} — #${order.bill_number}`);
      setScannedOrder(null);
      fetchKOT();
      if (tab === 'preorders') fetchSummary(selectedGroupId);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update order');
    }
  };

  const updateStatus = async (order, status) => {
    const endpoint = (order.is_admin_order || order.order_type === 'admin_order')
      ? `/orders/admin-orders/${order.id}/status`
      : `/orders/${order.id}/status`;
    await API.patch(endpoint, { status });
    fetchKOT();
    toast.success(`Order marked as ${status}`);
  };

  const clearKOTs = async () => {
    if (!window.confirm('Clear all pending KOTs? This cannot be undone.')) return;
    await API.post('/orders/clear-kot');
    fetchKOT();
    toast.success('KOTs cleared');
  };

  const collectAdminOrder = async (order) => {
    try {
      await API.post(`/orders/admin-orders/${order.id}/collect`);
      toast.success(`Collected: ${order.client_name} — ${order.bill_number}`);
      setScannedAdminOrder(null);
      fetchKOT();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to collect admin order');
    }
  };

  // Look up an order (regular, pre-order, or admin order) from a scanned QR payload.
  const processScannedToken = async (raw) => {
    const str = String(raw || '').trim();
    if (!str) return;
    let parsed = null;
    try { parsed = JSON.parse(str); } catch {}
    if (parsed && parsed.type === 'admin_order' && parsed.token) {
      setScanLoading(true);
      try {
        const res = await API.get(`/orders/admin-orders/scan/${encodeURIComponent(parsed.token)}`);
        setScannedAdminOrder(res.data);
      } catch (err) {
        toast.error(err.response?.data?.message || 'Admin order QR invalid');
      }
      setScanLoading(false);
      return;
    }
    const match = str.match(UUID_RE);
    if (!match) return; // ignore partial scans / stray Enter
    setScanLoading(true);
    try {
      const res = await API.get(`/orders/scan/${match[0]}`);
      setScannedOrder(res.data);
    } catch {
      toast.error('Order not found or already delivered');
    }
    setScanLoading(false);
  };

  // The hidden input natively accumulates the scanner's keystrokes; on Enter we
  // read its value, process it, and clear. (Reading the value is more robust than
  // rebuilding the string from individual keydown events.)
  const handleHidKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const value = e.currentTarget.value;
    e.currentTarget.value = '';
    if (!scanLoading && !scannedOrder && !scannedAdminOrder && !showScanner) processScannedToken(value);
  };

  const refocusHidInput = () => {
    if (hidInputRef.current) hidInputRef.current.focus({ preventScroll: true });
  };

  // Keep the scanner "armed" whenever the Live Orders tab is showing and no modal
  // is open. Refocus on any click that isn't landing on a real form control.
  useEffect(() => {
    const armed = tab === 'live' && !showScanner && !scannedOrder && !scannedAdminOrder && !scanLoading;
    if (!armed) return;
    refocusHidInput();
    const onClick = (e) => {
      if (!isTypingTarget(e.target)) refocusHidInput();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, showScanner, scannedOrder, scanLoading]);

  const statusColor = (s) => {
    if (s === 'pending') return '#ff9800';
    if (s === 'preparing') return '#018ABE';
    if (s === 'ready') return '#4caf50';
    return '#9e9e9e';
  };

  const role = JSON.parse(localStorage.getItem('user') || '{}').role;

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login');
  };

  // ---- PDF / Excel exports ----

  // subtitle is optional (e.g. preorder's "Pickup Date / Slot" line) — Live
  // Orders exports have no equivalent, so they just omit it.
  const pdfHeader = (doc, title, subtitle) => {
    let y = 18;
    doc.setFontSize(16);
    doc.setFont(undefined, 'bold');
    doc.text('PAVIN CAFETERIA', 105, y, { align: 'center' });
    y += 8;
    doc.setFontSize(12);
    doc.text(title, 105, y, { align: 'center' });
    y += 7;
    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    if (subtitle) {
      doc.text(subtitle, 105, y, { align: 'center' });
      y += 6;
    }
    doc.setTextColor(120, 120, 120);
    doc.text(`Generated: ${formatGeneratedAt()}`, 105, y, { align: 'center' });
    doc.setTextColor(0, 0, 0);
    y += 4;
    doc.setDrawColor(2, 69, 122);
    doc.setLineWidth(0.6);
    doc.line(14, y, 196, y);
    return y + 6;
  };

  // ---- Live Orders exports ----

  const aggregateLiveItems = () => {
    const totals = new Map();
    orders.forEach((o) => {
      (o.items || []).forEach((it) => {
        totals.set(it.name, (totals.get(it.name) || 0) + Number(it.quantity));
      });
    });
    return Array.from(totals.entries()).map(([name, qty]) => ({ name, qty }));
  };

  const downloadLiveOrdersPDF = () => {
    if (orders.length === 0) return;
    const doc = new jsPDF();
    let y = pdfHeader(doc, 'Live Orders Summary');

    const itemSummary = aggregateLiveItems();
    autoTable(doc, {
      startY: y,
      head: [['Item', 'Total Qty']],
      body: itemSummary.map((i) => [i.name, `${i.qty} pcs`]),
      headStyles: { fillColor: [2, 69, 122] },
      columnStyles: { 1: { halign: 'center' } },
      alternateRowStyles: { fillColor: [240, 246, 248] },
    });
    y = doc.lastAutoTable.finalY + 10;

    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.text('INDIVIDUAL ORDERS', 14, y);
    y += 3;
    doc.setDrawColor(2, 69, 122);
    doc.line(14, y, 196, y);
    y += 4;

    autoTable(doc, {
      startY: y,
      head: [['Bill Number', 'Customer', 'Slot', 'Status', 'Items']],
      body: orders.map((o) => [
        o.bill_number,
        o.customer_name,
        o.slot_name || '-',
        o.status,
        (o.items || []).map((it) => `${it.name} x${it.quantity}`).join(', '),
      ]),
      headStyles: { fillColor: [2, 69, 122] },
      alternateRowStyles: { fillColor: [240, 246, 248] },
      columnStyles: { 4: { cellWidth: 65 } },
    });
    y = doc.lastAutoTable.finalY + 4;

    const totalItems = itemSummary.reduce((sum, i) => sum + i.qty, 0);
    doc.setDrawColor(2, 69, 122);
    doc.line(14, y, 196, y);
    doc.setFontSize(11);
    doc.setFont(undefined, 'bold');
    doc.text(
      `TOTAL ORDERS: ${orders.length}   |   TOTAL ITEMS: ${totalItems}`,
      105, y + 7, { align: 'center' }
    );

    doc.save(`Live_Orders_Summary_${formatPickupDate(new Date())}.pdf`);
  };

  const downloadLiveOrdersExcel = () => {
    if (orders.length === 0) return;
    const itemSummary = aggregateLiveItems();
    const summarySheet = XLSX.utils.json_to_sheet(
      itemSummary.map((i) => ({ 'Item Name': i.name, 'Total Quantity': i.qty }))
    );
    const ordersSheet = XLSX.utils.json_to_sheet(
      orders.map((o) => ({
        'Bill Number': o.bill_number,
        'Customer Name': o.customer_name,
        'Slot': o.slot_name || '',
        'Status': o.status,
        'Items': (o.items || []).map((it) => `${it.name} x${it.quantity}`).join(', '),
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Item Summary');
    XLSX.utils.book_append_sheet(wb, ordersSheet, 'Orders');
    XLSX.writeFile(wb, `Live_Orders_${formatPickupDate(new Date())}.xlsx`);
  };

  const drawItemSummaryTable = (doc, startY) => {
    autoTable(doc, {
      startY,
      head: [['Item', 'Qty']],
      body: summary.items.map((i) => [i.item_name, `${i.total_quantity} pcs`]),
      headStyles: { fillColor: [2, 69, 122] },
      columnStyles: { 1: { halign: 'center' } },
      alternateRowStyles: { fillColor: [240, 246, 248] },
    });
    const y = doc.lastAutoTable.finalY + 4;
    doc.setDrawColor(2, 69, 122);
    doc.line(14, y, 196, y);
    doc.setFontSize(11);
    doc.setFont(undefined, 'bold');
    doc.text(
      `TOTAL ORDERS: ${summary.totals.total_orders}   |   TOTAL ITEMS: ${summary.totals.total_items}`,
      105, y + 7, { align: 'center' }
    );
    doc.setFont(undefined, 'normal');
    return y + 14;
  };

  const drawIndividualOrders = (doc, startY) => {
    let y = startY;
    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.text('INDIVIDUAL ORDERS', 14, y);
    y += 3;
    doc.setDrawColor(2, 69, 122);
    doc.line(14, y, 196, y);
    y += 8;
    doc.setFont(undefined, 'normal');

    summary.orders.forEach((o) => {
      if (y > 270) { doc.addPage(); y = 18; }
      doc.setFontSize(11);
      doc.setFont(undefined, 'bold');
      doc.text(`#${o.bill_number}  |  ${o.customer_name}  |  ${o.slot_name || '-'}  |  ${o.status}`, 14, y);
      y += 6;
      doc.setFont(undefined, 'normal');
      doc.setFontSize(10);
      o.items.forEach((it) => {
        if (y > 275) { doc.addPage(); y = 18; }
        doc.text(`${it.name} x${it.quantity}`, 18, y);
        y += 5;
      });
      y += 4;
    });
    return y;
  };

  const downloadSummaryPDF = () => {
    if (!summary) return;
    const doc = new jsPDF();
    const y = pdfHeader(
      doc,
      `Pre-order Summary — ${summary.group.name}`,
      `Pickup Date: ${formatPickupDate(summary.group.pickup_date)}  |  Slot: ${summary.group.pickup_slot || summary.group.meal_slot}`
    );
    drawItemSummaryTable(doc, y);
    doc.save(`Preorder_Summary_${summary.group.name}_${formatPickupDate(summary.group.pickup_date)}.pdf`);
  };

  const downloadFullListPDF = () => {
    if (!summary) return;
    const doc = new jsPDF();
    let y = pdfHeader(
      doc,
      `Pre-order Full List — ${summary.group.name}`,
      `Pickup Date: ${formatPickupDate(summary.group.pickup_date)}  |  Slot: ${summary.group.pickup_slot || summary.group.meal_slot}`
    );
    y = drawItemSummaryTable(doc, y);
    drawIndividualOrders(doc, y);
    doc.save(`Preorder_FullList_${summary.group.name}_${formatPickupDate(summary.group.pickup_date)}.pdf`);
  };

  const downloadExcel = () => {
    if (!summary) return;
    const summarySheet = XLSX.utils.json_to_sheet(
      summary.items.map((i) => ({
        'Item Name': i.item_name,
        'Total Quantity': i.total_quantity,
      }))
    );
    const orderRows = [];
    summary.orders.forEach((o) => {
      o.items.forEach((it, idx) => {
        orderRows.push({
          'Bill Number': idx === 0 ? o.bill_number : '',
          'Customer': idx === 0 ? o.customer_name : '',
          'Slot': idx === 0 ? (o.slot_name || '') : '',
          'Status': idx === 0 ? o.status : '',
          'Item': it.name,
          'Quantity': it.quantity,
        });
      });
    });
    const ordersSheet = XLSX.utils.json_to_sheet(orderRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');
    XLSX.utils.book_append_sheet(wb, ordersSheet, 'Orders');
    XLSX.writeFile(wb, `Preorder_${summary.group.name}_${formatPickupDate(summary.group.pickup_date)}.xlsx`);
  };

  const hidArmed = tab === 'live' && !showScanner && !scannedOrder && !scanLoading;

  // Get unique slot names from all orders
  const slotOptions = ['All', ...new Set(orders.map(o => o.slot_name).filter(Boolean))];

  // Filter orders based on selected slot
  const filteredOrders = slotFilter === 'All'
    ? orders
    : orders.filter(o => o.slot_name === slotFilter);

  // Aggregate items across all live orders
  const aggregatedItems = Object.values(
    orders.reduce((acc, order) => {
      (order.items || []).forEach(item => {
        if (!acc[item.name]) acc[item.name] = { name: item.name, qty: 0, value: 0 };
        acc[item.name].qty += item.quantity;
        acc[item.name].value += item.quantity * parseFloat(item.price || 0);
      });
      return acc;
    }, {})
  ).sort((a, b) => b.qty - a.qty);

  const totalItemsCount = aggregatedItems.reduce((s, i) => s + i.qty, 0);

  return (
    <div style={styles.container}>
      <style>{'@keyframes kitchenPulse{0%{box-shadow:0 0 0 0 rgba(76,175,80,.6)}70%{box-shadow:0 0 0 8px rgba(76,175,80,0)}100%{box-shadow:0 0 0 0 rgba(76,175,80,0)}}'}</style>

      {/* Hardware (HID keyboard) QR scanner sink — stays focused on the Live tab */}
      <input
        ref={hidInputRef}
        type="text"
        tabIndex={-1}
        onKeyDown={handleHidKeyDown}
        onFocus={() => setHidFocused(true)}
        onBlur={() => setHidFocused(false)}
        autoComplete="off"
        aria-label="Hardware QR scanner input"
        style={styles.hidInput}
      />

      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <h1 style={styles.headerTitle}>🍳 Kitchen</h1>
          {tab === 'live' && <span style={styles.orderCount}>{orders.length} active orders</span>}
          {tab === 'live' && (
            <span
              onClick={refocusHidInput}
              title="Click to re-arm the counter QR scanner"
              style={{
                ...styles.scannerStatus,
                ...(hidArmed && hidFocused ? styles.scannerStatusOk : styles.scannerStatusWarn),
              }}
            >
              <span
                style={{
                  ...styles.scannerDot,
                  background: hidArmed && hidFocused ? '#4caf50' : '#ff9800',
                  animation: hidArmed && hidFocused ? 'kitchenPulse 1.6s infinite' : 'none',
                }}
              />
              {hidArmed && hidFocused ? '🔍 Scanner Ready' : '⚠️ Click to activate scanner'}
            </span>
          )}
        </div>
        <div style={styles.headerRight}>
          {tab === 'live' && (
            <button style={styles.scanBtn} onClick={() => setShowScanner(true)}>
              📷 Scan QR
            </button>
          )}
          {tab === 'live' && (
            <button style={styles.clearKotBtn} onClick={clearKOTs}>
              🗑️ Clear KOTs
            </button>
          )}
          <button style={styles.mealPlanBtn} onClick={() => navigate('/meal-plan-kitchen')}>
            🍽️ Meal Plans
          </button>
          {role === 'admin' ? (
            <button style={styles.backBtn} onClick={() => navigate('/admin')}>Admin</button>
          ) : (
            <button style={styles.backBtn} onClick={logout}>Logout</button>
          )}
        </div>
      </div>

      <div style={styles.tabs}>
        <button style={tab === 'live' ? styles.tabActive : styles.tab} onClick={() => { setTab('live'); setSlotFilter('All'); }}>
          Live Orders
        </button>
        <button style={tab === 'preorders' ? styles.tabActive : styles.tab} onClick={() => setTab('preorders')}>
          Pre-orders
        </button>
      </div>

      {tab === 'live' && (
        <div style={styles.body}>
          <div style={styles.filterBar}>
            <span style={styles.filterLabel}>Filter by Meal:</span>
            <div style={styles.filterBtns}>
              {['all', 'Breakfast', 'Lunch', 'Dinner'].map((m) => (
                <button
                  key={m}
                  style={mealFilter === m ? styles.filterBtnActive : styles.filterBtn}
                  onClick={() => setMealFilter(m)}
                >
                  {m === 'all' ? 'All' : m}
                </button>
              ))}
            </div>
          </div>
          {orders.length > 0 && (
            <div style={styles.downloadBar}>
              <button style={styles.pdfBtn} onClick={downloadLiveOrdersPDF}>📄 Download Summary (PDF)</button>
              <button style={styles.excelBtn} onClick={downloadLiveOrdersExcel}>📊 Download Excel</button>
            </div>
          )}
          {orders.length > 0 && (
            <>
              <button style={styles.summaryToggle} onClick={() => setShowLiveSummary(!showLiveSummary)}>
                {showLiveSummary ? '▲ Hide Summary' : '▼ Show Summary'}
              </button>
              {showLiveSummary && (
                <div style={styles.liveSummarySection}>
                  <div style={styles.liveSummaryTotals}>
                    <span>Orders: <b>{orders.length}</b></span>
                    <span>Items: <b>{totalItemsCount}</b></span>
                  </div>
                  <div style={styles.liveSummaryTable}>
                    <div style={styles.liveSummaryHeader}>
                      <span style={{flex:2}}>Item</span>
                      <span style={{flex:1, textAlign:'center'}}>Total Qty</span>
                    </div>
                    {aggregatedItems.map(item => (
                      <div key={item.name} style={styles.liveSummaryRow}>
                        <span style={{flex:2}}>{item.name}</span>
                        <span style={{flex:1, textAlign:'center'}}>{item.qty}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
          {orders.length > 0 && (
            <div style={styles.filterBar}>
              <span style={styles.filterLabel}>Filter by Slot:</span>
              <div style={styles.filterBtns}>
                {slotOptions.map(slot => (
                  <button
                    key={slot}
                    style={slotFilter === slot ? styles.filterBtnActive : styles.filterBtn}
                    onClick={() => setSlotFilter(slot)}
                  >
                    {slot === 'All' ? '🔄 All Orders' : `🕐 ${slot}`}
                  </button>
                ))}
              </div>
              {slotFilter !== 'All' && (
                <span style={styles.filterCount}>
                  {filteredOrders.length} orders
                </span>
              )}
            </div>
          )}
          {filteredOrders.length === 0 ? (
            <div style={styles.empty}>
              <div style={styles.emptyIcon}>✅</div>
              <p style={styles.emptyText}>
                {slotFilter === 'All' ? 'No active orders' : `No orders for ${slotFilter}`}
              </p>
            </div>
          ) : (
            <div style={styles.grid}>
              {filteredOrders.map(order => (
                <div key={`${order.is_admin_order ? 'ao' : 'ord'}-${order.id}`} style={styles.kot}>
                  <div style={styles.kotHeader}>
                    <div>
                      <p style={styles.kotBill}>#{order.bill_number}</p>
                      <p style={styles.kotCustomer}>{order.customer_name}</p>
                      {(order.admin_name || order.admin_pis) && (
                        <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#4c757d' }}>
                          Admin: {[order.admin_name, order.admin_pis].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                    <div>
                      <span style={{...styles.statusBadge, background: statusColor(order.status)}}>
                        {order.status}
                      </span>
                      {order.order_type === 'preorder' && (
                        <span style={styles.preorderBadge}>PRE-ORDER</span>
                      )}
                      {order.order_type === 'admin_order' && (
                        <span style={{ ...styles.preorderBadge, background: '#154d55' }}>ADMIN ORDER</span>
                      )}
                    </div>
                  </div>
                  <div style={styles.kotTime}>
                    {new Date(order.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    {order.slot_name && <span style={styles.slotBadge}>🕐 {order.slot_name}</span>}
                  </div>
                  <div style={styles.kotItems}>
                    {order.items && order.items.map((item, i) => (
                      <div key={i} style={styles.kotItem}>
                        <span style={styles.kotItemName}>{item.name}</span>
                        <span style={styles.kotItemQty}>×{item.quantity}</span>
                      </div>
                    ))}
                  </div>
                  <div style={styles.kotActions}>
                    {order.status === 'pending' && (
                      <button style={styles.preparingBtn} onClick={() => updateStatus(order, 'preparing')}>
                        👨‍🍳 Preparing
                      </button>
                    )}
                    {order.status === 'preparing' && (
                      <button style={styles.readyBtn} onClick={() => updateStatus(order, 'ready')}>
                        ✅ Ready
                      </button>
                    )}
                    {order.status === 'ready' && (
                      <button style={styles.deliverBtn} onClick={() => markDelivered(order)}>
                        🚀 Delivered
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'preorders' && (
        <div style={styles.body}>
          <div style={styles.filterBar}>
            <span style={styles.filterLabel}>Filter by Meal:</span>
            <div style={styles.filterBtns}>
              {['all', 'Breakfast', 'Lunch', 'Dinner'].map((m) => (
                <button
                  key={m}
                  style={mealFilter === m ? styles.filterBtnActive : styles.filterBtn}
                  onClick={() => setMealFilter(m)}
                >
                  {m === 'all' ? 'All' : m}
                </button>
              ))}
            </div>
          </div>
          <div style={styles.preorderBar}>
            <label style={styles.preorderLabel}>Tomorrow's pre-order groups</label>
            <select
              style={styles.select}
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
            >
              {groups.length === 0 && <option value="">No groups for tomorrow</option>}
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} — {formatPickupDate(g.pickup_date)} ({g.pickup_slot || g.meal_slot})
                </option>
              ))}
            </select>
          </div>

          {summaryLoading && <p style={styles.emptyText}>Loading summary...</p>}

          {!summaryLoading && summary && (
            <>
              <div style={styles.downloadBar}>
                <button style={styles.pdfBtn} onClick={downloadSummaryPDF}>📄 Download Summary (PDF)</button>
                <button style={styles.pdfBtn} onClick={downloadFullListPDF}>📄 Download Full List (PDF)</button>
                <button style={styles.excelBtn} onClick={downloadExcel}>📊 Download Excel</button>
              </div>

              <h2 style={styles.sectionTitle}>Item Summary</h2>
              <div style={styles.summaryTable}>
                <div style={styles.summaryHeaderRow}>
                  <span style={{flex: 2}}>Item</span>
                  <span style={{flex: 1, textAlign: 'center'}}>Total Qty</span>
                </div>
                {summary.items.map((i) => (
                  <div key={i.id} style={styles.summaryRow}>
                    <span style={{flex: 2}}>{i.item_name}</span>
                    <span style={{flex: 1, textAlign: 'center'}}>{i.total_quantity}</span>
                  </div>
                ))}
                {summary.items.length === 0 && <p style={styles.emptyText}>No items ordered yet.</p>}
              </div>

              <div style={styles.totalsBar}>
                <span>Orders: <b>{summary.totals.total_orders}</b></span>
                <span>Items: <b>{summary.totals.total_items}</b></span>
              </div>

              <h2 style={styles.sectionTitle}>Individual Orders</h2>
              {summary.orders.map((o) => (
                <div key={o.bill_number} style={styles.orderCard}>
                  <div style={styles.orderCardTop}>
                    <span style={styles.orderBill}>#{o.bill_number}</span>
                    <span style={styles.orderCustomer}>{o.customer_name}</span>
                    <span style={styles.orderSlot}>{o.slot_name}</span>
                    <span style={{...styles.statusBadge, background: statusColor(o.status)}}>{o.status}</span>
                  </div>
                  <div style={styles.orderItemsRow}>
                    {o.items.map((it, idx) => (
                      <span key={idx} style={styles.orderItemChip}>{it.name} ×{it.quantity}</span>
                    ))}
                  </div>
                </div>
              ))}
              {summary.orders.length === 0 && <p style={styles.emptyText}>No orders yet for this group.</p>}
            </>
          )}

          {!summaryLoading && !summary && groups.length === 0 && (
            <div style={styles.empty}>
              <div style={styles.emptyIcon}>📦</div>
              <p style={styles.emptyText}>No pre-order groups scheduled for tomorrow</p>
            </div>
          )}
        </div>
      )}

      {/* QR Scanner Modal */}
      {showScanner && (
        <div style={styles.modal}>
          <div style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>📷 Scan Customer QR</h2>
              <button style={styles.closeBtn} onClick={() => setShowScanner(false)}>✕</button>
            </div>
            <div id="qr-reader" style={{width: '100%'}} />
            <p style={styles.scanHint}>Point camera at customer's QR code (works for regular orders and pre-orders)</p>
          </div>
        </div>
      )}

      {/* Scanned Order Modal */}
      {scanLoading && (
        <div style={styles.modal}>
          <div style={styles.modalContent}>
            <p style={{ ...styles.scanHint, fontSize: '18px', fontWeight: 'bold' }}>🔍 Looking up scanned order…</p>
          </div>
        </div>
      )}

      {scannedAdminOrder && (
        <div style={styles.modal}>
          <div style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>📋 Admin Order</h2>
              <button style={styles.closeBtn} onClick={() => setScannedAdminOrder(null)}>✕</button>
            </div>
            <div style={styles.scannedInfo}>
              <p style={styles.scannedBill}>Bill #{scannedAdminOrder.order.bill_number}</p>
              <p style={styles.scannedCustomer}>
                [{scannedAdminOrder.order.order_category || 'Client'}] {scannedAdminOrder.order.client_name}
                {scannedAdminOrder.order.member_name ? ` — 👤 ${scannedAdminOrder.order.member_name}` : ''}
              </p>
              {(scannedAdminOrder.order.admin_name || scannedAdminOrder.order.admin_pis) && (
                <p style={styles.scannedSlot}>
                  🛡️ Admin: {[scannedAdminOrder.order.admin_name, scannedAdminOrder.order.admin_pis, scannedAdminOrder.order.admin_phone].filter(Boolean).join(' · ')}
                </p>
              )}
              <p style={styles.scannedSlot}>
                🍽️ {scannedAdminOrder.order.food_type || 'Order'} · Qty Count: ×{scannedAdminOrder.order.quantity_count || 1}
              </p>
              <p style={styles.scannedSlot}>📅 {scannedAdminOrder.order.order_date} · 🕐 {scannedAdminOrder.order.order_time}</p>
              <span style={{ ...styles.statusBadge, background: scannedAdminOrder.already_collected ? '#4caf50' : '#ff9800' }}>
                {scannedAdminOrder.order.status}
              </span>
            </div>
            <div style={styles.scannedItems}>
              {scannedAdminOrder.items.map((item, i) => (
                <div key={i} style={styles.scannedItem}>
                  <span style={styles.scannedItemName}>{item.item_name}</span>
                  <span style={styles.scannedItemQty}>×{item.quantity}</span>
                  <span style={styles.scannedItemPrice}>₹{(item.quantity * parseFloat(item.price)).toFixed(0)}</span>
                </div>
              ))}
            </div>
            <div style={styles.scannedTotal}>
              <span>Total</span>
              <span>₹{parseFloat(scannedAdminOrder.order.total_amount).toFixed(0)}</span>
            </div>
            {!scannedAdminOrder.already_collected ? (
              <button style={styles.deliverBtn} onClick={() => collectAdminOrder(scannedAdminOrder.order)}>
                ✅ Mark as Collected
              </button>
            ) : (
              <div style={styles.deliveredBox}>✅ Already Collected</div>
            )}
          </div>
        </div>
      )}

      {scannedOrder && (
        <div style={styles.modal}>
          <div style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>📋 Order Details</h2>
              <button style={styles.closeBtn} onClick={() => setScannedOrder(null)}>✕</button>
            </div>
            <div style={styles.scannedInfo}>
              <p style={styles.scannedBill}>Bill #{scannedOrder.order.bill_number}</p>
              <p style={styles.scannedCustomer}>👤 {scannedOrder.order.customer_name}</p>
              {scannedOrder.order.slot_name && (
                <p style={styles.scannedSlot}>🕐 {scannedOrder.order.slot_name}</p>
              )}
              {scannedOrder.order.order_type === 'preorder' && (
                <span style={styles.preorderBadge}>PRE-ORDER</span>
              )}
              <span style={{...styles.statusBadge, background: statusColor(scannedOrder.order.status)}}>
                {scannedOrder.order.status}
              </span>
            </div>
            <div style={styles.scannedItems}>
              {scannedOrder.items.map((item, i) => (
                <div key={i} style={styles.scannedItem}>
                  <span style={styles.scannedItemName}>{item.name}</span>
                  <span style={styles.scannedItemQty}>×{item.quantity}</span>
                  <span style={styles.scannedItemPrice}>₹{(item.quantity * parseFloat(item.price)).toFixed(0)}</span>
                </div>
              ))}
            </div>
            <div style={styles.scannedTotal}>
              <span>Total</span>
              <span>₹{parseFloat(scannedOrder.order.total_amount).toFixed(0)}</span>
            </div>
            {scannedOrder.order.status !== 'completed' ? (
              <button style={styles.deliverBtn} onClick={() => markDelivered(scannedOrder.order)}>
                🚀 Mark as Delivered
              </button>
            ) : (
              <div style={styles.completedMsg}>✅ This order has been delivered</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: { minHeight: '100vh', background: '#0a0a0a', color: 'white' },
  header: { background: '#001B48', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #02457A' },
  headerLeft: { display: 'flex', alignItems: 'center', gap: '16px' },
  headerTitle: { fontSize: '22px', color: 'white', fontWeight: 'bold' },
  orderCount: { background: '#02457A', color: '#97CADB', padding: '4px 12px', borderRadius: '20px', fontSize: '13px' },
  headerRight: { display: 'flex', gap: '10px' },
  hidInput: { position: 'absolute', top: 0, left: 0, opacity: 0, width: '1px', height: '1px', border: 'none', outline: 'none', pointerEvents: 'none' },
  scannerStatus: { display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '4px 12px', borderRadius: '20px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer', border: '1px solid transparent', userSelect: 'none' },
  scannerStatusOk: { background: 'rgba(76,175,80,0.15)', color: '#4caf50', borderColor: 'rgba(76,175,80,0.4)' },
  scannerStatusWarn: { background: 'rgba(255,152,0,0.15)', color: '#ff9800', borderColor: 'rgba(255,152,0,0.4)' },
  scannerDot: { width: '9px', height: '9px', borderRadius: '50%', display: 'inline-block', flexShrink: 0 },
  scanBtn: { padding: '8px 16px', background: '#4caf50', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' },
  clearKotBtn: { padding: '8px 16px', background: '#e53935', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' },
  mealPlanBtn: { padding: '8px 16px', background: '#018ABE', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' },
  backBtn: { padding: '8px 16px', background: 'rgba(255,255,255,0.1)', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' },
  tabs: { display: 'flex', background: '#12122a', borderBottom: '1px solid #02457A' },
  tab: { flex: 1, padding: '14px', background: 'transparent', border: 'none', color: '#97CADB', fontSize: '15px', cursor: 'pointer' },
  tabActive: { flex: 1, padding: '14px', background: 'transparent', border: 'none', borderBottom: '3px solid #018ABE', color: 'white', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  body: { padding: '24px' },
  empty: { textAlign: 'center', padding: '80px' },
  emptyIcon: { fontSize: '64px', marginBottom: '16px' },
  emptyText: { fontSize: '18px', color: '#97CADB', textAlign: 'center' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' },
  kot: { background: '#1a1a2e', borderRadius: '12px', padding: '16px', border: '1px solid #02457A' },
  kotHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' },
  kotBill: { fontSize: '18px', fontWeight: 'bold', color: 'white', marginBottom: '4px' },
  kotCustomer: { fontSize: '13px', color: '#97CADB' },
  statusBadge: { padding: '4px 10px', borderRadius: '20px', color: 'white', fontSize: '11px', fontWeight: 'bold' },
  preorderBadge: { display: 'inline-block', background: '#9c27b0', color: 'white', padding: '2px 8px', borderRadius: '10px', fontSize: '10px', marginTop: '4px', marginRight: '6px', textAlign: 'center' },
  kotTime: { fontSize: '12px', color: '#018ABE', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' },
  slotBadge: { background: '#02457A', padding: '2px 8px', borderRadius: '10px', fontSize: '11px' },
  kotItems: { borderTop: '1px solid #02457A', paddingTop: '12px', marginBottom: '12px' },
  kotItem: { display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #0a0a2e' },
  kotItemName: { fontSize: '14px', color: 'white' },
  kotItemQty: { fontSize: '14px', fontWeight: 'bold', color: '#97CADB' },
  kotActions: { display: 'flex', gap: '8px' },
  preparingBtn: { flex: 1, padding: '10px', background: '#ff9800', color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  readyBtn: { flex: 1, padding: '10px', background: '#4caf50', color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  deliverBtn: { width: '100%', padding: '12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer', marginTop: '8px' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  modalContent: { background: 'white', borderRadius: '16px', padding: '24px', width: '90%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' },
  modalTitle: { fontSize: '20px', fontWeight: 'bold', color: '#001B48' },
  closeBtn: { background: '#f0f0f0', border: 'none', borderRadius: '50%', width: '32px', height: '32px', fontSize: '16px', cursor: 'pointer' },
  scanHint: { textAlign: 'center', color: '#018ABE', fontSize: '14px', marginTop: '12px' },
  scannedInfo: { background: '#D6EBEE', borderRadius: '10px', padding: '16px', marginBottom: '16px' },
  scannedBill: { fontSize: '20px', fontWeight: 'bold', color: '#001B48', marginBottom: '4px' },
  scannedCustomer: { fontSize: '15px', color: '#02457A', marginBottom: '4px' },
  scannedSlot: { fontSize: '13px', color: '#018ABE', marginBottom: '8px' },
  scannedItems: { borderTop: '1px solid #D6EBEE', paddingTop: '12px', marginBottom: '12px' },
  scannedItem: { display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f0f6f8' },
  scannedItemName: { fontSize: '15px', color: '#001B48', flex: 2 },
  scannedItemQty: { fontSize: '15px', color: '#018ABE', flex: 1, textAlign: 'center' },
  scannedItemPrice: { fontSize: '15px', fontWeight: 'bold', color: '#02457A', flex: 1, textAlign: 'right' },
  scannedTotal: { display: 'flex', justifyContent: 'space-between', fontSize: '18px', fontWeight: 'bold', color: '#001B48', padding: '12px 0', borderTop: '2px solid #D6EBEE', marginBottom: '16px' },
  completedMsg: { textAlign: 'center', padding: '12px', background: '#e8f5e9', color: '#4caf50', borderRadius: '8px', fontWeight: 'bold' },

  preorderBar: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' },
  preorderLabel: { color: '#97CADB', fontSize: '14px', fontWeight: 'bold' },
  select: { padding: '10px 14px', borderRadius: '8px', border: '1px solid #02457A', background: '#1a1a2e', color: 'white', fontSize: '14px', minWidth: '280px' },
  downloadBar: { display: 'flex', gap: '10px', marginBottom: '24px', flexWrap: 'wrap' },
  pdfBtn: { padding: '10px 16px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  excelBtn: { padding: '10px 16px', background: '#1e7e34', color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  liveSummarySection: { background: '#12122a', borderRadius: '12px', padding: '16px', marginBottom: '16px', border: '1px solid #02457A' },
  liveSummaryTotals: { display: 'flex', gap: '24px', justifyContent: 'center', color: '#97CADB', fontSize: '14px', marginBottom: '12px', flexWrap: 'wrap' },
  liveSummaryTable: { background: '#1a1a2e', borderRadius: '8px', overflow: 'hidden' },
  liveSummaryHeader: { display: 'flex', padding: '10px 14px', background: '#02457A', color: '#97CADB', fontSize: '12px', fontWeight: 'bold' },
  liveSummaryRow: { display: 'flex', padding: '10px 14px', borderTop: '1px solid #0a0a2e', fontSize: '13px', color: 'white' },
  summaryToggle: { background: 'transparent', border: '1px solid #02457A', color: '#97CADB', borderRadius: '6px', padding: '4px 12px', fontSize: '12px', cursor: 'pointer', marginBottom: '8px' },
  filterBar: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' },
  filterLabel: { color: '#97CADB', fontSize: '13px', fontWeight: 'bold', whiteSpace: 'nowrap' },
  filterBtns: { display: 'flex', gap: '8px', flexWrap: 'wrap' },
  filterBtn: { padding: '6px 14px', background: '#1a1a2e', border: '1px solid #02457A', color: '#97CADB', borderRadius: '20px', fontSize: '13px', cursor: 'pointer' },
  filterBtnActive: { padding: '6px 14px', background: '#02457A', border: '1px solid #02457A', color: 'white', borderRadius: '20px', fontSize: '13px', cursor: 'pointer', fontWeight: 'bold' },
  filterCount: { background: '#018ABE', color: 'white', padding: '4px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' },
  sectionTitle: { fontSize: '17px', fontWeight: 'bold', color: 'white', margin: '20px 0 12px' },
  summaryTable: { background: '#1a1a2e', borderRadius: '12px', border: '1px solid #02457A', overflow: 'hidden' },
  summaryHeaderRow: { display: 'flex', padding: '12px 16px', background: '#02457A', color: '#97CADB', fontSize: '12px', fontWeight: 'bold' },
  summaryRow: { display: 'flex', padding: '12px 16px', borderTop: '1px solid #0a0a2e', fontSize: '14px', color: 'white' },
  totalsBar: { display: 'flex', gap: '24px', justifyContent: 'center', background: '#12122a', border: '1px solid #02457A', borderRadius: '10px', padding: '14px', margin: '16px 0', color: '#97CADB', fontSize: '14px' },
  orderCard: { background: '#1a1a2e', borderRadius: '10px', padding: '14px 16px', marginBottom: '10px', border: '1px solid #02457A' },
  orderCardTop: { display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '8px' },
  orderBill: { fontWeight: 'bold', color: 'white' },
  orderCustomer: { color: '#97CADB' },
  orderSlot: { color: '#018ABE', fontSize: '13px' },
  orderItemsRow: { display: 'flex', gap: '8px', flexWrap: 'wrap' },
  orderItemChip: { background: '#0a0a2e', color: '#97CADB', padding: '4px 10px', borderRadius: '20px', fontSize: '12px' },
};