import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';
import './Login.css';

const OTP_TTL_SEC = 10 * 60;
const RESEND_COOLDOWN_SEC = 30;

function EyeIcon({ visible }) {
  if (visible) {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState('email'); // 'email' | 'reset' | 'done'
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expiresIn, setExpiresIn] = useState(OTP_TTL_SEC);
  const [resendIn, setResendIn] = useState(0);
  const tickRef = useRef(null);

  useEffect(() => {
    if (step !== 'reset') return;
    tickRef.current = setInterval(() => {
      setExpiresIn((s) => Math.max(0, s - 1));
      setResendIn((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(tickRef.current);
  }, [step]);

  useEffect(() => {
    if (step !== 'done') return;
    const t = setTimeout(() => navigate('/login'), 3000);
    return () => clearTimeout(t);
  }, [step, navigate]);

  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const sendOtp = async (e) => {
    e?.preventDefault();
    if (!email) return toast.error('Enter your email address');
    setLoading(true);
    try {
      const res = await API.post('/auth/send-reset-otp', { email });
      toast.success(res.data.message);
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setExpiresIn(OTP_TTL_SEC);
      setResendIn(RESEND_COOLDOWN_SEC);
      setStep('reset');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not send reset code');
    }
    setLoading(false);
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp)) return toast.error('Enter the 6-digit code');
    if (expiresIn <= 0) return toast.error('Code expired - request a new one');
    if (newPassword.length < 6) return toast.error('Password must be at least 6 characters');
    if (newPassword !== confirmPassword) return toast.error('Passwords do not match');
    setLoading(true);
    try {
      await API.post('/auth/reset-password', { email, otp, new_password: newPassword });
      setStep('done');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not reset password');
    }
    setLoading(false);
  };

  return (
    <div className="login-page">
      <div className="login-shell">
        <div className="login-brand-panel">
          <div className="login-logo-badge">
            <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" className="login-logo-img" />
          </div>
          <p className="login-brand-kicker">Pavin Cafeteria</p>
          <h1 className="login-brand-title">Account Recovery</h1>
          <p className="login-brand-tagline">
            Reset your password securely using a 6-digit verification code sent to your email.
          </p>
          <div className="auth-step-pills" aria-label="Reset progress">
            <span className={`auth-step-pill ${step === 'email' ? 'is-active' : 'is-done'}`}>
              1. Verify Email
            </span>
            <span className={`auth-step-pill ${step === 'reset' ? 'is-active' : step === 'done' ? 'is-done' : ''}`}>
              2. Reset Password
            </span>
            <span className={`auth-step-pill ${step === 'done' ? 'is-active' : ''}`}>
              3. Done
            </span>
          </div>
        </div>

        <div className="login-form-panel">
          {step === 'email' && (
            <>
              <h2 className="login-card-title">Forgot Password</h2>
              <p className="login-card-subtitle">
                Enter your account email and we&apos;ll send you a 6-digit reset code.
              </p>
              <form onSubmit={sendOtp}>
                <div className="login-field">
                  <label htmlFor="fp-email" className="login-label">Email</label>
                  <div className="login-input-wrap">
                    <span className="login-input-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="2" y="4" width="20" height="16" rx="2" />
                        <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                      </svg>
                    </span>
                    <input
                      id="fp-email"
                      name="email"
                      type="email"
                      className="login-input"
                      placeholder="you@email.com"
                      autoComplete="username"
                      spellCheck={false}
                      enterKeyHint="send"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <button className="login-submit-btn" type="submit" disabled={loading}>
                  {loading ? 'Sending OTP...' : 'Send OTP'}
                </button>
              </form>
              <div className="login-footer-links">
                <p className="login-signup-text">
                  Remembered it? <Link to="/login" className="login-signup-link">Back to Login</Link>
                </p>
              </div>
            </>
          )}

          {step === 'reset' && (
            <>
              <h2 className="login-card-title">Enter Code &amp; New Password</h2>
              <p className="login-card-subtitle">
                If <b>{email}</b> is registered, a 6-digit code was sent to it.
              </p>
              <form onSubmit={resetPassword}>
                <div className="login-field">
                  <label htmlFor="fp-otp" className="login-label">Verification Code</label>
                  <input
                    id="fp-otp"
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    className="login-input fp-otp-input"
                    placeholder="123456"
                    enterKeyHint="next"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    autoFocus
                    required
                  />
                  <div className={`fp-timer ${expiresIn <= 0 ? 'is-expired' : ''}`} role="status">
                    {expiresIn > 0 ? `Code expires in ${fmt(expiresIn)}` : 'Code expired — please resend'}
                  </div>
                </div>

                <div className="login-field">
                  <label htmlFor="fp-new-password" className="login-label">New Password</label>
                  <div className="login-input-wrap">
                    <span className="login-input-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                    </span>
                    <input
                      id="fp-new-password"
                      name="new_password"
                      type={showNewPassword ? 'text' : 'password'}
                      className="login-input has-toggle"
                      placeholder="Min. 6 characters"
                      autoComplete="new-password"
                      enterKeyHint="next"
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="login-toggle-btn"
                      aria-pressed={showNewPassword}
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                      onClick={() => setShowNewPassword((prev) => !prev)}
                    >
                      <EyeIcon visible={showNewPassword} />
                    </button>
                  </div>
                </div>

                <div className="login-field">
                  <label htmlFor="fp-confirm-password" className="login-label">Confirm New Password</label>
                  <div className="login-input-wrap">
                    <span className="login-input-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                    </span>
                    <input
                      id="fp-confirm-password"
                      name="confirm_password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      className="login-input has-toggle"
                      placeholder="Re-enter new password"
                      autoComplete="new-password"
                      enterKeyHint="done"
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="login-toggle-btn"
                      aria-pressed={showConfirmPassword}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                    >
                      <EyeIcon visible={showConfirmPassword} />
                    </button>
                  </div>
                </div>

                <button className="login-submit-btn" type="submit" disabled={loading || expiresIn <= 0}>
                  {loading ? 'Resetting...' : 'Reset Password'}
                </button>
              </form>

              <div className="fp-actions-row">
                <button
                  className="fp-text-btn"
                  onClick={sendOtp}
                  disabled={loading || resendIn > 0}
                  type="button"
                >
                  {resendIn > 0 ? `Resend OTP in ${resendIn}s` : 'Resend OTP'}
                </button>
                <button
                  className="fp-text-btn is-muted"
                  onClick={() => setStep('email')}
                  type="button"
                >
                  ← Change email
                </button>
              </div>
            </>
          )}

          {step === 'done' && (
            <div className="fp-done-box">
              <div className="fp-done-badge" aria-hidden="true">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
              <h2 className="login-card-title">Password Updated</h2>
              <p className="login-card-subtitle">Your password has been changed. Redirecting you to login...</p>
              <Link to="/login" className="login-submit-btn" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', boxSizing: 'border-box' }}>
                Go to Login now
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
