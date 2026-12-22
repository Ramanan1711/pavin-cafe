import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import './TVDisplay.css';

const REFRESH_MS = 5000;
const PAGE_ROTATE_MS = 8000;
const CARDS_PER_PAGE = 8;
const STORY_VIDEO_SRC = '/tv-cafeteria-story.mp4';

const STORY_STEPS = [
  { key: 'pickup', label: '1. Pick Up', text: 'Order ready? Collect your tray at the counter' },
  { key: 'join', label: '2. Join In', text: 'Head over to your table with your team' },
  { key: 'enjoy', label: '3. Enjoy', text: 'Savor fresh daily meals at Pavin Cafeteria' },
];

const getStoryStepIndex = (seconds) => {
  if (seconds < 7) return 0;
  if (seconds < 10.5) return 1;
  return 2;
};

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

const elapsedMinutes = (createdAt) => {
  const mins = Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000);
  return Number.isFinite(mins) && mins >= 0 ? mins : 0;
};

const elapsedLabel = (createdAt) => {
  const mins = elapsedMinutes(createdAt);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
};

const waitTone = (createdAt) => {
  const mins = elapsedMinutes(createdAt);
  if (mins >= 12) return 'is-long';
  if (mins >= 5) return 'is-warm';
  return 'is-fresh';
};

// Pleasant two-tone café pickup chime via Web Audio API (no audio asset needed)
function playReadyChime(sharedCtx) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ownsCtx = !sharedCtx;
    const ctx = sharedCtx || new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const playTone = (freq, start, duration) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };
    playTone(659.25, now, 0.35);        // E5
    playTone(987.77, now + 0.14, 0.55); // B5
    if (ownsCtx) setTimeout(() => ctx.close().catch(() => {}), 900);
  } catch {
    // ignore autoplay restrictions
  }
}

const SoundIcon = ({ on }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    {on ? (
      <>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </>
    ) : (
      <>
        <line x1="23" y1="9" x2="17" y2="15" />
        <line x1="17" y1="9" x2="23" y2="15" />
      </>
    )}
  </svg>
);

const FullscreenIcon = ({ active }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {active ? (
      <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
    ) : (
      <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
    )}
  </svg>
);

const TICKER_MESSAGES = [
  'Fresh daily meals prepared with care',
  'Watch your token number on screen for pickup',
  'Please keep your QR code ready at the counter',
  'Thank you for dining at Pavin Cafeteria',
];

export default function TVDisplay() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [now, setNow] = useState(() => new Date());
  const [connIssue, setConnIssue] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [idleCursor, setIdleCursor] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [storyStep, setStoryStep] = useState(0);
  const [newReadyKeys, setNewReadyKeys] = useState({});
  const [spotlight, setSpotlight] = useState(null);

  const loadedOnce = useRef(false);
  const prevReadyKeysRef = useRef(new Set());
  const soundOnRef = useRef(true);
  const spotlightTimerRef = useRef(null);
  const audioCtxRef = useRef(null);

  const ensureAudioUnlocked = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
    } catch {
      // ignore unsupported browsers
    }
  }, []);

  useEffect(() => {
    ensureAudioUnlocked();
    const unlock = () => ensureAudioUnlocked();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [ensureAudioUnlocked]);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await API.get('/tv/orders');
      const list = Array.isArray(res.data) ? res.data : [];
      const ready = list.filter((o) => o.status === 'ready');
      const currentKeys = new Set(ready.map((o) => `${o.is_admin_order ? 'ao' : 'ord'}-${o.id}`));

      if (loadedOnce.current) {
        const arrived = ready.filter((o) => !prevReadyKeysRef.current.has(`${o.is_admin_order ? 'ao' : 'ord'}-${o.id}`));
        if (arrived.length > 0) {
          const fresh = arrived[0];
          setSpotlight({ bill_number: fresh.bill_number, customer_name: fresh.customer_name || 'Guest' });
          if (spotlightTimerRef.current) clearTimeout(spotlightTimerRef.current);
          spotlightTimerRef.current = setTimeout(() => setSpotlight(null), 6000);

          setNewReadyKeys((prev) => {
            const next = { ...prev };
            arrived.forEach((o) => { next[`${o.is_admin_order ? 'ao' : 'ord'}-${o.id}`] = true; });
            return next;
          });
          setTimeout(() => {
            setNewReadyKeys((prev) => {
              const next = { ...prev };
              arrived.forEach((o) => { delete next[`${o.is_admin_order ? 'ao' : 'ord'}-${o.id}`]; });
              return next;
            });
          }, 9000);

          if (soundOnRef.current) playReadyChime(audioCtxRef.current);
        }
      }

      prevReadyKeysRef.current = currentKeys;
      setOrders(list);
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

  useEffect(() => () => {
    if (spotlightTimerRef.current) clearTimeout(spotlightTimerRef.current);
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    let t;
    const onMove = () => {
      setIdleCursor(false);
      clearTimeout(t);
      t = setTimeout(() => setIdleCursor(true), 4000);
    };
    onMove();
    window.addEventListener('mousemove', onMove);
    return () => {
      window.removeEventListener('mousemove', onMove);
      clearTimeout(t);
    };
  }, []);

  const readyOrders = orders.filter((o) => o.status === 'ready');
  const preparingCount = orders.filter((o) => o.status === 'preparing' || o.status === 'pending').length;
  const totalPages = Math.max(1, Math.ceil(readyOrders.length / CARDS_PER_PAGE));

  useEffect(() => {
    if (pageIdx >= totalPages) setPageIdx(0);
  }, [pageIdx, totalPages]);

  useEffect(() => {
    if (totalPages <= 1) return undefined;
    const rotator = setInterval(() => {
      setPageIdx((prev) => (prev + 1) % totalPages);
    }, PAGE_ROTATE_MS);
    return () => clearInterval(rotator);
  }, [totalPages]);

  const visibleOrders = readyOrders.slice(pageIdx * CARDS_PER_PAGE, (pageIdx + 1) * CARDS_PER_PAGE);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // ignore unsupported browsers
    }
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    if (next) {
      ensureAudioUnlocked();
      playReadyChime(audioCtxRef.current);
    }
  };

  const clearKOTs = async () => {
    if (!window.confirm('Clear all pending KOTs? This cannot be undone.')) return;
    await API.post('/orders/clear-kot');
    fetchOrders();
  };

  return (
    <div className={`tv-screen ${idleCursor ? 'is-idle-cursor' : ''}`}>
      <div className="tv-orb tv-orb-1" aria-hidden="true" />
      <div className="tv-orb tv-orb-2" aria-hidden="true" />

      {spotlight && (
        <div className="tv-spotlight" role="status" aria-live="polite">
          <span className="tv-spotlight-tag">Now Ready</span>
          <span className="tv-spotlight-bill">{spotlight.bill_number}</span>
          <span className="tv-spotlight-name">{spotlight.customer_name}</span>
        </div>
      )}

      {/* ── PORTION 1: ABOVE (Header) ── */}
      <div className="tv-header-wrap">
        <header className="tv-header">
          <div className="tv-brand-block">
            <div className="tv-logo-badge">
              <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" className="tv-logo-img" />
            </div>
            <div>
              <div className="tv-live-row">
                <span
                  className={!connIssue ? 'tv-live-dot' : undefined}
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '999px',
                    display: 'inline-block',
                    background: connIssue ? '#fbbf24' : '#34d399',
                  }}
                />
                <span className="tv-eyebrow">
                  {connIssue ? 'Reconnecting…' : 'Live Order Status'}
                </span>
              </div>
              <div className="tv-brand">PAVIN CAFETERIA</div>
            </div>
          </div>

          <div className="tv-right-block">
            <div className="tv-counters">
              <div className="tv-counter-pill is-ready">
                <span className="tv-counter-num">{readyOrders.length}</span>
                <span className="tv-counter-lbl">Ready</span>
              </div>
              {preparingCount > 0 && (
                <div className="tv-counter-pill is-prep">
                  <span className="tv-counter-num">{preparingCount}</span>
                  <span className="tv-counter-lbl">Kitchen</span>
                </div>
              )}
            </div>

            <div className="tv-clock-block">
              <div className="tv-clock">{clockFmt.format(now)}</div>
              <div className="tv-date">{dateFmt.format(now)}</div>
            </div>

            <div className="tv-controls">
              <button
                type="button"
                className={`tv-ctrl-btn ${soundOn ? 'is-on' : ''}`}
                onClick={toggleSound}
                title={soundOn ? 'Mute pickup chime' : 'Enable pickup chime'}
              >
                <SoundIcon on={soundOn} />
                <span>{soundOn ? 'Chime On' : 'Muted'}</span>
              </button>
              <button
                type="button"
                className="tv-ctrl-btn"
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              >
                <FullscreenIcon active={isFullscreen} />
              </button>
              <button type="button" className="tv-ctrl-btn" onClick={clearKOTs}>
                Clear
              </button>
            </div>
          </div>

          <div className="tv-sync-track" aria-hidden="true">
            <div className="tv-sync-bar" />
          </div>
        </header>
      </div>

      {/* ── PORTION 2: MIDDLE (8 Ready Cards — 4 × 2, ALL info clearly visible) ── */}
      <main className="tv-middle">
        {readyOrders.length === 0 ? (
          <div className="tv-empty-middle">
            <h2 className="tv-empty-title">
              {loadedOnce.current ? 'No orders ready for pickup' : 'Loading live orders…'}
            </h2>
            <p className="tv-empty-sub">
              Ready token numbers will appear here automatically with chime alert.
            </p>
          </div>
        ) : (
          <>
            <div className="tv-grid" key={`page-${pageIdx}`}>
              {visibleOrders.map((o, idx) => {
                const key = `${o.is_admin_order ? 'ao' : 'ord'}-${o.id}`;
                const isNew = Boolean(newReadyKeys[key]);
                return (
                  <div
                    key={key}
                    className={`tv-card tv-note-${idx % 8} ${isNew ? 'is-new' : ''}`}
                    style={{ animationDelay: `${Math.min(idx * 75, 525)}ms, ${idx * 0.45}s` }}
                  >
                    <div className="tv-card-top">
                      <div>
                        <div className="tv-bill-label">TOKEN / BILL</div>
                        <div className="tv-bill-no">{o.bill_number}</div>
                      </div>
                      <span className={`tv-wait-pill ${waitTone(o.created_at)}`}>
                        {elapsedLabel(o.created_at)}
                      </span>
                    </div>

                    <div className="tv-customer">{o.customer_name || 'Guest'}</div>

                    {o.items && o.items.length > 0 && (
                      <div className="tv-items">
                        {o.items.map((item, i) => (
                          <span key={i} className="tv-item-chip">
                            {item.name} <strong>×{item.quantity}</strong>
                          </span>
                        ))}
                      </div>
                    )}

                    {o.slot_name && <div className="tv-slot">Slot: {o.slot_name}</div>}

                    <div className="tv-card-footer">
                      <span className="tv-badge-ready">✓ Ready for Pickup</span>
                      {isNew && <span className="tv-new-tag">Just Ready</span>}
                    </div>
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="tv-pager" aria-label={`Page ${pageIdx + 1} of ${totalPages}`}>
                {Array.from({ length: totalPages }).map((_, i) => (
                  <span key={i} className={`tv-pager-dot ${i === pageIdx ? 'is-active' : ''}`} />
                ))}
                <span className="tv-pager-label">
                  PAGE {pageIdx + 1} / {totalPages}
                </span>
              </div>
            )}
          </>
        )}
      </main>

      {/* ── PORTION 3: BOTTOM (Edge-to-Edge Panoramic Video + Live Board Ticker) ── */}
      <div className="tv-bottom-dock">
        <aside
          className={`tv-story-strip ${readyOrders.length === 0 ? 'is-hero' : ''}`}
          aria-label="Pavin Cafeteria dining experience"
        >
          <video
            className="tv-story-video"
            src={STORY_VIDEO_SRC}
            autoPlay
            loop
            muted
            playsInline
            onTimeUpdate={(e) => {
              const next = getStoryStepIndex(e.currentTarget.currentTime);
              setStoryStep((prev) => (prev === next ? prev : next));
            }}
          />
          <div className="tv-story-gradient" />
          <div className="tv-story-top-pill">
            <span className="tv-live-dot" style={{ width: '7px', height: '7px', borderRadius: '999px', background: '#5fd4de', display: 'inline-block' }} />
            Dining Lounge
          </div>
          <div className="tv-story-caption-box">
            <div className="tv-story-step">{STORY_STEPS[storyStep].label}</div>
            <div className="tv-story-caption">{STORY_STEPS[storyStep].text}</div>
          </div>
        </aside>

        <footer className="tv-ticker" aria-hidden="true">
          <span className="tv-ticker-badge">Live Board</span>
          <div className="tv-ticker-track">
            {[...TICKER_MESSAGES, ...TICKER_MESSAGES].map((msg, i) => (
              <span key={i} className="tv-ticker-item">
                {msg} •
              </span>
            ))}
          </div>
        </footer>
      </div>
    </div>
  );
}
