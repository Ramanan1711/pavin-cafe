import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';
import { Html5QrcodeScanner } from 'html5-qrcode';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import AppIcon from '../components/AppIcon';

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
          <div style={styles.logoBadge}>
            <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" style={styles.logoImg} />
          </div>
          <div>
            <p style={styles.headerKicker}>Pavin Cafeteria</p>
            <h1 style={styles.headerTitle}>Kitchen Display</h1>
          </div>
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
                  background: hidArmed && hidFocused ? '#34d399' : '#fbbf24',
                  animation: hidArmed && hidFocused ? 'kitchenPulse 1.6s infinite' : 'none',
                }}
              />
              {hidArmed && hidFocused ? 'Scanner Ready' : 'Click to activate scanner'}
            </span>
          )}
        </div>
        <div style={styles.headerRight}>
          {tab === 'live' && (
            <button style={styles.scanBtn} onClick={() => setShowScanner(true)}>
              <AppIcon name="camera" size={14} style={{ marginRight: 6 }} />Scan QR
            </button>
          )}
          {tab === 'live' && (
            <button style={styles.clearKotBtn} onClick={clearKOTs}>
              <AppIcon name="trash" size={14} style={{ marginRight: 6 }} />Clear KOTs
            </button>
          )}
          <button style={styles.mealPlanBtn} onClick={() => navigate('/meal-plan-kitchen')}>
            <AppIcon name="utensils" size={14} style={{ marginRight: 6 }} />Meal Plans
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
              <button style={styles.pdfBtn} onClick={downloadLiveOrdersPDF}><AppIcon name="file-text" size={14} style={{ marginRight: 6 }} />Download Summary (PDF)</button>
              <button style={styles.excelBtn} onClick={downloadLiveOrdersExcel}><AppIcon name="bar-chart" size={14} style={{ marginRight: 6 }} />Download Excel</button>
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
                    {slot === 'All' ? <><AppIcon name="refresh" size={13} style={{ marginRight: 5 }} />All Orders</> : <><AppIcon name="clock" size={13} style={{ marginRight: 5 }} />{slot}</>}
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
              <div style={styles.emptyIcon}><AppIcon name="check-circle" size={44} color="#4ade80" /></div>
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
                    {order.slot_name && <span style={styles.slotBadge}><AppIcon name="clock" size={12} style={{ marginRight: 4 }} />{order.slot_name}</span>}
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
                        <AppIcon name="check-circle" size={14} style={{ marginRight: 5 }} />Ready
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
                <button style={styles.pdfBtn} onClick={downloadSummaryPDF}><AppIcon name="file-text" size={14} style={{ marginRight: 6 }} />Download Summary (PDF)</button>
                <button style={styles.pdfBtn} onClick={downloadFullListPDF}><AppIcon name="file-text" size={14} style={{ marginRight: 6 }} />Download Full List (PDF)</button>
                <button style={styles.excelBtn} onClick={downloadExcel}><AppIcon name="bar-chart" size={14} style={{ marginRight: 6 }} />Download Excel</button>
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
              <div style={styles.emptyIcon}><AppIcon name="box" size={44} color="#7dd3da" /></div>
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
              <h2 style={styles.modalTitle}><AppIcon name="camera" size={18} style={{ marginRight: 8 }} />Scan Customer QR</h2>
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
              <h2 style={styles.modalTitle}><AppIcon name="clipboard" size={18} style={{ marginRight: 8 }} />Admin Order</h2>
              <button style={styles.closeBtn} onClick={() => setScannedAdminOrder(null)}>✕</button>
            </div>
            <div style={styles.scannedInfo}>
              <p style={styles.scannedBill}>Bill #{scannedAdminOrder.order.bill_number}</p>
              <p style={styles.scannedCustomer}>
                [{scannedAdminOrder.order.order_category || 'Client'}] {scannedAdminOrder.order.client_name}
                {scannedAdminOrder.order.member_name ? <> — <AppIcon name="user" size={13} style={{ margin: '0 3px' }} />{scannedAdminOrder.order.member_name}</> : ''}
              </p>
              {(scannedAdminOrder.order.admin_name || scannedAdminOrder.order.admin_pis) && (
                <p style={styles.scannedSlot}>
                  <AppIcon name="shield" size={13} style={{ marginRight: 5 }} />Admin: {[scannedAdminOrder.order.admin_name, scannedAdminOrder.order.admin_pis, scannedAdminOrder.order.admin_phone].filter(Boolean).join(' · ')}
                </p>
              )}
              <p style={styles.scannedSlot}>
                <AppIcon name="utensils" size={13} style={{ marginRight: 5 }} />{scannedAdminOrder.order.food_type || 'Order'} · Count: {scannedAdminOrder.order.quantity_count || 1}
              </p>
              <p style={styles.scannedSlot}><AppIcon name="calendar" size={13} style={{ marginRight: 5 }} />{scannedAdminOrder.order.order_date} · <AppIcon name="clock" size={13} style={{ margin: '0 4px' }} />{scannedAdminOrder.order.order_time}</p>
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
                <AppIcon name="check-circle" size={15} style={{ marginRight: 6 }} />Mark as Collected
              </button>
            ) : (
              <div style={styles.deliveredBox}><AppIcon name="check-circle" size={15} style={{ marginRight: 6 }} />Already Collected</div>
            )}
          </div>
        </div>
      )}

      {scannedOrder && (
        <div style={styles.modal}>
          <div style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}><AppIcon name="clipboard" size={18} style={{ marginRight: 8 }} />Order Details</h2>
              <button style={styles.closeBtn} onClick={() => setScannedOrder(null)}>✕</button>
            </div>
            <div style={styles.scannedInfo}>
              <p style={styles.scannedBill}>Bill #{scannedOrder.order.bill_number}</p>
              <p style={styles.scannedCustomer}><AppIcon name="user" size={14} style={{ marginRight: 5 }} />{scannedOrder.order.customer_name}</p>
              {scannedOrder.order.slot_name && (
                <p style={styles.scannedSlot}><AppIcon name="clock" size={13} style={{ marginRight: 5 }} />{scannedOrder.order.slot_name}</p>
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
              <div style={styles.completedMsg}><AppIcon name="check-circle" size={15} style={{ marginRight: 6 }} />This order has been delivered</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    minHeight: '100vh',
    background: 'radial-gradient(circle at 12% 10%, rgba(95, 212, 222, 0.14) 0%, transparent 38%), radial-gradient(circle at 90% 85%, rgba(49, 146, 155, 0.22) 0%, transparent 44%), linear-gradient(155deg, #061d22 0%, #0d363e 52%, #154f58 100%)',
    color: 'white',
    fontFamily: 'var(--app-font)',
  },
  header: {
    background: 'rgba(6, 26, 30, 0.62)',
    backdropFilter: 'blur(14px)',
    WebkitBackdropFilter: 'blur(14px)',
    padding: '14px 24px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
    borderBottom: '1px solid rgba(214, 236, 244, 0.14)',
  },
  headerLeft: { display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' },
  logoBadge: { background: '#ffffff', borderRadius: '11px', padding: '4px 10px', display: 'inline-flex', alignItems: 'center', boxShadow: '0 4px 14px rgba(0,0,0,0.24)' },
  logoImg: { height: '26px', width: 'auto', display: 'block', objectFit: 'contain' },
  headerKicker: { margin: '0 0 1px', fontSize: '10px', fontWeight: '700', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#8ee5ec' },
  headerTitle: { margin: 0, fontSize: '19px', color: 'white', fontWeight: '800', letterSpacing: '-0.015em' },
  orderCount: { background: 'rgba(95, 212, 222, 0.16)', border: '1px solid rgba(95, 212, 222, 0.28)', color: '#d6ecf4', padding: '5px 12px', borderRadius: '999px', fontSize: '12.5px', fontWeight: '700' },
  headerRight: { display: 'flex', gap: '8px', flexWrap: 'wrap' },
  hidInput: { position: 'absolute', top: 0, left: 0, opacity: 0, width: '1px', height: '1px', border: 'none', outline: 'none', pointerEvents: 'none' },
  scannerStatus: { display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '5px 13px', borderRadius: '999px', fontSize: '12.5px', fontWeight: '700', cursor: 'pointer', border: '1px solid transparent', userSelect: 'none' },
  scannerStatusOk: { background: 'rgba(16, 185, 129, 0.18)', color: '#6ee7b7', borderColor: 'rgba(52, 211, 153, 0.45)' },
  scannerStatusWarn: { background: 'rgba(245, 158, 11, 0.18)', color: '#fcd34d', borderColor: 'rgba(251, 191, 36, 0.45)' },
  scannerDot: { width: '9px', height: '9px', borderRadius: '50%', display: 'inline-block', flexShrink: 0 },
  scanBtn: { padding: '8px 15px', background: 'linear-gradient(135deg, #16a34a 0%, #22c55e 100%)', color: 'white', border: 'none', borderRadius: '10px', fontSize: '13px', fontWeight: '700', cursor: 'pointer', boxShadow: '0 4px 12px rgba(22, 163, 74, 0.28)' },
  clearKotBtn: { padding: '8px 15px', background: 'rgba(229, 57, 53, 0.2)', color: '#ffb4b4', border: '1px solid rgba(229, 57, 53, 0.42)', borderRadius: '10px', fontSize: '13px', fontWeight: '700', cursor: 'pointer' },
  mealPlanBtn: { padding: '8px 15px', background: 'linear-gradient(135deg, #154d55 0%, #277d86 100%)', color: 'white', border: '1px solid rgba(95, 212, 222, 0.28)', borderRadius: '10px', fontSize: '13px', fontWeight: '700', cursor: 'pointer' },
  backBtn: { padding: '8px 14px', background: 'rgba(255,255,255,0.1)', color: 'white', border: '1px solid rgba(214, 236, 244, 0.22)', borderRadius: '10px', fontSize: '13px', fontWeight: '600', cursor: 'pointer' },
  tabs: { display: 'flex', background: 'rgba(6, 26, 30, 0.42)', borderBottom: '1px solid rgba(214, 236, 244, 0.14)' },
  tab: { flex: 1, padding: '14px', background: 'transparent', border: 'none', borderBottom: '3px solid transparent', color: '#9cc4ca', fontSize: '14.5px', fontWeight: '600', cursor: 'pointer' },
  tabActive: { flex: 1, padding: '14px', background: 'rgba(95, 212, 222, 0.08)', border: 'none', borderBottom: '3px solid #5fd4de', color: 'white', fontSize: '14.5px', fontWeight: '800', cursor: 'pointer' },
  body: { padding: '22px 24px 40px' },
  empty: { textAlign: 'center', padding: '80px' },
  emptyIcon: { fontSize: '64px', marginBottom: '16px' },
  emptyText: { fontSize: '17px', color: '#b7e4ea', textAlign: 'center', fontWeight: '600' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '16px' },
  kot: { background: 'rgba(255, 255, 255, 0.07)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: '16px', padding: '18px', border: '1px solid rgba(214, 236, 244, 0.18)', boxShadow: '0 10px 26px rgba(4, 20, 24, 0.22)' },
  kotHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px', gap: '8px' },
  kotBill: { fontSize: '17.5px', fontWeight: '800', color: 'white', marginBottom: '3px', letterSpacing: '-0.01em' },
  kotCustomer: { fontSize: '13px', color: '#b7e4ea' },
  statusBadge: { padding: '4px 10px', borderRadius: '999px', color: 'white', fontSize: '10.5px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.04em' },
  preorderBadge: { display: 'inline-block', background: 'rgba(156, 39, 176, 0.85)', color: 'white', padding: '2px 8px', borderRadius: '999px', fontSize: '10px', fontWeight: '700', marginTop: '4px', marginRight: '6px', textAlign: 'center' },
  kotTime: { fontSize: '12px', color: '#8ee5ec', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
  slotBadge: { background: 'rgba(95, 212, 222, 0.16)', border: '1px solid rgba(95, 212, 222, 0.24)', color: '#d6ecf4', padding: '2px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: '600' },
  kotItems: { borderTop: '1px solid rgba(214, 236, 244, 0.14)', paddingTop: '10px', marginBottom: '14px' },
  kotItem: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 0', borderBottom: '1px solid rgba(214, 236, 244, 0.08)' },
  kotItemName: { fontSize: '14px', color: 'white', fontWeight: '500' },
  kotItemQty: { fontSize: '14px', fontWeight: '800', color: '#6ce0ea' },
  kotActions: { display: 'flex', gap: '8px' },
  preparingBtn: { flex: 1, padding: '10px', background: '#d97706', color: 'white', border: 'none', borderRadius: '10px', fontSize: '13px', fontWeight: '700', cursor: 'pointer' },
  readyBtn: { flex: 1, padding: '10px', background: '#16a34a', color: 'white', border: 'none', borderRadius: '10px', fontSize: '13px', fontWeight: '700', cursor: 'pointer' },
  deliverBtn: { width: '100%', padding: '12px', background: 'linear-gradient(135deg, #154d55 0%, #277d86 100%)', color: 'white', border: 'none', borderRadius: '11px', fontSize: '14.5px', fontWeight: '700', cursor: 'pointer', marginTop: '8px' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(5, 22, 26, 0.82)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' },
  modalContent: { background: 'white', borderRadius: '20px', padding: '24px', width: '92%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,0.45)' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' },
  modalTitle: { fontSize: '19px', fontWeight: '800', color: '#0b2d33', margin: 0 },
  closeBtn: { background: '#edf5f6', color: '#154d55', border: 'none', borderRadius: '50%', width: '32px', height: '32px', fontSize: '15px', fontWeight: '700', cursor: 'pointer' },
  scanHint: { textAlign: 'center', color: '#154d55', fontSize: '13.5px', fontWeight: '600', marginTop: '12px' },
  scannedInfo: { background: '#edf5f6', border: '1px solid #cce2e6', borderRadius: '12px', padding: '16px', marginBottom: '16px' },
  scannedBill: { fontSize: '19px', fontWeight: '800', color: '#0b2d33', marginBottom: '4px' },
  scannedCustomer: { fontSize: '14.5px', fontWeight: '600', color: '#154d55', marginBottom: '4px' },
  scannedSlot: { fontSize: '13px', color: '#21737c', marginBottom: '8px' },
  scannedItems: { borderTop: '1px solid #d5e8eb', paddingTop: '12px', marginBottom: '12px' },
  scannedItem: { display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #edf4f6' },
  scannedItemName: { fontSize: '14.5px', color: '#0b2d33', fontWeight: '600', flex: 2 },
  scannedItemQty: { fontSize: '14.5px', fontWeight: '700', color: '#21737c', flex: 1, textAlign: 'center' },
  scannedItemPrice: { fontSize: '14.5px', fontWeight: '800', color: '#154d55', flex: 1, textAlign: 'right' },
  scannedTotal: { display: 'flex', justifyContent: 'space-between', fontSize: '18px', fontWeight: '800', color: '#0b2d33', padding: '12px 0', borderTop: '2px solid #d5e8eb', marginBottom: '14px' },
  completedMsg: { textAlign: 'center', padding: '12px', background: '#e8f6ef', color: '#167a4b', borderRadius: '10px', fontWeight: '700' },

  preorderBar: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' },
  preorderLabel: { color: '#b7e4ea', fontSize: '13.5px', fontWeight: '700' },
  select: { padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(214, 236, 244, 0.24)', background: 'rgba(6, 26, 30, 0.65)', color: 'white', fontSize: '14px', minWidth: '280px' },
  downloadBar: { display: 'flex', gap: '10px', marginBottom: '18px', flexWrap: 'wrap' },
  pdfBtn: { padding: '9px 16px', background: 'linear-gradient(135deg, #154d55 0%, #277d86 100%)', color: 'white', border: '1px solid rgba(95, 212, 222, 0.25)', borderRadius: '10px', fontSize: '13px', fontWeight: '700', cursor: 'pointer' },
  excelBtn: { padding: '9px 16px', background: '#167a4b', color: 'white', border: 'none', borderRadius: '10px', fontSize: '13px', fontWeight: '700', cursor: 'pointer' },
  liveSummarySection: { background: 'rgba(6, 26, 30, 0.48)', borderRadius: '14px', padding: '16px', marginBottom: '16px', border: '1px solid rgba(214, 236, 244, 0.16)' },
  liveSummaryTotals: { display: 'flex', gap: '24px', justifyContent: 'center', color: '#d6ecf4', fontSize: '14px', marginBottom: '12px', flexWrap: 'wrap' },
  liveSummaryTable: { background: 'rgba(255, 255, 255, 0.06)', borderRadius: '10px', overflow: 'hidden' },
  liveSummaryHeader: { display: 'flex', padding: '10px 14px', background: 'rgba(21, 77, 85, 0.72)', color: '#b7e4ea', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em' },
  liveSummaryRow: { display: 'flex', padding: '10px 14px', borderTop: '1px solid rgba(214, 236, 244, 0.1)', fontSize: '13.5px', color: 'white' },
  summaryToggle: { background: 'rgba(255, 255, 255, 0.08)', border: '1px solid rgba(214, 236, 244, 0.22)', color: '#d6ecf4', borderRadius: '9px', padding: '6px 14px', fontSize: '12.5px', fontWeight: '600', cursor: 'pointer', marginBottom: '12px' },
  filterBar: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px', flexWrap: 'wrap' },
  filterLabel: { color: '#b7e4ea', fontSize: '12.5px', fontWeight: '700', whiteSpace: 'nowrap', textTransform: 'uppercase', letterSpacing: '0.05em' },
  filterBtns: { display: 'flex', gap: '8px', flexWrap: 'wrap' },
  filterBtn: { padding: '6px 14px', background: 'rgba(255, 255, 255, 0.07)', border: '1px solid rgba(214, 236, 244, 0.2)', color: '#d6ecf4', borderRadius: '999px', fontSize: '13px', fontWeight: '600', cursor: 'pointer' },
  filterBtnActive: { padding: '6px 14px', background: 'linear-gradient(135deg, #277d86 0%, #31929b 100%)', border: '1px solid #5fd4de', color: 'white', borderRadius: '999px', fontSize: '13px', cursor: 'pointer', fontWeight: '700', boxShadow: '0 4px 12px rgba(49, 146, 155, 0.3)' },
  filterCount: { background: '#21737c', color: 'white', padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: '700' },
  sectionTitle: { fontSize: '17px', fontWeight: '800', color: 'white', margin: '20px 0 12px' },
  summaryTable: { background: 'rgba(255, 255, 255, 0.07)', borderRadius: '14px', border: '1px solid rgba(214, 236, 244, 0.16)', overflow: 'hidden' },
  summaryHeaderRow: { display: 'flex', padding: '12px 16px', background: 'rgba(21, 77, 85, 0.72)', color: '#b7e4ea', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em' },
  summaryRow: { display: 'flex', padding: '12px 16px', borderTop: '1px solid rgba(214, 236, 244, 0.1)', fontSize: '14px', color: 'white' },
  totalsBar: { display: 'flex', gap: '24px', justifyContent: 'center', background: 'rgba(6, 26, 30, 0.48)', border: '1px solid rgba(214, 236, 244, 0.16)', borderRadius: '12px', padding: '14px', margin: '16px 0', color: '#d6ecf4', fontSize: '14px' },
  orderCard: { background: 'rgba(255, 255, 255, 0.07)', borderRadius: '12px', padding: '14px 16px', marginBottom: '10px', border: '1px solid rgba(214, 236, 244, 0.16)' },
  orderCardTop: { display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '8px' },
  orderBill: { fontWeight: '800', color: 'white' },
  orderCustomer: { color: '#b7e4ea' },
  orderSlot: { color: '#6ce0ea', fontSize: '13px', fontWeight: '600' },
  orderItemsRow: { display: 'flex', gap: '8px', flexWrap: 'wrap' },
  orderItemChip: { background: 'rgba(95, 212, 222, 0.14)', border: '1px solid rgba(95, 212, 222, 0.22)', color: '#d6ecf4', padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: '600' },
};