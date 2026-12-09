import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';
import PasswordInput from '../components/PasswordInput';

const OTP_TTL_SEC = 10 * 60;
const RESEND_COOLDOWN_SEC = 30;

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState('email'); // 'email' | 'reset' | 'done'
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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
    <div style={styles.container}>
      <div style={styles.top}>
        <div style={styles.logo}>🍽️</div>
        <h1 style={styles.appName}>Pavin Cafeteria</h1>
        <p style={styles.tagline}>Reset your password</p>
      </div>
      <div style={styles.card}>
        {step === 'email' && (
          <>
            <h2 style={styles.title}>Forgot Password</h2>
            <p style={styles.subtitle}>Enter your account email and we'll send you a reset code.</p>
            <form onSubmit={sendOtp}>
              <label style={styles.label}>Email</label>
              <input style={styles.input} type="email" placeholder="you@email.com"
                value={email} onChange={e => setEmail(e.target.value)} required />
              <button style={styles.button} type="submit" disabled={loading}>
                {loading ? 'Sending...' : 'Send OTP'}
              </button>
            </form>
            <p style={styles.link}>Remembered it? <Link to="/login" style={styles.linkText}>Back to Login</Link></p>
          </>
        )}

        {step === 'reset' && (
          <>
            <h2 style={styles.title}>Enter Code & New Password</h2>
            <p style={styles.subtitle}>If <b>{email}</b> is registered, a code was sent to it.</p>
            <form onSubmit={resetPassword}>
              <label style={styles.label}>Verification Code</label>
              <input
                style={{...styles.input, ...styles.otpInput}}
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={otp}
                onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                autoFocus
              />
              <p style={styles.timer}>
                {expiresIn > 0 ? `Code expires in ${fmt(expiresIn)}` : 'Code expired - please resend'}
              </p>

              <label style={styles.label}>New Password</label>
              <PasswordInput style={styles.input} placeholder="Min. 6 characters" minLength={6} autoComplete="new-password"
                value={newPassword} onChange={e => setNewPassword(e.target.value)} required />

              <label style={styles.label}>Confirm New Password</label>
              <PasswordInput style={styles.input} placeholder="Re-enter new password" minLength={6} autoComplete="new-password"
                value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required />

              <button style={styles.button} type="submit" disabled={loading || expiresIn <= 0}>
                {loading ? 'Resetting...' : 'Reset Password'}
              </button>
            </form>
            <div style={styles.resendRow}>
              <button
                style={styles.resendBtn}
                onClick={sendOtp}
                disabled={loading || resendIn > 0}
                type="button">
                {resendIn > 0 ? `Resend OTP in ${resendIn}s` : 'Resend OTP'}
              </button>
              <button style={styles.changeBtn} onClick={() => setStep('email')} type="button">
                ← Change email
              </button>
            </div>
          </>
        )}

        {step === 'done' && (
          <div style={styles.doneBox}>
            <div style={styles.doneIcon}>✅</div>
            <h2 style={styles.title}>Password Updated</h2>
            <p style={styles.subtitle}>Redirecting you to login...</p>
            <Link to="/login" style={styles.linkText}>Go to Login now</Link>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  container: { minHeight: '100vh', background: '#001B48', display: 'flex', flexDirection: 'column' },
  top: { padding: '40px 24px 30px', textAlign: 'center' },
  logo: { fontSize: '52px', marginBottom: '8px' },
  appName: { fontSize: '26px', color: 'white', fontWeight: 'bold', marginBottom: '6px' },
  tagline: { fontSize: '15px', color: '#97CADB' },
  card: { background: 'white', borderRadius: '24px 24px 0 0', padding: '32px 24px', flex: 1, maxWidth: '480px', margin: '0 auto', width: '100%' },
  title: { fontSize: '22px', fontWeight: 'bold', marginBottom: '8px', color: '#001B48' },
  subtitle: { fontSize: '14px', color: '#666', marginBottom: '20px' },
  label: { display: 'block', fontSize: '14px', color: '#02457A', marginBottom: '6px', fontWeight: '600' },
  input: { width: '100%', padding: '12px', marginBottom: '16px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '16px', display: 'block', background: '#f8fbfc', color: '#001B48' },
  otpInput: { fontSize: '24px', letterSpacing: '8px', textAlign: 'center', fontWeight: 'bold' },
  timer: { fontSize: '13px', color: '#018ABE', marginTop: '-8px', marginBottom: '16px', textAlign: 'center' },
  button: { width: '100%', padding: '14px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '16px', fontWeight: 'bold', cursor: 'pointer' },
  link: { textAlign: 'center', marginTop: '16px', color: '#666' },
  linkText: { color: '#018ABE', fontWeight: 'bold', textDecoration: 'none' },
  resendRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' },
  resendBtn: { background: 'none', border: 'none', color: '#018ABE', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer', padding: 0 },
  changeBtn: { background: 'none', border: 'none', color: '#666', fontSize: '13px', cursor: 'pointer', padding: 0 },
  doneBox: { textAlign: 'center', padding: '20px 0' },
  doneIcon: { fontSize: '56px', marginBottom: '12px' },
};
