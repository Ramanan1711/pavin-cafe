import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';
import './Login.css';

const OTP_TTL_SEC = 10 * 60;
const RESEND_COOLDOWN_SEC = 30;

export default function Signup() {
  const navigate = useNavigate();
  const [step, setStep] = useState('details'); // 'details' | 'otp'
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [expiresIn, setExpiresIn] = useState(OTP_TTL_SEC);
  const [resendIn, setResendIn] = useState(0);
  const tickRef = useRef(null);

  useEffect(() => {
    if (step !== 'otp') return;
    tickRef.current = setInterval(() => {
      setExpiresIn((s) => Math.max(0, s - 1));
      setResendIn((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(tickRef.current);
  }, [step]);

  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const sendOtp = async (e) => {
    e?.preventDefault();
    if (!form.name || !form.email || !form.password) return toast.error('All fields are required');
    if (form.password.length < 8) return toast.error('Password must be at least 8 characters');
    setLoading(true);
    try {
      await API.post('/auth/send-signup-otp', form);
      toast.success(`Verification code sent to ${form.email}`);
      setOtp('');
      setExpiresIn(OTP_TTL_SEC);
      setResendIn(RESEND_COOLDOWN_SEC);
      setStep('otp');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not send verification code');
    }
    setLoading(false);
  };

  const createAccount = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp)) return toast.error('Enter the 6-digit code');
    if (expiresIn <= 0) return toast.error('Code expired - request a new one');
    setLoading(true);
    try {
      const res = await API.post('/auth/signup', { ...form, otp });
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      toast.success('Account created!');
      navigate('/menu');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Signup failed');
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
          <h1 className="login-brand-title">Create your account</h1>
          <p className="login-brand-tagline">
            Order fresh daily meals, subscribe to meal plans, and use instant QR pickup.
          </p>
          <div className="auth-step-pills" aria-label="Signup progress">
            <span className={`auth-step-pill ${step === 'details' ? 'is-active' : 'is-done'}`}>
              1. Your Details
            </span>
            <span className={`auth-step-pill ${step === 'otp' ? 'is-active' : ''}`}>
              2. Verify Email
            </span>
          </div>
        </div>

        <div className="login-form-panel">
          {step === 'details' ? (
            <>
              <h2 className="login-card-title">Get started</h2>
              <p className="login-card-subtitle">Fill in your details to create your cafeteria account.</p>
              <form onSubmit={sendOtp}>
                <div className="login-field">
                  <label htmlFor="signup-name" className="login-label">Full Name</label>
                  <div className="login-input-wrap">
                    <span className="login-input-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                        <circle cx="12" cy="7" r="4" />
                      </svg>
                    </span>
                    <input
                      id="signup-name"
                      name="name"
                      type="text"
                      className="login-input"
                      placeholder="Your full name"
                      autoComplete="name"
                      enterKeyHint="next"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="login-field">
                  <label htmlFor="signup-email" className="login-label">Email</label>
                  <div className="login-input-wrap">
                    <span className="login-input-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="2" y="4" width="20" height="16" rx="2" />
                        <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                      </svg>
                    </span>
                    <input
                      id="signup-email"
                      name="email"
                      type="email"
                      className="login-input"
                      placeholder="you@email.com"
                      autoComplete="username"
                      spellCheck={false}
                      enterKeyHint="next"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="login-field">
                  <label htmlFor="signup-password" className="login-label">Password</label>
                  <div className="login-input-wrap">
                    <span className="login-input-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                    </span>
                    <input
                      id="signup-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      className="login-input has-toggle"
                      placeholder="Create a password"
                      autoComplete="new-password"
                      enterKeyHint="done"
                      minLength={8}
                      aria-describedby="signup-password-hint"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      required
                    />
                    <button
                      type="button"
                      className="login-toggle-btn"
                      aria-pressed={showPassword}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((prev) => !prev)}
                    >
                      {showPassword ? (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                  <span id="signup-password-hint" className="login-hint">Minimum 8 characters.</span>
                </div>

                <button className="login-submit-btn" type="submit" disabled={loading}>
                  {loading ? 'Sending OTP...' : 'Send OTP'}
                </button>
              </form>
              <div className="login-footer-links">
                <p className="login-signup-text">
                  Already have an account? <Link to="/login" className="login-signup-link">Login</Link>
                </p>
              </div>
            </>
          ) : (
            <>
              <h2 className="login-card-title">Verify your email</h2>
              <p className="login-card-subtitle">
                We sent a 6-digit code to <b>{form.email}</b>
              </p>
              <form onSubmit={createAccount}>
                <div className="login-field">
                  <label htmlFor="signup-otp" className="login-label">Verification Code</label>
                  <input
                    id="signup-otp"
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    className="login-input fp-otp-input"
                    placeholder="123456"
                    enterKeyHint="done"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    autoFocus
                    required
                  />
                  <div className={`fp-timer ${expiresIn <= 0 ? 'is-expired' : ''}`} role="status">
                    {expiresIn > 0 ? `Code expires in ${fmt(expiresIn)}` : 'Code expired — please resend'}
                  </div>
                </div>
                <button className="login-submit-btn" type="submit" disabled={loading || expiresIn <= 0}>
                  {loading ? 'Creating account...' : 'Create Account'}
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
                  onClick={() => setStep('details')}
                  type="button"
                >
                  ← Change details
                </button>
              </div>
            </>
          )}

          <div className="login-footer-links" style={{ marginTop: 14 }}>
            <p className="login-policy">
              By continuing you agree to our <Link to="/privacy" className="login-policy-link">Privacy Policy</Link>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
