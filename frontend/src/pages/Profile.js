import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import API from '../api';

export default function Profile() {
  const navigate = useNavigate();
  const [showDelete, setShowDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const user = JSON.parse(localStorage.getItem('user') || '{}');

  const logout = () => {
    localStorage.clear();
    navigate('/login', { replace: true });
  };

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      await API.delete('/auth/account');
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('guestMode');
      toast.success('Your account has been deleted.');
      navigate('/login', { replace: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete account');
      setDeleting(false);
    }
  };

  const initial = (user.name || user.email || '?').trim().charAt(0).toUpperCase();

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <button style={styles.backBtn} onClick={() => navigate('/menu')}>← Back</button>
        <h1 style={styles.headerTitle}>My Profile</h1>
        <div style={{ width: '60px' }} />
      </div>

      <div style={styles.body}>
        <div style={styles.identityCard}>
          <div style={styles.avatar}>{initial}</div>
          <p style={styles.name}>{user.name || 'Customer'}</p>
          {user.email && <p style={styles.email}>{user.email}</p>}
          {user.phone && <p style={styles.email}>{user.phone}</p>}
        </div>

        <button style={styles.row} onClick={() => navigate('/orders')}>
          <span style={styles.rowIcon}>📋</span>
          <span style={styles.rowLabel}>My Orders</span>
          <span style={styles.rowChevron}>›</span>
        </button>

        <button style={styles.row} onClick={() => navigate('/forgot-password')}>
          <span style={styles.rowIcon}>🔑</span>
          <span style={styles.rowLabel}>Change Password</span>
          <span style={styles.rowChevron}>›</span>
        </button>

        <button style={styles.row} onClick={logout}>
          <span style={styles.rowIcon}>🚪</span>
          <span style={styles.rowLabel}>Log Out</span>
          <span style={styles.rowChevron}>›</span>
        </button>

        <div style={styles.dangerZone}>
          <p style={styles.dangerTitle}>DANGER ZONE</p>
          <button style={styles.deleteBtn} onClick={() => setShowDelete(true)}>
            🗑️  Delete My Account
          </button>
          <p style={styles.dangerNote}>
            Permanently deletes your account and personal data (name, email, phone). Any pending
            orders are cancelled. This action cannot be undone.
          </p>
        </div>
      </div>

      {showDelete && (
        <div style={styles.modal}>
          <div style={styles.modalContent}>
            <h2 style={styles.modalTitle}>Delete Account?</h2>
            <p style={styles.deleteText}>
              This cannot be undone. Your name, email, phone number and account access will be
              permanently removed, and any pending orders will be cancelled.
            </p>
            <button
              style={{ ...styles.confirmDeleteBtn, opacity: deleting ? 0.6 : 1 }}
              onClick={deleteAccount}
              disabled={deleting}
            >
              {deleting ? 'Deleting…' : 'Yes, delete my account'}
            </button>
            <button style={styles.cancelBtn} onClick={() => setShowDelete(false)} disabled={deleting}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: { minHeight: '100vh', background: '#D6EBEE' },
  header: { background: '#02457A', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  backBtn: { background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: '10px', padding: '8px 14px', color: 'white', fontSize: '14px', cursor: 'pointer' },
  headerTitle: { fontSize: '20px', color: 'white', fontWeight: 'bold' },
  body: { padding: '16px', maxWidth: '480px', margin: '0 auto' },
  identityCard: { background: 'white', borderRadius: '16px', padding: '28px 24px', textAlign: 'center', marginBottom: '20px', boxShadow: '0 1px 6px rgba(0,0,0,0.07)' },
  avatar: { width: '72px', height: '72px', borderRadius: '50%', background: '#02457A', color: 'white', fontSize: '30px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' },
  name: { fontSize: '20px', fontWeight: 'bold', color: '#001B48', marginBottom: '4px' },
  email: { fontSize: '14px', color: '#018ABE', margin: '2px 0' },
  row: { width: '100%', background: 'white', borderRadius: '14px', padding: '16px', display: 'flex', alignItems: 'center', marginBottom: '10px', border: 'none', cursor: 'pointer', boxShadow: '0 1px 6px rgba(0,0,0,0.05)' },
  rowIcon: { fontSize: '18px', marginRight: '14px' },
  rowLabel: { flex: 1, fontSize: '15px', fontWeight: '600', color: '#001B48', textAlign: 'left' },
  rowChevron: { fontSize: '22px', color: '#97CADB' },
  dangerZone: { marginTop: '24px', paddingTop: '20px', borderTop: '1px solid #b9d7dc' },
  dangerTitle: { fontSize: '13px', fontWeight: 'bold', color: '#c62828', marginBottom: '12px', letterSpacing: '0.5px' },
  deleteBtn: { width: '100%', padding: '14px', background: '#fff5f5', color: '#c62828', border: '1.5px solid #c62828', borderRadius: '12px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  dangerNote: { fontSize: '12px', color: '#6a8b91', marginTop: '12px', lineHeight: 1.5, textAlign: 'center' },
  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  modalContent: { background: 'white', borderRadius: '20px', padding: '32px', textAlign: 'center', maxWidth: '340px', width: '90%' },
  modalTitle: { fontSize: '22px', fontWeight: 'bold', color: '#001B48', marginBottom: '8px' },
  deleteText: { fontSize: '14px', color: '#444', marginBottom: '20px', lineHeight: 1.5 },
  confirmDeleteBtn: { width: '100%', padding: '13px', background: '#c62828', color: 'white', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer', marginBottom: '10px' },
  cancelBtn: { width: '100%', padding: '13px', background: '#eceff1', color: '#333', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
};
