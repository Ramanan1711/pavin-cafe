import React, { useState, useEffect, useMemo } from 'react';
import API from '../api';
import AdminShell from '../components/AdminShell';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import './Customers.css';

const DownloadIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

const getInitials = (name) =>
  (name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || '?';

export default function Customers() {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // 'all' | 'active' | 'none'
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    API.get('/customers')
      .then((res) => {
        setCustomers(Array.isArray(res.data) ? res.data : []);
      })
      .finally(() => setLoading(false));
  }, []);

  const stats = useMemo(() => {
    const total = customers.length;
    const active = customers.filter((c) => Number(c.total_orders || 0) > 0).length;
    const totalRevenue = customers.reduce((sum, c) => sum + parseFloat(c.total_spent || 0), 0);
    const avgSpend = active > 0 ? totalRevenue / active : 0;
    return { total, active, noOrders: total - active, totalRevenue, avgSpend };
  }, [customers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      const ordersCount = Number(c.total_orders || 0);
      if (filter === 'active' && ordersCount <= 0) return false;
      if (filter === 'none' && ordersCount > 0) return false;
      if (!q) return true;
      return (
        c.name?.toLowerCase().includes(q) ||
        c.email?.toLowerCase().includes(q) ||
        c.phone?.includes(search.trim())
      );
    });
  }, [customers, filter, search]);

  const exportExcel = () => {
    const data = filtered.map((c) => ({
      Name: c.name,
      Email: c.email || '-',
      Phone: c.phone || '-',
      'Total Orders': c.total_orders,
      'Total Spent (₹)': parseFloat(c.total_spent || 0).toFixed(2),
      'Last Order': c.last_order_date
        ? new Date(c.last_order_date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
        : '-',
      Registered: new Date(c.registered_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Customers');
    XLSX.writeFile(wb, 'Pavin_Cafeteria_Customers.xlsx');
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Pavin Cafeteria - Customer Report', 14, 15);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`, 14, 22);
    autoTable(doc, {
      startY: 28,
      head: [['Name', 'Email', 'Phone', 'Orders', 'Spent (₹)', 'Registered']],
      body: filtered.map((c) => [
        c.name,
        c.email || '-',
        c.phone || '-',
        c.total_orders,
        parseFloat(c.total_spent || 0).toFixed(2),
        new Date(c.registered_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
      ]),
      headStyles: { fillColor: [21, 77, 85] },
      alternateRowStyles: { fillColor: [230, 243, 245] },
    });
    doc.save('Pavin_Cafeteria_Customers.pdf');
  };

  const exportButtons = (
    <div className="cu-export-group">
      <button type="button" className="cu-btn-excel" onClick={exportExcel}>
        <DownloadIcon />
        <span>Excel</span>
      </button>
      <button type="button" className="cu-btn-pdf" onClick={exportPDF}>
        <DownloadIcon />
        <span>PDF</span>
      </button>
    </div>
  );

  return (
    <AdminShell title="Customers" flush headerRight={exportButtons}>
      <div className="cu-wrap">
        {loading ? (
          <div className="cu-loading">Loading customer directory...</div>
        ) : (
          <>
            {/* KPI Strip */}
            <section className="cu-kpi-grid" aria-label="Customer metrics">
              <div className="cu-kpi-card">
                <span className="cu-kpi-label">Total Customers</span>
                <span className="cu-kpi-value">{stats.total.toLocaleString('en-IN')}</span>
              </div>
              <div className="cu-kpi-card is-green">
                <span className="cu-kpi-label">Total Revenue</span>
                <span className="cu-kpi-value" style={{ color: '#167a4b' }}>
                  ₹{Math.round(stats.totalRevenue).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="cu-kpi-card is-teal">
                <span className="cu-kpi-label">Active Buyers</span>
                <span className="cu-kpi-value" style={{ color: '#154d55' }}>
                  {stats.active.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="cu-kpi-card">
                <span className="cu-kpi-label">Avg. Spend / Buyer</span>
                <span className="cu-kpi-value">
                  ₹{Math.round(stats.avgSpend).toLocaleString('en-IN')}
                </span>
              </div>
            </section>

            {/* Search & Filter */}
            <div className="cu-toolbar">
              <div className="cu-toolbar-left">
                <div className="cu-search-wrap">
                  <span className="cu-search-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                  </span>
                  <input
                    className="cu-search"
                    placeholder="Search by name, email or phone..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {search && (
                    <button
                      type="button"
                      className="cu-search-clear"
                      onClick={() => setSearch('')}
                      aria-label="Clear search"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="cu-filter-pills">
                  {[
                    { id: 'all', label: 'All', count: stats.total },
                    { id: 'active', label: 'Active Buyers', count: stats.active },
                    { id: 'none', label: 'No Orders', count: stats.noOrders },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`cu-pill ${filter === p.id ? 'is-active' : ''}`}
                      onClick={() => setFilter(p.id)}
                    >
                      <span>{p.label}</span>
                      <span className="cu-pill-count">{p.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="cu-result-meta">
              Showing {filtered.length} of {customers.length} customers
            </div>

            {filtered.length === 0 ? (
              <div className="cu-empty">No customers match your search or filter.</div>
            ) : (
              <div className="cu-table-wrap">
                <table className="cu-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Customer</th>
                      <th>Phone</th>
                      <th>Orders</th>
                      <th>Total Spent</th>
                      <th>Last Order</th>
                      <th>Registered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((c, index) => {
                      const ordersCount = Number(c.total_orders || 0);
                      return (
                        <tr key={c.id}>
                          <td className="cu-index">{index + 1}</td>
                          <td>
                            <div className="cu-identity">
                              <span className="cu-avatar" aria-hidden="true">
                                {getInitials(c.name)}
                              </span>
                              <div>
                                <div className="cu-name">{c.name}</div>
                                <div className="cu-email">{c.email || '—'}</div>
                              </div>
                            </div>
                          </td>
                          <td className="cu-date">{c.phone || '—'}</td>
                          <td>
                            <span className={`cu-order-pill ${ordersCount === 0 ? 'is-zero' : ''}`}>
                              {ordersCount} {ordersCount === 1 ? 'order' : 'orders'}
                            </span>
                          </td>
                          <td className="cu-amount">
                            ₹{parseFloat(c.total_spent || 0).toFixed(0)}
                          </td>
                          <td className="cu-date">
                            {c.last_order_date
                              ? new Date(c.last_order_date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })
                              : '—'}
                          </td>
                          <td className="cu-date">
                            {new Date(c.registered_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}
