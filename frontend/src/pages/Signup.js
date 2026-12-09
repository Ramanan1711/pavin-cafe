import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';
import PasswordInput from '../components/PasswordInput';

const OTP_TTL_SEC = 10 * 60;
const RESEND_COOLDOWN_SEC = 30;

export default function Signup() {
  const navigate = useNavigate();
  const [step, setStep] = useState('details'); // 'details' | 'otp'
  const [form, setForm] = useState({ name: '', email: '', password: '' });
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
    <div style={styles.container}>
      <div style={styles.top}>
        <div style={styles.logo}>🍽️</div>
        <h1 style={styles.appName}>Pavin Cafeteria</h1>
        <p style={styles.tagline}>Create your account</p>
      </div>
      <div style={styles.card}>
        {step === 'details' ? (
          <>
            <h2 style={styles.title}>Get started</h2>
            <form onSubmit={sendOtp}>
              <label style={styles.label}>Full Name</label>
              <input style={styles.input} type="text" placeholder="Your name"
                value={form.name} onChange={e => setForm({...form, name: e.target.value})} required />
              <label style={styles.label}>Email</label>
              <input style={styles.input} type="email" placeholder="you@email.com"
                value={form.email} onChange={e => setForm({...form, email: e.target.value})} required />
              <label style={styles.label}>Password</label>
              <PasswordInput style={styles.input} placeholder="••••••••" minLength={8} autoComplete="new-password"
                value={form.password} onChange={e => setForm({...form, password: e.target.value})} required />
              <button style={styles.button} type="submit" disabled={loading}>
                {loading ? 'Sending...' : 'Send OTP'}
              </button>
            </form>
            <p style={styles.link}>Already have an account? <Link to="/login" style={styles.linkText}>Login</Link></p>
          </>
        ) : (
          <>
            <h2 style={styles.title}>Verify your email</h2>
            <p style={styles.subtitle}>We sent a 6-digit code to <b>{form.email}</b></p>
            <form onSubmit={createAccount}>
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
              <button style={styles.button} type="submit" disabled={loading || expiresIn <= 0}>
                {loading ? 'Creating account...' : 'Create Account'}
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
              <button style={styles.changeBtn} onClick={() => setStep('details')} type="button">
                ← Change details
              </button>
            </div>
          </>
        )}
        <p style={styles.policy}>
          By continuing you agree to our <Link to="/privacy" style={styles.policyLink}>Privacy Policy</Link>.
        </p>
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
  policy: { textAlign: 'center', marginTop: '18px', fontSize: '12px', color: '#8a99a0' },
  policyLink: { color: '#8a99a0', fontWeight: '600', textDecoration: 'underline' },
};
