import React, { useState, useEffect, useCallback } from 'react';
import API from '../api';
import StarRating from './StarRating';

export default function AdminFeedback() {
  const [fbType, setFbType] = useState('order'); // 'order' | 'subsidy'
  const [summary, setSummary] = useState(null);
  const [feedback, setFeedback] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ratingFilter, setRatingFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const loadSummary = useCallback(() => {
    const endpoint = fbType === 'subsidy' ? '/feedback/subsidy/summary' : '/feedback/summary';
    API.get(endpoint).then(res => setSummary(res.data)).catch(() => {});
  }, [fbType]);

  const loadFeedback = useCallback(() => {
    setLoading(true);
    const params = {};
    if (ratingFilter) params.rating = ratingFilter;
    if (from) params.from = from;
    if (to) params.to = to;
    const endpoint = fbType === 'subsidy' ? '/feedback/subsidy/all' : '/feedback/all';
    API.get(endpoint, { params })
      .then(res => setFeedback(res.data))
      .catch(() => setFeedback([]))
      .finally(() => setLoading(false));
  }, [fbType, ratingFilter, from, to]);

  useEffect(() => { loadSummary(); }, [loadSummary]);
  useEffect(() => { loadFeedback(); }, [loadFeedback]);

  const maxRatingCount = summary ? Math.max(1, ...Object.values(summary.countByRating)) : 1;

  return (
    <div>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '18px' }}>
        <button
          type="button"
          style={fbType === 'order' ? s.typeTabActive : s.typeTab}
          onClick={() => setFbType('order')}
        >
          🧾 Order Feedback
        </button>
        <button
          type="button"
          style={fbType === 'subsidy' ? s.typeTabActive : s.typeTab}
          onClick={() => setFbType('subsidy')}
        >
          ⭐ Subsidy Feedback
        </button>
      </div>
      <div style={s.cardRow}>
        <div style={s.card}>
          <div style={s.cardLabel}>Average Rating</div>
          <div style={s.avgValue}>
            {summary ? summary.averageRating.toFixed(1) : '—'}
            <StarRating value={summary ? Math.round(summary.averageRating) : 0} size={20} />
          </div>
        </div>
        <div style={s.card}>
          <div style={s.cardLabel}>Total Reviews</div>
          <div style={s.cardValue}>{summary ? summary.totalCount : '—'}</div>
        </div>
        <div style={{ ...s.card, flex: '2 1 320px' }}>
          <div style={s.cardLabel}>Rating Breakdown</div>
          {summary && [5, 4, 3, 2, 1].map(star => (
            <div key={star} style={s.breakdownRow}>
              <span style={s.breakdownLabel}>{star}★</span>
              <div style={s.breakdownBarTrack}>
                <div style={{ ...s.breakdownBarFill, width: `${(summary.countByRating[star] / maxRatingCount) * 100}%` }} />
              </div>
              <span style={s.breakdownCount}>{summary.countByRating[star]}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={s.controlsRow}>
        <label style={s.fieldLabel}>
          Rating
          <select style={s.selectInput} value={ratingFilter} onChange={e => setRatingFilter(e.target.value)}>
            <option value="">All</option>
            {[5, 4, 3, 2, 1].map(r => <option key={r} value={r}>{r} star</option>)}
          </select>
        </label>
        <label style={s.fieldLabel}>
          From
          <input type="date" style={s.dateInput} value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} />
        </label>
        <label style={s.fieldLabel}>
          To
          <input type="date" style={s.dateInput} value={to} onChange={e => setTo(e.target.value)} />
        </label>
      </div>

      {loading ? <div style={s.loading}>Loading feedback...</div> : (
        feedback.length === 0 ? <div style={s.empty}>No feedback found.</div> : (
          <table style={s.table}>
            <thead><tr style={s.tableHeader}>
              <th style={s.th}>Customer</th>
              <th style={s.th}>{fbType === 'subsidy' ? 'PIS ID / Plan' : 'Bill No'}</th>
              <th style={s.th}>Rating</th>
              <th style={s.th}>Comment</th><th style={s.th}>Date</th>
            </tr></thead>
            <tbody>
              {feedback.map(f => (
                <tr key={f.id} style={s.tr}>
                  <td style={s.td}>{f.customer_name}</td>
                  <td style={s.td}>
                    {fbType === 'subsidy'
                      ? [f.pis_id, f.plan_name].filter(Boolean).join(' · ') || 'General Subsidy'
                      : f.bill_number}
                  </td>
                  <td style={s.td}><StarRating value={f.rating} size={16} /></td>
                  <td style={{ ...s.td, ...s.commentCell }}>{f.comment || <span style={s.noComment}>—</span>}</td>
                  <td style={s.td}>{new Date(f.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      )}
    </div>
  );
}

const s = {
  typeTab: { padding: '9px 18px', borderRadius: '999px', border: '1.5px solid #D6EBEE', background: 'white', color: '#02457A', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  typeTabActive: { padding: '9px 18px', borderRadius: '999px', border: 'none', background: '#02457A', color: 'white', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' },
  cardRow: { display: 'flex', gap: '16px', marginBottom: '20px', flexWrap: 'wrap' },
  card: { flex: '1 1 200px', background: 'white', borderRadius: '12px', padding: '18px 20px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  cardLabel: { fontSize: '13px', color: '#5B6B70', marginBottom: '10px' },
  cardValue: { fontSize: '24px', fontWeight: 'bold', color: '#001B48' },
  avgValue: { fontSize: '24px', fontWeight: 'bold', color: '#001B48', display: 'flex', alignItems: 'center', gap: '10px' },
  breakdownRow: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' },
  breakdownLabel: { fontSize: '12px', color: '#02457A', fontWeight: 'bold', width: '24px' },
  breakdownBarTrack: { flex: 1, height: '8px', background: '#D6EBEE', borderRadius: '4px', overflow: 'hidden' },
  breakdownBarFill: { height: '100%', background: '#FFB800', borderRadius: '4px', transition: 'width 0.2s' },
  breakdownCount: { fontSize: '12px', color: '#5B6B70', width: '24px', textAlign: 'right' },
  controlsRow: { display: 'flex', alignItems: 'flex-end', gap: '20px', flexWrap: 'wrap', marginBottom: '20px' },
  fieldLabel: { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', fontWeight: 'bold', color: '#001B48' },
  dateInput: { padding: '10px 12px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '14px', color: '#001B48' },
  selectInput: { padding: '10px 12px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '14px', color: '#001B48', minWidth: '110px' },
  table: { width: '100%', borderCollapse: 'collapse', background: 'white', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
  tableHeader: { background: '#02457A' },
  th: { padding: '14px 16px', textAlign: 'left', color: 'white', fontWeight: 'bold' },
  tr: { borderBottom: '1px solid #D6EBEE' },
  td: { padding: '14px 16px', fontSize: '14px', color: '#001B48' },
  commentCell: { maxWidth: '320px' },
  noComment: { color: '#97CADB' },
  loading: { padding: '40px', textAlign: 'center', color: '#5B6B70' },
  empty: { padding: '40px', textAlign: 'center', color: '#5B6B70', background: 'white', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' },
};
