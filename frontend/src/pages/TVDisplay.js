import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';

const REFRESH_MS = 5000;

const clockFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

const dateFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

// status -> how it reads on the board
const STATUS_LABEL = { pending: 'In Queue', preparing: 'Preparing', ready: 'Ready for Pickup' };

const elapsedLabel = (createdAt) => {
  const mins = Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000);
  if (!Number.isFinite(mins) || mins < 1) return 'just now';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h}h ${mins % 60}m`;
};

const TrayIcon = () => (
  <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 17h18" />
    <path d="M5 17a7 7 0 0 1 14 0" />
    <path d="M12 7v3" />
    <circle cx="12" cy="6" r="1" />
    <path d="M2 20h20" />
  </svg>
);

export default function TVDisplay() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [now, setNow] = useState(() => new Date());
  const [connIssue, setConnIssue] = useState(false);
  const loadedOnce = useRef(false);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await API.get('/tv/orders');
      setOrders(Array.isArray(res.data) ? res.data : []);
      setConnIssue(false);
      loadedOnce.current = true;
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/login', { replace: true });
        return;
      }
      if (err.response?.status === 403) {
        navigate('/menu', { replace: true });
        return;
      }
      // keep showing the last good snapshot, just flag it
      setConnIssue(true);
    }
  }, [navigate]);

  useEffect(() => {
    fetchOrders();
    const poll = setInterval(fetchOrders, REFRESH_MS);
    return () => clearInterval(poll);
  }, [fetchOrders]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const readyOrders = orders.filter((o) => o.status === 'ready');

  const clearKOTs = async () => {
    if (!window.confirm('Clear all pending KOTs? This cannot be undone.')) return;
    await API.post('/orders/clear-kot');
    fetchOrders();
  };

  return (
    <div style={styles.screen}>
      <style>{CSS}</style>

      <header style={styles.header}>
        <div style={styles.brandBlock}>
          <div style={styles.logoBadge}>
            <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" style={styles.logoImg} />
          </div>
          <div>
            <div style={styles.liveRow}>
              <span
                className={!connIssue ? 'tv-live-dot' : undefined}
                style={{
                  ...styles.liveDot,
                  background: connIssue ? '#fbbf24' : '#34d399',
                }}
              />
              <span style={styles.subtitle}>
                {connIssue ? 'Reconnecting…' : 'Live Order Status'}
              </span>
            </div>
            <div style={styles.brand}>PAVIN CAFETERIA</div>
          </div>
        </div>

        <div style={styles.rightBlock}>
          <div style={styles.readyCountPill}>
            <span style={styles.readyCountNum}>{readyOrders.length}</span>
            <span style={styles.readyCountLabel}>Ready for Pickup</span>
          </div>
          <div style={styles.clockBlock}>
            <div style={styles.clock}>{clockFmt.format(now)}</div>
            <div style={styles.dateRow}>
              <span style={styles.dateText}>{dateFmt.format(now)}</span>
              <button type="button" style={styles.clearBtn} onClick={clearKOTs}>Clear</button>
            </div>
          </div>
        </div>
      </header>

      {readyOrders.length === 0 ? (
        <div style={styles.emptyWrap}>
          <div style={styles.emptyIconFrame}>
            <TrayIcon />
          </div>
          <div style={styles.emptyText}>
            {loadedOnce.current ? 'No orders ready for pickup' : 'Loading live orders…'}
          </div>
          <div style={styles.emptySub}>
            Ready tokens will appear here automatically.
          </div>
        </div>
      ) : (
        <div style={styles.grid}>
          {readyOrders.map((o) => {
            const ready = o.status === 'ready';
            return (
              <div
                key={`${o.is_admin_order ? 'ao' : 'ord'}-${o.id}`}
                className={`tv-card${ready ? ' tv-card-ready' : ''}`}
                style={styles.card}
              >
                <div style={styles.cardTop}>
                  <div>
                    <div style={styles.billLabel}>TOKEN / BILL</div>
                    <div style={styles.billNo}>{o.bill_number}</div>
                  </div>
                  <span style={styles.waitingPill}>{elapsedLabel(o.created_at)}</span>
                </div>

                <div style={styles.customer}>{o.customer_name || 'Guest'}</div>

                {o.items && o.items.length > 0 && (
                  <div style={styles.items}>
                    {o.items.map((item, i) => (
                      <span key={i} style={styles.itemChip}>
                        {item.name} <strong>×{item.quantity}</strong>
                      </span>
                    ))}
                  </div>
                )}

                {o.slot_name && <div style={styles.slot}>Slot: {o.slot_name}</div>}

                <div style={styles.cardFooter}>
                  <span
                    className={ready ? 'tv-badge-ready' : undefined}
                    style={{
                      ...styles.badge,
                      ...(o.status === 'preparing' ? styles.badgePreparing : {}),
                      ...(o.status === 'pending' ? styles.badgePending : {}),
                      ...(ready ? styles.badgeReady : {}),
                    }}
                  >
                    {ready ? '✓ ' : ''}{STATUS_LABEL[o.status] || o.status}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const CSS = `
@keyframes tvCardIn {
  from { opacity: 0; transform: translateY(18px) scale(0.96); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes tvReadyPulse {
  0%   { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.58); }
  70%  { box-shadow: 0 0 0 18px rgba(52, 211, 153, 0); }
  100% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0); }
}
@keyframes tvReadyGlow {
  0%, 100% { border-color: rgba(52, 211, 153, 0.48); box-shadow: 0 12px 30px rgba(4, 20, 24, 0.35), 0 0 22px rgba(52, 211, 153, 0.18); }
  50%      { border-color: rgba(95, 212, 222, 0.92); box-shadow: 0 12px 34px rgba(4, 20, 24, 0.42), 0 0 38px rgba(52, 211, 153, 0.38); }
}
@keyframes tvLiveDot {
  0%, 100% { opacity: 1; transform: scale(1); }
  50%      { opacity: 0.45; transform: scale(0.85); }
}
.tv-card { animation: tvCardIn 0.45s cubic-bezier(0.16, 1, 0.3, 1) both; }
.tv-card-ready { animation: tvCardIn 0.45s cubic-bezier(0.16, 1, 0.3, 1) both, tvReadyGlow 2.4s ease-in-out infinite; }
.tv-badge-ready { animation: tvReadyPulse 1.9s ease-in-out infinite; }
.tv-live-dot { animation: tvLiveDot 1.6s ease-in-out infinite; }
`;

const styles = {
  screen: {
    minHeight: '100vh',
    width: '100%',
    boxSizing: 'border-box',
    background:
      'radial-gradient(circle at 12% 12%, rgba(95, 212, 222, 0.18) 0%, transparent 40%), radial-gradient(circle at 88% 84%, rgba(52, 211, 153, 0.14) 0%, transparent 45%), linear-gradient(155deg, #061d22 0%, #0d363e 52%, #16555f 100%)',
    color: '#ffffff',
    padding: '24px 36px 44px',
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif",
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '20px',
    background: 'rgba(6, 26, 30, 0.56)',
    backdropFilter: 'blur(14px)',
    WebkitBackdropFilter: 'blur(14px)',
    border: '1px solid rgba(214, 236, 244, 0.14)',
    borderRadius: '22px',
    padding: '18px 26px',
    marginBottom: '30px',
    boxShadow: '0 14px 36px rgba(4, 20, 24, 0.28)',
  },
  brandBlock: { display: 'flex', alignItems: 'center', gap: '18px' },
  logoBadge: {
    background: '#ffffff',
    borderRadius: '16px',
    padding: '8px 14px',
    display: 'inline-flex',
    alignItems: 'center',
    boxShadow: '0 8px 20px rgba(0, 0, 0, 0.28)',
  },
  logoImg: { height: 'clamp(34px, 3.6vw, 48px)', width: 'auto', display: 'block', objectFit: 'contain' },
  liveRow: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' },
  liveDot: { width: '9px', height: '9px', borderRadius: '999px', display: 'inline-block' },
  subtitle: {
    fontSize: 'clamp(11px, 1vw, 13px)',
    fontWeight: 700,
    color: '#8ee5ec',
    letterSpacing: '2.5px',
    textTransform: 'uppercase',
  },
  brand: {
    fontSize: 'clamp(22px, 2.8vw, 38px)',
    fontWeight: 800,
    letterSpacing: '1.2px',
    color: '#ffffff',
    lineHeight: 1.1,
  },
  rightBlock: { display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' },
  readyCountPill: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '10px 20px',
    borderRadius: '16px',
    background: 'rgba(16, 185, 129, 0.16)',
    border: '1px solid rgba(52, 211, 153, 0.42)',
  },
  readyCountNum: { fontSize: 'clamp(22px, 2.4vw, 32px)', fontWeight: 800, color: '#6ee7b7', lineHeight: 1, fontVariantNumeric: 'tabular-nums' },
  readyCountLabel: { fontSize: '10.5px', fontWeight: 700, color: '#d1fae5', textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: '3px' },
  clockBlock: { textAlign: 'right' },
  clock: { fontSize: 'clamp(22px, 2.5vw, 36px)', fontWeight: 800, color: '#ffffff', fontVariantNumeric: 'tabular-nums', lineHeight: 1.05 },
  dateRow: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px', marginTop: '5px' },
  dateText: { fontSize: '12.5px', fontWeight: 600, color: '#b7e4ea' },
  clearBtn: {
    background: 'rgba(255, 255, 255, 0.08)',
    color: '#b7e4ea',
    border: '1px solid rgba(214, 236, 244, 0.22)',
    borderRadius: '7px',
    padding: '3px 10px',
    fontSize: '11.5px',
    fontWeight: 600,
    cursor: 'pointer',
  },

  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))',
    gap: '22px',
    maxWidth: '1600px',
    margin: '0 auto',
  },
  card: {
    background: 'rgba(255, 255, 255, 0.08)',
    backdropFilter: 'blur(14px)',
    WebkitBackdropFilter: 'blur(14px)',
    border: '2px solid rgba(52, 211, 153, 0.45)',
    borderTop: '5px solid #34d399',
    borderRadius: '22px',
    padding: '22px 24px 20px',
    display: 'flex',
    flexDirection: 'column',
    minHeight: '210px',
  },
  cardTop: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' },
  billLabel: { fontSize: '10px', fontWeight: 700, letterSpacing: '0.12em', color: '#8ee5ec', marginBottom: '2px' },
  billNo: { fontSize: 'clamp(28px, 2.7vw, 40px)', fontWeight: 800, color: '#ffffff', letterSpacing: '0.5px', lineHeight: 1.08, fontVariantNumeric: 'tabular-nums' },
  waitingPill: {
    padding: '4px 11px',
    borderRadius: '999px',
    background: 'rgba(255, 255, 255, 0.1)',
    border: '1px solid rgba(214, 236, 244, 0.2)',
    color: '#d6ecf4',
    fontSize: '12px',
    fontWeight: 700,
    whiteSpace: 'nowrap',
  },
  customer: { fontSize: 'clamp(17px, 1.7vw, 22px)', fontWeight: 700, color: '#d6ecf4', marginTop: '10px' },
  items: { display: 'flex', flexWrap: 'wrap', gap: '7px', marginTop: '12px' },
  itemChip: {
    padding: '4px 10px',
    borderRadius: '999px',
    background: 'rgba(95, 212, 222, 0.14)',
    border: '1px solid rgba(95, 212, 222, 0.24)',
    fontSize: 'clamp(12px, 1vw, 14px)',
    color: '#e6f6f8',
    fontWeight: 500,
  },
  slot: { fontSize: '12.5px', fontWeight: 600, color: '#8ee5ec', marginTop: '10px' },
  cardFooter: {
    marginTop: 'auto',
    paddingTop: '18px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '8px 18px',
    borderRadius: '999px',
    fontSize: 'clamp(13px, 1.25vw, 17px)',
    fontWeight: 800,
    letterSpacing: '0.4px',
    background: 'rgba(255,255,255,0.12)',
    color: '#ffffff',
  },
  badgePending: { background: 'rgba(120, 144, 156, 0.25)', color: '#cfd8dc' },
  badgePreparing: { background: '#d97706', color: '#ffffff' },
  badgeReady: { background: 'linear-gradient(135deg, #10b981 0%, #34d399 100%)', color: '#04251b' },

  emptyWrap: {
    minHeight: '62vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '14px',
    textAlign: 'center',
  },
  emptyIconFrame: {
    width: '120px',
    height: '120px',
    borderRadius: '34px',
    background: 'rgba(255, 255, 255, 0.07)',
    border: '1px solid rgba(214, 236, 244, 0.18)',
    color: '#7ee3ec',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: '6px',
    boxShadow: '0 14px 36px rgba(4, 20, 24, 0.24)',
  },
  emptyText: { fontSize: 'clamp(22px, 2.8vw, 38px)', color: '#ffffff', fontWeight: 800, letterSpacing: '-0.015em' },
  emptySub: { fontSize: 'clamp(14px, 1.3vw, 18px)', color: '#9cc4ca', fontWeight: 500 },
};
