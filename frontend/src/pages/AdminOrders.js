import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import API from '../api';

const todayStr = () => {
  const pad = (n) => String(n).padStart(2, '0');
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}`;
};

const tomorrowStr = () => {
  const pad = (n) => String(n).padStart(2, '0');
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}`;
};

const fmtDate = (d) => {
  if (!d) return '-';
  const dt = new Date(String(d).slice(0, 10) + 'T00:00:00');
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const money = (n) => `₹${Number(n || 0).toFixed(2)}`;

// Feature toggle: set to true to re-enable Tomorrow (Pre-order) and Sequential (Start → End) scheduling
const ENABLE_SCHEDULE_MODES = false;

const getOrderTotal = (o) => {
  const list = o?.items || [];
  if (list.length > 0) {
    return list.reduce((sum, it) => sum + Number(it.price || 0) * Number(it.quantity || 0), 0);
  }
  return Number(o?.total_amount || 0);
};

const fmtDotDate = (d) => {
  if (!d) return '-';
  const parts = String(d).slice(0, 10).split('-');
  return parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : String(d);
};

const amountInWords = (num) => {
  const n = Math.round(Number(num) || 0);
  if (n === 0) return 'Zero';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigits = (x) => (x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? ` ${ones[x % 10]}` : ''}`);
  const threeDigits = (x) => {
    const h = Math.floor(x / 100);
    const r = x % 100;
    return `${h ? `${ones[h]} hundred` : ''}${h && r ? ' ' : ''}${r ? twoDigits(r) : ''}`;
  };
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  const parts = [];
  if (crore) parts.push(`${twoDigits(crore)} crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} thousand`);
  if (rest) parts.push(threeDigits(rest));
  const sentence = parts.join(' ').trim().toLowerCase();
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
};

const loadLogoDataUrl = () => new Promise((resolve) => {
  fetch('/sorgavasal-logo.jpg')
    .then((r) => (r.ok ? r.blob() : null))
    .then((blob) => {
      if (!blob) return resolve(null);
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    })
    .catch(() => resolve(null));
});

export default function AdminOrders() {
  const navigate = useNavigate();
  const currentUser = (() => {
    try { return JSON.parse(localStorage.getItem('user') || '{}'); } catch { return {}; }
  })();
  const isSuperAdmin = Boolean(
    currentUser?.role === 'admin' && (
      currentUser?.is_super_admin === true ||
      Number(currentUser?.id) === 24 ||
      String(currentUser?.email || '').toLowerCase() === 'admin@pavincafeteria.com'
    )
  );
  const [approvingId, setApprovingId] = useState(null);
  const [invoiceModal, setInvoiceModal] = useState(null); // { order, batchOrders, subtotal }
  const [discountType, setDiscountType] = useState('none'); // 'none' | 'percent' | 'amount'
  const [discountValue, setDiscountValue] = useState('');
  const [tab, setTab] = useState('create'); // 'create' | 'list'
  const [menuItems, setMenuItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);

  // Create form state
  const [orderCategory, setOrderCategory] = useState('Client'); // 'Client' | 'Project'
  const [clientName, setClientName] = useState('');
  const [foodType, setFoodType] = useState('Lunch');
  const [quantityCount, setQuantityCount] = useState('1');
  const [adminName, setAdminName] = useState('');
  const [adminPis, setAdminPis] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [dateMode, setDateMode] = useState('single'); // 'single' | 'range'
  const [orderDate, setOrderDate] = useState(todayStr());
  const [endDate, setEndDate] = useState(tomorrowStr());
  const [excludedDates, setExcludedDates] = useState({}); // { [YYYY-MM-DD]: true } for Govt holidays
  const [orderTime, setOrderTime] = useState('12:30');
  const [notes, setNotes] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [cart, setCart] = useState({}); // { [menu_item_id]: quantity }
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  // List filters & QR modal
  const [statusFilter, setStatusFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [qrOrder, setQrOrder] = useState(null);
  const [expandedBatches, setExpandedBatches] = useState({});
  const [openMenu, setOpenMenu] = useState(null); // { row, top, right }

  useEffect(() => {
    if (!openMenu) return;
    const close = () => setOpenMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [openMenu]);

  const loadOrders = useCallback(() => {
    setLoading(true);
    const params = {};
    if (statusFilter !== 'all') params.status = statusFilter;
    if (fromDate) params.from = fromDate;
    if (toDate) params.to = toDate;
    API.get('/orders/admin-orders', { params })
      .then((res) => setOrders(res.data || []))
      .catch(() => toast.error('Could not load admin orders'))
      .finally(() => setLoading(false));
  }, [statusFilter, fromDate, toDate]);

  useEffect(() => {
    API.get('/menu/admin').then((res) => setMenuItems(res.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === 'list') loadOrders();
  }, [tab, loadOrders]);

  const setQty = (id, delta) => {
    setCart((prev) => {
      const next = (prev[id] || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  };

  const selectedItems = Object.entries(cart)
    .map(([id, quantity]) => {
      const item = menuItems.find((m) => m.id === Number(id));
      return item ? { ...item, quantity } : null;
    })
    .filter(Boolean);

  const orderTotal = selectedItems.reduce((sum, i) => sum + Number(i.price) * i.quantity, 0);
  const parsedQtyCount = Math.max(1, parseInt(quantityCount, 10) || 1);
  const nameLabel = orderCategory === 'Project' ? 'Project Name' : 'Client Name';

  // Generate weekdays (Mon–Fri, excluding Sat/Sun) between orderDate and endDate.
  const weekdayList = (() => {
    if (dateMode !== 'range' || !orderDate || !endDate || endDate < orderDate) return [];
    const list = [];
    const cur = new Date(`${orderDate}T00:00:00Z`);
    const last = new Date(`${endDate}T00:00:00Z`);
    while (cur <= last && list.length < 90) {
      const dow = cur.getUTCDay(); // 0 = Sun, 6 = Sat
      if (dow !== 0 && dow !== 6) {
        list.push(cur.toISOString().slice(0, 10));
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return list;
  })();

  const selectedSeqDates = weekdayList.filter((d) => !excludedDates[d]);
  const dayCount = dateMode === 'range' ? selectedSeqDates.length : 1;

  const toggleSeqDate = (d) => {
    setExcludedDates((prev) => {
      const next = { ...prev };
      if (next[d]) delete next[d];
      else next[d] = true;
      return next;
    });
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (!clientName.trim()) {
      return toast.error(`Enter ${nameLabel}`);
    }
    if (!adminName.trim() || !adminPis.trim() || !adminPhone.trim()) {
      return toast.error('Enter Admin Name, PIS, and Contact Number');
    }
    if (!quantityCount || parseInt(quantityCount, 10) < 1) {
      return toast.error('Total Members Count must be at least 1');
    }
    if (!orderDate || !orderTime.trim()) {
      return toast.error('Select Order Date and Time');
    }
    const effectiveDateMode = ENABLE_SCHEDULE_MODES ? dateMode : 'single';
    if (effectiveDateMode === 'range') {
      if (!endDate || endDate < orderDate) {
        return toast.error('End Date must be on or after Start Date');
      }
      if (selectedSeqDates.length === 0) {
        return toast.error('Select at least one weekday in the date range');
      }
      if (selectedSeqDates.length > 60) {
        return toast.error('Sequential order range cannot exceed 60 days');
      }
    }
    if (selectedItems.length === 0) {
      return toast.error('Select at least one menu item');
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await API.post('/orders/admin-orders', {
        order_category: orderCategory,
        client_name: clientName.trim(),
        food_type: foodType,
        quantity_count: parsedQtyCount,
        admin_name: adminName.trim(),
        admin_pis: adminPis.trim(),
        admin_phone: adminPhone.trim(),
        order_date: effectiveDateMode === 'range' ? selectedSeqDates[0] : (ENABLE_SCHEDULE_MODES ? orderDate : todayStr()),
        ...(effectiveDateMode === 'range' ? { order_dates: selectedSeqDates } : {}),
        order_time: orderTime.trim(),
        notes: notes.trim(),
        items: selectedItems.map((i) => ({ menu_item_id: i.id, quantity: i.quantity })),
      });
      if ((res.data.count || 1) > 1 && Array.isArray(res.data.orders)) {
        toast.success(
          `Created ${res.data.count} sequential orders (${res.data.orders[0].bill_number} – ${res.data.orders[res.data.orders.length - 1].bill_number})!`
        );
      } else {
        toast.success(`Admin Order ${res.data.order.bill_number} created!`);
        setQrOrder({ ...res.data.order, items: res.data.items });
      }
      setOrderCategory('Client');
      setClientName('');
      setFoodType('Lunch');
      setQuantityCount('1');
      setDateMode('single');
      setOrderDate(todayStr());
      setEndDate(tomorrowStr());
      setExcludedDates({});
      setAdminName('');
      setAdminPis('');
      setAdminPhone('');
      setNotes('');
      setCart({});
      setTab('list');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create admin order');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const calcDiscount = (subtotal, type, val) => {
    const num = Number(val || 0);
    if (!Number.isFinite(num) || num <= 0) return { discountValue: 0, discountAmount: 0 };
    if (type === 'percent') {
      const pct = Math.min(100, num);
      return { discountValue: pct, discountAmount: Number(((subtotal * pct) / 100).toFixed(2)) };
    }
    if (type === 'amount') {
      const amt = Math.min(subtotal, num);
      return { discountValue: amt, discountAmount: Number(amt.toFixed(2)) };
    }
    return { discountValue: 0, discountAmount: 0 };
  };

  const openGenerateInvoice = (order) => {
    const batchOrders = order.batch_id
      ? orders
          .filter((x) => x.batch_id === order.batch_id)
          .sort((a, b) => String(a.order_date).localeCompare(String(b.order_date)) || a.id - b.id)
      : [order];
    const subtotal = batchOrders.reduce((sum, bo) => sum + getOrderTotal(bo), 0);
    const first = batchOrders[0];
    setDiscountType(first.discount_type && first.discount_type !== 'none' ? first.discount_type : 'none');
    setDiscountValue(Number(first.discount_value || 0) > 0 ? String(Number(first.discount_value)) : '');
    setInvoiceModal({ order: first, batchOrders, subtotal });
  };

  const generateInvoice = async (order, dType = 'none', dValue = 0) => {
    const label = order.bill_number || `#${order.id}`;
    setApprovingId(order.id);
    try {
      await API.post(`/orders/admin-orders/${order.id}/generate-invoice`, {
        discount_type: dType,
        discount_value: dType === 'none' ? 0 : Number(dValue || 0),
      });
      toast.success(`Invoice ${label} generated! Review and click Approve Invoice.`);
      setInvoiceModal(null);
      loadOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not generate invoice');
    } finally {
      setApprovingId(null);
    }
  };

  const confirmApproveInvoice = async (order) => {
    const label = order.bill_number || `#${order.id}`;
    setApprovingId(order.id);
    try {
      await API.post(`/orders/admin-orders/${order.id}/approve-invoice`);
      toast.success(
        <div>
          <div style={{ fontWeight: '700', color: '#0e3b43' }}>Invoice Approved</div>
          <div style={{ fontSize: '12px', color: '#4c757d', marginTop: '2px' }}>
            {label} is now released and visible to Admins.
          </div>
        </div>,
        {
          duration: 4000,
          style: {
            borderLeft: '4px solid #1b7a46',
            borderRadius: '10px',
            padding: '12px 16px',
            background: '#ffffff',
            boxShadow: '0 8px 24px rgba(14, 59, 67, 0.14)',
          },
        }
      );
      loadOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not approve invoice');
    } finally {
      setApprovingId(null);
    }
  };

  const approveInvoice = (order) => {
    const label = order.bill_number || `#${order.id}`;
    toast(
      (t) => (
        <div style={{ minWidth: '250px' }}>
          <div style={{ fontWeight: '700', fontSize: '14px', color: '#0e3b43' }}>
            Approve Invoice {label}?
          </div>
          <div style={{ fontSize: '12px', color: '#4c757d', margin: '4px 0 12px' }}>
            Once approved, this invoice will be visible to Admins.
          </div>
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={() => toast.dismiss(t.id)}
              style={{
                padding: '6px 12px',
                borderRadius: '7px',
                border: '1px solid #cde2e6',
                background: '#f5fafb',
                color: '#154d55',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                toast.dismiss(t.id);
                confirmApproveInvoice(order);
              }}
              style={{
                padding: '6px 14px',
                borderRadius: '7px',
                border: 'none',
                background: '#1b7a46',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer',
              }}
            >
              Approve
            </button>
          </div>
        </div>
      ),
      {
        duration: 8000,
        style: {
          borderLeft: '4px solid #d97706',
          borderRadius: '12px',
          padding: '14px 16px',
          background: '#ffffff',
          boxShadow: '0 10px 28px rgba(14, 59, 67, 0.16)',
        },
      }
    );
  };

  const downloadInvoice = async (order, overrideDiscount = null) => {
    if (!isSuperAdmin && !order.invoice_approved) {
      return toast.error('Invoice is pending Super Admin approval');
    }
    const doc = new jsPDF();
    const logoData = await loadLogoDataUrl();
    const batchOrders = order.batch_id
      ? orders
          .filter((x) => x.batch_id === order.batch_id)
          .sort((a, b) => String(a.order_date).localeCompare(String(b.order_date)) || a.id - b.id)
      : [order];
    const isBatch = batchOrders.length > 1;
    const firstOrder = batchOrders[0];
    const lastOrder = batchOrders[batchOrders.length - 1];

    // Top-left: Logo + Company Address
    if (logoData) {
      try {
        doc.addImage(logoData, 'JPEG', 14, 12, 34, 20);
      } catch { /* ignore logo errors */ }
    } else {
      doc.setFontSize(16);
      doc.setFont(undefined, 'bold');
      doc.setTextColor(14, 59, 67);
      doc.text('Sorgavasal', 14, 24);
    }

    doc.setFont(undefined, 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(25, 25, 25);
    doc.text('Door No.11/1, Technical School Road,', 14, 38);
    doc.text('Opposite Mathi Theatre, Gnanaolipuram,', 14, 43);
    doc.text('Madurai-625016', 14, 48);
    doc.text('Mob: 9342398226', 14, 53);
    doc.text('GSTIN: 33DIWPS3418D1Z0', 14, 58);

    // Top-right: Teal Invoice Box
    doc.setFillColor(0, 151, 157);
    doc.rect(104, 12, 92, 46, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont(undefined, 'bold');
    doc.setFontSize(13);
    doc.text('INVOICE', 190, 22, { align: 'right' });
    doc.setFont(undefined, 'normal');
    doc.setFontSize(10);
    doc.text(`Invoice No: ${firstOrder.bill_number}`, 190, 30, { align: 'right' });
    doc.text(
      isBatch
        ? `Date: ${fmtDotDate(firstOrder.order_date)} - ${fmtDotDate(lastOrder.order_date)}`
        : `Date: ${fmtDotDate(order.order_date)}`,
      190,
      37,
      { align: 'right' }
    );
    if (isBatch) {
      doc.text(`Total Days: ${batchOrders.length} Days`, 190, 44, { align: 'right' });
    }

    // Gold divider line
    doc.setDrawColor(212, 160, 36);
    doc.setLineWidth(0.8);
    doc.line(14, 65, 196, 65);

    // Two light-teal info boxes
    const leftLines = [
      'Pinacle Future Builds',
      'Pinnacle FutureBuild Pvt Ltd',
      'Elcot IT park Plot No-5,6,7 & 8 Near',
      'Kamarajar University Vadapalanji village,',
      'Madurai 625021',
      'GST - 33AARCP0084D1ZJ',
    ];

    const rightLines = [
      'Pinnacle FutureBuild Pvt Ltd',
      'Elcot IT park Plot No-5,6,7 & 8 Near',
      'Kamarajar University Vadapalanji village,',
      'Madurai 625021',
    ];

    const boxHeight = Math.max(leftLines.length, rightLines.length) * 5.5 + 16;
    doc.setFillColor(234, 245, 246);
    doc.rect(14, 71, 88, boxHeight, 'F');
    doc.rect(108, 71, 88, boxHeight, 'F');

    doc.setFont(undefined, 'bold');
    doc.setFontSize(10);
    doc.setTextColor(14, 90, 97);
    doc.text('INVOICE TO', 18, 79);
    doc.text('Service Address:', 112, 79);

    doc.setFontSize(9.5);
    leftLines.forEach((line, idx) => {
      if (idx === 0) {
        doc.setFont(undefined, 'bold');
        doc.setTextColor(14, 90, 97);
      } else {
        doc.setFont(undefined, 'normal');
        doc.setTextColor(25, 25, 25);
      }
      doc.text(line, 18, 86 + idx * 5.5);
    });
    doc.setTextColor(25, 25, 25);
    rightLines.forEach((line, idx) => {
      doc.setFont(undefined, 'normal');
      doc.text(line, 112, 86 + idx * 5.5);
    });

    const tableStartY = 71 + boxHeight + 8;
    const combinedItems = isBatch
      ? batchOrders.flatMap((bo) =>
          (bo.items || []).map((it) => ({
            ...it,
            displayName: `[${fmtDate(bo.order_date)}] ${it.item_name}`,
          }))
        )
      : (order.items || []).map((it) => ({ ...it, displayName: it.item_name }));
    const itemsSum = combinedItems.reduce((sum, it) => sum + Number(it.price) * Number(it.quantity), 0);
    const subtotal = combinedItems.length > 0
      ? itemsSum
      : batchOrders.reduce((sum, bo) => sum + Number(bo.total_amount || 0), 0);

    const effType = overrideDiscount ? overrideDiscount.type : (firstOrder.discount_type || 'none');
    const effVal = overrideDiscount ? overrideDiscount.value : Number(firstOrder.discount_value || 0);
    const { discountValue: appliedVal, discountAmount } = overrideDiscount
      ? calcDiscount(subtotal, effType, effVal)
      : (Number(firstOrder.discount_amount || 0) > 0
          ? { discountValue: Number(firstOrder.discount_value || 0), discountAmount: Math.min(subtotal, Number(firstOrder.discount_amount || 0)) }
          : calcDiscount(subtotal, effType, effVal));
    const grandTotal = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));
    const discountLabel = effType === 'percent' && appliedVal > 0
      ? `CLIENT DISCOUNT ${appliedVal % 1 === 0 ? appliedVal : appliedVal.toFixed(2)}%`
      : 'CLIENT DISCOUNT';

    const itemRows = combinedItems.map((it, idx) => [
      String(idx + 1),
      it.displayName,
      String(it.quantity),
      Number(it.price).toFixed(2),
      (Number(it.price) * Number(it.quantity)).toFixed(2),
    ]);

    const footerRows = discountAmount > 0
      ? [
          [
            {
              content: 'TOTAL',
              colSpan: 4,
              styles: { halign: 'center', fillColor: [8, 84, 92], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 10 },
            },
            {
              content: `Rs. ${subtotal.toFixed(2)}`,
              styles: { halign: 'center', fillColor: [8, 84, 92], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 10 },
            },
          ],
          [
            {
              content: discountLabel,
              colSpan: 4,
              styles: { halign: 'center', fillColor: [8, 84, 92], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 10 },
            },
            {
              content: `- Rs. ${discountAmount.toFixed(2)}`,
              styles: { halign: 'center', fillColor: [8, 84, 92], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 10 },
            },
          ],
        ]
      : [];

    autoTable(doc, {
      startY: tableStartY,
      head: [['S.No', 'DESCRIPTION', 'COUNT', 'RATE (Rs.)', 'AMOUNT (Rs.)']],
      body: [
        ...itemRows,
        ...footerRows,
        [
          {
            content: 'GRAND TOTAL',
            colSpan: 4,
            styles: {
              halign: 'center',
              fillColor: [8, 84, 92],
              textColor: [255, 255, 255],
              fontStyle: 'bold',
              fontSize: 10,
            },
          },
          {
            content: `Rs. ${grandTotal.toFixed(2)}`,
            styles: {
              halign: 'center',
              fillColor: [8, 84, 92],
              textColor: [255, 255, 255],
              fontStyle: 'bold',
              fontSize: 10,
            },
          },
        ],
      ],
      theme: 'grid',
      headStyles: {
        fillColor: [0, 127, 134],
        textColor: [255, 255, 255],
        halign: 'center',
        fontStyle: 'bold',
      },
      styles: {
        fontSize: 9.5,
        textColor: [25, 25, 25],
        lineColor: [185, 210, 214],
        lineWidth: 0.3,
        halign: 'center',
      },
      columnStyles: {
        0: { cellWidth: 16 },
        1: { cellWidth: 66, halign: 'left' },
        2: { cellWidth: 26 },
        3: { cellWidth: 36 },
        4: { cellWidth: 38, fontStyle: 'bold' },
      },
    });

    let y = (doc.lastAutoTable?.finalY || tableStartY + 30) + 10;
    if (y > 235) {
      doc.addPage();
      y = 20;
    }

    // Amount in words bar
    doc.setFillColor(234, 245, 246);
    doc.rect(14, y, 182, 9, 'F');
    doc.setFillColor(212, 160, 36);
    doc.rect(14, y, 1.5, 9, 'F');
    doc.setFont(undefined, 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(14, 90, 97);
    doc.text('Amount in words :', 18, y + 6);
    doc.setFont(undefined, 'italic');
    doc.setTextColor(25, 25, 25);
    doc.text(`${amountInWords(grandTotal)} only /-`, 52, y + 6);

    // Account Details block
    y += 16;
    doc.setFont(undefined, 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(25, 25, 25);
    doc.text('Account Details:', 14, y);
    doc.setDrawColor(25, 25, 25);
    doc.setLineWidth(0.3);
    doc.line(14, y + 1, 41, y + 1);

    doc.setFontSize(9);
    const bankLines = [
      { label: "Primary holder's name: ", bold: 'SORGAVASAL' },
      { label: 'Account Number: ', bold: '5020 0124 3251 54' },
      { label: 'Account Type: Current Account' },
      { label: 'Bank: HDFC Bank' },
      { label: 'IFSC: HDFC0002409' },
      { label: 'Branch: BY PASS ROAD - MADURAI' },
    ];
    bankLines.forEach((line, idx) => {
      const lineY = y + 6 + idx * 5;
      doc.setFont(undefined, 'normal');
      doc.text(line.label, 14, lineY);
      if (line.bold) {
        const w = doc.getTextWidth(line.label);
        doc.setFont(undefined, 'bold');
        doc.text(line.bold, 14 + w, lineY);
      }
    });
    doc.setDrawColor(40, 40, 40);
    doc.setLineWidth(0.5);
    doc.line(14, y + 34, 108, y + 34);

    const generatedAt = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setFont(undefined, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 115, 120);
    doc.text(`Computer Generated Invoice | ${generatedAt}`, 105, pageHeight - 10, { align: 'center' });

    doc.save(`Admin_Order_${firstOrder.bill_number}.pdf`);
  };

  const filteredOrders = orders.filter((o) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      (o.bill_number || '').toLowerCase().includes(q) ||
      (o.order_category || '').toLowerCase().includes(q) ||
      (o.client_name || '').toLowerCase().includes(q) ||
      (o.member_name || '').toLowerCase().includes(q) ||
      (o.food_type || '').toLowerCase().includes(q) ||
      (o.admin_name || '').toLowerCase().includes(q) ||
      (o.admin_pis || '').toLowerCase().includes(q)
    );
  });

  const exportReportExcel = () => {
    const rows = filteredOrders.map((o) => ({
      'Bill No': o.bill_number,
      Category: o.order_category || 'Client',
      'Client / Project Name': o.client_name,
      Member: o.member_name,
      Phone: o.member_phone || '-',
      'Food Type': o.food_type || '-',
      'Total Members Count': Number(o.quantity_count || 1),
      'Admin Name': o.admin_name || '-',
      'Admin PIS': o.admin_pis || '-',
      'Admin Contact': o.admin_phone || '-',
      'Order Date': o.order_date,
      'Order Time': o.order_time,
      Items: (o.items || []).map((i) => `${i.item_name} x${i.quantity}`).join(', '),
      'Total (₹)': getOrderTotal(o).toFixed(2),
      Status: o.status,
      'Collected At': o.collected_at ? new Date(o.collected_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '-',
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Admin Orders');
    XLSX.writeFile(wb, `Admin_Orders_Report_${todayStr()}.xlsx`);
  };

  const matchesFoodType = (category, type) => {
    const cat = String(category || '').trim().toLowerCase();
    const ft = String(type || '').trim().toLowerCase();
    if (!ft) return true;
    if (ft === 'breakfast') return cat === 'breakfast';
    if (ft === 'lunch') return cat === 'lunch';
    if (ft === 'dinner') return cat === 'dinner';
    if (ft === 'snacks') {
      return ['snacks', 'snack', 'veg starter', 'chicken starter', 'egg starter', 'seafood starter', 'chinese'].some(
        (k) => cat.includes(k)
      );
    }
    if (ft === 'beverages') {
      return ['beverage', 'drink', 'juice', 'tea', 'coffee', 'milkshake'].some((k) => cat.includes(k));
    }
    if (ft === 'other') {
      return !['breakfast', 'lunch', 'dinner'].includes(cat);
    }
    return cat === ft || cat.includes(ft);
  };

  const filteredMenu = menuItems.filter((m) => {
    if (!matchesFoodType(m.category, foodType)) return false;
    if (!itemSearch.trim()) return true;
    const q = itemSearch.trim().toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      (m.category || '').toLowerCase().includes(q)
    );
  });

  const collectedOrders = filteredOrders.filter((o) => o.status === 'collected');
  const pendingOrders = filteredOrders.filter((o) => o.status === 'pending');
  const collectedValue = collectedOrders.reduce((sum, o) => sum + getOrderTotal(o), 0);

  // Group sequential orders sharing a batch_id into one parent row.
  const displayRows = (() => {
    const seenBatches = new Set();
    const rows = [];
    for (const o of filteredOrders) {
      if (o.batch_id) {
        if (seenBatches.has(o.batch_id)) continue;
        seenBatches.add(o.batch_id);
        const members = filteredOrders
          .filter((x) => x.batch_id === o.batch_id)
          .sort((a, b) => String(a.order_date).localeCompare(String(b.order_date)) || a.id - b.id);
        if (members.length > 1) {
          rows.push({
            key: `batch-${o.batch_id}`,
            isBatch: true,
            batchId: o.batch_id,
            orders: members,
            first: members[0],
            last: members[members.length - 1],
            total: members.reduce((sum, m) => sum + getOrderTotal(m), 0),
          });
          continue;
        }
      }
      rows.push({
        key: `single-${o.id}`,
        isBatch: false,
        orders: [o],
        first: o,
        last: o,
        total: getOrderTotal(o),
      });
    }
    return rows;
  })();

  const toggleBatchExpand = (batchId) => {
    setExpandedBatches((prev) => ({ ...prev, [batchId]: !prev[batchId] }));
  };

  const approvedRows = displayRows.filter((row) => row.orders.every((m) => m.invoice_approved));
  const pendingApprovalRows = displayRows.filter((row) => !row.orders.every((m) => m.invoice_approved));

  const renderOrdersTable = (rows, emptyMsg) => {
    if (rows.length === 0) {
      return <div style={{ ...s.empty, padding: '28px' }}>{emptyMsg}</div>;
    }
    return (
      <div style={s.tableWrap}>
        <table style={s.table}>
          <thead>
            <tr style={s.tableHeader}>
              <th style={s.th}>Bill No</th>
              <th style={s.th}>Client / Project</th>
              <th style={s.th}>Food Type &amp; Count</th>
              <th style={s.th}>Order Date &amp; Time</th>
              <th style={s.th}>Items</th>
              <th style={s.th}>Total</th>
              <th style={s.th}>Status</th>
              <th style={s.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const o = row.first;
              const isBatch = row.isBatch;
              const isExpanded = isBatch && !!expandedBatches[row.batchId];
              const collectedCnt = row.orders.filter((m) => m.status === 'collected').length;
              const batchStatus = isBatch
                ? (collectedCnt === row.orders.length
                    ? 'collected'
                    : collectedCnt > 0
                      ? `${collectedCnt}/${row.orders.length} collected`
                      : o.status)
                : o.status;
              return (
                <React.Fragment key={row.key}>
                  <tr style={s.tr}>
                    <td style={s.td}>
                      <strong>{row.first.bill_number}</strong>
                      {isBatch && (
                        <div style={{ marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '10px', fontWeight: '700', color: '#1b656e', background: '#eaf5f6', padding: '2px 7px', borderRadius: '999px' }}>
                            Sequential ({row.orders.length} days)
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleBatchExpand(row.batchId)}
                            style={{ background: 'none', border: 'none', color: '#1b656e', fontSize: '11px', fontWeight: '700', cursor: 'pointer', padding: 0 }}
                          >
                            {isExpanded ? '▲ Hide days' : '▼ Show days'}
                          </button>
                        </div>
                      )}
                    </td>
                    <td style={s.td}>
                      <span style={{ fontSize: '10px', fontWeight: '700', color: '#1b656e', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        {o.order_category || 'Client'}
                      </span>
                      <div><strong>{o.client_name}</strong></div>
                      <div style={{ fontSize: '12px', color: '#4c757d' }}>
                        {[o.admin_name, o.admin_pis].filter(Boolean).join(' · ') || o.member_name || '-'}
                      </div>
                    </td>
                    <td style={s.td}>
                      <div><strong>{o.food_type || '-'}</strong></div>
                      <div style={{ fontSize: '12px', color: '#1b656e', fontWeight: '700' }}>
                        Count: {o.quantity_count || 1}
                      </div>
                    </td>
                    <td style={s.td}>
                      {isBatch
                        ? `${fmtDate(row.first.order_date)} – ${fmtDate(row.last.order_date)}`
                        : fmtDate(o.order_date)}<br />
                      <span style={{ fontSize: '12px', color: '#1b656e' }}>{o.order_time}</span>
                    </td>
                    <td style={s.td}>
                      {(o.items || []).map((i) => `${i.item_name} ×${i.quantity}`).join(', ')}
                    </td>
                    <td style={s.td}>
                      {(() => {
                        const disc = Number(row.first.discount_amount || 0);
                        const net = Math.max(0, row.total - disc);
                        return (
                          <>
                            <strong>{money(net)}</strong>
                            {disc > 0 && (
                              <div style={{ fontSize: '11px', color: '#1b7a46', fontWeight: '600' }}>
                                Disc: -{money(disc)}
                              </div>
                            )}
                            {isBatch && disc === 0 && (
                              <div style={{ fontSize: '11px', color: '#4c757d' }}>
                                ({money(getOrderTotal(o))} × {row.orders.length}d)
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </td>
                    <td style={s.td}>
                      <span style={{
                        ...s.badge,
                        background: batchStatus === 'collected' ? '#1b7a46'
                          : batchStatus === 'cancelled' ? '#c62828'
                          : batchStatus === 'preparing' ? '#1b656e'
                          : batchStatus === 'ready' ? '#2e7d32'
                          : '#e65100',
                      }}>
                        {batchStatus}
                      </span>
                    </td>
                    <td style={{ ...s.td, textAlign: 'center' }}>
                      <button
                        type="button"
                        aria-label="Order actions"
                        style={s.menuDotBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          if (openMenu?.row?.key === row.key) {
                            setOpenMenu(null);
                          } else {
                            const menuHeight = 220;
                            const openUp = rect.bottom + menuHeight > window.innerHeight;
                            setOpenMenu({
                              row,
                              top: openUp ? Math.max(8, rect.top - menuHeight) : rect.bottom + 4,
                              right: Math.max(8, window.innerWidth - rect.right),
                            });
                          }
                        }}
                      >
                        ⋮
                      </button>
                    </td>
                  </tr>
                  {isExpanded && row.orders.map((sub) => (
                    <tr key={`sub-${sub.id}`} style={{ ...s.tr, background: '#f7fbfc' }}>
                      <td style={{ ...s.td, paddingLeft: '28px', fontSize: '12px' }}>↳ <strong>{sub.bill_number}</strong></td>
                      <td style={{ ...s.td, fontSize: '12px', color: '#4c757d' }}>{sub.client_name}</td>
                      <td style={{ ...s.td, fontSize: '12px' }}>{sub.food_type} · Count: {sub.quantity_count || 1}</td>
                      <td style={{ ...s.td, fontSize: '12px' }}>{fmtDate(sub.order_date)} · {sub.order_time}</td>
                      <td style={{ ...s.td, fontSize: '12px' }}>
                        {(sub.items || []).map((i) => `${i.item_name} ×${i.quantity}`).join(', ')}
                      </td>
                      <td style={{ ...s.td, fontSize: '12px' }}>{money(getOrderTotal(sub))}</td>
                      <td style={s.td}>
                        <span style={{
                          ...s.badge,
                          background: sub.status === 'collected' ? '#1b7a46'
                            : sub.status === 'cancelled' ? '#c62828'
                            : sub.status === 'preparing' ? '#1b656e'
                            : sub.status === 'ready' ? '#2e7d32'
                            : '#e65100',
                        }}>
                          {sub.status}
                        </span>
                      </td>
                      <td style={s.td}>
                        <button type="button" style={s.actionBtn} onClick={() => setQrOrder(sub)}>
                          🔍 QR
                        </button>
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div style={s.container}>
      <div style={s.header}>
        <div style={s.headerBrand}>
          <div style={s.logoBadge}>
            <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" style={s.logoImg} />
          </div>
          <div>
            <p style={s.headerKicker}>Pavin Cafeteria</p>
            <h1 style={s.headerTitle}>Admin Orders (Client / Project)</h1>
          </div>
        </div>
        {isSuperAdmin ? (
          <button style={s.backBtn} onClick={() => navigate('/admin')}>← Admin</button>
        ) : (
          <button
            style={s.backBtn}
            onClick={() => {
              localStorage.removeItem('token');
              localStorage.removeItem('user');
              navigate('/login', { replace: true });
            }}
          >
            Logout
          </button>
        )}
      </div>

      <div style={s.tabs}>
        <button style={tab === 'create' ? s.tabActive : s.tab} onClick={() => setTab('create')}>
          ➕ Create Admin Order
        </button>
        <button style={tab === 'list' ? s.tabActive : s.tab} onClick={() => setTab('list')}>
          📋 Orders, QR &amp; Invoices
        </button>
      </div>

      <div style={s.body}>
        {tab === 'create' && (
          <form onSubmit={handleCreate} style={s.formGrid}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div style={s.card}>
                <h2 style={s.cardTitle}>1. Client (or) Project Details</h2>

                <label style={s.label}>Category *</label>
                <select
                  style={s.select}
                  value={orderCategory}
                  onChange={(e) => setOrderCategory(e.target.value)}
                >
                  <option value="Client">Client</option>
                  <option value="Project">Project</option>
                </select>

                <label style={s.label}>{nameLabel} *</label>
                <input
                  style={s.input}
                  placeholder={orderCategory === 'Project' ? 'e.g. Metro Phase 2' : 'e.g. Pinacle Infotech'}
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  required
                />

                <div style={s.row2}>
                  <div style={{ flex: 1 }}>
                    <label style={s.label}>Food Type *</label>
                    <select
                      style={s.select}
                      value={foodType}
                      onChange={(e) => setFoodType(e.target.value)}
                    >
                      <option value="Breakfast">Breakfast</option>
                      <option value="Lunch">Lunch</option>
                      <option value="Snacks">Snacks</option>
                      <option value="Dinner">Dinner</option>
                      <option value="Beverages">Beverages</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={s.label}>Total Members Count *</label>
                    <input
                      type="number"
                      min="1"
                      max="10000"
                      style={s.input}
                      value={quantityCount}
                      onChange={(e) => setQuantityCount(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <label style={s.label}>Order Schedule *</label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                  <button
                    type="button"
                    style={dateMode === 'single' && orderDate === todayStr() ? s.chipActive : s.chip}
                    onClick={() => { setDateMode('single'); setOrderDate(todayStr()); }}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    disabled={!ENABLE_SCHEDULE_MODES}
                    title={!ENABLE_SCHEDULE_MODES ? 'Temporarily disabled' : undefined}
                    style={
                      !ENABLE_SCHEDULE_MODES
                        ? s.chipDisabled
                        : dateMode === 'single' && orderDate === tomorrowStr()
                          ? s.chipActive
                          : s.chip
                    }
                    onClick={() => {
                      if (!ENABLE_SCHEDULE_MODES) return;
                      setDateMode('single');
                      setOrderDate(tomorrowStr());
                    }}
                  >
                    Tomorrow (Pre-order)
                  </button>
                  <button
                    type="button"
                    disabled={!ENABLE_SCHEDULE_MODES}
                    title={!ENABLE_SCHEDULE_MODES ? 'Temporarily disabled' : undefined}
                    style={
                      !ENABLE_SCHEDULE_MODES
                        ? s.chipDisabled
                        : dateMode === 'range'
                          ? s.chipActive
                          : s.chip
                    }
                    onClick={() => {
                      if (!ENABLE_SCHEDULE_MODES) return;
                      setDateMode('range');
                      if (!endDate || endDate < orderDate) setEndDate(orderDate);
                    }}
                  >
                    Sequential (Start → End)
                  </button>
                </div>
                {!ENABLE_SCHEDULE_MODES && (
                  <div style={{ fontSize: '12px', color: '#607d8b', marginBottom: '6px' }}>
                    Tomorrow &amp; Sequential ordering are temporarily disabled (daily menu mode).
                  </div>
                )}

                {(!ENABLE_SCHEDULE_MODES || dateMode === 'single') ? (
                  <div style={s.row2}>
                    <div style={{ flex: 1 }}>
                      <label style={s.label}>Order Date *</label>
                      <input
                        type="date"
                        style={s.input}
                        value={ENABLE_SCHEDULE_MODES ? orderDate : todayStr()}
                        min={todayStr()}
                        max={ENABLE_SCHEDULE_MODES ? undefined : todayStr()}
                        onChange={(e) => {
                          if (!ENABLE_SCHEDULE_MODES) return;
                          setOrderDate(e.target.value);
                        }}
                        required
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={s.label}>Order Time *</label>
                      <input
                        type="time"
                        style={s.input}
                        value={orderTime}
                        onChange={(e) => setOrderTime(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={s.row2}>
                      <div style={{ flex: 1 }}>
                        <label style={s.label}>Start Date *</label>
                        <input
                          type="date"
                          style={s.input}
                          value={orderDate}
                          min={todayStr()}
                          onChange={(e) => {
                            const nextStart = e.target.value;
                            setOrderDate(nextStart);
                            if (endDate < nextStart) setEndDate(nextStart);
                          }}
                          required
                        />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label style={s.label}>End Date *</label>
                        <input
                          type="date"
                          style={s.input}
                          value={endDate}
                          min={orderDate || todayStr()}
                          onChange={(e) => setEndDate(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                    <div style={{ marginTop: '6px' }}>
                      <label style={s.label}>Order Time *</label>
                      <input
                        type="time"
                        style={s.input}
                        value={orderTime}
                        onChange={(e) => setOrderTime(e.target.value)}
                        required
                      />
                    </div>
                    <div style={s.rangeHint}>
                      📅 {selectedSeqDates.length} of {weekdayList.length} weekdays selected (Sat &amp; Sun excluded)
                      {weekdayList.length > 0 && (
                        <div style={s.dayCardsGrid}>
                          {weekdayList.map((d) => {
                            const selected = !excludedDates[d];
                            const dt = new Date(`${d}T00:00:00`);
                            const dayLabel = dt.toLocaleDateString('en-IN', { weekday: 'short' });
                            const dateLabel = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
                            return (
                              <button
                                key={d}
                                type="button"
                                onClick={() => toggleSeqDate(d)}
                                title={selected ? 'Click to unselect (e.g. Govt Holiday)' : 'Click to include'}
                                style={selected ? s.dayCardActive : s.dayCardOff}
                              >
                                <span style={{ fontSize: '10px', opacity: 0.85 }}>{dayLabel}</span>
                                <span style={{ fontSize: '12px', fontWeight: '700' }}>{dateLabel}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div style={s.card}>
                <h2 style={s.cardTitle}>2. Admin Details</h2>

                <label style={s.label}>Name *</label>
                <input
                  style={s.input}
                  placeholder="Enter admin name"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  required
                />

                <div style={s.row2}>
                  <div style={{ flex: 1 }}>
                    <label style={s.label}>PIS *</label>
                    <input
                      style={s.input}
                      placeholder="e.g. PIS04444"
                      value={adminPis}
                      onChange={(e) => setAdminPis(e.target.value)}
                      required
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={s.label}>Contact Number *</label>
                    <input
                      style={s.input}
                      placeholder="10-digit mobile"
                      value={adminPhone}
                      onChange={(e) => setAdminPhone(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <label style={s.label}>Notes (Optional)</label>
                <textarea
                  style={{ ...s.input, minHeight: '70px' }}
                  placeholder="Special instructions or event details..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />

                <div style={s.summaryBox}>
                  <div style={s.summaryRow}>
                    <span>Selected Items</span>
                    <strong>{selectedItems.reduce((a, b) => a + b.quantity, 0)}</strong>
                  </div>
                  <div style={s.summaryRow}>
                    <span>Total Members Count</span>
                    <strong>{parsedQtyCount}</strong>
                  </div>
                  {dateMode === 'range' && dayCount > 1 && (
                    <div style={s.summaryRow}>
                      <span>Sequential Days</span>
                      <strong>{dayCount} days ({money(orderTotal)} / day)</strong>
                    </div>
                  )}
                  <div style={s.summaryTotal}>
                    <span>{dateMode === 'range' && dayCount > 1 ? `Total Amount (${dayCount} days)` : 'Total Amount'}</span>
                    <span>{money(orderTotal * (dateMode === 'range' ? dayCount : 1))}</span>
                  </div>
                </div>

                <button type="submit" disabled={submitting} style={{ ...s.primaryBtn, opacity: submitting ? 0.6 : 1 }}>
                  {submitting
                    ? 'Creating Order...'
                    : dateMode === 'range' && dayCount > 1
                      ? `Create ${dayCount} Sequential Orders & Generate QRs`
                      : 'Create Order & Generate QR'}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div style={s.card}>
                <h2 style={s.cardTitle}>
                  3. Select Food Items
                  <span style={{ fontSize: '12px', fontWeight: '600', color: '#1b656e', background: '#eaf5f6', padding: '2px 9px', borderRadius: '999px', marginLeft: '8px' }}>
                    {foodType} · {filteredMenu.length}
                  </span>
                </h2>
              <input
                style={{ ...s.input, marginBottom: '12px' }}
                placeholder={`Search ${foodType} items...`}
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
              />
              <div style={s.menuList}>
                {filteredMenu.length === 0 ? (
                  <div style={{ padding: '28px', textAlign: 'center', color: '#4c757d', fontSize: '13px' }}>
                    No {foodType} items found.
                  </div>
                ) : filteredMenu.map((item) => {
                  const qty = cart[item.id] || 0;
                  return (
                    <div key={item.id} style={s.menuRow}>
                      <div>
                        <div style={s.menuName}>{item.name}</div>
                        <div style={s.menuMeta}>{item.category} · {money(item.price)}</div>
                      </div>
                      <div style={s.qtyWrap}>
                        <button type="button" style={s.qtyBtn} onClick={() => setQty(item.id, -1)}>−</button>
                        <span style={s.qtyVal}>{qty}</span>
                        <button type="button" style={s.qtyBtn} onClick={() => setQty(item.id, 1)}>+</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

              <div style={s.card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
                  <h2 style={{ ...s.cardTitle, margin: 0 }}>
                    4. Selected Food Items
                    <span style={{ fontSize: '12px', fontWeight: '600', color: '#1b7a46', background: '#e8f5e9', padding: '2px 9px', borderRadius: '999px', marginLeft: '8px' }}>
                      {selectedItems.length} {selectedItems.length === 1 ? 'item' : 'items'} · {selectedItems.reduce((a, b) => a + b.quantity, 0)} qty
                    </span>
                  </h2>
                  {selectedItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCart({})}
                      style={{ background: '#fff5f5', color: '#c62828', border: '1px solid #ffcdd2', borderRadius: '8px', padding: '4px 10px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                    >
                      Clear All
                    </button>
                  )}
                </div>

                {selectedItems.length === 0 ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: '#4c757d', fontSize: '13px', background: '#f5fafb', borderRadius: '12px', border: '1px dashed #cde2e6' }}>
                    No food items selected yet. Use <strong>+</strong> above to add items.
                  </div>
                ) : (
                  <>
                    <div style={{ ...s.menuList, maxHeight: '280px' }}>
                      {selectedItems.map((item) => (
                        <div key={`sel-${item.id}`} style={s.menuRow}>
                          <div style={{ flex: 1, minWidth: 0, paddingRight: '10px' }}>
                            <div style={s.menuName}>{item.name}</div>
                            <div style={s.menuMeta}>
                              {item.category} · {money(item.price)} × {item.quantity} = <strong style={{ color: '#0e3b43' }}>{money(Number(item.price) * item.quantity)}</strong>
                            </div>
                          </div>
                          <div style={s.qtyWrap}>
                            <button type="button" style={s.qtyBtn} onClick={() => setQty(item.id, -1)}>−</button>
                            <span style={s.qtyVal}>{item.quantity}</span>
                            <button type="button" style={s.qtyBtn} onClick={() => setQty(item.id, 1)}>+</button>
                            <button
                              type="button"
                              aria-label={`Remove ${item.name}`}
                              title="Remove item"
                              onClick={() => setCart((prev) => {
                                const copy = { ...prev };
                                delete copy[item.id];
                                return copy;
                              })}
                              style={{ ...s.qtyBtn, borderColor: '#ffcdd2', background: '#fff5f5', color: '#c62828', marginLeft: '2px' }}
                            >
                              ×
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div style={{ ...s.summaryBox, marginTop: '12px', marginBottom: 0 }}>
                      <div style={{ ...s.summaryTotal, borderTop: 'none', paddingTop: 0, fontSize: '15px' }}>
                        <span>{dateMode === 'range' && dayCount > 1 ? `Items Total (${money(orderTotal)} / day)` : 'Selected Items Total'}</span>
                        <span>{money(orderTotal * (dateMode === 'range' ? dayCount : 1))}</span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </form>
        )}

        {tab === 'list' && (
          <>
            <div style={s.statsGrid}>
              <div style={s.statCard}>
                <span style={s.statLabel}>Total Orders</span>
                <span style={s.statValue}>{filteredOrders.length}</span>
              </div>
              <div style={s.statCard}>
                <span style={s.statLabel}>Pending Collection</span>
                <span style={{ ...s.statValue, color: '#e65100' }}>{pendingOrders.length}</span>
              </div>
              <div style={s.statCard}>
                <span style={s.statLabel}>Collected</span>
                <span style={{ ...s.statValue, color: '#1b7a46' }}>{collectedOrders.length}</span>
              </div>
              <div style={s.statCard}>
                <span style={s.statLabel}>Collected Value</span>
                <span style={s.statValue}>{money(collectedValue)}</span>
              </div>
            </div>

            <div style={s.toolbar}>
              <input
                style={s.searchInput}
                placeholder="Search bill no, client, or member..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select style={s.filterSelect} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="collected">Collected</option>
              </select>
              <input type="date" style={s.filterInput} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              <input type="date" style={s.filterInput} value={toDate} onChange={(e) => setToDate(e.target.value)} />
              <button
                type="button"
                style={s.excelBtn}
                disabled={filteredOrders.length === 0}
                onClick={exportReportExcel}
              >
                📊 Download Report
              </button>
            </div>

            {loading ? (
              <div style={s.empty}>Loading admin orders...</div>
            ) : filteredOrders.length === 0 ? (
              <div style={s.empty}>No admin orders found.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                <div>
                  <h3 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: '700', color: '#1b7a46', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>✅ Invoice Approved</span>
                    <span style={{ fontSize: '12px', background: '#e8f5e9', color: '#1b7a46', padding: '2px 9px', borderRadius: '999px' }}>
                      {approvedRows.length}
                    </span>
                  </h3>
                  {renderOrdersTable(approvedRows, 'No approved invoices yet.')}
                </div>
                <div>
                  <h3 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: '700', color: '#92400e', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>⏳ Pending Approval</span>
                    <span style={{ fontSize: '12px', background: '#fef3c7', color: '#92400e', padding: '2px 9px', borderRadius: '999px' }}>
                      {pendingApprovalRows.length}
                    </span>
                  </h3>
                  {renderOrdersTable(pendingApprovalRows, 'No invoices pending approval.')}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {openMenu && (() => {
        const { row, top, right } = openMenu;
        const o = row.first;
        const isBatch = row.isBatch;
        const allApproved = row.orders.every((m) => m.invoice_approved);
        const allGenerated = row.orders.every((m) => m.invoice_generated);
        const disc = Number(o.discount_amount || 0);
        return (
          <div
            style={{ ...s.actionMenu, top: `${top}px`, right: `${right}px` }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={s.actionMenuHeader}>
              <div style={{ fontWeight: '700', color: '#0e3b43', fontSize: '13px' }}>
                {o.bill_number}
              </div>
              <div style={{ fontSize: '11px', color: '#4c757d', marginTop: '2px' }}>
                {o.client_name} · {isBatch ? `${row.orders.length} days` : fmtDate(o.order_date)}
              </div>
              <div style={{ marginTop: '6px', display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                {allApproved ? (
                  <span style={{ fontSize: '10px', fontWeight: '700', color: '#1b7a46', background: '#e8f5e9', padding: '2px 7px', borderRadius: '999px' }}>
                    ✓ Invoice Approved
                  </span>
                ) : allGenerated ? (
                  <span style={{ fontSize: '10px', fontWeight: '700', color: '#154d55', background: '#eaf5f6', padding: '2px 7px', borderRadius: '999px' }}>
                    🧾 Generated · Awaiting Approval
                  </span>
                ) : (
                  <span style={{ fontSize: '10px', fontWeight: '700', color: '#92400e', background: '#fef3c7', padding: '2px 7px', borderRadius: '999px' }}>
                    ⏳ Pending Approval
                  </span>
                )}
                {disc > 0 && (
                  <span style={{ fontSize: '10px', fontWeight: '700', color: '#1b7a46', background: '#e8f5e9', padding: '2px 7px', borderRadius: '999px' }}>
                    Disc: -{money(disc)}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              style={s.actionMenuItem}
              onClick={() => { setOpenMenu(null); setQrOrder(o); }}
            >
              🔍 {isBatch ? `View QRs (${row.orders.length} days)` : 'View QR'}
            </button>

            {allApproved ? (
              <button
                type="button"
                style={{ ...s.actionMenuItem, color: '#1b7a46', fontWeight: '700' }}
                onClick={() => { setOpenMenu(null); downloadInvoice(o); }}
              >
                📄 {isBatch ? `Download Invoice (${row.orders.length}d)` : 'Download Invoice'}
              </button>
            ) : isSuperAdmin ? (
              allGenerated ? (
                <>
                  <button
                    type="button"
                    disabled={approvingId === o.id}
                    style={{ ...s.actionMenuItem, color: '#1b7a46', fontWeight: '700' }}
                    onClick={() => { setOpenMenu(null); approveInvoice(o); }}
                  >
                    {approvingId === o.id ? 'Approving...' : '✅ Approve Invoice'}
                  </button>
                  <button
                    type="button"
                    style={s.actionMenuItem}
                    onClick={() => { setOpenMenu(null); downloadInvoice(o); }}
                  >
                    📄 {isBatch ? `Preview Invoice (${row.orders.length}d)` : 'Preview Invoice'}
                  </button>
                  <button
                    type="button"
                    style={{ ...s.actionMenuItem, color: '#b45309' }}
                    onClick={() => { setOpenMenu(null); openGenerateInvoice(o); }}
                  >
                    ✏️ Edit Discount / Invoice
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  style={{ ...s.actionMenuItem, color: '#b45309', fontWeight: '700' }}
                  onClick={() => { setOpenMenu(null); openGenerateInvoice(o); }}
                >
                  🧾 Generate Invoice
                </button>
              )
            ) : (
              <div style={{ ...s.actionMenuItem, color: '#92400e', cursor: 'default', fontSize: '12px' }}>
                ⏳ Waiting for Super Admin approval
              </div>
            )}
          </div>
        );
      })()}

      {qrOrder && (() => {
        const siblings = qrOrder.batch_id
          ? orders
              .filter((x) => x.batch_id === qrOrder.batch_id)
              .sort((a, b) => String(a.order_date).localeCompare(String(b.order_date)) || a.id - b.id)
          : [];
        return (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <h2 style={s.cardTitle}>🔍 Collection QR — {qrOrder.bill_number}</h2>
            {siblings.length > 1 && (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'center', marginBottom: '10px' }}>
                {siblings.map((sib) => (
                  <button
                    key={sib.id}
                    type="button"
                    onClick={() => setQrOrder(sib)}
                    style={sib.id === qrOrder.id ? s.chipActive : s.chip}
                  >
                    {fmtDate(sib.order_date).replace(/ \d{4}$/, '')}
                  </button>
                ))}
              </div>
            )}
            <p style={{ fontSize: '13px', color: '#154d55', marginBottom: '14px' }}>
              Show this QR at the Kitchen Counter on <strong>{fmtDate(qrOrder.order_date)}</strong> ({qrOrder.order_time})
            </p>
            <div style={s.qrWrap}>
              <QRCodeSVG
                value={JSON.stringify({ type: 'admin_order', token: qrOrder.qr_token, date: qrOrder.order_date })}
                size={210}
              />
            </div>
            <div style={{ textAlign: 'left', marginTop: '14px', fontSize: '13px', color: '#0e3b43' }}>
              <div><strong>Category:</strong> {qrOrder.order_category || 'Client'}</div>
              <div><strong>{qrOrder.order_category === 'Project' ? 'Project' : 'Client'}:</strong> {qrOrder.client_name}</div>
              {!!qrOrder.member_name && <div><strong>Member:</strong> {qrOrder.member_name}</div>}
              <div><strong>Food Type:</strong> {qrOrder.food_type || '-'} · <strong>Count:</strong> {qrOrder.quantity_count || 1}</div>
              {(qrOrder.admin_name || qrOrder.admin_pis || qrOrder.admin_phone) && (
                <div>
                  <strong>Admin:</strong> {[qrOrder.admin_name, qrOrder.admin_pis, qrOrder.admin_phone].filter(Boolean).join(' · ')}
                </div>
              )}
              <div><strong>Total:</strong> {money(getOrderTotal(qrOrder))}</div>
              <div><strong>Items:</strong> {(qrOrder.items || []).map((i) => `${i.item_name} ×${i.quantity}`).join(', ')}</div>
            </div>
            <div style={{ display: 'flex', gap: '10px', marginTop: '18px' }}>
              <button type="button" style={s.cancelBtn} onClick={() => setQrOrder(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
        );
      })()}
      {invoiceModal && (() => {
        const { order: mOrder, batchOrders: mBatch, subtotal } = invoiceModal;
        const { discountValue: dVal, discountAmount } = calcDiscount(subtotal, discountType, discountValue);
        const grandTotal = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));
        return (
          <div style={s.modal}>
            <div style={{ ...s.modalContent, maxWidth: '520px', textAlign: 'left' }}>
              <h2 style={{ ...s.cardTitle, textAlign: 'center' }}>
                🧾 Generate &amp; Preview Invoice — {mOrder.bill_number}
              </h2>
              <div style={{ fontSize: '13px', color: '#154d55', background: '#f5fafb', padding: '10px 12px', borderRadius: '10px', border: '1px solid #d5e8eb', marginBottom: '12px' }}>
                <div><strong>Client / Project:</strong> {mOrder.client_name} ({mOrder.order_category || 'Client'})</div>
                <div>
                  <strong>Schedule:</strong>{' '}
                  {mBatch.length > 1
                    ? `${fmtDate(mBatch[0].order_date)} – ${fmtDate(mBatch[mBatch.length - 1].order_date)} (${mBatch.length} days)`
                    : fmtDate(mOrder.order_date)}
                </div>
              </div>

              <div style={s.row2}>
                <div style={{ flex: 1 }}>
                  <label style={s.label}>Client Discount Type</label>
                  <select
                    style={{ ...s.input, background: 'white' }}
                    value={discountType}
                    onChange={(e) => {
                      setDiscountType(e.target.value);
                      if (e.target.value === 'none') setDiscountValue('');
                    }}
                  >
                    <option value="none">No Discount</option>
                    <option value="percent">Percentage (%)</option>
                    <option value="amount">Fixed Amount (₹)</option>
                  </select>
                </div>
                {discountType !== 'none' && (
                  <div style={{ flex: 1 }}>
                    <label style={s.label}>
                      {discountType === 'percent' ? 'Discount (%)' : 'Discount (₹)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={discountType === 'percent' ? 100 : subtotal}
                      step="0.01"
                      style={s.input}
                      placeholder={discountType === 'percent' ? 'e.g. 10' : 'e.g. 200'}
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div style={{ ...s.summaryBox, marginTop: '14px' }}>
                <div style={s.summaryRow}>
                  <span>Subtotal</span>
                  <strong>{money(subtotal)}</strong>
                </div>
                {discountAmount > 0 && (
                  <div style={{ ...s.summaryRow, color: '#1b7a46' }}>
                    <span>
                      Client Discount{discountType === 'percent' ? ` (${dVal}%)` : ''}
                    </span>
                    <strong>- {money(discountAmount)}</strong>
                  </div>
                )}
                <div style={s.summaryTotal}>
                  <span>Grand Total</span>
                  <span>{money(grandTotal)}</span>
                </div>
                <div style={{ fontSize: '11px', fontStyle: 'italic', color: '#4c757d', marginTop: '6px' }}>
                  {amountInWords(grandTotal)} only /-
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  style={{ ...s.actionBtn, flex: 1, padding: '11px', background: '#154d55' }}
                  onClick={() => downloadInvoice(mOrder, { type: discountType, value: discountValue })}
                >
                  👁️ Preview PDF
                </button>
                <button
                  type="button"
                  disabled={approvingId === mOrder.id}
                  style={{ ...s.primaryBtn, flex: 2, opacity: approvingId === mOrder.id ? 0.6 : 1 }}
                  onClick={() => generateInvoice(mOrder, discountType, discountValue)}
                >
                  {approvingId === mOrder.id ? 'Generating...' : '🧾 Generate Invoice'}
                </button>
              </div>
              <button
                type="button"
                style={{ ...s.cancelBtn, marginTop: '8px' }}
                onClick={() => setInvoiceModal(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

const s = {
  container: { minHeight: '100vh', background: '#edf5f6' },
  header: {
    background: 'linear-gradient(145deg, #0b2d33 0%, #154d55 52%, #237882 100%)',
    padding: '16px 24px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
  },
  headerBrand: { display: 'flex', alignItems: 'center', gap: '14px' },
  logoBadge: { background: '#fff', borderRadius: '12px', padding: '5px 11px', display: 'inline-flex', alignItems: 'center' },
  logoImg: { height: '32px', width: 'auto', display: 'block', objectFit: 'contain' },
  headerKicker: { margin: '0 0 2px', fontSize: '11px', fontWeight: '700', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#b6e2e6' },
  headerTitle: { margin: 0, fontSize: '20px', color: 'white', fontWeight: '700' },
  backBtn: { padding: '9px 16px', background: 'rgba(255,255,255,0.14)', color: 'white', border: '1px solid rgba(255,255,255,0.28)', borderRadius: '10px', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  tabs: { display: 'flex', gap: '10px', padding: '14px 24px', background: 'white', borderBottom: '1px solid #d5e8eb' },
  tab: { padding: '9px 18px', borderRadius: '999px', border: '1px solid #cde2e6', background: '#f5fafb', color: '#154d55', fontSize: '13px', fontWeight: '600', cursor: 'pointer' },
  tabActive: { padding: '9px 18px', borderRadius: '999px', border: 'none', background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)', color: 'white', fontSize: '13px', fontWeight: '700', cursor: 'pointer' },
  body: { padding: '24px', maxWidth: '1350px', margin: '0 auto' },
  formGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '20px', alignItems: 'start' },
  card: { background: 'white', border: '1px solid #d5e8eb', borderRadius: '16px', padding: '22px', boxShadow: '0 6px 18px rgba(11,45,51,0.06)' },
  cardTitle: { margin: '0 0 14px', fontSize: '17px', fontWeight: '700', color: '#0e3b43' },
  label: { display: 'block', fontSize: '12px', fontWeight: '700', color: '#154d55', marginBottom: '6px', marginTop: '10px', textTransform: 'uppercase' },
  input: { width: '100%', padding: '10px 12px', border: '1.5px solid #cde2e6', borderRadius: '9px', fontSize: '14px', color: '#0e3b43', boxSizing: 'border-box' },
  select: {
    width: '100%',
    padding: '10px 36px 10px 12px',
    border: '1.5px solid #cde2e6',
    borderRadius: '9px',
    fontSize: '14px',
    color: '#0e3b43',
    boxSizing: 'border-box',
    backgroundColor: 'white',
    backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23154d55' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")",
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 12px center',
    backgroundSize: '16px 16px',
    appearance: 'none',
    WebkitAppearance: 'none',
    cursor: 'pointer',
  },
  row2: { display: 'flex', gap: '12px' },
  chip: { padding: '6px 12px', borderRadius: '999px', border: '1px solid #cde2e6', background: '#f5fafb', color: '#154d55', fontSize: '12px', fontWeight: '600', cursor: 'pointer' },
  chipActive: { padding: '6px 12px', borderRadius: '999px', border: '1px solid #1b656e', background: '#1b656e', color: 'white', fontSize: '12px', fontWeight: '700', cursor: 'pointer' },
  chipDisabled: { padding: '6px 12px', borderRadius: '999px', border: '1px solid #d5e8eb', background: '#eef4f5', color: '#78909c', fontSize: '12px', fontWeight: '600', cursor: 'not-allowed', opacity: 0.6 },
  rangeHint: { marginTop: '10px', padding: '10px 12px', background: '#eaf5f6', border: '1px solid #cde2e6', borderRadius: '10px', fontSize: '12px', fontWeight: '600', color: '#154d55' },
  dayCardsGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: '6px', marginTop: '8px' },
  dayCardActive: { display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '6px 4px', borderRadius: '8px', border: '1.5px solid #1b656e', background: '#1b656e', color: 'white', cursor: 'pointer' },
  dayCardOff: { display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '6px 4px', borderRadius: '8px', border: '1.5px dashed #b0c9ce', background: 'white', color: '#78909c', textDecoration: 'line-through', cursor: 'pointer' },
  summaryBox: { background: '#f5fafb', border: '1px solid #d5e8eb', borderRadius: '12px', padding: '14px', marginTop: '16px', marginBottom: '14px' },
  summaryRow: { display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#154d55', marginBottom: '6px' },
  summaryTotal: { display: 'flex', justifyContent: 'space-between', fontSize: '17px', fontWeight: '800', color: '#0e3b43', borderTop: '1px solid #cde2e6', paddingTop: '8px' },
  primaryBtn: { width: '100%', padding: '12px', background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)', color: 'white', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: '700', cursor: 'pointer' },
  cancelBtn: { width: '100%', padding: '12px', background: 'white', color: '#154d55', border: '1.5px solid #1b656e', borderRadius: '10px', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  menuList: { maxHeight: '460px', overflowY: 'auto', border: '1px solid #d5e8eb', borderRadius: '12px' },
  menuRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid #e6f1f3' },
  menuName: { fontSize: '14px', fontWeight: '600', color: '#0e3b43' },
  menuMeta: { fontSize: '12px', color: '#4c757d' },
  qtyWrap: { display: 'flex', alignItems: 'center', gap: '8px' },
  qtyBtn: { width: '30px', height: '30px', borderRadius: '8px', border: '1px solid #cde2e6', background: '#f5fafb', color: '#0e3b43', fontWeight: '700', cursor: 'pointer' },
  qtyVal: { minWidth: '20px', textAlign: 'center', fontWeight: '700', color: '#0e3b43' },
  statsGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginBottom: '18px' },
  statCard: { background: 'white', border: '1px solid #d5e8eb', borderRadius: '14px', padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: '4px' },
  statLabel: { fontSize: '12px', fontWeight: '600', color: '#4c757d', textTransform: 'uppercase' },
  statValue: { fontSize: '24px', fontWeight: '800', color: '#0e3b43' },
  toolbar: { display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '16px' },
  searchInput: { flex: '1 1 220px', padding: '10px 12px', borderRadius: '9px', border: '1.5px solid #cde2e6', fontSize: '14px' },
  filterSelect: { padding: '10px 12px', borderRadius: '9px', border: '1.5px solid #cde2e6', fontSize: '14px', background: 'white' },
  filterInput: { padding: '9px 12px', borderRadius: '9px', border: '1.5px solid #cde2e6', fontSize: '14px', background: 'white' },
  excelBtn: { padding: '10px 16px', background: '#1b7a46', color: 'white', border: 'none', borderRadius: '9px', fontSize: '13px', fontWeight: '700', cursor: 'pointer' },
  tableWrap: { overflowX: 'auto', background: 'white', borderRadius: '16px', border: '1px solid #d5e8eb' },
  table: { width: '100%', borderCollapse: 'collapse' },
  tableHeader: { background: 'linear-gradient(135deg, #154d55 0%, #247b84 100%)' },
  th: { padding: '13px 16px', textAlign: 'left', color: 'white', fontWeight: '700', fontSize: '12px', textTransform: 'uppercase' },
  tr: { borderBottom: '1px solid #e6f1f3' },
  td: { padding: '12px 16px', fontSize: '13px', color: '#0e3b43', verticalAlign: 'middle' },
  badge: { padding: '4px 10px', borderRadius: '999px', color: 'white', fontSize: '11px', fontWeight: '700', textTransform: 'uppercase' },
  actionBtn: { padding: '6px 11px', background: '#1b656e', color: 'white', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' },
  menuDotBtn: { width: '34px', height: '34px', borderRadius: '8px', border: '1px solid #cde2e6', background: '#f5fafb', color: '#0e3b43', fontSize: '18px', fontWeight: '700', lineHeight: 1, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' },
  actionMenu: { position: 'fixed', zIndex: 200, width: '240px', background: 'white', borderRadius: '12px', border: '1px solid #cde2e6', boxShadow: '0 12px 32px rgba(11, 45, 51, 0.18)', overflow: 'hidden', textAlign: 'left' },
  actionMenuHeader: { padding: '10px 14px', background: '#f5fafb', borderBottom: '1px solid #e6f1f3' },
  actionMenuItem: { width: '100%', padding: '10px 14px', background: 'white', border: 'none', borderBottom: '1px solid #f0f6f7', textAlign: 'left', fontSize: '13px', fontWeight: '600', color: '#0e3b43', cursor: 'pointer', display: 'block' },
  empty: { padding: '48px', textAlign: 'center', background: 'white', borderRadius: '16px', border: '1px solid #d5e8eb', color: '#4c757d' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(9,36,41,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' },
  modalContent: { background: 'white', borderRadius: '18px', padding: '28px', width: '100%', maxWidth: '420px', textAlign: 'center' },
  qrWrap: { display: 'inline-block', padding: '14px', background: '#f5fafb', borderRadius: '14px', border: '1px solid #d5e8eb' },
};
