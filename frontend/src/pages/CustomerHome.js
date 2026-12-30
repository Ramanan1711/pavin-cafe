import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppIcon from '../components/AppIcon';

export default function CustomerHome() {
  const navigate = useNavigate();
  const [showCafeNotice, setShowCafeNotice] = useState(false);

  const user = (() => {
    try { return JSON.parse(localStorage.getItem('user') || '{}'); } catch { return {}; }
  })();

  const handleLogout = () => {
    localStorage.clear();
    navigate('/login');
  };

  return (
    <div style={s.page}>
      <header style={s.header}>
        <div style={s.brand}>
          <div style={s.logoBadge}>
            <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" style={s.logoImg} />
          </div>
          <div>
            <div style={s.brandTitle}>Pavin Cafeteria</div>
            <div style={s.brandSub}>Sorgavasal · Welcome{user?.name ? `, ${user.name}` : ''}</div>
          </div>
        </div>
        <button type="button" style={s.logoutBtn} onClick={handleLogout}>
          <AppIcon name="logout" size={15} style={{ marginRight: 6 }} />
          Sign out
        </button>
      </header>

      <main style={s.main}>
        <div style={s.intro}>
          <span style={s.kicker}>Choose Your Experience</span>
          <h1 style={s.title}>Where would you like to go?</h1>
          <p style={s.subtitle}>
            Select <strong>Subscription / Live</strong> for today&apos;s live menu, pre-orders &amp; meal plans, or <strong>Cafe</strong> for upcoming dine-in ordering.
          </p>
        </div>

        <div style={s.cardGrid}>
          {/* Cafe Option (Under Development) */}
          <button
            type="button"
            style={s.optionCard}
            onClick={() => setShowCafeNotice(true)}
          >
            <div style={s.cardTop}>
              <div style={s.iconWrapMuted}>
                <AppIcon name="utensils" size={26} color="#154d55" />
              </div>
              <span style={s.devBadge}>Under Development</span>
            </div>
            <h2 style={s.cardTitle}>Cafe</h2>
            <p style={s.cardDesc}>
              Walk-in cafe ordering, beverages &amp; snacks counter. Coming soon to Pavin Cafeteria.
            </p>
            <div style={s.cardFooterMuted}>
              <span>View status</span>
              <span aria-hidden="true">→</span>
            </div>
          </button>

          {/* Subscription / Live Option (Existing /menu flow) */}
          <button
            type="button"
            style={{ ...s.optionCard, ...s.optionCardPrimary }}
            onClick={() => navigate('/menu')}
          >
            <div style={s.cardTop}>
              <div style={s.iconWrapLight}>
                <AppIcon name="bag" size={26} color="#ffffff" />
              </div>
              <span style={s.liveBadge}>
                <span style={s.liveDot} />
                Live
              </span>
            </div>
            <h2 style={{ ...s.cardTitle, color: '#ffffff' }}>Subscription / Live</h2>
            <p style={{ ...s.cardDesc, color: '#d7eef1' }}>
              Order today&apos;s live menu, pre-order upcoming meals, manage your monthly meal plan &amp; wallet.
            </p>
            <div style={s.cardFooterLight}>
              <span>Open Menu &amp; Plans</span>
              <span aria-hidden="true">→</span>
            </div>
          </button>
        </div>
      </main>

      {showCafeNotice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cafe-dev-title"
          style={s.modalOverlay}
          onClick={() => setShowCafeNotice(false)}
        >
          <div style={s.modalCard} onClick={(e) => e.stopPropagation()}>
            <div style={s.modalIcon}>
              <AppIcon name="clock" size={28} color="#154d55" />
            </div>
            <h3 id="cafe-dev-title" style={s.modalTitle}>Cafe — Under Development</h3>
            <p style={s.modalText}>
              This feature is currently under development and will be available soon. In the meantime, please use <strong>Subscription / Live</strong> to place orders and manage your meal plans.
            </p>
            <div style={s.modalActions}>
              <button type="button" style={s.secondaryBtn} onClick={() => setShowCafeNotice(false)}>
                Close
              </button>
              <button
                type="button"
                style={s.primaryBtn}
                onClick={() => {
                  setShowCafeNotice(false);
                  navigate('/menu');
                }}
              >
                Go to Subscription / Live
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  page: {
    minHeight: '100vh',
    background: 'radial-gradient(circle at 12% 10%, #e1f1f3 0%, #f4f9fa 45%, #edf5f6 100%)',
    display: 'flex',
    flexDirection: 'column',
  },
  header: {
    background: 'linear-gradient(135deg, #0b2d33 0%, #154d55 58%, #21737c 100%)',
    padding: '14px 24px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
    flexWrap: 'wrap',
    boxShadow: '0 6px 20px rgba(11, 45, 51, 0.14)',
  },
  brand: { display: 'flex', alignItems: 'center', gap: '12px' },
  logoBadge: {
    background: '#ffffff',
    borderRadius: '11px',
    padding: '5px 10px',
    display: 'inline-flex',
    alignItems: 'center',
  },
  logoImg: { height: '30px', width: 'auto', display: 'block', objectFit: 'contain' },
  brandTitle: { color: '#ffffff', fontSize: '18px', fontWeight: 800, lineHeight: 1.15 },
  brandSub: { color: '#bce4e9', fontSize: '12.5px', fontWeight: 500 },
  logoutBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '8px 14px',
    borderRadius: '10px',
    border: '1px solid rgba(255,255,255,0.28)',
    background: 'rgba(255,255,255,0.12)',
    color: '#ffffff',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  main: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    padding: '32px 20px 48px',
    maxWidth: '920px',
    width: '100%',
    margin: '0 auto',
    boxSizing: 'border-box',
  },
  intro: { textAlign: 'center', marginBottom: '30px', maxWidth: '580px' },
  kicker: {
    display: 'inline-block',
    padding: '4px 12px',
    borderRadius: '999px',
    background: '#dff1f3',
    color: '#154d55',
    fontSize: '11.5px',
    fontWeight: 700,
    letterSpacing: '0.07em',
    textTransform: 'uppercase',
    marginBottom: '12px',
  },
  title: { margin: '0 0 10px', fontSize: 'clamp(24px, 4vw, 34px)', fontWeight: 800, color: '#0e3b43', lineHeight: 1.2 },
  subtitle: { margin: 0, fontSize: '15px', color: '#4c727a', lineHeight: 1.6 },
  cardGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
    gap: '20px',
    width: '100%',
  },
  optionCard: {
    textAlign: 'left',
    background: '#ffffff',
    border: '1.5px solid #cde3e7',
    borderRadius: '20px',
    padding: '28px 26px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    cursor: 'pointer',
    boxShadow: '0 10px 28px rgba(14, 59, 67, 0.08)',
    transition: 'transform 0.16s ease, box-shadow 0.16s ease',
  },
  optionCardPrimary: {
    background: 'linear-gradient(145deg, #0b2d33 0%, #154d55 58%, #237882 100%)',
    borderColor: '#154d55',
    boxShadow: '0 14px 34px rgba(11, 45, 51, 0.24)',
  },
  cardTop: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' },
  iconWrapMuted: {
    width: '54px',
    height: '54px',
    borderRadius: '15px',
    background: '#e6f4f5',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapLight: {
    width: '54px',
    height: '54px',
    borderRadius: '15px',
    background: 'rgba(255,255,255,0.16)',
    border: '1px solid rgba(255,255,255,0.22)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  devBadge: {
    padding: '4px 10px',
    borderRadius: '999px',
    background: '#fef3c7',
    color: '#92400e',
    border: '1px solid #f59e0b',
    fontSize: '11px',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  liveBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '4px 11px',
    borderRadius: '999px',
    background: 'rgba(34, 197, 94, 0.2)',
    color: '#dcfce7',
    border: '1px solid rgba(74, 222, 128, 0.45)',
    fontSize: '11px',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  liveDot: { width: '7px', height: '7px', borderRadius: '50%', background: '#4ade80' },
  cardTitle: { margin: 0, fontSize: '23px', fontWeight: 800, color: '#0e3b43' },
  cardDesc: { margin: 0, fontSize: '14px', color: '#4c727a', lineHeight: 1.55, flex: 1 },
  cardFooterMuted: {
    marginTop: '8px',
    paddingTop: '14px',
    borderTop: '1px solid #e3f0f2',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: '13.5px',
    fontWeight: 700,
    color: '#154d55',
  },
  cardFooterLight: {
    marginTop: '8px',
    paddingTop: '14px',
    borderTop: '1px solid rgba(255,255,255,0.18)',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: '13.5px',
    fontWeight: 700,
    color: '#ffffff',
  },
  modalOverlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(9, 36, 41, 0.62)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '20px',
    zIndex: 1200,
  },
  modalCard: {
    background: '#ffffff',
    borderRadius: '20px',
    padding: '28px 26px',
    width: '100%',
    maxWidth: '430px',
    textAlign: 'center',
    boxShadow: '0 24px 60px rgba(9, 36, 41, 0.28)',
    border: '1px solid #d5e8eb',
  },
  modalIcon: {
    width: '60px',
    height: '60px',
    borderRadius: '18px',
    background: '#e6f4f5',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: '14px',
  },
  modalTitle: { margin: '0 0 8px', fontSize: '20px', fontWeight: 800, color: '#0e3b43' },
  modalText: { margin: '0 0 22px', fontSize: '14px', color: '#4c727a', lineHeight: 1.6 },
  modalActions: { display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' },
  secondaryBtn: {
    padding: '10px 18px',
    borderRadius: '10px',
    border: '1px solid #c6dfe3',
    background: '#ffffff',
    color: '#154d55',
    fontSize: '13.5px',
    fontWeight: 700,
    cursor: 'pointer',
  },
  primaryBtn: {
    padding: '10px 20px',
    borderRadius: '10px',
    border: 'none',
    background: 'linear-gradient(135deg, #154d55 0%, #237882 100%)',
    color: '#ffffff',
    fontSize: '13.5px',
    fontWeight: 700,
    cursor: 'pointer',
  },
};
