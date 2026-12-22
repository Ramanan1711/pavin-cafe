import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import { Html5QrcodeScanner } from 'html5-qrcode';
import './MealPlanKitchen.css';

const fmtTodayIST = () =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

// Same TVS BS i201s WL HID-keyboard-mode pattern as Kitchen.js: the scanner
// "types" the QR payload then presses Enter. The payload is the meal day's
// qr_token (may arrive bare or embedded in the JSON the customer's QR encodes).
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const isTypingTarget = (el) =>
  el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

const QrIcon = () => (
  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="6" height="6" rx="1.2" />
    <rect x="15" y="3" width="6" height="6" rx="1.2" />
    <rect x="3" y="15" width="6" height="6" rx="1.2" />
    <path d="M15 15h2v2h-2zM19 15h2v2h-2zM15 19h2v2h-2zM19 19h2v2h-2z" />
  </svg>
);

const CameraIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
    <circle cx="12" cy="13" r="4" />
  </svg>
);

export default function MealPlanKitchen() {
  const navigate = useNavigate();
  const role = JSON.parse(localStorage.getItem('user') || '{}').role;

  const [stats, setStats] = useState({ collected_today: 0, confirmed_today: 0, total_today: 0 });
  const [scanLoading, setScanLoading] = useState(false);
  const [result, setResult] = useState(null); // { type: 'success' | 'warning' | 'error', ... }
  const [showCamera, setShowCamera] = useState(false);

  const hidInputRef = useRef(null);
  const [hidFocused, setHidFocused] = useState(false);
  const scannerRef = useRef(null);
  const clearTimerRef = useRef(null);

  const fetchStats = useCallback(() => {
    API.get('/meal-plans/today-stats').then((res) => setStats(res.data)).catch(() => {});
  }, []);

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 15000);
    return () => clearInterval(interval);
  }, [fetchStats]);

  useEffect(() => () => { if (clearTimerRef.current) clearTimeout(clearTimerRef.current); }, []);

  const scheduleClear = (ms) => {
    if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    clearTimerRef.current = setTimeout(() => setResult(null), ms);
  };

  const processScannedToken = async (raw) => {
    const match = String(raw || '').match(UUID_RE);
    if (!match) return; // ignore partial scans / stray Enter
    setScanLoading(true);
    try {
      const res = await API.post(`/meal-plans/scan/${match[0]}`);
      setResult({ type: 'success', ...res.data });
      scheduleClear(5000);
      fetchStats();
    } catch (err) {
      const message = err.response?.data?.message || 'Could not process scan';
      const status = err.response?.status;
      let type = 'error';
      if (status === 409 && /already been collected/i.test(message)) type = 'warning';
      setResult({ type, message });
      scheduleClear(3000);
    } finally {
      setScanLoading(false);
    }
  };

  // The hidden input natively accumulates the scanner's keystrokes; on Enter we
  // read its value, process it, and clear.
  const handleHidKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const value = e.currentTarget.value;
    e.currentTarget.value = '';
    if (!scanLoading && !result && !showCamera) processScannedToken(value);
  };

  const refocusHidInput = () => {
    if (hidInputRef.current) hidInputRef.current.focus({ preventScroll: true });
  };

  const hidArmed = !showCamera && !result && !scanLoading;

  useEffect(() => {
    if (!hidArmed) return;
    refocusHidInput();
    const onClick = (e) => {
      if (!isTypingTarget(e.target)) refocusHidInput();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [hidArmed]);

  useEffect(() => {
    if (showCamera) {
      setTimeout(() => {
        const scanner = new Html5QrcodeScanner('mp-qr-reader', { fps: 10, qrbox: 250 });
        scanner.render(async (decodedText) => {
          scanner.clear();
          setShowCamera(false);
          await processScannedToken(decodedText);
        }, () => {});
        scannerRef.current = scanner;
      }, 300);
    }
    return () => {
      if (scannerRef.current) {
        try { scannerRef.current.clear(); } catch {}
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCamera]);

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login');
  };

  const collected = Number(stats.collected_today || 0);
  const total = Number(stats.total_today || 0);
  const pct = total > 0 ? Math.min(100, Math.round((collected / total) * 100)) : 0;

  return (
    <div className="mpk-page">
      {/* Hardware (HID keyboard) QR scanner sink */}
      <input
        ref={hidInputRef}
        type="text"
        tabIndex={-1}
        onKeyDown={handleHidKeyDown}
        onFocus={() => setHidFocused(true)}
        onBlur={() => setHidFocused(false)}
        autoComplete="off"
        aria-label="Hardware QR scanner input"
        className="mpk-hid-input"
      />

      <header className="mpk-header">
        <div className="mpk-brand">
          <div className="mpk-logo-badge">
            <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" className="mpk-logo-img" />
          </div>
          <div>
            <p className="mpk-kicker">Pavin Cafeteria</p>
            <h1 className="mpk-title">Meal Plan Collection</h1>
          </div>
        </div>

        <div className="mpk-header-right">
          <span className="mpk-date-pill">{fmtTodayIST()}</span>
          <button type="button" className="mpk-nav-btn" onClick={() => navigate('/kitchen')}>
            ← Kitchen
          </button>
          {role === 'admin' ? (
            <button type="button" className="mpk-nav-btn" onClick={() => navigate('/admin')}>
              Dashboard
            </button>
          ) : (
            <button type="button" className="mpk-nav-btn" onClick={logout}>
              Sign out
            </button>
          )}
        </div>
      </header>

      <main className="mpk-main">
        {/* Live Stats */}
        <section className="mpk-stats-grid" aria-label="Today meal plan stats">
          <div className="mpk-stat-card is-collected">
            <p className="mpk-stat-val">{stats.collected_today}</p>
            <p className="mpk-stat-label">Collected</p>
          </div>
          <div className="mpk-stat-card is-confirmed">
            <p className="mpk-stat-val">{stats.confirmed_today}</p>
            <p className="mpk-stat-label">Confirmed</p>
          </div>
          <div className="mpk-stat-card is-total">
            <p className="mpk-stat-val">{stats.total_today}</p>
            <p className="mpk-stat-label">Total Today</p>
          </div>
        </section>

        {/* Live Progress */}
        <div className="mpk-progress-wrap">
          <div className="mpk-progress-top">
            <span>Today&apos;s Collection Progress</span>
            <span>{pct}% ({collected} / {total})</span>
          </div>
          <div className="mpk-progress-track">
            <div className="mpk-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="mpk-scanner-wrap">
          {!result && !scanLoading && (
            <>
              <div
                className={`mpk-status-pill ${hidArmed && hidFocused ? 'is-ok' : 'is-warn'}`}
                onClick={refocusHidInput}
                title="Click to re-arm the counter QR scanner"
              >
                <span
                  className="mpk-dot"
                  style={{
                    background: hidArmed && hidFocused ? '#34d399' : '#fbbf24',
                    animation: hidArmed && hidFocused ? 'mpkPulse 1.6s infinite' : 'none',
                  }}
                />
                {hidArmed && hidFocused ? 'Counter Scanner Ready' : 'Click here to activate scanner'}
              </div>

              <div className="mpk-scan-card">
                <div className="mpk-qr-frame">
                  <QrIcon />
                </div>
                <h2 className="mpk-scan-title">Scan Meal QR Code</h2>
                <p className="mpk-scan-sub">
                  Use your handheld counter scanner or open the camera below to verify and mark collection.
                </p>
                <button type="button" className="mpk-camera-btn" onClick={() => setShowCamera(true)}>
                  <CameraIcon />
                  <span>Scan with Camera</span>
                </button>
              </div>
            </>
          )}

          {scanLoading && (
            <div className="mpk-result-card">
              <div className="mpk-qr-frame">
                <QrIcon />
              </div>
              <p className="mpk-scan-title">Looking up meal…</p>
              <p className="mpk-scan-sub" style={{ marginBottom: 0 }}>Please hold for a moment.</p>
            </div>
          )}

          {result && result.type === 'success' && (
            <div className="mpk-result-card is-success">
              <div className="mpk-result-icon is-success">✓</div>
              <p className="mpk-result-customer">{result.customer_name}</p>
              <p className="mpk-result-plan">{result.plan_name}</p>
              <p className="mpk-result-date">{result.date}</p>
              <span className="mpk-result-badge is-success">✓ Collected</span>
            </div>
          )}

          {result && result.type === 'warning' && (
            <div className="mpk-result-card is-warning">
              <div className="mpk-result-icon is-warning">!</div>
              <span className="mpk-result-badge is-warning">Already Collected</span>
              <p className="mpk-result-msg">{result.message}</p>
            </div>
          )}

          {result && result.type === 'error' && (
            <div className="mpk-result-card is-error">
              <div className="mpk-result-icon is-error">✕</div>
              <span className="mpk-result-badge is-error">Verification Failed</span>
              <p className="mpk-result-msg">{result.message}</p>
            </div>
          )}
        </div>
      </main>

      {showCamera && (
        <div className="mpk-modal-backdrop" onClick={() => setShowCamera(false)}>
          <div className="mpk-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="mpk-modal-head">
              <h2 className="mpk-modal-title">Scan Meal QR</h2>
              <button
                type="button"
                className="mpk-modal-close"
                onClick={() => setShowCamera(false)}
                aria-label="Close scanner"
              >
                ✕
              </button>
            </div>
            <div className="mpk-modal-body">
              <div id="mp-qr-reader" style={{ width: '100%' }} />
              <p className="mpk-scan-hint">Point camera at the employee&apos;s meal QR code</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
