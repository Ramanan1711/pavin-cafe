import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';
import './Login.css';

export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  const browseAsGuest = () => {
    localStorage.setItem('guestMode', 'true');
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/menu');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await API.post('/auth/login', form);
      localStorage.removeItem('guestMode');
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      toast.success('Welcome back!');
      const u = res.data.user;
      const isSuperAdmin = Boolean(
        u.role === 'admin' && (
          u.is_super_admin === true ||
          Number(u.id) === 24 ||
          String(u.email || '').toLowerCase() === 'admin@pavincafeteria.com'
        )
      );
      if (u.role === 'admin') navigate(isSuperAdmin ? '/admin' : '/admin-orders');
      else if (u.role === 'kitchen') navigate('/kitchen');
      else if (u.role === 'tv') navigate('/tv');
      else navigate('/menu');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-shell">
        <div className="login-brand-panel">
          <div className="login-logo-badge">
            <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" className="login-logo-img" />
          </div>
          <p className="login-brand-kicker">Pavin Cafeteria</p>
          <h1 className="login-brand-title">Good food, fast service</h1>
          <p className="login-brand-tagline">
            Fresh daily meals, seamless QR pickup, and smart meal-plan wallet management.
          </p>
          <div className="login-feature-pills" aria-hidden="true">
            <span className="login-feature-pill">Daily Menu</span>
            <span className="login-feature-pill">Instant QR</span>
            <span className="login-feature-pill">Meal Wallet</span>
          </div>
        </div>

        <div className="login-form-panel">
          <h2 className="login-card-title">Welcome back</h2>
          <p className="login-card-subtitle">Sign in to continue to your cafeteria account.</p>

          <form onSubmit={handleSubmit}>
            <div className="login-field">
              <label htmlFor="login-email" className="login-label">Email</label>
              <div className="login-input-wrap">
                <span className="login-input-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                </span>
                <input
                  id="login-email"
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
              <label htmlFor="login-password" className="login-label">Password</label>
              <div className="login-input-wrap">
                <span className="login-input-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </span>
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className="login-input has-toggle"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  enterKeyHint="done"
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
            </div>

            <div className="login-row-meta">
              <Link to="/forgot-password" className="login-forgot-link">Forgot Password?</Link>
            </div>

            <button className="login-submit-btn" type="submit" disabled={submitting}>
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="login-divider"><span>or</span></div>

          <button type="button" className="login-guest-btn" onClick={browseAsGuest}>
            Browse Menu as Guest →
          </button>

          <div className="login-footer-links">
            <p className="login-signup-text">
              Don&apos;t have an account? <Link to="/signup" className="login-signup-link">Sign up</Link>
            </p>
            <p className="login-policy">
              <Link to="/privacy" className="login-policy-link">Privacy Policy</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
