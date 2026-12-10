import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import API from '../api';
import toast from 'react-hot-toast';

export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const navigate = useNavigate();

  const browseAsGuest = () => {
    localStorage.setItem('guestMode', 'true');
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/menu');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await API.post('/auth/login', form);
      localStorage.removeItem('guestMode');
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      toast.success('Welcome back!');
      const role = res.data.user.role;
      if (role === 'admin') navigate('/admin');
      else if (role === 'kitchen') navigate('/kitchen');
      else if (role === 'tv') navigate('/tv');
      else navigate('/menu');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Login failed');
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.top}>
        <div style={styles.logoWrap}>
          <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" style={styles.logoImg} />
        </div>
        <h1 style={styles.appName}>Pavin Cafeteria</h1>
        <p style={styles.tagline}>Good food, fast service</p>
      </div>
      <div style={styles.card}>
        <h2 style={styles.title}>Welcome back</h2>
        <form onSubmit={handleSubmit}>
          <label style={styles.label}>Email</label>
          <input style={styles.input} type="email" placeholder="you@email.com"
            value={form.email} onChange={e => setForm({...form, email: e.target.value})} required />
          <label style={styles.label}>Password</label>
          <input style={styles.input} type="password" placeholder="••••••••"
            value={form.password} onChange={e => setForm({...form, password: e.target.value})} required />
          <Link to="/forgot-password" style={styles.forgotLink}>Forgot Password?</Link>
          <button style={styles.button} type="submit">Login</button>
        </form>
        <p style={styles.link}>Don't have an account? <Link to="/signup" style={styles.linkText}>Sign up</Link></p>
        <button type="button" style={styles.guestBtn} onClick={browseAsGuest}>Browse Menu as Guest →</button>
        <p style={styles.policy}><Link to="/privacy" style={styles.policyLink}>Privacy Policy</Link></p>
      </div>
    </div>
  );
}

const styles = {
  container: { minHeight: '100vh', background: '#001B48', display: 'flex', flexDirection: 'column' },
  top: { padding: '40px 24px 32px', textAlign: 'center' },
  logoWrap: { display: 'inline-block', background: '#ffffff', borderRadius: '20px', padding: '12px 24px', marginBottom: '16px', boxShadow: '0 8px 24px rgba(0, 0, 0, 0.22)' },
  logoImg: { width: '210px', maxWidth: '100%', height: 'auto', display: 'block', objectFit: 'contain' },
  appName: { fontSize: '28px', color: 'white', fontWeight: 'bold', marginBottom: '8px' },
  tagline: { fontSize: '16px', color: '#97CADB' },
  card: { background: 'white', borderRadius: '24px 24px 0 0', padding: '32px 24px', flex: 1, maxWidth: '480px', margin: '0 auto', width: '100%' },
  title: { fontSize: '22px', fontWeight: 'bold', marginBottom: '24px', color: '#001B48' },
  label: { display: 'block', fontSize: '14px', color: '#02457A', marginBottom: '6px', fontWeight: '600' },
  input: { width: '100%', padding: '12px', marginBottom: '16px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '16px', display: 'block', background: '#f8fbfc', color: '#001B48' },
  button: { width: '100%', padding: '14px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '16px', fontWeight: 'bold', cursor: 'pointer' },
  link: { textAlign: 'center', marginTop: '16px', color: '#666' },
  linkText: { color: '#018ABE', fontWeight: 'bold', textDecoration: 'none' },
  forgotLink: { display: 'block', textAlign: 'right', color: '#018ABE', fontSize: '13px', fontWeight: '600', textDecoration: 'none', marginTop: '-8px', marginBottom: '20px' },
  guestBtn: { display: 'block', width: '100%', marginTop: '12px', padding: '13px', background: 'white', color: '#02457A', border: '1.5px solid #02457A', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  policy: { textAlign: 'center', marginTop: '10px' },
  policyLink: { color: '#8a99a0', fontSize: '12px', textDecoration: 'underline' }
};