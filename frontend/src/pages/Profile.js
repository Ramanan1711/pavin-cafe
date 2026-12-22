import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import API from '../api';
import StarRating from '../components/StarRating';
import AppIcon from '../components/AppIcon';
import './Profile.css';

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
    <div className="prf-page">
      <header className="prf-hero">
        <div className="prf-hero-inner">
          <div className="prf-brand-group">
            <div className="prf-logo-badge">
              <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" className="prf-logo-img" />
            </div>
            <div>
              <p className="prf-kicker">Sorgavasal · Pavin Cafeteria</p>
              <h1 className="prf-title">My Profile</h1>
              <p className="prf-subtitle">Manage your account, feedback &amp; support</p>
            </div>
          </div>
          <nav className="prf-nav-actions" aria-label="Customer navigation">
            <button type="button" className="prf-nav-btn" onClick={() => navigate('/menu')}>
              <AppIcon name="utensils" size={14} />Menu
            </button>
            <button type="button" className="prf-nav-btn" onClick={() => navigate('/orders')}>
              <AppIcon name="clipboard" size={14} />Orders
            </button>
          </nav>
        </div>
      </header>

      <main className="prf-body">
        <section className="prf-identity-card" aria-label="Account identity">
          <div className="prf-avatar">{initial}</div>
          <div className="prf-identity-info">
            <p className="prf-name">{user.name || 'Customer'}</p>
            {user.email && <p className="prf-meta">{user.email}</p>}
            {user.phone && <p className="prf-meta">{user.phone}</p>}
            <span className="prf-role-pill">
              <AppIcon name="user" size={12} />
              {user.role || 'Customer'}
            </span>
          </div>
        </section>

        <section className="prf-menu-card" aria-label="Account actions">
          <button type="button" className="prf-row" onClick={() => navigate('/orders')}>
            <span className="prf-row-icon"><AppIcon name="clipboard" size={18} /></span>
            <span className="prf-row-text">
              <span className="prf-row-label">My Orders</span>
              <span className="prf-row-sub">Track active orders, QR codes &amp; invoices</span>
            </span>
            <span className="prf-row-chevron">›</span>
          </button>

          <button type="button" className="prf-row" onClick={openSubsidyFeedback}>
            <span className="prf-row-icon is-amber"><AppIcon name="star" size={18} /></span>
            <span className="prf-row-text">
              <span className="prf-row-label">Subsidy Feedback</span>
              <span className="prf-row-sub">Rate your subsidized meal plan experience</span>
            </span>
            <span className="prf-row-chevron">›</span>
          </button>

          <button type="button" className="prf-row" onClick={() => navigate('/support')}>
            <span className="prf-row-icon"><AppIcon name="ticket" size={18} /></span>
            <span className="prf-row-text">
              <span className="prf-row-label">Raise Issue / Support</span>
              <span className="prf-row-sub">Report wallet, meal plan or order issues</span>
            </span>
            <span className="prf-row-chevron">›</span>
          </button>

          <button type="button" className="prf-row" onClick={() => navigate('/forgot-password')}>
            <span className="prf-row-icon"><AppIcon name="key" size={18} /></span>
            <span className="prf-row-text">
              <span className="prf-row-label">Change Password</span>
              <span className="prf-row-sub">Reset or update your login password</span>
            </span>
            <span className="prf-row-chevron">›</span>
          </button>

          <button type="button" className="prf-row" onClick={logout}>
            <span className="prf-row-icon"><AppIcon name="logout" size={18} /></span>
            <span className="prf-row-text">
              <span className="prf-row-label">Log Out</span>
              <span className="prf-row-sub">Sign out from this device</span>
            </span>
            <span className="prf-row-chevron">›</span>
          </button>
        </section>

        <section className="prf-danger-card" aria-label="Danger zone">
          <p className="prf-danger-title">Danger Zone</p>
          <button type="button" className="prf-delete-btn" onClick={() => setShowDelete(true)}>
            <AppIcon name="trash" size={15} />
            Delete My Account
          </button>
          <p className="prf-danger-note">
            Permanently deletes your account and personal data (name, email, phone). Any pending
            orders are cancelled. This action cannot be undone.
          </p>
        </section>
      </main>

      {showFeedback && (
        <div className="prf-modal" onClick={(e) => { if (e.target === e.currentTarget) setShowFeedback(false); }}>
          <div className="prf-modal-card">
            <h2 className="prf-modal-title">
              <AppIcon name="star" size={19} color="#d97706" />
              Subsidy Meal Feedback
            </h2>
            <p className="prf-modal-sub">
              Share your feedback on our subsidized meal service.
            </p>
            <form onSubmit={submitSubsidyFb}>
              {mySubs.length > 0 && (
                <>
                  <label className="prf-label">Meal Plan</label>
                  <select
                    className="prf-input"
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
              <label className="prf-label">Rating</label>
              <div style={{ marginBottom: '14px' }}>
                <StarRating interactive value={fbRating} onChange={setFbRating} size={28} />
              </div>
              <label className="prf-label">Comments (Optional)</label>
              <textarea
                className="prf-input"
                style={{ minHeight: '84px', resize: 'vertical' }}
                maxLength={500}
                placeholder="Share your experience (food quality, taste, portion, service)..."
                value={fbComment}
                onChange={(e) => setFbComment(e.target.value)}
              />
              <div className="prf-modal-actions">
                <button type="submit" disabled={submittingFb} className="prf-btn-primary">
                  {submittingFb ? 'Submitting...' : 'Submit Feedback'}
                </button>
                <button type="button" className="prf-btn-secondary" onClick={() => setShowFeedback(false)}>
                  Close
                </button>
              </div>
            </form>

            {mySubsidyFb.length > 0 && (
              <div className="prf-history">
                <p className="prf-history-title">Your Recent Subsidy Feedback</p>
                {mySubsidyFb.map((item) => (
                  <div key={item.id} className="prf-history-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <StarRating value={item.rating} size={15} />
                      <span style={{ fontSize: '11px', color: '#54757c' }}>
                        {new Date(item.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </span>
                    </div>
                    {item.plan_name && (
                      <div style={{ fontSize: '12px', fontWeight: '700', color: '#154d55', marginBottom: '2px' }}>
                        {item.plan_name}
                      </div>
                    )}
                    {item.comment && <div style={{ fontSize: '13px', color: '#0e3b43' }}>{item.comment}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {showDelete && (
        <div className="prf-modal" onClick={(e) => { if (e.target === e.currentTarget && !deleting) setShowDelete(false); }}>
          <div className="prf-modal-card is-center">
            <h2 className="prf-modal-title">Delete Account?</h2>
            <p className="prf-modal-sub">
              This cannot be undone. Your name, email, phone number and account access will be
              permanently removed, and any pending orders will be cancelled.
            </p>
            <button
              type="button"
              className="prf-btn-danger"
              onClick={deleteAccount}
              disabled={deleting}
            >
              {deleting ? 'Deleting…' : 'Yes, delete my account'}
            </button>
            <button type="button" className="prf-btn-secondary" style={{ width: '100%' }} onClick={() => setShowDelete(false)} disabled={deleting}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
