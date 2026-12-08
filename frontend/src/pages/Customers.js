import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export default function Customers() {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    API.get('/customers').then(res => {
      setCustomers(res.data);
      setLoading(false);
    });
  }, []);

  const filtered = customers.filter(c =>
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.email?.toLowerCase().includes(search.toLowerCase()) ||
    c.phone?.includes(search)
  );

  const exportExcel = () => {
    const data = filtered.map(c => ({
      'Name': c.name,
      'Email': c.email || '-',
      'Phone': c.phone || '-',
      'Total Orders': c.total_orders,
      'Total Spent (₹)': parseFloat(c.total_spent).toFixed(2),
      'Last Order': c.last_order_date ? new Date(c.last_order_date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '-',
      'Registered': new Date(c.registered_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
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
      body: filtered.map(c => [
        c.name,
        c.email || '-',
        c.phone || '-',
        c.total_orders,
        parseFloat(c.total_spent).toFixed(2),
        new Date(c.registered_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }),
      ]),
      headStyles: { fillColor: [2, 69, 122] },
      alternateRowStyles: { fillColor: [214, 235, 238] },
    });
    doc.save('Pavin_Cafeteria_Customers.pdf');
  };

  if (loading) return <div style={s.loading}>Loading customers...</div>;

  return (
    <div style={s.container}>
      <div style={s.header}>
        <h1 style={s.headerTitle}>👥 Customers</h1>
        <div style={s.headerRight}>
          <button style={s.backBtn} onClick={() => navigate('/admin')}>← Admin</button>
        </div>
      </div>

      <div style={s.toolbar}>
        <div style={s.stats}>
          <div style={s.statChip}>Total: {customers.length} customers</div>
          <div style={s.statChip}>
            Total Revenue: ₹{customers.reduce((sum, c) => sum + parseFloat(c.total_spent || 0), 0).toFixed(0)}
          </div>
        </div>
        <div style={s.toolbarRight}>
          <input
            style={s.search}
            placeholder="Search by name, email or phone..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <button style={s.excelBtn} onClick={exportExcel}>📊 Export Excel</button>
          <button style={s.pdfBtn} onClick={exportPDF}>📄 Export PDF</button>
        </div>
      </div>

      <div style={s.body}>
        <table style={s.table}>
          <thead>
            <tr style={s.tableHeader}>
              <th style={s.th}>#</th>
              <th style={s.th}>Name</th>
              <th style={s.th}>Email</th>
              <th style={s.th}>Phone</th>
              <th style={s.th}>Total Orders</th>
              <th style={s.th}>Total Spent</th>
              <th style={s.th}>Last Order</th>
              <th style={s.th}>Registered</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c, index) => (
              <tr key={c.id} style={s.tr}>
                <td style={s.td}>{index + 1}</td>
                <td style={s.td}><strong>{c.name}</strong></td>
                <td style={s.td}>{c.email || '-'}</td>
                <td style={s.td}>{c.phone || '-'}</td>
                <td style={s.td}>
                  <span style={s.orderBadge}>{c.total_orders} orders</span>
                </td>
                <td style={s.td}>
                  <strong style={s.amount}>₹{parseFloat(c.total_spent).toFixed(0)}</strong>
                </td>
                <td style={s.td}>
                  {c.last_order_date ? new Date(c.last_order_date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '-'}
                </td>
                <td style={s.td}>{new Date(c.registered_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {filtered.length === 0 && (
          <div style={s.empty}>
            <p style={s.emptyText}>No customers found</p>
          </div>
        )}
      </div>
    </div>
  );
}

const s = {
  container: { minHeight: '100vh', background: '#D6EBEE' },
  loading: { display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' },
  header: { background: '#001B48', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { fontSize: '22px', color: 'white', fontWeight: 'bold' },
  headerRight: { display: 'flex', gap: '10px' },
  backBtn: { padding: '8px 16px', background: 'rgba(255,255,255,0.15)', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' },
  toolbar: { background: 'white', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #D6EBEE', flexWrap: 'wrap', gap: '12px' },
  stats: { display: 'flex', gap: '12px' },
  statChip: { background: '#D6EBEE', color: '#02457A', padding: '6px 14px', borderRadius: '20px', fontSize: '13px', fontWeight: '600' },
  toolbarRight: { display: 'flex', gap: '10px', alignItems: 'center' },
  search: { padding: '8px 14px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '14px', width: '260px', color: '#001B48' },
  excelBtn: { padding: '8px 16px', background: '#4caf50', color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  pdfBtn: { padding: '8px 16px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  body: { padding: '24px', overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', background: 'white', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  tableHeader: { background: '#02457A' },
  th: { padding: '14px 16px', textAlign: 'left', color: 'white', fontWeight: 'bold', fontSize: '13px', whiteSpace: 'nowrap' },
  tr: { borderBottom: '1px solid #D6EBEE' },
  td: { padding: '14px 16px', fontSize: '13px', color: '#001B48', whiteSpace: 'nowrap' },
  orderBadge: { background: '#D6EBEE', color: '#02457A', padding: '3px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' },
  amount: { color: '#02457A', fontSize: '14px' },
  empty: { textAlign: 'center', padding: '40px' },
  emptyText: { color: '#97CADB', fontSize: '16px' },
};