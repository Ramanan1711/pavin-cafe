import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import API from '../api';
import toast from 'react-hot-toast';
import AppIcon from '../components/AppIcon';
import './MealPlanSubscribe.css';

const fmtDate = (dateStr) =>
  dateStr ? new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

// "DD Mon YYYY HH:MM" in IST, for the subscription-window deadline.
const fmtWindowDeadline = (isoValue) => {
  if (!isoValue) return null;
  const d = new Date(isoValue);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('day')} ${get('month')} ${get('year')} ${get('hour')}:${get('minute')}`;
};

const dayStatusColor = (status) => {
  if (status === 'collected') return '#4caf50';
  if (status === 'confirmed') return '#018ABE';
  if (status === 'opted_out') return '#9e9e9e';
  if (status === 'no_show') return '#e53935';
  return '#ff9800'; // pending
};

export default function MealPlanSubscribe() {
  const [tab, setTab] = useState('available');
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState({ balance: 0, available_balance: 0, transactions: [] });

  const [subscribeFor, setSubscribeFor] = useState(null);
  const [employeeForm, setEmployeeForm] = useState({
    name: '', email: '', phone: '', phase: '', pis_id: '', floor: '',
  });
  const [formErrors, setFormErrors] = useState({
    name: false, email: false, phone: false, phase: false, pis_id: false, floor: false,
  });
  const [subscribing, setSubscribing] = useState(false);
  const [useWallet, setUseWallet] = useState(false);
  const [acceptedPenalty, setAcceptedPenalty] = useState(false);
  const [rechargeAmount, setRechargeAmount] = useState('');
  const [recharging, setRecharging] = useState(false);
  const [floors, setFloors] = useState([]);

  const [mySubs, setMySubs] = useState([]);
  const [subsLoading, setSubsLoading] = useState(true);
  const [viewDaysFor, setViewDaysFor] = useState(null);

  const [todayMeal, setTodayMeal] = useState({ today: null, tomorrow: null });
  const [todayMealLoading, setTodayMealLoading] = useState(true);
  const [optingOut, setOptingOut] = useState(false);

  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('user') || '{}');

  const loadAvailable = useCallback(() => {
    setLoading(true);
    API.get('/meal-plans/available').then((res) => setPlans(res.data)).finally(() => setLoading(false));
  }, []);

  const loadWallet = useCallback(() => {
    API.get('/meal-plans/my-wallet').then((res) => setWallet(res.data)).catch(() => {});
  }, []);

  const loadMySubs = useCallback(() => {
    setSubsLoading(true);
    API.get('/meal-plans/my-subscriptions').then((res) => setMySubs(res.data.subscriptions)).finally(() => setSubsLoading(false));
  }, []);

  const loadTodayMeal = useCallback(() => {
    setTodayMealLoading(true);
    API.get('/meal-plans/today-meal').then((res) => setTodayMeal(res.data)).finally(() => setTodayMealLoading(false));
  }, []);

  useEffect(() => { loadAvailable(); loadWallet(); }, [loadAvailable, loadWallet]);
  useEffect(() => { API.get('/meal-plans/floors').then((res) => setFloors(res.data)).catch(() => {}); }, []);
  useEffect(() => {
    if (tab === 'my-plans') {
      loadMySubs();
      loadTodayMeal();
      loadWallet();
    } else if (tab === 'wallet') {
      loadWallet();
    }
  }, [tab, loadMySubs, loadTodayMeal, loadWallet]);

  const doOptOut = async (dayId) => {
    setOptingOut(true);
    try {
      await API.post(`/meal-plans/days/${dayId}/opt-out`);
      toast.success('Opted out successfully.');
      loadTodayMeal();
      loadWallet();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not opt out');
    } finally {
      setOptingOut(false);
    }
  };

  const openSubscribe = (plan) => {
    setSubscribeFor(plan);
    setEmployeeForm({ name: '', email: '', phone: '', phase: '', pis_id: '', floor: '' });
    setFormErrors({
      name: false, email: false, phone: false, phase: false, pis_id: false, floor: false,
    });
    setUseWallet(false);
    setAcceptedPenalty(false);
    loadWallet();
  };

  const totalCost = subscribeFor ? Number(subscribeFor.customer_price_per_day) * subscribeFor.total_days : 0;
  const walletBalance = Number(wallet.balance || 0);
  const walletAvailable = Number(wallet.available_balance ?? Math.max(walletBalance, 0));
  const walletDebt = walletBalance < 0 ? Number(Math.abs(walletBalance).toFixed(2)) : 0;
  const maxWalletUse = walletAvailable > 0 ? Number(Math.min(walletAvailable, totalCost).toFixed(2)) : 0;
  const walletToUse = useWallet ? maxWalletUse : 0;
  const payNow = Number(Math.max(0, totalCost + walletDebt - walletToUse).toFixed(2));

  const fmtCutoffLabel = (planOrMeal) => {
    if (planOrMeal?.cutoff_label) return planOrMeal.cutoff_label;
    const raw = String(planOrMeal?.cutoff_time || '').trim();
    const m = raw.match(/^(\d{2}):(\d{2})/);
    if (!m) return 'the cutoff time';
    const h = Number(m[1]);
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
  };

  const doSubscribe = async () => {
    if (!acceptedPenalty) {
      toast.error('Please accept the no-show penalty policy before continuing');
      return;
    }
    const { name, email, phone, phase, pis_id, floor } = employeeForm;
    const phoneValid = /^\d{10}$/.test(phone.trim());
    setFormErrors({
      name: !name.trim(),
      email: !email.trim(),
      phone: !phoneValid,
      phase: !phase.trim(),
      pis_id: !pis_id.trim(),
      floor: !floor.trim(),
    });
    if (!name.trim() || !email.trim() || !phoneValid || !phase.trim() || !pis_id.trim() || !floor.trim()) {
      return toast.error(phone.trim() && !phoneValid ? 'Phone number must be 10 digits' : 'Please fill in all employee details');
    }
    setSubscribing(true);
    try {
      const res = await API.post(`/meal-plans/${subscribeFor.id}/subscribe`, {
        name, email, phone, phase, pis_id, floor, wallet_used: walletToUse,
      });

      if (res.data.activated) {
        toast.success('Subscribed! Fully covered by your wallet.');
        setSubscribeFor(null);
        loadAvailable();
        loadWallet();
        return;
      }

      if (!window.Razorpay) {
        toast.error('Payment gateway not loaded. Please refresh and try again.');
        return;
      }
      const { razorpay, subscription } = res.data;
      const options = {
        key: razorpay.key_id,
        amount: razorpay.amount,
        currency: razorpay.currency,
        name: 'Pavin Cafeteria',
        description: `Meal Plan: ${subscribeFor.name}`,
        order_id: razorpay.razorpay_order_id,
        handler: async (response) => {
          try {
            await API.post(`/meal-plans/subscriptions/${subscription.id}/verify-payment`, {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            toast.success('Subscribed successfully!');
            setSubscribeFor(null);
            loadAvailable();
            loadWallet();
          } catch {
            toast.error('Payment received but verification failed. Please contact support.');
          }
        },
        modal: {
          ondismiss: async () => {
            // Mirrors Menu.js's own ondismiss: give verifyPayment a moment in
            // case this fired after a genuinely successful payment, rather
            // than assuming cancellation outright.
            await new Promise((resolve) => setTimeout(resolve, 3000));
            toast.error('Payment cancelled. You can try subscribing again.');
            loadAvailable();
            loadMySubs();
          },
        },
        prefill: { name: user.name, email: user.email },
        theme: { color: '#154d55' },
      };
      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', () => {
        toast.error('Payment failed. Please try again.');
      });
      rzp.open();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not subscribe');
    } finally {
      setSubscribing(false);
    }
  };

  const doRecharge = async () => {
    const amt = Number(rechargeAmount);
    if (!Number.isFinite(amt) || amt < 1) {
      return toast.error('Enter a valid amount (minimum ₹1)');
    }
    if (amt > 50000) {
      return toast.error('Maximum recharge is ₹50,000 per transaction');
    }
    if (!window.Razorpay) {
      return toast.error('Payment gateway not loaded. Please refresh and try again.');
    }
    setRecharging(true);
    try {
      const res = await API.post('/meal-plans/my-wallet/recharge', { amount: amt });
      const { razorpay_order_id, amount, currency, key_id } = res.data;
      const options = {
        key: key_id,
        amount,
        currency,
        name: 'Pavin Cafeteria',
        description: `Wallet Recharge (₹${amt.toFixed(2)})`,
        order_id: razorpay_order_id,
        handler: async (response) => {
          try {
            await API.post('/meal-plans/my-wallet/verify-recharge', {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            toast.success(`₹${amt.toFixed(2)} added to your wallet!`);
            setRechargeAmount('');
            loadWallet();
            loadTodayMeal();
            loadAvailable();
          } catch (err) {
            toast.error(err.response?.data?.message || 'Payment received but wallet verification failed. Contact support.');
          }
        },
        modal: {
          ondismiss: () => {
            toast.error('Wallet recharge cancelled.');
          },
        },
        prefill: { name: user.name, email: user.email },
        theme: { color: '#154d55' },
      };
      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', () => {
        toast.error('Wallet recharge failed. Please try again.');
      });
      rzp.open();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not start wallet recharge');
    } finally {
      setRecharging(false);
    }
  };

  if (loading && tab === 'available') {
    return (
      <div className="mps-loading">
        <div className="mps-spinner" />
        <span>Loading meal plans...</span>
      </div>
    );
  }

  return (
    <div className="mps-page">
      <header className="mps-hero">
        <div className="mps-hero-inner">
          <div className="mps-brand-group">
            <div className="mps-logo-badge">
              <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" className="mps-logo-img" />
            </div>
            <div>
              <p className="mps-kicker">Sorgavasal · Pavin Cafeteria</p>
              <h1 className="mps-title">Meal Plans</h1>
              <p className="mps-subtitle">Subscribe, track daily meals &amp; manage your wallet</p>
            </div>
          </div>
          <nav className="mps-nav-actions" aria-label="Customer navigation">
            <button type="button" className="mps-nav-btn" onClick={() => navigate('/menu')}><AppIcon name="utensils" size={14} />Menu</button>
            <button type="button" className="mps-nav-btn" onClick={() => navigate('/orders')}><AppIcon name="clipboard" size={14} />Orders</button>
          </nav>
        </div>
      </header>

      <main className="mps-body">
        <div className="mps-tabs" role="tablist">
          <button type="button" className={`mps-tab ${tab === 'available' ? 'is-active' : ''}`} onClick={() => setTab('available')}>Available Plans</button>
          <button type="button" className={`mps-tab ${tab === 'my-plans' ? 'is-active' : ''}`} onClick={() => setTab('my-plans')}>My Plans</button>
          <button type="button" className={`mps-tab ${tab === 'wallet' ? 'is-active' : ''}`} onClick={() => setTab('wallet')}>My Wallet</button>
        </div>

        {tab === 'available' && (
          plans.length === 0 ? (
            <div className="mps-empty">No meal plans are open for subscription right now.</div>
          ) : (
            plans.map((p) => {
              const subscribed = !!p.my_subscription_id && p.my_subscription_payment_status === 'paid';
              const cost = Number(p.customer_price_per_day) * p.total_days;
              const deadline = fmtWindowDeadline(p.subscription_end);
              return (
                <section key={p.id} className="mps-plan-card">
                  <div className="mps-plan-top">
                    <div>
                      <h3 className="mps-plan-name">{p.name}</h3>
                      <p className="mps-plan-dates">{fmtDate(p.start_date)} → {fmtDate(p.end_date)}</p>
                    </div>
                    {subscribed && <span className="mps-subscribed-pill"><AppIcon name="check-circle" size={13} style={{ marginRight: 4 }} />Subscribed</span>}
                  </div>
                  <div className="mps-stats-grid">
                    <div className="mps-stat-tile"><span className="mps-stat-label">Total Days</span><span className="mps-stat-val">{p.total_days}</span></div>
                    <div className="mps-stat-tile"><span className="mps-stat-label">Your Price/Day</span><span className="mps-stat-val">₹{Number(p.customer_price_per_day).toFixed(0)}</span></div>
                    <div className="mps-stat-tile"><span className="mps-stat-label">Subsidy/Day</span><span className="mps-stat-val">₹{Number(p.employee_subsidy_per_day).toFixed(0)}</span></div>
                    <div className="mps-stat-tile"><span className="mps-stat-label">Total Cost</span><span className="mps-stat-val-big">₹{cost.toFixed(0)}</span></div>
                  </div>
                  {deadline && <p className="mps-deadline"><AppIcon name="hourglass" size={13} />Subscribe by: {deadline}</p>}
                  <button
                    type="button"
                    className="mps-btn-primary"
                    disabled={subscribed}
                    onClick={() => openSubscribe(p)}
                  >
                    {subscribed ? 'Already Subscribed' : 'Subscribe Now →'}
                  </button>
                </section>
              );
            })
          )
        )}

        {tab === 'my-plans' && (
          <>
            {!todayMealLoading && (
              <div className="mps-today-section">
                <h2 className="mps-section-title">Today's &amp; Tomorrow's Meals</h2>

                {(() => {
                  const allUpcoming = [
                    ...(todayMeal.today_meals || (todayMeal.today ? [todayMeal.today] : [])),
                    ...(todayMeal.tomorrow_meals || (todayMeal.tomorrow ? [todayMeal.tomorrow] : [])),
                  ];
                  const lowPenaltyMeal = allUpcoming.find(
                    (m) => m && Number(m.penalty_amount || 0) > 0 && Number(m.wallet_balance || 0) < Number(m.penalty_amount || 0)
                  );
                  if (!lowPenaltyMeal) return null;
                  return (
                    <div className="mps-low-wallet-banner">
                      <AppIcon name="alert" size={16} color="#92400e" style={{ flexShrink: 0 }} />
                      <span>
                        <strong>Low Wallet Warning:</strong> Your balance (₹{Number(lowPenaltyMeal.wallet_balance || 0).toFixed(2)}) is below the <strong>₹{Number(lowPenaltyMeal.penalty_amount).toFixed(0)}</strong> no-show penalty for {lowPenaltyMeal.plan_name}. Recharge or opt out before {fmtCutoffLabel(lowPenaltyMeal)} to avoid a negative balance.
                      </span>
                    </div>
                  );
                })()}

                {(() => {
                  const list = todayMeal.today_meals || (todayMeal.today ? [todayMeal.today] : []);
                  if (list.length === 0) return <p className="mps-no-meal">No meal scheduled today</p>;
                  return list.map((m) => {
                    const typeIcon = m.meal_type === 'dinner'
                      ? <AppIcon name="moon" size={15} style={{ marginRight: 6 }} />
                      : <AppIcon name="sun" size={15} style={{ marginRight: 6 }} />;
                    const typeText = m.meal_type === 'dinner' ? 'Dinner' : 'Lunch';
                    const cutoffText = fmtCutoffLabel(m);
                    const penaltyAmt = Number(m.penalty_amount || 0);
                    const noShowCount = Number(m.no_show_count ?? todayMeal.no_show_count ?? 0);
                    const noShowTotal = Number(m.no_show_total ?? todayMeal.no_show_total ?? 0);
                    if (m.status === 'pending' && m.can_opt_out) {
                      return (
                        <div key={m.id} className="mps-meal-card mps-meal-pending">
                          <p className="mps-meal-heading">{typeIcon}{typeText} — Opt out by {cutoffText}</p>
                          <p className="mps-meal-plan">{m.plan_name}</p>
                          <p className="mps-meal-date">{fmtDate(m.date)}</p>
                          {penaltyAmt > 0 && (
                            <p className="mps-penalty-strip">
                              <AppIcon name="alert" size={13} color="#b45309" style={{ marginRight: 5, flexShrink: 0 }} />
                              Not eating today? Opt out before {cutoffText} — missing this meal deducts <strong>₹{penaltyAmt.toFixed(0)}</strong>.
                            </p>
                          )}
                          <button
                            type="button"
                            className="mps-opt-out-btn"
                            disabled={optingOut}
                            onClick={() => doOptOut(m.id)}
                          >
                            <AppIcon name="skip-forward" size={14} style={{ marginRight: 6 }} />
                            {optingOut ? 'Opting out...' : `Opt Out Today's ${m.meal_type === 'dinner' ? 'Dinner' : 'Meal'} (No Deduction)`}
                          </button>
                        </div>
                      );
                    }
                    if (m.status === 'pending' && !m.can_opt_out) {
                      if (m.insufficient_balance) {
                        return (
                          <div key={m.id} className="mps-meal-card mps-meal-danger">
                            <p className="mps-meal-heading" style={{ color: '#b91c1c' }}>{typeIcon}{typeText} — Insufficient Wallet Balance</p>
                            <p className="mps-meal-plan">{m.plan_name}</p>
                            <p className="mps-meal-date">
                              Wallet: ₹{Number(m.wallet_balance ?? 0).toFixed(2)} · Meal price: ₹{Number(m.meal_price ?? 0).toFixed(0)}
                            </p>
                            {noShowCount > 0 && (
                              <p className="mps-noshow-hint">
                                Includes {noShowCount} no-show {noShowCount === 1 ? 'penalty' : 'penalties'} = −₹{noShowTotal.toFixed(0)}
                              </p>
                            )}
                            <div className="mps-danger-actions">
                              <button type="button" className="mps-opt-out-btn" onClick={() => setTab('wallet')}>
                                <AppIcon name="receipt" size={14} style={{ marginRight: 6 }} />View Wallet History
                              </button>
                              <button type="button" className="mps-secondary-link-btn" onClick={() => setTab('available')}>
                                View Available Plans
                              </button>
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div key={m.id} className="mps-meal-card mps-meal-confirmed">
                          <p className="mps-meal-heading">{typeIcon}{typeText} — Today's meal confirmed</p>
                          <p className="mps-meal-plan">{m.plan_name}</p>
                          <p className="mps-meal-date">{fmtDate(m.date)}</p>
                        </div>
                      );
                    }
                    if (m.status === 'confirmed') {
                      if (m.insufficient_balance || !m.qr_token) {
                        return (
                          <div key={m.id} className="mps-meal-card mps-meal-danger">
                            <p className="mps-meal-heading" style={{ color: '#b91c1c' }}>{typeIcon}{typeText} — Insufficient Wallet Balance</p>
                            <p className="mps-meal-plan">{m.plan_name}</p>
                            <p className="mps-meal-date">
                              Wallet: ₹{Number(m.wallet_balance ?? 0).toFixed(2)} · Meal price: ₹{Number(m.meal_price ?? 0).toFixed(0)}
                            </p>
                            {noShowCount > 0 && (
                              <p className="mps-noshow-hint">
                                Includes {noShowCount} no-show {noShowCount === 1 ? 'penalty' : 'penalties'} = −₹{noShowTotal.toFixed(0)}
                              </p>
                            )}
                            <div className="mps-danger-actions">
                              <button type="button" className="mps-opt-out-btn" onClick={() => setTab('wallet')}>
                                <AppIcon name="receipt" size={14} style={{ marginRight: 6 }} />View Wallet History
                              </button>
                              <button type="button" className="mps-secondary-link-btn" onClick={() => setTab('available')}>
                                View Available Plans
                              </button>
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div key={m.id} className="mps-meal-card mps-meal-confirmed">
                          <p className="mps-meal-heading">{typeIcon}{typeText} — Confirmed · Show QR to collect</p>
                          <div className="mps-qr-frame">
                            <QRCodeSVG value={JSON.stringify({ token: m.qr_token, date: m.date })} size={196} fgColor="#0e3b43" />
                          </div>
                          <p className="mps-meal-plan">{m.plan_name}</p>
                          <p className="mps-meal-date">{fmtDate(m.date)}</p>
                        </div>
                      );
                    }
                    if (m.status === 'collected') {
                      return (
                        <div key={m.id} className="mps-meal-card mps-meal-collected">
                          <p className="mps-meal-heading">{typeIcon}{typeText} — <AppIcon name="check-circle" size={14} color="#15803d" style={{ margin: '0 4px' }} />Collected</p>
                          <p className="mps-meal-plan">{m.plan_name}</p>
                        </div>
                      );
                    }
                    if (m.status === 'no_show') {
                      return (
                        <div key={m.id} className="mps-meal-card mps-meal-noshow">
                          <p className="mps-meal-heading">{typeIcon}{typeText} — <AppIcon name="x-circle" size={14} color="#dc2626" style={{ margin: '0 4px' }} />Missed</p>
                          <p className="mps-meal-plan">{m.plan_name}</p>
                        </div>
                      );
                    }
                    if (m.status === 'opted_out') {
                      return (
                        <div key={m.id} className="mps-meal-card mps-meal-optedout">
                          <p className="mps-meal-heading">{typeIcon}{typeText} — <AppIcon name="skip-forward" size={14} color="#c2410c" style={{ margin: '0 4px' }} />Opted out</p>
                          <p className="mps-meal-plan">{m.plan_name}</p>
                        </div>
                      );
                    }
                    return null;
                  });
                })()}

                {(() => {
                  const list = todayMeal.tomorrow_meals || (todayMeal.tomorrow ? [todayMeal.tomorrow] : []);
                  if (list.length === 0) return <p className="mps-no-meal">No meal scheduled tomorrow</p>;
                  return list.map((m) => {
                    const typeIcon = m.meal_type === 'dinner'
                      ? <AppIcon name="moon" size={15} style={{ marginRight: 6 }} />
                      : <AppIcon name="sun" size={15} style={{ marginRight: 6 }} />;
                    const typeText = m.meal_type === 'dinner' ? 'Dinner' : 'Lunch';
                    if (m.status === 'pending' && m.can_opt_out) {
                      const cutoffText = fmtCutoffLabel(m);
                      const penaltyAmt = Number(m.penalty_amount || 0);
                      return (
                        <div key={m.id} className="mps-meal-card mps-meal-pending">
                          <p className="mps-meal-heading">{typeIcon}{typeText} Tomorrow — Opt out by {cutoffText}</p>
                          <p className="mps-meal-plan">{m.plan_name}</p>
                          <p className="mps-meal-date">{fmtDate(m.date)}</p>
                          {penaltyAmt > 0 && (
                            <p className="mps-penalty-strip">
                              <AppIcon name="alert" size={13} color="#b45309" style={{ marginRight: 5, flexShrink: 0 }} />
                              Not eating tomorrow? Opt out before {cutoffText} — missing this meal deducts <strong>₹{penaltyAmt.toFixed(0)}</strong>.
                            </p>
                          )}
                          <button
                            type="button"
                            className="mps-opt-out-btn"
                            disabled={optingOut}
                            onClick={() => doOptOut(m.id)}
                          >
                            <AppIcon name="skip-forward" size={14} style={{ marginRight: 6 }} />
                            {optingOut ? 'Opting out...' : `Opt Out Tomorrow's ${m.meal_type === 'dinner' ? 'Dinner' : 'Meal'} (No Deduction)`}
                          </button>
                        </div>
                      );
                    }
                    if ((m.status === 'pending' && !m.can_opt_out) || m.status === 'confirmed') {
                      return (
                        <div key={m.id} className="mps-meal-card mps-meal-confirmed">
                          <p className="mps-meal-heading">{typeIcon}{typeText} Tomorrow — <AppIcon name="check-circle" size={14} color="#15803d" style={{ margin: '0 4px' }} />Confirmed</p>
                          <p className="mps-meal-plan">{m.plan_name}</p>
                          <p className="mps-meal-date">{fmtDate(m.date)}</p>
                        </div>
                      );
                    }
                    if (m.status === 'opted_out') {
                      return (
                        <div key={m.id} className="mps-meal-card mps-meal-optedout">
                          <p className="mps-meal-heading">{typeIcon}{typeText} Tomorrow — <AppIcon name="skip-forward" size={14} color="#c2410c" style={{ margin: '0 4px' }} />Opted out</p>
                          <p className="mps-meal-plan">{m.plan_name}</p>
                        </div>
                      );
                    }
                    return null;
                  });
                })()}
              </div>
            )}

            <h2 className="mps-section-title">Subscribed Plans</h2>
            {mySubs.length > 0 && (
              <div className="mps-shared-wallet-disclaimer">
                <AppIcon name="info" size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  <strong>Shared Wallet Policy:</strong> If no-show penalties exceed the amount reserved for your current active plan, the extra amount will be deducted from your shared wallet balance (including funds paid for any upcoming subscribed meal plan). Opt out before your plan&apos;s cutoff time to avoid deductions.
                </span>
              </div>
            )}
            {subsLoading ? <p className="mps-loading-text">Loading your plans...</p> : (
              mySubs.length === 0 ? (
                <div className="mps-empty">You haven't subscribed to any meal plans yet.</div>
              ) : (
                mySubs.map((sub) => (
                  <section key={sub.id} className="mps-plan-card">
                    <div className="mps-plan-top">
                      <div>
                        <h3 className="mps-plan-name">{sub.plan_name}</h3>
                        <p className="mps-plan-dates">{fmtDate(sub.start_date)} → {fmtDate(sub.end_date)}</p>
                      </div>
                      <span
                        className="mps-status-pill"
                        style={{ background: sub.status === 'active' ? '#15803d' : sub.status === 'cancelled' ? '#dc2626' : '#64748b' }}
                      >
                        {sub.status}
                      </span>
                    </div>
                    <div className="mps-stats-grid">
                      <div className="mps-stat-tile"><span className="mps-stat-label">Remaining</span><span className="mps-stat-val-green">{sub.days_remaining}</span></div>
                      <div className="mps-stat-tile"><span className="mps-stat-label">Completed</span><span className="mps-stat-val">{sub.days_completed}</span></div>
                      <div className="mps-stat-tile"><span className="mps-stat-label">Opted Out</span><span className="mps-stat-val">{sub.days_opted_out}</span></div>
                      <div className="mps-stat-tile"><span className="mps-stat-label">Total Paid</span><span className="mps-stat-val">₹{Number(sub.amount_paid).toFixed(0)}</span></div>
                      <div className="mps-stat-tile"><span className="mps-stat-label">Wallet Used</span><span className="mps-stat-val">₹{Number(sub.wallet_used).toFixed(0)}</span></div>
                    </div>
                    <button type="button" className="mps-btn-secondary" onClick={() => setViewDaysFor(sub)}>
                      View Day-by-Day Status
                    </button>
                  </section>
                ))
              )
            )}
          </>
        )}

        {tab === 'wallet' && (
          <div>
            <div className="mps-wallet-card">
              <p className="mps-wallet-label">Your Wallet Balance</p>
              <p className={`mps-wallet-value ${Number(wallet.balance) >= 0 ? 'is-pos' : 'is-neg'}`}>
                ₹{Number(wallet.balance).toFixed(2)}
              </p>
              {Number(wallet.available_balance) !== Number(wallet.balance) && (
                <p className="mps-wallet-note">
                  ₹{Number(wallet.available_balance || 0).toFixed(2)} available for a new plan or menu order — the rest is reserved for your other active plan's remaining days
                </p>
              )}
            </div>

            <div className="mps-recharge-card">
              <div className="mps-recharge-head">
                <h3 className="mps-recharge-title">Add Money to Wallet</h3>
                <span className="mps-recharge-sub">Instant top-up via Razorpay (₹1 – ₹50,000)</span>
              </div>
              <div className="mps-recharge-presets">
                {[100, 200, 500, 1000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`mps-recharge-chip ${Number(rechargeAmount) === preset ? 'is-active' : ''}`}
                    onClick={() => setRechargeAmount(String(preset))}
                    disabled={recharging}
                  >
                    +₹{preset}
                  </button>
                ))}
              </div>
              <div className="mps-recharge-row">
                <input
                  type="number"
                  min="1"
                  max="50000"
                  step="1"
                  className="mps-recharge-input"
                  placeholder="Enter amount (₹)"
                  value={rechargeAmount}
                  onChange={(e) => setRechargeAmount(e.target.value)}
                  disabled={recharging}
                />
                <button
                  type="button"
                  className="mps-recharge-btn"
                  onClick={doRecharge}
                  disabled={recharging || !rechargeAmount}
                >
                  {recharging ? 'Processing…' : 'Add Money'}
                </button>
              </div>
              <p className="mps-recharge-note">
                <AppIcon name="info" size={13} style={{ marginRight: 5 }} />
                Added funds automatically clear any negative balance first, and your remaining active plan days stay reserved when subscribing to a new plan.
              </p>
            </div>

            <h2 className="mps-section-title">Transaction History</h2>
            {(!wallet.transactions || wallet.transactions.length === 0) ? (
              <div className="mps-empty">No wallet transactions yet.</div>
            ) : (
              <div className="mps-table-wrap">
                <table className="mps-table">
                  <thead>
                    <tr>
                      <th>Date</th><th>Type</th><th>Amount</th><th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wallet.transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td>{new Date(tx.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                        <td>{tx.type}</td>
                        <td style={{ color: Number(tx.amount) >= 0 ? '#15803d' : '#dc2626', fontWeight: 700 }}>
                          {Number(tx.amount) >= 0 ? '+' : ''}₹{Number(tx.amount).toFixed(2)}
                        </td>
                        <td>{tx.reason || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {subscribeFor && (
        <div className="mps-modal" onClick={(e) => { if (e.target === e.currentTarget && !subscribing) setSubscribeFor(null); }}>
          <div className="mps-modal-card">
            <h2 className="mps-modal-title">Subscribe: {subscribeFor.name}</h2>
            <p className="mps-modal-sub">
              {fmtDate(subscribeFor.start_date)} → {fmtDate(subscribeFor.end_date)} · {subscribeFor.total_days} days · ₹{Number(subscribeFor.customer_price_per_day).toFixed(0)}/day
            </p>

            <label className="mps-field-label">Name<span style={{ color: '#e53935' }}> *</span></label>
            <input className={`mps-input ${formErrors.name ? 'is-error' : ''}`} value={employeeForm.name}
              onChange={(e) => {
                setEmployeeForm({ ...employeeForm, name: e.target.value });
                setFormErrors({ ...formErrors, name: false });
              }} />
            <label className="mps-field-label">Email<span style={{ color: '#e53935' }}> *</span></label>
            <input type="email" className={`mps-input ${formErrors.email ? 'is-error' : ''}`} value={employeeForm.email}
              onChange={(e) => {
                setEmployeeForm({ ...employeeForm, email: e.target.value });
                setFormErrors({ ...formErrors, email: false });
              }} />
            <label className="mps-field-label">Phone Number<span style={{ color: '#e53935' }}> *</span></label>
            <input type="tel" maxLength={10} className={`mps-input ${formErrors.phone ? 'is-error' : ''}`} value={employeeForm.phone}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                setEmployeeForm({ ...employeeForm, phone: digits });
                setFormErrors({ ...formErrors, phone: false });
              }} />
            <label className="mps-field-label">Phase<span style={{ color: '#e53935' }}> *</span></label>
            <select
              className={`mps-input ${formErrors.phase ? 'is-error' : ''}`}
              value={employeeForm.phase}
              onChange={(e) => {
                setEmployeeForm({ ...employeeForm, phase: e.target.value });
                setFormErrors({ ...formErrors, phase: false });
              }}
            >
              <option value="">Select Phase</option>
              <option value="Phase 1">Phase 1</option>
              <option value="Phase 2">Phase 2</option>
            </select>
            <label className="mps-field-label">PIS ID<span style={{ color: '#e53935' }}> *</span></label>
            <input className={`mps-input ${formErrors.pis_id ? 'is-error' : ''}`} value={employeeForm.pis_id}
              onChange={(e) => {
                setEmployeeForm({ ...employeeForm, pis_id: e.target.value });
                setFormErrors({ ...formErrors, pis_id: false });
              }} />
            <label className="mps-field-label">Floor<span style={{ color: '#e53935' }}> *</span></label>
            <select
              className={`mps-input ${formErrors.floor ? 'is-error' : ''}`}
              value={employeeForm.floor}
              onChange={(e) => {
                setEmployeeForm({ ...employeeForm, floor: e.target.value });
                setFormErrors({ ...formErrors, floor: false });
              }}
              required
            >
              <option value="">Select Floor</option>
              {floors.map((f) => (
                <option key={f.id} value={f.name}>{f.name}</option>
              ))}
            </select>

            {maxWalletUse > 0 && (
              <label className={`mps-wallet-check ${useWallet ? 'is-checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={useWallet}
                  onChange={(e) => setUseWallet(e.target.checked)}
                />
                <div className="mps-wallet-check-body">
                  <span className="mps-wallet-check-title">
                    Use available wallet balance (₹{walletAvailable.toFixed(2)})
                  </span>
                  <span className="mps-wallet-check-sub">
                    Apply ₹{maxWalletUse.toFixed(2)} toward this plan
                    {walletBalance > walletAvailable
                      ? ` · ₹${(walletBalance - walletAvailable).toFixed(2)} reserved for active plan`
                      : ''}
                  </span>
                </div>
              </label>
            )}

            <div className="mps-breakdown">
              <div className="mps-breakdown-row"><span>Plan cost</span><span>₹{totalCost.toFixed(2)}</span></div>
              {walletDebt > 0 && (
                <div className="mps-breakdown-row" style={{ color: '#c62828' }}>
                  <span>Pending wallet dues</span>
                  <span>+₹{walletDebt.toFixed(2)}</span>
                </div>
              )}
              {walletToUse > 0 && (
                <div className="mps-breakdown-row" style={{ color: '#15803d', fontWeight: 700 }}>
                  <span>Wallet used</span>
                  <span>-₹{walletToUse.toFixed(2)}</span>
                </div>
              )}
              <div className="mps-breakdown-row mps-breakdown-total"><span>Pay now</span><span>₹{payNow.toFixed(2)}</span></div>
            </div>

            <label className={`mps-penalty-ack ${acceptedPenalty ? 'is-checked' : ''}`}>
              <input
                type="checkbox"
                checked={acceptedPenalty}
                onChange={(e) => setAcceptedPenalty(e.target.checked)}
              />
              <span>
                I understand that if I don&apos;t opt out before <strong>{fmtCutoffLabel(subscribeFor)}</strong>, a <strong>₹{Number(subscribeFor.penalty_amount || 0).toFixed(0)}</strong> no-show penalty will be deducted from my wallet.
              </span>
            </label>

            <div className="mps-modal-actions">
              <button type="button" className="mps-cancel-btn" onClick={() => setSubscribeFor(null)} disabled={subscribing}>Cancel</button>
              <button
                type="button"
                className="mps-pay-btn"
                onClick={doSubscribe}
                disabled={subscribing || !acceptedPenalty}
                style={!acceptedPenalty ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
              >
                {subscribing ? 'Processing...' : (payNow === 0 ? 'Activate with Wallet' : 'Proceed to Payment')}
              </button>
            </div>
          </div>
        </div>
      )}

      {viewDaysFor && (
        <div className="mps-modal" onClick={(e) => { if (e.target === e.currentTarget) setViewDaysFor(null); }}>
          <div className="mps-modal-card">
            <div className="mps-modal-header">
              <h2 className="mps-modal-title">{viewDaysFor.plan_name} — Days</h2>
              <button type="button" className="mps-close-btn" onClick={() => setViewDaysFor(null)}>✕</button>
            </div>
            <div className="mps-days-list">
              {viewDaysFor.days.map((d) => (
                <div key={d.id} className="mps-day-row">
                  <span>{fmtDate(d.date)}</span>
                  <span className="mps-day-badge" style={{ background: dayStatusColor(d.status) }}>{d.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
