import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import { Html5QrcodeScanner } from 'html5-qrcode';

const fmtTodayIST = () =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date());

// Same TVS BS i201s WL HID-keyboard-mode pattern as Kitchen.js: the scanner
// "types" the QR payload then presses Enter. The payload is the meal day's
// qr_token (may arrive bare or embedded in the JSON the customer's QR encodes).
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const isTypingTarget = (el) =>
  el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

export default function MealPlanKitchen() {
  const navigate = useNavigate();
  const role = (() => {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}').role;
    } catch {
      return undefined;
    }
  })();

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

  return (
    <div style={s.container}>
      <style>{'@keyframes mpkPulse{0%{box-shadow:0 0 0 0 rgba(76,175,80,.6)}70%{box-shadow:0 0 0 8px rgba(76,175,80,0)}100%{box-shadow:0 0 0 0 rgba(76,175,80,0)}}'}</style>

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
        style={s.hidInput}
      />

      <div style={s.header}>
        <div style={s.headerLeft}>
          <h1 style={s.headerTitle}>🍽️ Meal Plan Collection</h1>
          <span style={s.dateBadge}>{fmtTodayIST()}</span>
        </div>
        <div style={s.headerRight}>
          <button style={s.backBtn} onClick={() => navigate('/kitchen')}>← Kitchen</button>
          {role !== 'admin' && <button style={s.backBtn} onClick={logout}>Logout</button>}
        </div>
      </div>

      <div style={s.statsBar}>
        <div style={s.statCard}>
          <p style={s.statValue}>{stats.collected_today}</p>
          <p style={s.statLabel}>Collected</p>
        </div>
        <div style={s.statCard}>
          <p style={s.statValue}>{stats.confirmed_today}</p>
          <p style={s.statLabel}>Confirmed</p>
        </div>
        <div style={s.statCard}>
          <p style={s.statValue}>{stats.total_today}</p>
          <p style={s.statLabel}>Total Today</p>
        </div>
      </div>

      <div style={s.body}>
        {!result && (
          <>
            <div
              style={{ ...s.scannerStatus, ...(hidArmed && hidFocused ? s.scannerStatusOk : s.scannerStatusWarn) }}
              onClick={refocusHidInput}
              title="Click to re-arm the counter QR scanner"
            >
              <span
                style={{
                  ...s.scannerDot,
                  background: hidArmed && hidFocused ? '#4caf50' : '#ff9800',
                  animation: hidArmed && hidFocused ? 'mpkPulse 1.6s infinite' : 'none',
                }}
              />
              {hidArmed && hidFocused ? '🔍 Scanner Ready' : '⚠️ Click to activate'}
            </div>

            <div style={s.scanArea}>
              <div style={s.scanIcon}>📷</div>
              <p style={s.scanInstruction}>Scan employee's meal QR code</p>
              <button style={s.cameraBtn} onClick={() => setShowCamera(true)}>📷 Scan with Camera</button>
            </div>
          </>
        )}

        {scanLoading && (
          <div style={s.resultCard}>
            <p style={s.resultHeading}>🔍 Looking up meal…</p>
          </div>
        )}

        {result && result.type === 'success' && (
          <div style={{ ...s.resultCard, ...s.resultSuccess }}>
            <p style={s.resultCustomer}>{result.customer_name}</p>
            <p style={s.resultPlan}>{result.plan_name}</p>
            <p style={s.resultDate}>{result.date}</p>
            <span style={{ ...s.resultBadge, background: '#4caf50' }}>✅ Collected</span>
          </div>
        )}

        {result && result.type === 'warning' && (
          <div style={{ ...s.resultCard, ...s.resultWarning }}>
            <span style={{ ...s.resultBadge, background: '#ff9800' }}>⚠️ Already Collected</span>
            <p style={s.resultMessage}>{result.message}</p>
          </div>
        )}

        {result && result.type === 'error' && (
          <div style={{ ...s.resultCard, ...s.resultError }}>
            <span style={{ ...s.resultBadge, background: '#e53935' }}>❌ Error</span>
            <p style={s.resultMessage}>{result.message}</p>
          </div>
        )}
      </div>

      {showCamera && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <div style={s.modalHeader}>
              <h2 style={s.modalTitle}>📷 Scan Meal QR</h2>
              <button style={s.closeBtn} onClick={() => setShowCamera(false)}>✕</button>
            </div>
            <div id="mp-qr-reader" style={{ width: '100%' }} />
            <p style={s.scanHint}>Point camera at the employee's meal QR code</p>
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  container: { minHeight: '100vh', background: '#0a0a0a', color: 'white' },
  header: { background: '#001B48', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #02457A' },
  headerLeft: { display: 'flex', alignItems: 'center', gap: '16px' },
  headerTitle: { fontSize: '22px', color: 'white', fontWeight: 'bold' },
  dateBadge: { background: '#02457A', color: '#97CADB', padding: '4px 12px', borderRadius: '20px', fontSize: '13px' },
  headerRight: { display: 'flex', gap: '10px' },
  backBtn: { padding: '8px 16px', background: 'rgba(255,255,255,0.1)', color: 'white', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer' },
  hidInput: { position: 'absolute', top: 0, left: 0, opacity: 0, width: '1px', height: '1px', border: 'none', outline: 'none', pointerEvents: 'none' },

  statsBar: { display: 'flex', gap: '16px', padding: '20px 24px 0' },
  statCard: { flex: 1, background: '#1a1a2e', border: '1px solid #02457A', borderRadius: '12px', padding: '18px', textAlign: 'center' },
  statValue: { fontSize: '32px', fontWeight: 'bold', color: '#018ABE', marginBottom: '4px' },
  statLabel: { fontSize: '13px', color: '#97CADB', textTransform: 'uppercase', fontWeight: 'bold' },

  body: { padding: '24px', maxWidth: '560px', margin: '0 auto' },

  scannerStatus: { display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '6px 14px', borderRadius: '20px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer', border: '1px solid transparent', userSelect: 'none', marginBottom: '20px' },
  scannerStatusOk: { background: 'rgba(76,175,80,0.15)', color: '#4caf50', borderColor: 'rgba(76,175,80,0.4)' },
  scannerStatusWarn: { background: 'rgba(255,152,0,0.15)', color: '#ff9800', borderColor: 'rgba(255,152,0,0.4)' },
  scannerDot: { width: '9px', height: '9px', borderRadius: '50%', display: 'inline-block', flexShrink: 0 },

  scanArea: { background: '#1a1a2e', border: '2px dashed #02457A', borderRadius: '16px', padding: '50px 24px', textAlign: 'center' },
  scanIcon: { fontSize: '56px', marginBottom: '12px' },
  scanInstruction: { fontSize: '16px', color: '#97CADB', marginBottom: '20px' },
  cameraBtn: { padding: '12px 24px', background: '#018ABE', color: 'white', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },

  resultCard: { background: 'white', borderRadius: '16px', padding: '32px', textAlign: 'center' },
  resultSuccess: { border: '3px solid #4caf50' },
  resultWarning: { border: '3px solid #ff9800' },
  resultError: { border: '3px solid #e53935' },
  resultCustomer: { fontSize: '26px', fontWeight: 'bold', color: '#001B48', marginBottom: '6px' },
  resultPlan: { fontSize: '15px', color: '#02457A', marginBottom: '4px' },
  resultDate: { fontSize: '13px', color: '#018ABE', marginBottom: '16px' },
  resultBadge: { display: 'inline-block', padding: '6px 16px', borderRadius: '20px', color: 'white', fontSize: '14px', fontWeight: 'bold' },
  resultMessage: { fontSize: '15px', color: '#001B48', marginTop: '14px' },
  resultHeading: { fontSize: '16px', color: '#001B48', fontWeight: 'bold' },

  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  modalContent: { background: 'white', borderRadius: '16px', padding: '24px', width: '90%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' },
  modalTitle: { fontSize: '20px', fontWeight: 'bold', color: '#001B48' },
  closeBtn: { background: '#f0f0f0', border: 'none', borderRadius: '50%', width: '32px', height: '32px', fontSize: '16px', cursor: 'pointer' },
  scanHint: { textAlign: 'center', color: '#018ABE', fontSize: '14px', marginTop: '12px' },
};
