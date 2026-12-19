import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import API from '../api';

const ROLE_COLORS = {
  admin: '#154d55',
  kitchen: '#e65100',
  tv: '#1b656e',
};

export default function RoleManagement() {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState('admin');
  const [submitting, setSubmitting] = useState(false);

  const currentUser = (() => {
    try { return JSON.parse(localStorage.getItem('user') || '{}'); } catch { return {}; }
  })();
  const isSuperAdmin = Boolean(
    currentUser?.role === 'admin' && (
      currentUser?.is_super_admin === true ||
      Number(currentUser?.id) === 24 ||
      String(currentUser?.email || '').toLowerCase() === 'admin@pavincafeteria.com'
    )
  );

  const loadAdmins = useCallback(() => {
    if (!isSuperAdmin) { setLoading(false); return; }
    setLoading(true);
    API.get('/customers/admins')
      .then((res) => setUsers(res.data || []))
      .catch((err) => toast.error(err.response?.data?.message || 'Could not load role accounts'))
      .finally(() => setLoading(false));
  }, [isSuperAdmin]);

  useEffect(() => { loadAdmins(); }, [loadAdmins]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !password) {
      return toast.error('Enter Name, Email, and Password');
    }
    if (password.length < 6) {
      return toast.error('Password must be at least 6 characters');
    }
    setSubmitting(true);
    try {
      await API.post('/customers/admins', {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        role,
      });
      toast.success(`${role.toUpperCase()} account created for ${name.trim()}`);
      setName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setRole('admin');
      loadAdmins();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create account');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (u) => {
    if (!window.confirm(`Remove ${u.role.toUpperCase()} account "${u.name}" (${u.email})?`)) return;
    try {
      await API.delete(`/customers/admins/${u.id}`);
      toast.success(`Removed ${u.name}`);
      loadAdmins();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not remove account');
    }
  };

  return (
    <div style={s.container}>
      <div style={s.header}>
        <div style={s.headerBrand}>
          <div style={s.logoBadge}>
            <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" style={s.logoImg} />
          </div>
          <div>
            <p style={s.headerKicker}>Pavin Cafeteria</p>
            <h1 style={s.headerTitle}>Role &amp; Admin Provisioning</h1>
          </div>
        </div>
        <button type="button" style={s.backBtn} onClick={() => navigate('/admin')}>← Admin</button>
      </div>

      <div style={s.body}>
        {!isSuperAdmin ? (
          <div style={{ ...s.card, maxWidth: '520px', margin: '40px auto', textAlign: 'center' }}>
            <h2 style={s.cardTitle}>🔒 Super Admin Access Required</h2>
            <p style={s.muted}>Only the Super Admin (admin@pavincafeteria.com) can access Role Management.</p>
            <button type="button" style={{ ...s.primaryBtn, marginTop: '14px' }} onClick={() => navigate('/admin')}>
              ← Back to Admin
            </button>
          </div>
        ) : (
        <div style={s.grid}>
          <form onSubmit={handleCreate} style={s.card}>
            <h2 style={s.cardTitle}>➕ Create Admin</h2>

            <label style={s.label}>Role *</label>
            <select
              style={{ ...s.input, background: 'white' }}
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="admin">Admin</option>
            </select>

            <label style={s.label}>Full Name *</label>
            <input
              style={s.input}
              placeholder="e.g. Suresh Kumar"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />

            <label style={s.label}>Email Address *</label>
            <input
              type="email"
              style={s.input}
              placeholder="admin@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <label style={s.label}>Phone (Optional)</label>
            <input
              style={s.input}
              placeholder="10-digit mobile"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />

            <label style={s.label}>Password *</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                style={{ ...s.input, paddingRight: '64px' }}
                placeholder="Minimum 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={6}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                style={s.togglePwBtn}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{ ...s.primaryBtn, marginTop: '18px', opacity: submitting ? 0.6 : 1 }}
            >
              {submitting ? 'Creating...' : `Create ${role.charAt(0).toUpperCase() + role.slice(1)} Account`}
            </button>
          </form>

          <div style={s.card}>
            <h2 style={s.cardTitle}>🛡️ Active Admin Accounts ({users.length})</h2>
            {loading ? (
              <p style={s.muted}>Loading accounts...</p>
            ) : users.length === 0 ? (
              <p style={s.muted}>No admin accounts found.</p>
            ) : (
              <div style={s.list}>
                {users.map((u) => {
                  const isSelf = Number(u.id) === Number(currentUser.id);
                  return (
                    <div key={u.id} style={s.userRow}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong style={{ color: '#0e3b43', fontSize: '15px' }}>{u.name}</strong>
                          <span style={{ ...s.badge, background: ROLE_COLORS[u.role] || '#154d55' }}>
                            {u.role}
                          </span>
                          {u.is_super_admin && <span style={s.superTag}>⭐ Super Admin</span>}
                          {isSelf && <span style={s.youTag}>You</span>}
                        </div>
                        <div style={s.userMeta}>{u.email}{u.phone ? ` · ${u.phone}` : ''}</div>
                      </div>
                      {!isSelf && !u.is_super_admin && (
                        <button type="button" style={s.removeBtn} onClick={() => handleDelete(u)}>
                          Remove
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}

const s = {
  container: { minHeight: '100vh', background: '#edf5f6' },
  header: {
    background: 'linear-gradient(145deg, #0b2d33 0%, #154d55 52%, #237882 100%)',
    padding: '16px 24px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
  },
  headerBrand: { display: 'flex', alignItems: 'center', gap: '14px' },
  logoBadge: { background: '#fff', borderRadius: '12px', padding: '5px 11px', display: 'inline-flex', alignItems: 'center' },
  logoImg: { height: '32px', width: 'auto', display: 'block', objectFit: 'contain' },
  headerKicker: { margin: '0 0 2px', fontSize: '11px', fontWeight: '700', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#b6e2e6' },
  headerTitle: { margin: 0, fontSize: '20px', color: 'white', fontWeight: '700' },
  backBtn: { padding: '9px 16px', background: 'rgba(255,255,255,0.14)', color: 'white', border: '1px solid rgba(255,255,255,0.28)', borderRadius: '10px', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  body: { padding: '24px', maxWidth: '1200px', margin: '0 auto' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '20px', alignItems: 'start' },
  card: { background: 'white', border: '1px solid #d5e8eb', borderRadius: '16px', padding: '22px', boxShadow: '0 6px 18px rgba(11,45,51,0.06)' },
  cardTitle: { margin: '0 0 14px', fontSize: '17px', fontWeight: '700', color: '#0e3b43' },
  label: { display: 'block', fontSize: '12px', fontWeight: '700', color: '#154d55', marginBottom: '6px', marginTop: '10px', textTransform: 'uppercase' },
  input: { width: '100%', padding: '10px 12px', border: '1.5px solid #cde2e6', borderRadius: '9px', fontSize: '14px', color: '#0e3b43', boxSizing: 'border-box' },
  togglePwBtn: { position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#1b656e', fontWeight: '700', fontSize: '12px', cursor: 'pointer' },
  primaryBtn: { width: '100%', padding: '12px', background: 'linear-gradient(135deg, #1b656e 0%, #31929b 100%)', color: 'white', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: '700', cursor: 'pointer' },
  list: { display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '460px', overflowY: 'auto' },
  userRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '12px 14px', background: '#f5fafb', borderRadius: '12px', border: '1px solid #d5e8eb' },
  userMeta: { fontSize: '12px', color: '#4c757d', marginTop: '3px' },
  badge: { padding: '2px 9px', borderRadius: '999px', color: 'white', fontSize: '11px', fontWeight: '700', textTransform: 'uppercase' },
  youTag: { padding: '2px 8px', borderRadius: '999px', background: '#d6ecf4', color: '#0e3b43', fontSize: '11px', fontWeight: '700' },
  superTag: { padding: '2px 9px', borderRadius: '999px', background: '#fef3c7', color: '#92400e', border: '1px solid #f59e0b', fontSize: '11px', fontWeight: '700' },
  removeBtn: { padding: '6px 12px', background: '#fff5f5', color: '#c62828', border: '1px solid #ffcdd2', borderRadius: '8px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' },
  muted: { color: '#4c757d', fontSize: '14px' },
};
