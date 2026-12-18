import React, { useState, useEffect, useCallback } from 'react';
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

const fmtDate = (d) => {
  if (!d) return '-';
  const dt = new Date(String(d).slice(0, 10) + 'T00:00:00');
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const money = (n) => `₹${Number(n || 0).toFixed(2)}`;

export default function AdminOrders() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('create'); // 'create' | 'list'
  const [menuItems, setMenuItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);

  // Create form state
  const [orderCategory, setOrderCategory] = useState('Client'); // 'Client' | 'Project'
  const [clientName, setClientName] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [foodType, setFoodType] = useState('Lunch');
  const [quantityCount, setQuantityCount] = useState('1');
  const [adminName, setAdminName] = useState('');
  const [adminPis, setAdminPis] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [orderDate, setOrderDate] = useState(todayStr());
  const [orderTime, setOrderTime] = useState('12:30');
  const [notes, setNotes] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [cart, setCart] = useState({}); // { [menu_item_id]: quantity }
  const [submitting, setSubmitting] = useState(false);

  // List filters & QR modal
  const [statusFilter, setStatusFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [qrOrder, setQrOrder] = useState(null);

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

  const perSetTotal = selectedItems.reduce((sum, i) => sum + Number(i.price) * i.quantity, 0);
  const parsedQtyCount = Math.max(1, parseInt(quantityCount, 10) || 1);
  const orderTotal = perSetTotal * parsedQtyCount;
  const nameLabel = orderCategory === 'Project' ? 'Project Name' : 'Client Name';

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!clientName.trim() || !memberName.trim()) {
      return toast.error(`Enter both ${nameLabel} and Member Name`);
    }
    if (!quantityCount || parseInt(quantityCount, 10) < 1) {
      return toast.error('Total Quantity Count must be at least 1');
    }
    if (!orderDate || !orderTime.trim()) {
      return toast.error('Select Order Date and Time');
    }
    if (selectedItems.length === 0) {
      return toast.error('Select at least one menu item');
    }
    setSubmitting(true);
    try {
      const res = await API.post('/orders/admin-orders', {
        order_category: orderCategory,
        client_name: clientName.trim(),
        member_name: memberName.trim(),
        member_phone: memberPhone.trim(),
        food_type: foodType,
        quantity_count: parsedQtyCount,
        admin_name: adminName.trim(),
        admin_pis: adminPis.trim(),
        admin_phone: adminPhone.trim(),
        order_date: orderDate,
        order_time: orderTime.trim(),
        notes: notes.trim(),
        items: selectedItems.map((i) => ({ menu_item_id: i.id, quantity: i.quantity })),
      });
      toast.success(`Admin Order ${res.data.order.bill_number} created!`);
      setQrOrder({ ...res.data.order, items: res.data.items });
      setOrderCategory('Client');
      setClientName('');
      setMemberName('');
      setMemberPhone('');
      setFoodType('Lunch');
      setQuantityCount('1');
      setAdminName('');
      setAdminPis('');
      setAdminPhone('');
      setNotes('');
      setCart({});
      setTab('list');
      loadOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create admin order');
    } finally {
      setSubmitting(false);
    }
  };

  const downloadInvoice = (order) => {
    const doc = new jsPDF();
    const category = order.order_category || 'Client';
    const qtyCount = Number(order.quantity_count || 1);
    doc.setFontSize(18);
    doc.setTextColor(14, 59, 67);
    doc.text('Pavin Cafeteria', 105, 18, { align: 'center' });
    doc.setFontSize(11);
    doc.setTextColor(27, 101, 110);
    doc.text('Admin Order Invoice', 105, 25, { align: 'center' });

    doc.setFontSize(10);
    doc.setTextColor(14, 59, 67);
    doc.text(`Bill No: ${order.bill_number}`, 14, 38);
    doc.text(`Status: ${String(order.status || '').toUpperCase()}`, 140, 38);
    doc.text(`Category: ${category}`, 14, 45);
    doc.text(`Food Type: ${order.food_type || '-'}`, 140, 45);
    doc.text(`${category} Name: ${order.client_name}`, 14, 52);
    doc.text(`Total Qty Count: ${qtyCount}`, 140, 52);
    doc.text(`Member: ${order.member_name}${order.member_phone ? ` (${order.member_phone})` : ''}`, 14, 59);
    doc.text(`Scheduled: ${fmtDate(order.order_date)} at ${order.order_time}`, 14, 66);
    let nextY = 73;
    if (order.admin_name || order.admin_pis || order.admin_phone) {
      const adminParts = [
        order.admin_name || '',
        order.admin_pis ? `PIS: ${order.admin_pis}` : '',
        order.admin_phone ? `Ph: ${order.admin_phone}` : '',
      ].filter(Boolean).join(' | ');
      doc.text(`Admin Details: ${adminParts}`, 14, nextY);
      nextY += 7;
    }
    if (order.collected_at) {
      doc.text(
        `Collected At: ${new Date(order.collected_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`,
        14,
        nextY
      );
      nextY += 7;
    }
    if (order.notes) {
      doc.text(`Notes: ${order.notes}`, 14, nextY);
      nextY += 7;
    }

    const startY = nextY;
    autoTable(doc, {
      startY,
      head: [['Item', 'Qty (Per Set)', 'Price', 'Set Subtotal']],
      body: (order.items || []).map((it) => [
        it.item_name,
        it.quantity,
        money(it.price),
        money(Number(it.price) * Number(it.quantity)),
      ]),
      headStyles: { fillColor: [21, 77, 85] },
      alternateRowStyles: { fillColor: [237, 245, 246] },
    });

    const finalY = (doc.lastAutoTable?.finalY || startY) + 10;
    doc.setFontSize(12);
    doc.setTextColor(14, 59, 67);
    doc.text(
      qtyCount > 1
        ? `Grand Total (×${qtyCount} sets): ${money(order.total_amount)}`
        : `Grand Total: ${money(order.total_amount)}`,
      14,
      finalY
    );

    doc.setFontSize(9);
    doc.setTextColor(110, 110, 110);
    doc.text(`Generated on ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`, 14, finalY + 10);
    doc.save(`Admin_Order_${order.bill_number}.pdf`);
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
      'Total Qty Count': Number(o.quantity_count || 1),
      'Admin Name': o.admin_name || '-',
      'Admin PIS': o.admin_pis || '-',
      'Admin Contact': o.admin_phone || '-',
      'Order Date': o.order_date,
      'Order Time': o.order_time,
      Items: (o.items || []).map((i) => `${i.item_name} x${i.quantity}`).join(', '),
      'Total (₹)': Number(o.total_amount).toFixed(2),
      Status: o.status,
      'Collected At': o.collected_at ? new Date(o.collected_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '-',
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Admin Orders');
    XLSX.writeFile(wb, `Admin_Orders_Report_${todayStr()}.xlsx`);
  };

  const filteredMenu = menuItems.filter((m) =>
    !itemSearch.trim() ||
    m.name.toLowerCase().includes(itemSearch.trim().toLowerCase()) ||
    (m.category || '').toLowerCase().includes(itemSearch.trim().toLowerCase())
  );

  const collectedOrders = filteredOrders.filter((o) => o.status === 'collected');
  const pendingOrders = filteredOrders.filter((o) => o.status === 'pending');
  const collectedValue = collectedOrders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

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
        <button style={s.backBtn} onClick={() => navigate('/admin')}>← Admin</button>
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
                  style={{ ...s.input, background: 'white' }}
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

                <label style={s.label}>Member / Recipient Name *</label>
                <input
                  style={s.input}
                  placeholder="e.g. Vignesh / Guest"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  required
                />

                <label style={s.label}>Phone (Optional)</label>
                <input
                  style={s.input}
                  placeholder="10-digit mobile"
                  value={memberPhone}
                  onChange={(e) => setMemberPhone(e.target.value)}
                />

                <div style={s.row2}>
                  <div style={{ flex: 1 }}>
                    <label style={s.label}>Food Type *</label>
                    <select
                      style={{ ...s.input, background: 'white' }}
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
                    <label style={s.label}>Total Quantity Count *</label>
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

                <div style={s.row2}>
                  <div style={{ flex: 1 }}>
                    <label style={s.label}>Order Date *</label>
                    <input
                      type="date"
                      style={s.input}
                      value={orderDate}
                      min={todayStr()}
                      onChange={(e) => setOrderDate(e.target.value)}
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

                <label style={s.label}>Notes (Optional)</label>
                <textarea
                  style={{ ...s.input, minHeight: '70px' }}
                  placeholder="Special instructions or event details..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div style={s.card}>
                <h2 style={s.cardTitle}>2. Admin Details</h2>

                <label style={s.label}>Name</label>
                <input
                  style={s.input}
                  placeholder="Enter admin name"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                />

                <div style={s.row2}>
                  <div style={{ flex: 1 }}>
                    <label style={s.label}>PIS</label>
                    <input
                      style={s.input}
                      placeholder="e.g. PIS04444"
                      value={adminPis}
                      onChange={(e) => setAdminPis(e.target.value)}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={s.label}>Contact Number</label>
                    <input
                      style={s.input}
                      placeholder="10-digit mobile"
                      value={adminPhone}
                      onChange={(e) => setAdminPhone(e.target.value)}
                    />
                  </div>
                </div>

                <div style={s.summaryBox}>
                  <div style={s.summaryRow}>
                    <span>Selected Items (per set)</span>
                    <strong>{selectedItems.reduce((a, b) => a + b.quantity, 0)} ({money(perSetTotal)})</strong>
                  </div>
                  <div style={s.summaryRow}>
                    <span>Total Quantity Count</span>
                    <strong>× {parsedQtyCount}</strong>
                  </div>
                  <div style={s.summaryTotal}>
                    <span>Total Amount</span>
                    <span>{money(orderTotal)}</span>
                  </div>
                </div>

                <button type="submit" disabled={submitting} style={{ ...s.primaryBtn, opacity: submitting ? 0.6 : 1 }}>
                  {submitting ? 'Creating Order...' : 'Create Order & Generate QR'}
                </button>
              </div>
            </div>

            <div style={s.card}>
              <h2 style={s.cardTitle}>3. Select Food Items</h2>
              <input
                style={{ ...s.input, marginBottom: '12px' }}
                placeholder="Search menu items by name or category..."
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
              />
              <div style={s.menuList}>
                {filteredMenu.map((item) => {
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
                    {filteredOrders.map((o) => (
                      <tr key={o.id} style={s.tr}>
                        <td style={s.td}><strong>{o.bill_number}</strong></td>
                        <td style={s.td}>
                          <span style={{ fontSize: '10px', fontWeight: '700', color: '#1b656e', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            {o.order_category || 'Client'}
                          </span>
                          <div><strong>{o.client_name}</strong></div>
                          <div style={{ fontSize: '12px', color: '#4c757d' }}>{o.member_name}</div>
                        </td>
                        <td style={s.td}>
                          <div><strong>{o.food_type || '-'}</strong></div>
                          <div style={{ fontSize: '12px', color: '#1b656e', fontWeight: '700' }}>
                            Qty Count: ×{o.quantity_count || 1}
                          </div>
                        </td>
                        <td style={s.td}>
                          {fmtDate(o.order_date)}<br />
                          <span style={{ fontSize: '12px', color: '#1b656e' }}>{o.order_time}</span>
                        </td>
                        <td style={s.td}>
                          {(o.items || []).map((i) => `${i.item_name} ×${i.quantity}`).join(', ')}
                        </td>
                        <td style={s.td}><strong>{money(o.total_amount)}</strong></td>
                        <td style={s.td}>
                          <span style={{
                            ...s.badge,
                            background: o.status === 'collected' ? '#1b7a46' : o.status === 'cancelled' ? '#c62828' : '#e65100',
                          }}>
                            {o.status}
                          </span>
                        </td>
                        <td style={s.td}>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            <button type="button" style={s.actionBtn} onClick={() => setQrOrder(o)}>
                              🔍 QR
                            </button>
                            <button
                              type="button"
                              style={{ ...s.actionBtn, background: o.status === 'collected' ? '#1b7a46' : '#4c757d' }}
                              onClick={() => downloadInvoice(o)}
                            >
                              📄 Invoice
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {qrOrder && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <h2 style={s.cardTitle}>🔍 Collection QR — {qrOrder.bill_number}</h2>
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
              <div><strong>Member:</strong> {qrOrder.member_name}</div>
              <div><strong>Food Type:</strong> {qrOrder.food_type || '-'} · <strong>Qty Count:</strong> ×{qrOrder.quantity_count || 1}</div>
              {(qrOrder.admin_name || qrOrder.admin_pis || qrOrder.admin_phone) && (
                <div>
                  <strong>Admin:</strong> {[qrOrder.admin_name, qrOrder.admin_pis, qrOrder.admin_phone].filter(Boolean).join(' · ')}
                </div>
              )}
              <div><strong>Total:</strong> {money(qrOrder.total_amount)}</div>
              <div><strong>Items:</strong> {(qrOrder.items || []).map((i) => `${i.item_name} ×${i.quantity}`).join(', ')}</div>
            </div>
            <div style={{ display: 'flex', gap: '10px', marginTop: '18px' }}>
              <button type="button" style={s.primaryBtn} onClick={() => downloadInvoice(qrOrder)}>
                📄 Download Invoice
              </button>
              <button type="button" style={s.cancelBtn} onClick={() => setQrOrder(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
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
  row2: { display: 'flex', gap: '12px' },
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
  empty: { padding: '48px', textAlign: 'center', background: 'white', borderRadius: '16px', border: '1px solid #d5e8eb', color: '#4c757d' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(9,36,41,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' },
  modalContent: { background: 'white', borderRadius: '18px', padding: '28px', width: '100%', maxWidth: '420px', textAlign: 'center' },
  qrWrap: { display: 'inline-block', padding: '14px', background: '#f5fafb', borderRadius: '14px', border: '1px solid #d5e8eb' },
};
