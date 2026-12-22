import React, { useState, useEffect, useCallback } from 'react';
import API from '../api';
import StarRating from './StarRating';
import AppIcon from './AppIcon';

export default function AdminFeedback() {
  const [fbType, setFbType] = useState('order'); // 'order' | 'subsidy'
  const [summary, setSummary] = useState(null);
  const [feedback, setFeedback] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ratingFilter, setRatingFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selectedFeedback, setSelectedFeedback] = useState(null);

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
  useEffect(() => {
    if (!selectedFeedback) return;
    const onKey = (e) => { if (e.key === 'Escape') setSelectedFeedback(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedFeedback]);

  const maxRatingCount = summary ? Math.max(1, ...Object.values(summary.countByRating)) : 1;
  const hasFilters = Boolean(ratingFilter || from || to);

  return (
    <div>
      <div style={s.feedbackHero}>
        <div>
          <p style={s.feedbackKicker}>Pavin Cafeteria Experience</p>
          <h2 style={s.feedbackHeading}>Customer Feedback &amp; Ratings</h2>
        </div>
        <div style={s.heroRight}>
          <button
            type="button"
            style={fbType === 'order' ? s.typeTabActive : s.typeTab}
            onClick={() => setFbType('order')}
          >
            <AppIcon name="receipt" size={15} style={{ marginRight: 6 }} />Order Feedback
          </button>
          <button
            type="button"
            style={fbType === 'subsidy' ? s.typeTabActive : s.typeTab}
            onClick={() => setFbType('subsidy')}
          >
            <AppIcon name="star" size={15} style={{ marginRight: 6 }} />Subsidy Feedback
          </button>
          <span style={s.countBadge}>{feedback.length} {feedback.length === 1 ? 'review' : 'reviews'}</span>
          {hasFilters && (
            <button
              type="button"
              style={s.clearBtn}
              onClick={() => { setRatingFilter(''); setFrom(''); setTo(''); }}
            >
              Reset Filters
            </button>
          )}
        </div>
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
          <div style={s.tableWrap}>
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
                    <td style={s.td}><strong>{f.customer_name}</strong></td>
                    <td style={s.td}>
                      {fbType === 'subsidy' ? (
                        <span style={s.billBadge}>
                          {[f.pis_id, f.plan_name].filter(Boolean).join(' · ') || 'General Subsidy'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          style={s.billLinkBtn}
                          title="Click to view ordered items"
                          onClick={() => setSelectedFeedback(f)}
                        >
                          <span>{f.bill_number}</span>
                          <span style={{ fontSize: '14px', lineHeight: 1 }} aria-hidden="true">›</span>
                        </button>
                      )}
                    </td>
                    <td style={s.td}><StarRating value={f.rating} size={16} /></td>
                    <td style={{ ...s.td, ...s.commentCell }}>{f.comment || <span style={s.noComment}>—</span>}</td>
                    <td style={s.td}>{new Date(f.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {selectedFeedback && (
        <div style={s.modalOverlay} onClick={() => setSelectedFeedback(null)}>
          <div style={s.modalCard} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div style={s.modalHeader}>
              <div>
                <h3 style={s.modalTitle}>Order {selectedFeedback.bill_number}</h3>
                <p style={s.modalMeta}>
                  {selectedFeedback.customer_name} ·{' '}
                  {new Date(selectedFeedback.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                </p>
              </div>
              <button
                type="button"
                style={s.modalCloseBtn}
                onClick={() => setSelectedFeedback(null)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div style={s.ratingBox}>
              <StarRating value={selectedFeedback.rating} size={18} />
              {selectedFeedback.comment && (
                <p style={s.commentQuote}>“{selectedFeedback.comment}”</p>
              )}
            </div>

            <div style={s.itemsHeading}>Ordered Items</div>
            <div style={s.itemsScroll}>
              {Array.isArray(selectedFeedback.items) && selectedFeedback.items.length > 0 ? (
                selectedFeedback.items.map((item, idx) => (
                  <div key={`${item.id || idx}`} style={s.itemRow}>
                    <div style={{ flex: 1, paddingRight: '12px' }}>
                      <div style={s.itemName}>{item.name || item.item_name || 'Item'}</div>
                      {item.category && <div style={s.itemCat}>{item.category}</div>}
                    </div>
                    <span style={s.itemQty}>× {item.quantity}</span>
                    <span style={s.itemPrice}>
                      ₹{(Number(item.price || 0) * Number(item.quantity || 0)).toFixed(2)}
                    </span>
                  </div>
                ))
              ) : (
                <div style={s.itemsEmpty}>No ordered items found for this bill.</div>
              )}
            </div>

            <div style={s.totalRow}>
              <span style={s.totalLabel}>Order Total</span>
              <span style={s.totalValue}>₹{Number(selectedFeedback.total_amount || 0).toFixed(2)}</span>
            </div>

            <button
              type="button"
              style={s.modalPrimaryBtn}
              onClick={() => setSelectedFeedback(null)}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  feedbackHero: {
    background: 'white',
    border: '1px solid #d5e8eb',
    borderRadius: '16px',
    padding: '18px 20px',
    marginBottom: '18px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
    boxShadow: '0 6px 18px rgba(11, 45, 51, 0.06)',
  },
  feedbackKicker: {
    margin: '0 0 2px',
    fontSize: '11px',
    fontWeight: '700',
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: '#237882',
  },
  feedbackHeading: {
    margin: 0,
    fontSize: '20px',
    fontWeight: '800',
    color: '#0e3b43',
  },
  heroRight: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
  typeTab: { padding: '8px 15px', borderRadius: '999px', border: '1px solid #cde2e6', background: '#f5fafb', color: '#154d55', fontSize: '12px', fontWeight: '700', cursor: 'pointer' },
  typeTabActive: { padding: '8px 15px', borderRadius: '999px', border: 'none', background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)', color: 'white', fontSize: '12px', fontWeight: '700', cursor: 'pointer', boxShadow: '0 4px 10px rgba(27, 101, 110, 0.22)' },
  countBadge: {
    background: '#e5f3f5',
    color: '#154d55',
    padding: '6px 12px',
    borderRadius: '999px',
    fontSize: '12px',
    fontWeight: '700',
  },
  clearBtn: {
    padding: '7px 14px',
    borderRadius: '999px',
    border: '1px solid #cde2e6',
    background: 'white',
    color: '#1b656e',
    fontSize: '12px',
    fontWeight: '700',
    cursor: 'pointer',
  },
  cardRow: { display: 'flex', gap: '16px', marginBottom: '18px', flexWrap: 'wrap' },
  card: {
    flex: '1 1 200px',
    background: 'white',
    border: '1px solid #d5e8eb',
    borderTop: '4px solid #237882',
    borderRadius: '14px',
    padding: '16px 20px',
    boxShadow: '0 4px 14px rgba(11, 45, 51, 0.05)',
  },
  cardLabel: { fontSize: '12px', fontWeight: '700', color: '#4c757d', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '10px' },
  cardValue: { fontSize: '26px', fontWeight: '800', color: '#0e3b43' },
  avgValue: { fontSize: '26px', fontWeight: '800', color: '#0e3b43', display: 'flex', alignItems: 'center', gap: '10px' },
  breakdownRow: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' },
  breakdownLabel: { fontSize: '12px', color: '#154d55', fontWeight: '700', width: '24px' },
  breakdownBarTrack: { flex: 1, height: '8px', background: '#e5f3f5', borderRadius: '999px', overflow: 'hidden' },
  breakdownBarFill: { height: '100%', background: 'linear-gradient(90deg, #f4b400 0%, #f9c74f 100%)', borderRadius: '999px', transition: 'width 0.2s' },
  breakdownCount: { fontSize: '12px', fontWeight: '600', color: '#4c757d', width: '24px', textAlign: 'right' },
  controlsRow: {
    display: 'flex',
    alignItems: 'flex-end',
    gap: '16px',
    flexWrap: 'wrap',
    marginBottom: '18px',
    background: 'white',
    border: '1px solid #d5e8eb',
    borderRadius: '14px',
    padding: '16px 18px',
    boxShadow: '0 4px 14px rgba(11, 45, 51, 0.05)',
  },
  fieldLabel: { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px', fontWeight: '700', color: '#154d55', textTransform: 'uppercase', letterSpacing: '0.04em' },
  dateInput: { padding: '9px 12px', border: '1.5px solid #cde2e6', borderRadius: '9px', fontSize: '14px', color: '#0e3b43', background: '#f8fcfc' },
  selectInput: { padding: '9px 12px', border: '1.5px solid #cde2e6', borderRadius: '9px', fontSize: '14px', color: '#0e3b43', background: '#f8fcfc', minWidth: '120px' },
  tableWrap: {
    overflowX: 'auto',
    background: 'white',
    border: '1px solid #d5e8eb',
    borderRadius: '16px',
    boxShadow: '0 6px 20px rgba(11, 45, 51, 0.06)',
  },
  table: { width: '100%', borderCollapse: 'collapse' },
  tableHeader: { background: 'linear-gradient(135deg, #154d55 0%, #247b84 100%)' },
  th: { padding: '14px 16px', textAlign: 'left', color: 'white', fontWeight: '700', fontSize: '12px', letterSpacing: '0.04em', textTransform: 'uppercase' },
  tr: { borderBottom: '1px solid #e6f1f3' },
  td: { padding: '13px 16px', fontSize: '13.5px', color: '#0e3b43', verticalAlign: 'middle' },
  billBadge: { background: '#e5f3f5', color: '#154d55', padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: '700', whiteSpace: 'nowrap' },
  billLinkBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    background: '#e5f3f5',
    color: '#154d55',
    border: '1px solid #c2dfe3',
    padding: '5px 11px',
    borderRadius: '999px',
    fontSize: '12px',
    fontWeight: '700',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
  },
  commentCell: { maxWidth: '340px', lineHeight: '1.5' },
  noComment: { color: '#83aab0' },
  loading: { padding: '40px', textAlign: 'center', color: '#1b656e', fontWeight: '600' },
  empty: { padding: '40px', textAlign: 'center', color: '#4c757d', fontWeight: '600', background: 'white', border: '1px solid #d5e8eb', borderRadius: '16px', boxShadow: '0 4px 14px rgba(11, 45, 51, 0.05)' },
  modalOverlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(9, 36, 41, 0.56)',
    backdropFilter: 'blur(2px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 120,
    padding: '16px',
  },
  modalCard: {
    width: '100%',
    maxWidth: '460px',
    background: 'white',
    borderRadius: '18px',
    padding: '22px',
    boxShadow: '0 22px 60px rgba(7, 30, 34, 0.28)',
    color: '#0e3b43',
  },
  modalHeader: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', marginBottom: '12px' },
  modalTitle: { margin: 0, fontSize: '19px', fontWeight: '800', color: '#0b2d33' },
  modalMeta: { margin: '4px 0 0', fontSize: '12.5px', color: '#537178' },
  modalCloseBtn: {
    width: '32px',
    height: '32px',
    borderRadius: '999px',
    border: 'none',
    background: '#f2f8f9',
    color: '#154d55',
    fontSize: '14px',
    fontWeight: '700',
    cursor: 'pointer',
    flexShrink: 0,
  },
  ratingBox: {
    background: '#f6fafb',
    border: '1px solid #d8e7ea',
    borderRadius: '12px',
    padding: '12px 14px',
    marginBottom: '14px',
  },
  commentQuote: { margin: '8px 0 0', fontSize: '13.5px', color: '#0b2d33', fontStyle: 'italic', lineHeight: '1.45' },
  itemsHeading: {
    fontSize: '11.5px',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: '#154d55',
    marginBottom: '6px',
  },
  itemsScroll: { maxHeight: '260px', overflowY: 'auto' },
  itemRow: {
    display: 'flex',
    alignItems: 'center',
    padding: '10px 0',
    borderBottom: '1px solid #edf4f6',
  },
  itemName: { fontSize: '14px', fontWeight: '700', color: '#0b2d33' },
  itemCat: { fontSize: '12px', color: '#537178', marginTop: '2px' },
  itemQty: { fontSize: '13px', fontWeight: '700', color: '#21737c', marginRight: '16px', whiteSpace: 'nowrap' },
  itemPrice: { fontSize: '14px', fontWeight: '700', color: '#0b2d33', minWidth: '72px', textAlign: 'right', whiteSpace: 'nowrap' },
  itemsEmpty: { padding: '20px 0', textAlign: 'center', fontSize: '13.5px', color: '#537178' },
  totalRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTop: '1.5px solid #d5e8eb',
    paddingTop: '12px',
    marginTop: '6px',
  },
  totalLabel: { fontSize: '14px', fontWeight: '700', color: '#537178' },
  totalValue: { fontSize: '18px', fontWeight: '800', color: '#154d55' },
  modalPrimaryBtn: {
    width: '100%',
    marginTop: '16px',
    padding: '11px',
    border: 'none',
    borderRadius: '10px',
    background: 'linear-gradient(135deg, #154d55 0%, #2b8690 100%)',
    color: 'white',
    fontSize: '14px',
    fontWeight: '700',
    cursor: 'pointer',
  },
};
