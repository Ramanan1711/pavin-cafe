import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';

const REFRESH_MS = 5000;

const clockFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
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
          <div style={styles.brand}>🍽️ PAVIN CAFETERIA</div>
          <div style={styles.subtitle}>Order Status</div>
        </div>
        <div style={styles.clockBlock}>
          <button style={styles.clearBtn} onClick={clearKOTs}>Clear</button>
          <div style={styles.clock}>{clockFmt.format(now)}</div>
          <div style={styles.clockMeta}>
            {connIssue ? '⚠ reconnecting…' : `${readyOrders.length} ready for pickup`}
          </div>
        </div>
      </header>

      {readyOrders.length === 0 ? (
        <div style={styles.emptyWrap}>
          <div style={styles.emptyIcon}>🍳</div>
          <div style={styles.emptyText}>
            {loadedOnce.current ? 'No orders ready for pickup' : 'Loading orders…'}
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
                <div style={styles.billNo}>{o.bill_number}</div>
                <div style={styles.customer}>{o.customer_name || 'Guest'}</div>
                {o.items && o.items.length > 0 && (
                  <div style={styles.items}>
                    {o.items.map((item, i) => (
                      <div key={i} style={styles.itemLine}>{item.name} ×{item.quantity}</div>
                    ))}
                  </div>
                )}
                {o.slot_name && <div style={styles.slot}>🕐 {o.slot_name}</div>}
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
                  <span style={styles.waiting}>{elapsedLabel(o.created_at)}</span>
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
  from { opacity: 0; transform: translateY(16px) scale(0.97); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes tvReadyPulse {
  0%   { box-shadow: 0 0 0 0 rgba(76,175,80,0.55); }
  70%  { box-shadow: 0 0 0 22px rgba(76,175,80,0); }
  100% { box-shadow: 0 0 0 0 rgba(76,175,80,0); }
}
@keyframes tvReadyGlow {
  0%,100% { border-color: rgba(76,175,80,0.55); box-shadow: 0 0 22px rgba(76,175,80,0.25); }
  50%     { border-color: rgba(76,175,80,1);    box-shadow: 0 0 40px rgba(76,175,80,0.55); }
}
.tv-card { animation: tvCardIn 0.45s cubic-bezier(0.16, 1, 0.3, 1) both; }
.tv-card-ready { animation: tvCardIn 0.45s cubic-bezier(0.16,1,0.3,1) both, tvReadyGlow 2s ease-in-out infinite; }
.tv-badge-ready { animation: tvReadyPulse 1.8s ease-in-out infinite; }
`;

const styles = {
  screen: {
    minHeight: '100vh',
    width: '100%',
    background: '#0A0A0A',
    color: '#fff',
    padding: '28px 40px 48px',
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
  header: {
    position: 'relative',
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    borderBottom: '2px solid #1c1c1c',
    paddingBottom: '20px',
    marginBottom: '32px',
  },
  brandBlock: { textAlign: 'center', flex: 1 },
  brand: {
    fontSize: 'clamp(32px, 4.4vw, 60px)',
    fontWeight: 800,
    letterSpacing: '2px',
    color: '#E8760A',
    textShadow: '0 0 24px rgba(232,118,10,0.35)',
  },
  subtitle: {
    fontSize: 'clamp(15px, 1.5vw, 22px)',
    color: '#fff',
    opacity: 0.85,
    marginTop: '6px',
    letterSpacing: '4px',
    textTransform: 'uppercase',
  },
  clockBlock: { position: 'absolute', right: '40px', textAlign: 'right' },
  clearBtn: { background: '#2a2a33', color: '#8a8a8a', border: '1px solid #333', borderRadius: '6px', padding: '4px 10px', fontSize: '12px', cursor: 'pointer', marginBottom: '6px' },
  clock: { fontSize: 'clamp(20px, 2.4vw, 34px)', fontWeight: 700, color: '#fff', fontVariantNumeric: 'tabular-nums' },
  clockMeta: { fontSize: 'clamp(12px, 1.1vw, 15px)', color: '#8a8a8a', marginTop: '4px' },

  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
    gap: '22px',
    maxWidth: '1500px',
    margin: '0 auto',
  },
  card: {
    background: 'linear-gradient(180deg, #17171c 0%, #121216 100%)',
    border: '2px solid #262630',
    borderRadius: '18px',
    padding: '22px 22px 18px',
    display: 'flex',
    flexDirection: 'column',
    minHeight: '190px',
  },
  billNo: { fontSize: 'clamp(26px, 2.6vw, 38px)', fontWeight: 800, color: '#fff', letterSpacing: '0.5px' },
  customer: { fontSize: 'clamp(16px, 1.7vw, 22px)', color: '#b6b6c2', marginTop: '6px' },
  items: { marginTop: '8px' },
  itemLine: { fontSize: 'clamp(12px, 1.1vw, 15px)', color: '#7f7f8c', lineHeight: 1.5 },
  slot: { fontSize: 'clamp(13px, 1.2vw, 16px)', color: '#7f7f8c', marginTop: '8px' },
  cardFooter: {
    marginTop: 'auto',
    paddingTop: '18px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '10px',
  },
  badge: {
    display: 'inline-block',
    padding: '8px 16px',
    borderRadius: '999px',
    fontSize: 'clamp(14px, 1.4vw, 19px)',
    fontWeight: 800,
    letterSpacing: '0.5px',
    background: '#2a2a33',
    color: '#cfcfd8',
  },
  badgePending: { background: 'rgba(120,144,156,0.18)', color: '#b0bec5' },
  badgePreparing: { background: '#FF9800', color: '#1a1200' },
  badgeReady: { background: '#4CAF50', color: '#052b08' },
  waiting: { fontSize: 'clamp(12px, 1.1vw, 15px)', color: '#6f6f7c', whiteSpace: 'nowrap' },

  emptyWrap: {
    minHeight: '60vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '18px',
  },
  emptyIcon: { fontSize: 'clamp(64px, 9vw, 120px)', opacity: 0.5 },
  emptyText: { fontSize: 'clamp(22px, 3vw, 40px)', color: '#6f6f7c', fontWeight: 700 },
};
