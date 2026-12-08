import React, { useState, useEffect, useCallback } from 'react';
import API from '../api';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

// new Date().toISOString().slice(0,10) converts to UTC first, which silently
// returns yesterday's date between midnight and 5:30am IST. Shifting the
// instant forward by the IST offset and reading it back with the UTC getters
// (which never apply another timezone conversion on top) gives the correct
// IST calendar date regardless of the browser's own local timezone.
const todayStr = () => {
  const pad = (n) => String(n).padStart(2, '0');
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}`;
};
const monthStartStr = (d = todayStr()) => `${d.slice(0, 7)}-01`;
const money = (n) => `₹${Number(n || 0).toFixed(2)}`;

// ---------------------------------------------------------------------------
// Export helpers — same jsPDF/autoTable/xlsx conventions and brand colors
// already used for the invoice and customer-list downloads elsewhere in the
// app (Orders.js, Customers.js).
// ---------------------------------------------------------------------------
function exportPDF({ title, subtitle, summaryLines, head, body, filename }) {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.setTextColor(0, 27, 72);
  doc.text(`Pavin Cafeteria - ${title}`, 14, 15);
  doc.setFontSize(10);
  doc.setTextColor(1, 138, 190);
  doc.text(subtitle, 14, 22);

  let y = 30;
  doc.setTextColor(0, 0, 0);
  summaryLines.forEach((line) => {
    doc.text(line, 14, y);
    y += 6;
  });

  autoTable(doc, {
    startY: y + 2,
    head: [head],
    body,
    headStyles: { fillColor: [2, 69, 122] },
    alternateRowStyles: { fillColor: [214, 235, 238] },
  });

  const finalY = (doc.lastAutoTable?.finalY || y + 2) + 10;
  doc.setFontSize(9);
  doc.setTextColor(120, 120, 120);
  doc.text(`Generated on ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`, 14, finalY);
  doc.save(filename);
}

function exportExcel(filename, summaryRows, detailRows) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Detailed Data');
  XLSX.writeFile(wb, filename);
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------
function SummaryCards({ cards }) {
  return (
    <div style={s.cardRow}>
      {cards.map((c) => (
        <div key={c.label} style={s.card}>
          <div style={s.cardLabel}>{c.label}</div>
          <div style={s.cardValue}>{c.value}</div>
        </div>
      ))}
    </div>
  );
}

function BarChart({ data }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div style={s.chart}>
      {data.map((d) => (
        <div key={d.label} style={s.chartCol}>
          <div style={s.chartValue}>{d.value ? money(d.value) : ''}</div>
          <div style={{ ...s.chartBar, height: Math.max(3, (d.value / max) * 110) }} />
          <div style={s.chartLabel}>{d.label}</div>
        </div>
      ))}
    </div>
  );
}

function ExportButtons({ onPDF, onExcel, disabled }) {
  return (
    <div style={s.exportRow}>
      <button style={{ ...s.exportBtn, opacity: disabled ? 0.5 : 1 }} onClick={onPDF} disabled={disabled}>
        📄 Download PDF
      </button>
      <button style={{ ...s.exportBtn, ...s.exportBtnExcel, opacity: disabled ? 0.5 : 1 }} onClick={onExcel} disabled={disabled}>
        📊 Download Excel
      </button>
    </div>
  );
}

function DateField({ label, ...props }) {
  return (
    <label style={s.fieldLabel}>
      {label}
      <input type="date" style={s.dateInput} {...props} />
    </label>
  );
}

// ---------------------------------------------------------------------------
// 1. Daily Sales Report
// ---------------------------------------------------------------------------
function DailyReport() {
  const [date, setDate] = useState(todayStr());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    API.get('/orders/reports/daily', { params: { date } })
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [date]);

  useEffect(() => { load(); }, [load]);

  const rows = data?.orders || [];
  const itemsText = (items) => items.map((i) => `${i.name} x${i.qty}`).join(', ');

  const doExportPDF = () => exportPDF({
    title: 'Daily Sales Report',
    subtitle: `Date: ${date}`,
    summaryLines: [
      `Total Orders: ${data.summary.totalOrders}`,
      `Total Revenue: ${money(data.summary.totalRevenue)}`,
      `Average Order Value: ${money(data.summary.avgOrderValue)}`,
    ],
    head: ['Bill No', 'Customer', 'Items', 'Amount', 'Time', 'Status'],
    body: rows.map((o) => [
      o.bill_number, o.name, itemsText(o.items), money(o.total_amount),
      new Date(o.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }), o.status,
    ]),
    filename: `Daily_Sales_${date}.pdf`,
  });

  const doExportExcel = () => exportExcel(
    `Daily_Sales_${date}.xlsx`,
    [{ Date: date, 'Total Orders': data.summary.totalOrders, 'Total Revenue': data.summary.totalRevenue, 'Avg Order Value': data.summary.avgOrderValue.toFixed(2) }],
    rows.map((o) => ({
      'Bill No': o.bill_number, Customer: o.name, Items: itemsText(o.items),
      'Amount (₹)': o.total_amount, Time: new Date(o.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }), Status: o.status,
    }))
  );

  return (
    <div>
      <div style={s.controlsRow}>
        <DateField label="Date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
        <ExportButtons onPDF={doExportPDF} onExcel={doExportExcel} disabled={loading || rows.length === 0} />
      </div>

      {loading ? <div style={s.loading}>Loading report...</div> : (
        <>
          <SummaryCards cards={[
            { label: 'Total Orders', value: data.summary.totalOrders },
            { label: 'Total Revenue', value: money(data.summary.totalRevenue) },
            { label: 'Average Order Value', value: money(data.summary.avgOrderValue) },
          ]} />
          {rows.length === 0 ? <div style={s.empty}>No data for this date.</div> : (
            <table style={s.table}>
              <thead><tr style={s.tableHeader}>
                <th style={s.th}>Bill No</th><th style={s.th}>Customer</th><th style={s.th}>Items</th>
                <th style={s.th}>Amount</th><th style={s.th}>Time</th><th style={s.th}>Status</th>
              </tr></thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id} style={s.tr}>
                    <td style={s.td}>{o.bill_number}</td>
                    <td style={s.td}>{o.name}</td>
                    <td style={s.td}>{itemsText(o.items)}</td>
                    <td style={s.td}>{money(o.total_amount)}</td>
                    <td style={s.td}>{new Date(o.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                    <td style={s.td}>{o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Weekly Sales Report
// ---------------------------------------------------------------------------
function WeeklyReport() {
  const [anyDay, setAnyDay] = useState(todayStr());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    API.get('/orders/reports/weekly', { params: { start: anyDay } })
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [anyDay]);

  useEffect(() => { load(); }, [load]);

  const days = data?.days || [];

  const doExportPDF = () => exportPDF({
    title: 'Weekly Sales Report',
    subtitle: `Week: ${data.start} to ${data.end}`,
    summaryLines: [
      `Total Orders: ${data.summary.totalOrders}`,
      `Total Revenue: ${money(data.summary.totalRevenue)}`,
    ],
    head: ['Date', 'Orders', 'Revenue'],
    body: days.map((d) => [d.date, d.orders_count, money(d.revenue)]),
    filename: `Weekly_Sales_${data.start}.pdf`,
  });

  const doExportExcel = () => exportExcel(
    `Weekly_Sales_${data.start}.xlsx`,
    [{ Week: `${data.start} to ${data.end}`, 'Total Orders': data.summary.totalOrders, 'Total Revenue': data.summary.totalRevenue }],
    days.map((d) => ({ Date: d.date, 'Orders Count': d.orders_count, 'Revenue (₹)': d.revenue }))
  );

  return (
    <div>
      <div style={s.controlsRow}>
        <DateField label="Any day in the week" value={anyDay} onChange={(e) => setAnyDay(e.target.value)} />
        {data && <span style={s.rangeNote}>Showing {data.start} → {data.end}</span>}
        <ExportButtons onPDF={doExportPDF} onExcel={doExportExcel} disabled={loading || days.length === 0} />
      </div>

      {loading ? <div style={s.loading}>Loading report...</div> : (
        <>
          <SummaryCards cards={[
            { label: 'Total Orders', value: data.summary.totalOrders },
            { label: 'Total Revenue', value: money(data.summary.totalRevenue) },
          ]} />
          {data.summary.totalOrders === 0 ? <div style={s.empty}>No data for this week.</div> : (
            <>
              <BarChart data={days.map((d) => ({ label: d.date.slice(5), value: d.revenue }))} />
              <table style={{ ...s.table, marginTop: 16 }}>
                <thead><tr style={s.tableHeader}>
                  <th style={s.th}>Date</th><th style={s.th}>Orders</th><th style={s.th}>Revenue</th>
                </tr></thead>
                <tbody>
                  {days.map((d) => (
                    <tr key={d.date} style={s.tr}>
                      <td style={s.td}>{d.date}</td>
                      <td style={s.td}>{d.orders_count}</td>
                      <td style={s.td}>{money(d.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Monthly Sales Report
// ---------------------------------------------------------------------------
function MonthlyReport() {
  const [month, setMonth] = useState(todayStr().slice(0, 7)); // "YYYY-MM"
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    const [year, m] = month.split('-').map(Number);
    setLoading(true);
    API.get('/orders/reports/monthly', { params: { year, month: m } })
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [month]);

  useEffect(() => { load(); }, [load]);

  const weeks = data?.weeks || [];

  const doExportPDF = () => exportPDF({
    title: 'Monthly Sales Report',
    subtitle: `Month: ${month}`,
    summaryLines: [
      `Total Orders: ${data.summary.totalOrders}`,
      `Total Revenue: ${money(data.summary.totalRevenue)}`,
    ],
    head: ['Week', 'Orders', 'Revenue'],
    body: weeks.map((w) => [w.label, w.orders_count, money(w.revenue)]),
    filename: `Monthly_Sales_${month}.pdf`,
  });

  const doExportExcel = () => exportExcel(
    `Monthly_Sales_${month}.xlsx`,
    [{ Month: month, 'Total Orders': data.summary.totalOrders, 'Total Revenue': data.summary.totalRevenue }],
    weeks.map((w) => ({ Week: w.label, 'Orders Count': w.orders_count, 'Revenue (₹)': w.revenue }))
  );

  return (
    <div>
      <div style={s.controlsRow}>
        <label style={s.fieldLabel}>
          Month
          <input type="month" style={s.dateInput} value={month} max={todayStr().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} />
        </label>
        <ExportButtons onPDF={doExportPDF} onExcel={doExportExcel} disabled={loading || weeks.length === 0} />
      </div>

      {loading ? <div style={s.loading}>Loading report...</div> : (
        <>
          <SummaryCards cards={[
            { label: 'Total Orders', value: data.summary.totalOrders },
            { label: 'Total Revenue', value: money(data.summary.totalRevenue) },
          ]} />
          {weeks.length === 0 ? <div style={s.empty}>No data for this month.</div> : (
            <table style={s.table}>
              <thead><tr style={s.tableHeader}>
                <th style={s.th}>Week</th><th style={s.th}>Orders</th><th style={s.th}>Revenue</th>
              </tr></thead>
              <tbody>
                {weeks.map((w) => (
                  <tr key={w.week_start} style={s.tr}>
                    <td style={s.td}>{w.label}</td>
                    <td style={s.td}>{w.orders_count}</td>
                    <td style={s.td}>{money(w.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Item-wise Sales Report
// ---------------------------------------------------------------------------
function ItemsReport() {
  const [from, setFrom] = useState(monthStartStr());
  const [to, setTo] = useState(todayStr());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    API.get('/orders/reports/items', { params: { from, to } })
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [from, to]);

  useEffect(() => { load(); }, [load]);

  const items = data?.items || [];
  const topItem = items[0]?.name || '-';

  const doExportPDF = () => exportPDF({
    title: 'Item-wise Sales Report',
    subtitle: `From ${from} to ${to}`,
    summaryLines: [
      `Total Quantity Sold: ${data.summary.totalQty}`,
      `Total Revenue: ${money(data.summary.totalRevenue)}`,
      `Top-Selling Item: ${topItem}`,
    ],
    head: ['Item', 'Category', 'Qty Sold', 'Total Revenue', 'Avg Price'],
    body: items.map((i) => [i.name, i.category, i.total_qty, money(i.total_revenue), money(i.avg_price)]),
    filename: `Item_Sales_${from}_to_${to}.pdf`,
  });

  const doExportExcel = () => exportExcel(
    `Item_Sales_${from}_to_${to}.xlsx`,
    [{ 'From': from, 'To': to, 'Total Qty Sold': data.summary.totalQty, 'Total Revenue': data.summary.totalRevenue, 'Top Item': topItem }],
    items.map((i) => ({
      Item: i.name, Category: i.category, 'Quantity Sold': i.total_qty,
      'Total Revenue (₹)': i.total_revenue, 'Avg Price (₹)': i.avg_price.toFixed(2),
    }))
  );

  return (
    <div>
      <div style={s.controlsRow}>
        <DateField label="From" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        <DateField label="To" value={to} max={todayStr()} onChange={(e) => setTo(e.target.value)} />
        <ExportButtons onPDF={doExportPDF} onExcel={doExportExcel} disabled={loading || items.length === 0} />
      </div>

      {loading ? <div style={s.loading}>Loading report...</div> : (
        <>
          <SummaryCards cards={[
            { label: 'Items Sold', value: data.summary.totalQty },
            { label: 'Total Revenue', value: money(data.summary.totalRevenue) },
            { label: 'Top-Selling Item', value: topItem },
          ]} />
          {items.length === 0 ? <div style={s.empty}>No data for this range.</div> : (
            <table style={s.table}>
              <thead><tr style={s.tableHeader}>
                <th style={s.th}>Item</th><th style={s.th}>Category</th><th style={s.th}>Qty Sold</th>
                <th style={s.th}>Total Revenue</th><th style={s.th}>Avg Price</th>
              </tr></thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.name} style={s.tr}>
                    <td style={s.td}>{i.name}</td>
                    <td style={s.td}>{i.category}</td>
                    <td style={s.td}>{i.total_qty}</td>
                    <td style={s.td}>{money(i.total_revenue)}</td>
                    <td style={s.td}>{money(i.avg_price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Meal Plan Report
// ---------------------------------------------------------------------------
function collectionRateColor(rate) {
  if (rate > 80) return '#2e7d32';
  if (rate >= 50) return '#e65100';
  return '#c62828';
}
const dayStatusColors = {
  collected_count: '#2e7d32',
  opted_out_count: '#e65100',
  no_show_count: '#c62828',
};

function MealPlanReport() {
  const [from, setFrom] = useState(monthStartStr());
  const [to, setTo] = useState(todayStr());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    API.get('/orders/reports/meal-plans', { params: { from, to } })
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [from, to]);

  useEffect(() => { load(); }, [load]);

  const summary = data?.subscription_summary;
  const daily = data?.daily_collection || [];
  const optout = data?.optout_summary;
  const perPlan = data?.per_plan_breakdown || [];
  const wallet = data?.wallet_overview;
  const hasData = summary && (summary.total_subscriptions > 0 || daily.length > 0 || perPlan.length > 0);

  const doExportPDF = () => exportPDF({
    title: 'Meal Plan Report',
    subtitle: `From ${from} to ${to}`,
    summaryLines: [
      `Total Subscriptions: ${summary.total_subscriptions}`,
      `Total Revenue: ${money(summary.total_revenue)}`,
      `Total Employee Subsidy: ${money(summary.total_employee_subsidy)}`,
      `Active Plans: ${summary.active_subscriptions}`,
      `Total Opt-outs: ${optout.total_optouts} | Wallet Credited: ${money(optout.total_wallet_credited)}`,
      `Total No-shows: ${optout.total_noshow} | Penalties Charged: ${money(optout.total_penalty_charged)}`,
    ],
    head: ['Plan', 'Dates', 'Subscribers', 'Revenue', 'Subsidy', 'Collected', 'Opt-outs', 'No-shows', 'Rate %'],
    body: perPlan.map((p) => [
      p.plan_name, `${p.start_date} - ${p.end_date}`, p.subscriber_count, money(p.total_revenue),
      money(p.total_employee_subsidy), p.collected_count, p.opted_out_count, p.no_show_count, `${p.collection_rate}%`,
    ]),
    filename: `Meal_Plan_Report_${from}_to_${to}.pdf`,
  });

  const doExportExcel = () => exportExcel(
    `Meal_Plan_Report_${from}_to_${to}.xlsx`,
    [{
      'From': from, 'To': to,
      'Total Subscriptions': summary.total_subscriptions,
      'Total Revenue': summary.total_revenue,
      'Total Wallet Used': summary.total_wallet_used,
      'Total Employee Subsidy': summary.total_employee_subsidy,
      'Active Subscriptions': summary.active_subscriptions,
      'Completed Subscriptions': summary.completed_subscriptions,
      'Total Opt-outs': optout.total_optouts,
      'Wallet Credited': optout.total_wallet_credited,
      'Total No-shows': optout.total_noshow,
      'Penalties Charged': optout.total_penalty_charged,
      'Positive Wallet Balances': wallet.total_positive_balances,
      'Negative Wallet Balances': wallet.total_negative_balances,
      'Users With Negative Balance': wallet.users_with_negative,
    }],
    perPlan.map((p) => ({
      Plan: p.plan_name, 'Start Date': p.start_date, 'End Date': p.end_date,
      Subscribers: p.subscriber_count, 'Revenue (₹)': p.total_revenue, 'Employee Subsidy (₹)': p.total_employee_subsidy,
      Collected: p.collected_count, 'Opted Out': p.opted_out_count, 'No Show': p.no_show_count,
      Pending: p.pending_count, 'Collection Rate %': p.collection_rate,
    }))
  );

  return (
    <div>
      <div style={s.controlsRow}>
        <DateField label="From" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        <DateField label="To" value={to} max={todayStr()} onChange={(e) => setTo(e.target.value)} />
        <ExportButtons onPDF={doExportPDF} onExcel={doExportExcel} disabled={loading || !hasData} />
      </div>

      {loading ? <div style={s.loading}>Loading report...</div> : (
        <>
          <SummaryCards cards={[
            { label: 'Total Subscriptions', value: summary.total_subscriptions },
            { label: 'Total Revenue', value: money(summary.total_revenue) },
            { label: 'Employee Subsidy', value: money(summary.total_employee_subsidy) },
            { label: 'Active Plans', value: summary.active_subscriptions },
          ]} />

          <h3 style={s.sectionTitle}>Daily Collection</h3>
          {daily.length === 0 ? <div style={s.empty}>No meal day activity in this range.</div> : (
            <table style={s.table}>
              <thead><tr style={s.tableHeader}>
                <th style={s.th}>Date</th><th style={s.th}>Confirmed</th><th style={s.th}>Collected</th>
                <th style={s.th}>Opted Out</th><th style={s.th}>No Show</th><th style={s.th}>Pending</th><th style={s.th}>Rate %</th>
              </tr></thead>
              <tbody>
                {daily.map((d) => {
                  const denom = d.collected_count + d.no_show_count;
                  const rate = denom ? Number(((d.collected_count / denom) * 100).toFixed(1)) : 0;
                  return (
                    <tr key={d.date} style={s.tr}>
                      <td style={s.td}>{d.date}</td>
                      <td style={s.td}>{d.confirmed_count}</td>
                      <td style={{ ...s.td, color: dayStatusColors.collected_count, fontWeight: 'bold' }}>{d.collected_count}</td>
                      <td style={{ ...s.td, color: dayStatusColors.opted_out_count, fontWeight: 'bold' }}>{d.opted_out_count}</td>
                      <td style={{ ...s.td, color: dayStatusColors.no_show_count, fontWeight: 'bold' }}>{d.no_show_count}</td>
                      <td style={s.td}>{d.pending_count}</td>
                      <td style={{ ...s.td, color: collectionRateColor(rate), fontWeight: 'bold' }}>{denom ? `${rate}%` : '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <h3 style={s.sectionTitle}>Opt-outs & Penalties</h3>
          <div style={s.cardRow}>
            <div style={s.card}>
              <div style={s.cardLabel}>Total Opt-outs</div>
              <div style={s.cardValue}>{optout.total_optouts}</div>
            </div>
            <div style={s.card}>
              <div style={s.cardLabel}>Wallet Credited</div>
              <div style={{ ...s.cardValue, color: '#e65100' }}>{money(optout.total_wallet_credited)}</div>
            </div>
            <div style={s.card}>
              <div style={s.cardLabel}>Total No-shows</div>
              <div style={s.cardValue}>{optout.total_noshow}</div>
            </div>
            <div style={s.card}>
              <div style={s.cardLabel}>Penalties Charged</div>
              <div style={{ ...s.cardValue, color: '#c62828' }}>{money(optout.total_penalty_charged)}</div>
            </div>
          </div>

          <h3 style={s.sectionTitle}>Per Plan Breakdown</h3>
          {perPlan.length === 0 ? <div style={s.empty}>No meal plans found.</div> : (
            <table style={s.table}>
              <thead><tr style={s.tableHeader}>
                <th style={s.th}>Plan</th><th style={s.th}>Dates</th><th style={s.th}>Subscribers</th>
                <th style={s.th}>Revenue</th><th style={s.th}>Employee Subsidy</th><th style={s.th}>Collected</th>
                <th style={s.th}>Opt-outs</th><th style={s.th}>No-shows</th><th style={s.th}>Collection Rate</th>
              </tr></thead>
              <tbody>
                {perPlan.map((p) => (
                  <tr key={p.plan_id} style={s.tr}>
                    <td style={s.td}>{p.plan_name}</td>
                    <td style={s.td}>{p.start_date} → {p.end_date}</td>
                    <td style={s.td}>{p.subscriber_count}</td>
                    <td style={s.td}>{money(p.total_revenue)}</td>
                    <td style={s.td}>{money(p.total_employee_subsidy)}</td>
                    <td style={s.td}>{p.collected_count}</td>
                    <td style={s.td}>{p.opted_out_count}</td>
                    <td style={s.td}>{p.no_show_count}</td>
                    <td style={{ ...s.td, color: collectionRateColor(p.collection_rate), fontWeight: 'bold' }}>{p.collection_rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h3 style={s.sectionTitle}>Wallet Overview</h3>
          <div style={s.cardRow}>
            <div style={s.card}>
              <div style={s.cardLabel}>Total Positive Balances</div>
              <div style={{ ...s.cardValue, color: '#2e7d32' }}>{money(wallet.total_positive_balances)}</div>
            </div>
            <div style={s.card}>
              <div style={s.cardLabel}>Total Negative Balances</div>
              <div style={{ ...s.cardValue, color: '#c62828' }}>{money(wallet.total_negative_balances)}</div>
            </div>
            <div style={s.card}>
              <div style={s.cardLabel}>Users With Negative Balance</div>
              <div style={s.cardValue}>{wallet.users_with_negative}</div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reports tab root — sub-tabs for the five report types.
// ---------------------------------------------------------------------------
export default function AdminReports() {
  const [reportTab, setReportTab] = useState('daily');

  const tabs = [
    { key: 'daily', label: 'Daily' },
    { key: 'weekly', label: 'Weekly' },
    { key: 'monthly', label: 'Monthly' },
    { key: 'items', label: 'Item-wise' },
    { key: 'mealplans', label: 'Meal Plans' },
  ];

  return (
    <div>
      <div style={s.subTabs}>
        {tabs.map((t) => (
          <button
            key={t.key}
            style={reportTab === t.key ? s.subTabActive : s.subTab}
            onClick={() => setReportTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {reportTab === 'daily' && <DailyReport />}
      {reportTab === 'weekly' && <WeeklyReport />}
      {reportTab === 'monthly' && <MonthlyReport />}
      {reportTab === 'items' && <ItemsReport />}
      {reportTab === 'mealplans' && <MealPlanReport />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Styles — mirrors Admin.js's table/card look (#001B48 / #02457A / #018ABE / #D6EBEE).
// ---------------------------------------------------------------------------
const s = {
  subTabs: { display: 'flex', gap: '4px', marginBottom: '20px', borderBottom: '1px solid #D6EBEE' },
  subTab: { padding: '10px 18px', border: 'none', background: 'none', color: '#018ABE', fontSize: '14px', cursor: 'pointer' },
  subTabActive: { padding: '10px 18px', border: 'none', background: 'none', color: '#02457A', fontSize: '14px', fontWeight: 'bold', borderBottom: '3px solid #02457A', cursor: 'pointer' },
  controlsRow: { display: 'flex', alignItems: 'flex-end', gap: '20px', flexWrap: 'wrap', marginBottom: '20px' },
  fieldLabel: { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', fontWeight: 'bold', color: '#001B48' },
  dateInput: { padding: '10px 12px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '14px', color: '#001B48' },
  rangeNote: { fontSize: '13px', color: '#5B6B70', paddingBottom: '10px' },
  exportRow: { display: 'flex', gap: '10px', marginLeft: 'auto' },
  exportBtn: { padding: '10px 16px', background: '#e53935', color: 'white', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  exportBtnExcel: { background: '#2e7d32' },
  sectionTitle: { fontSize: '16px', fontWeight: 'bold', color: '#001B48', margin: '28px 0 12px' },
  cardRow: { display: 'flex', gap: '16px', marginBottom: '20px', flexWrap: 'wrap' },
  card: { flex: '1 1 200px', background: 'white', borderRadius: '12px', padding: '18px 20px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  cardLabel: { fontSize: '13px', color: '#5B6B70', marginBottom: '6px' },
  cardValue: { fontSize: '24px', fontWeight: 'bold', color: '#001B48' },
  chart: { display: 'flex', alignItems: 'flex-end', gap: '10px', height: '170px', padding: '16px 12px', background: 'white', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  chartCol: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' },
  chartValue: { fontSize: '11px', color: '#02457A', fontWeight: 'bold', minHeight: '14px' },
  chartBar: { width: '70%', background: '#018ABE', borderRadius: '4px 4px 0 0', transition: 'height 0.2s' },
  chartLabel: { fontSize: '11px', color: '#5B6B70' },
  table: { width: '100%', borderCollapse: 'collapse', background: 'white', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  tableHeader: { background: '#02457A' },
  th: { padding: '14px 16px', textAlign: 'left', color: 'white', fontWeight: 'bold' },
  tr: { borderBottom: '1px solid #D6EBEE' },
  td: { padding: '14px 16px', fontSize: '14px', color: '#001B48' },
  loading: { padding: '40px', textAlign: 'center', color: '#5B6B70' },
  empty: { padding: '40px', textAlign: 'center', color: '#5B6B70', background: 'white', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
};
