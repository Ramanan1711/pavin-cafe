import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import API from '../api';
import StarRating from '../components/StarRating';
import AppIcon from '../components/AppIcon';

export default function Profile() {
  const navigate = useNavigate();
  const [showDelete, setShowDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [mySubs, setMySubs] = useState([]);
  const [mySubsidyFb, setMySubsidyFb] = useState([]);
  const [fbSubId, setFbSubId] = useState('');
  const [fbRating, setFbRating] = useState(5);
  const [fbComment, setFbComment] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);
  const user = JSON.parse(localStorage.getItem('user') || '{}');

  const openSubsidyFeedback = async () => {
    setShowFeedback(true);
    setFbRating(5);
    setFbComment('');
    try {
      const [subsRes, fbRes] = await Promise.all([
        API.get('/meal-plans/my-subscriptions').catch(() => ({ data: { subscriptions: [] } })),
        API.get('/feedback/subsidy/my').catch(() => ({ data: [] })),
      ]);
      const subs = subsRes.data?.subscriptions || [];
      setMySubs(subs);
      setFbSubId(subs[0]?.id ? String(subs[0].id) : '');
      setMySubsidyFb(fbRes.data || []);
    } catch {
      // handled gracefully above
    }
  };

  const submitSubsidyFb = async (e) => {
    e.preventDefault();
    if (!fbRating) return toast.error('Please select a star rating');
    setSubmittingFb(true);
    try {
      await API.post('/feedback/subsidy', {
        subscription_id: fbSubId ? Number(fbSubId) : null,
        rating: fbRating,
        comment: fbComment,
      });
      toast.success('Thank you for your subsidy feedback!');
      setFbComment('');
      setFbRating(5);
      const fbRes = await API.get('/feedback/subsidy/my');
      setMySubsidyFb(fbRes.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not submit feedback');
    } finally {
      setSubmittingFb(false);
    }
  };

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
          <span style={styles.rowIcon}><AppIcon name="clipboard" size={18} color="#154d55" /></span>
          <span style={styles.rowLabel}>My Orders</span>
          <span style={styles.rowChevron}>›</span>
        </button>

        <button style={styles.row} onClick={openSubsidyFeedback}>
          <span style={styles.rowIcon}><AppIcon name="star" size={18} color="#154d55" /></span>
          <span style={styles.rowLabel}>Subsidy Feedback</span>
          <span style={styles.rowChevron}>›</span>
        </button>

        <button style={styles.row} onClick={() => navigate('/support')}>
          <span style={styles.rowIcon}><AppIcon name="ticket" size={18} color="#154d55" /></span>
          <span style={styles.rowLabel}>Raise Issue / Support</span>
          <span style={styles.rowChevron}>›</span>
        </button>

        <button style={styles.row} onClick={() => navigate('/forgot-password')}>
          <span style={styles.rowIcon}><AppIcon name="key" size={18} color="#154d55" /></span>
          <span style={styles.rowLabel}>Change Password</span>
          <span style={styles.rowChevron}>›</span>
        </button>

        <button style={styles.row} onClick={logout}>
          <span style={styles.rowIcon}><AppIcon name="logout" size={18} color="#154d55" /></span>
          <span style={styles.rowLabel}>Log Out</span>
          <span style={styles.rowChevron}>›</span>
        </button>

        <div style={styles.dangerZone}>
          <p style={styles.dangerTitle}>DANGER ZONE</p>
          <button style={styles.deleteBtn} onClick={() => setShowDelete(true)}>
            <AppIcon name="trash" size={15} style={{ marginRight: 7 }} />Delete My Account
          </button>
          <p style={styles.dangerNote}>
            Permanently deletes your account and personal data (name, email, phone). Any pending
            orders are cancelled. This action cannot be undone.
          </p>
        </div>
      </div>

      {showFeedback && (
        <div style={styles.modal}>
          <div style={{ ...styles.modalContent, maxWidth: '440px', maxHeight: '85vh', overflowY: 'auto', textAlign: 'left' }}>
            <h2 style={styles.modalTitle}><AppIcon name="star" size={18} color="#d97706" style={{ marginRight: 8 }} />Subsidy Meal Feedback</h2>
            <p style={{ fontSize: '13px', color: '#5B6B70', marginBottom: '14px' }}>
              Share your feedback on our subsidized meal service.
            </p>
            <form onSubmit={submitSubsidyFb}>
              {mySubs.length > 0 && (
                <>
                  <label style={styles.fbLabel}>Meal Plan</label>
                  <select
                    style={styles.fbInput}
                    value={fbSubId}
                    onChange={(e) => setFbSubId(e.target.value)}
                  >
                    {mySubs.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.plan_name} ({sub.pis_id || 'Subscribed'})
                      </option>
                    ))}
                    <option value="">General Subsidy Meal</option>
                  </select>
                </>
              )}
              <label style={styles.fbLabel}>Rating</label>
              <div style={{ marginBottom: '14px' }}>
                <StarRating interactive value={fbRating} onChange={setFbRating} size={28} />
              </div>
              <label style={styles.fbLabel}>Comments (Optional)</label>
              <textarea
                style={{ ...styles.fbInput, minHeight: '80px', resize: 'vertical' }}
                maxLength={500}
                placeholder="Share your experience (food quality, taste, portion, service)..."
                value={fbComment}
                onChange={(e) => setFbComment(e.target.value)}
              />
              <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
                <button
                  type="submit"
                  disabled={submittingFb}
                  style={{ ...styles.fbSubmitBtn, opacity: submittingFb ? 0.6 : 1 }}
                >
                  {submittingFb ? 'Submitting...' : 'Submit Feedback'}
                </button>
                <button type="button" style={{ ...styles.cancelBtn, flex: 1 }} onClick={() => setShowFeedback(false)}>
                  Close
                </button>
              </div>
            </form>

            {mySubsidyFb.length > 0 && (
              <div style={{ marginTop: '20px', borderTop: '1px solid #D6EBEE', paddingTop: '14px' }}>
                <p style={{ fontSize: '13px', fontWeight: 'bold', color: '#001B48', marginBottom: '10px' }}>
                  Your Recent Subsidy Feedback
                </p>
                {mySubsidyFb.map((item) => (
                  <div key={item.id} style={styles.fbHistoryCard}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <StarRating value={item.rating} size={15} />
                      <span style={{ fontSize: '11px', color: '#5B6B70' }}>
                        {new Date(item.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </span>
                    </div>
                    {item.plan_name && (
                      <div style={{ fontSize: '12px', fontWeight: '600', color: '#02457A', marginBottom: '2px' }}>
                        {item.plan_name}
                      </div>
                    )}
                    {item.comment && <div style={{ fontSize: '13px', color: '#333' }}>{item.comment}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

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
  fbLabel: { display: 'block', fontSize: '13px', fontWeight: 'bold', color: '#02457A', marginBottom: '6px' },
  fbInput: { width: '100%', padding: '10px 12px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '14px', color: '#001B48', marginBottom: '12px', boxSizing: 'border-box' },
  fbSubmitBtn: { flex: 1, padding: '13px', background: '#02457A', color: 'white', border: 'none', borderRadius: '8px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  fbHistoryCard: { background: '#f5fafb', border: '1px solid #D6EBEE', borderRadius: '10px', padding: '10px 12px', marginBottom: '8px' },
};
