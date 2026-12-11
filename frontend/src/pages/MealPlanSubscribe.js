import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import API from '../api';
import toast from 'react-hot-toast';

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
    name: '', email: '', phone: '', phase: '', pis_id: '', building: '', floor: '', department: '',
  });
  const [formErrors, setFormErrors] = useState({
    name: false, email: false, phone: false, phase: false, pis_id: false, building: false, floor: false, department: false,
  });
  const [subscribing, setSubscribing] = useState(false);
  const [floors, setFloors] = useState([]);

  const [mySubs, setMySubs] = useState([]);
  const [subsLoading, setSubsLoading] = useState(true);
  const [viewDaysFor, setViewDaysFor] = useState(null);

  const [todayMeal, setTodayMeal] = useState({ today: null, tomorrow: null });
  const [todayMealLoading, setTodayMealLoading] = useState(true);
  const [optingOut, setOptingOut] = useState(false);

  const [rechargeAmount, setRechargeAmount] = useState('200');
  const [recharging, setRecharging] = useState(false);

  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('user') || '{}');

  const loadAvailable = useCallback(() => {
    setLoading(true);
    API.get('/meal-plans/available').then((res) => setPlans(res.data)).finally(() => setLoading(false));
  }, []);

  const loadWallet = useCallback(() => {
    API.get('/meal-plans/my-wallet').then((res) => setWallet(res.data));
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
  useEffect(() => { if (tab === 'my-plans') { loadMySubs(); loadTodayMeal(); } }, [tab, loadMySubs, loadTodayMeal]);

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

  const doRecharge = async (e) => {
    e?.preventDefault();
    const numAmount = Number(rechargeAmount);
    if (!Number.isFinite(numAmount) || numAmount < 1 || numAmount > 50000) {
      return toast.error('Enter a valid amount between ₹1 and ₹50,000');
    }
    if (!window.Razorpay) {
      return toast.error('Payment gateway not loaded. Please refresh and try again.');
    }
    setRecharging(true);
    let paymentHandled = false;
    try {
      const res = await API.post('/meal-plans/my-wallet/recharge', { amount: numAmount });
      const { razorpay_order_id, amount, currency, key_id } = res.data;
      const options = {
        key: key_id,
        amount,
        currency,
        name: 'Pavin Cafeteria',
        description: `Wallet Recharge: ₹${numAmount.toFixed(2)}`,
        order_id: razorpay_order_id,
        handler: async (response) => {
          paymentHandled = true;
          try {
            const verifyRes = await API.post('/meal-plans/my-wallet/verify-recharge', {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            toast.success(`Wallet recharged! New balance: ₹${Number(verifyRes.data.balance).toFixed(2)}`);
            loadWallet();
          } catch {
            toast.error('Payment received but verification failed. Please contact support.');
          } finally {
            setRecharging(false);
          }
        },
        modal: {
          ondismiss: async () => {
            await new Promise((resolve) => setTimeout(resolve, 2000));
            if (paymentHandled) return;
            toast.error('Recharge cancelled');
            setRecharging(false);
          },
        },
        prefill: { name: user.name, email: user.email },
        theme: { color: '#02457A' },
      };
      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', () => {
        paymentHandled = true;
        toast.error('Recharge payment failed. Please try again.');
        setRecharging(false);
      });
      rzp.open();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not start recharge');
      setRecharging(false);
    }
  };

  const openSubscribe = (plan) => {
    setSubscribeFor(plan);
    setEmployeeForm({ name: '', email: '', phone: '', phase: '', pis_id: '', building: '', floor: '', department: '' });
    setFormErrors({
      name: false, email: false, phone: false, phase: false, pis_id: false, building: false, floor: false, department: false,
    });
    loadWallet();
  };

  const totalCost = subscribeFor ? Number(subscribeFor.customer_price_per_day) * subscribeFor.total_days : 0;
  const walletBalance = Number(wallet.balance || 0);
  const walletDebt = walletBalance < 0 ? Number(Math.abs(walletBalance).toFixed(2)) : 0;
  const walletToUse = 0;
  const payNow = Number((totalCost + walletDebt).toFixed(2));

  const doSubscribe = async () => {
    const { name, email, phone, phase, pis_id, building, floor, department } = employeeForm;
    const phoneValid = /^\d{10}$/.test(phone.trim());
    setFormErrors({
      name: !name.trim(),
      email: !email.trim(),
      phone: !phoneValid,
      phase: !phase.trim(),
      pis_id: !pis_id.trim(),
      building: !building.trim(),
      floor: !floor.trim(),
      department: !department.trim(),
    });
    if (!name.trim() || !email.trim() || !phoneValid || !phase.trim() || !pis_id.trim() || !building.trim() || !floor.trim() || !department.trim()) {
      return toast.error(phone.trim() && !phoneValid ? 'Phone number must be 10 digits' : 'Please fill in all employee details');
    }
    setSubscribing(true);
    try {
      const res = await API.post(`/meal-plans/${subscribeFor.id}/subscribe`, {
        name, email, phone, phase, pis_id, building, floor, department, wallet_used: walletToUse,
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
        theme: { color: '#02457A' },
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

  if (loading && tab === 'available') {
    return <div style={s.loadingScreen}>Loading meal plans...</div>;
  }

  return (
    <div style={s.container}>
      <div style={s.header}>
        <button style={s.backBtn} onClick={() => navigate('/menu')}>← Back</button>
        <h1 style={s.headerTitle}>🍽️ Meal Plans</h1>
        <div style={{ width: '70px' }} />
      </div>

      <div style={s.tabs}>
        <button style={tab === 'available' ? s.tabActive : s.tab} onClick={() => setTab('available')}>Available Plans</button>
        <button style={tab === 'my-plans' ? s.tabActive : s.tab} onClick={() => setTab('my-plans')}>My Plans</button>
        <button style={tab === 'wallet' ? s.tabActive : s.tab} onClick={() => setTab('wallet')}>My Wallet</button>
      </div>

      <div style={s.body}>
        {tab === 'available' && (
          plans.length === 0 ? (
            <div style={s.empty}><p style={s.emptyText}>No meal plans are open for subscription right now.</p></div>
          ) : (
            plans.map((p) => {
              const subscribed = !!p.my_subscription_id && p.my_subscription_payment_status === 'paid';
              const cost = Number(p.customer_price_per_day) * p.total_days;
              const deadline = fmtWindowDeadline(p.subscription_end);
              return (
                <div key={p.id} style={s.planCard}>
                  <div style={s.planCardTop}>
                    <div>
                      <h3 style={s.planName}>{p.name}</h3>
                      <p style={s.planDates}>{fmtDate(p.start_date)} → {fmtDate(p.end_date)}</p>
                    </div>
                    {subscribed && <span style={s.subscribedBadge}>Subscribed ✅</span>}
                  </div>
                  <div style={s.planStats}>
                    <div style={s.planStat}><span style={s.planStatLabel}>Total Days</span><span style={s.planStatValue}>{p.total_days}</span></div>
                    <div style={s.planStat}><span style={s.planStatLabel}>Your Price/Day</span><span style={s.planStatValue}>₹{Number(p.customer_price_per_day).toFixed(0)}</span></div>
                    <div style={s.planStat}><span style={s.planStatLabel}>Employee Subsidy/Day</span><span style={s.planStatValue}>₹{Number(p.employee_subsidy_per_day).toFixed(0)}</span></div>
                    <div style={s.planStat}><span style={s.planStatLabel}>Your Total Cost</span><span style={s.planStatValueBig}>₹{cost.toFixed(0)}</span></div>
                  </div>
                  {deadline && <p style={s.subscribeDeadline}>Subscribe by: {deadline}</p>}
                  <button
                    style={{ ...s.subscribeBtn, ...(subscribed ? s.subscribeBtnDisabled : {}) }}
                    disabled={subscribed}
                    onClick={() => openSubscribe(p)}
                  >
                    {subscribed ? 'Subscribed' : 'Subscribe'}
                  </button>
                </div>
              );
            })
          )
        )}

        {tab === 'my-plans' && (
          <>
            {!todayMealLoading && (
              <div style={s.todayMealSection}>
                <h2 style={s.sectionTitle}>Today's Meal</h2>

                {todayMeal.today ? (
                  (() => {
                    const m = todayMeal.today;
                    if (m.status === 'pending' && m.can_opt_out) {
                      const sub = mySubs.find((s) => s.id === m.subscription_id);
                      const credit = sub ? Number(sub.customer_price_per_day).toFixed(0) : null;
                      return (
                        <div style={s.mealCardPending}>
                          <p style={s.mealCardHeading}>Today's meal — Opt out by 6:00 AM</p>
                          <p style={s.mealCardPlan}>{m.plan_name}</p>
                          <p style={s.mealCardDate}>{fmtDate(m.date)}</p>
                          <button
                            style={{ ...s.optOutBtn, opacity: optingOut ? 0.6 : 1 }}
                            disabled={optingOut}
                            onClick={() => doOptOut(m.id)}
                          >
                            {optingOut ? 'Opting out...' : `⏭️ Opt Out Today's Meal${credit ? ` (+₹${credit} to wallet)` : ''}`}
                          </button>
                        </div>
                      );
                    }
                    if (m.status === 'pending' && !m.can_opt_out) {
                      if (m.insufficient_balance) {
                        return (
                          <div style={{ ...s.mealCardConfirmed, borderColor: '#e53935', background: '#fff5f5' }}>
                            <p style={{ ...s.mealCardHeading, color: '#c62828' }}>⚠️ Insufficient Wallet Balance — QR Disabled</p>
                            <p style={s.mealCardPlan}>{m.plan_name}</p>
                            <p style={s.mealCardDate}>
                              Wallet: ₹{Number(m.wallet_balance ?? 0).toFixed(2)} · Meal price: ₹{Number(m.meal_price ?? 0).toFixed(0)}
                            </p>
                            <button style={s.optOutBtn} onClick={() => setTab('wallet')}>
                              💳 Recharge Wallet to Enable QR
                            </button>
                          </div>
                        );
                      }
                      return (
                        <div style={s.mealCardConfirmed}>
                          <p style={s.mealCardHeading}>✅ Today's meal confirmed</p>
                          <p style={s.mealCardPlan}>{m.plan_name}</p>
                          <p style={s.mealCardDate}>{fmtDate(m.date)}</p>
                        </div>
                      );
                    }
                    if (m.status === 'confirmed') {
                      if (m.insufficient_balance || !m.qr_token) {
                        return (
                          <div style={{ ...s.mealCardConfirmed, borderColor: '#e53935', background: '#fff5f5' }}>
                            <p style={{ ...s.mealCardHeading, color: '#c62828' }}>⚠️ Insufficient Wallet Balance — QR Disabled</p>
                            <p style={s.mealCardPlan}>{m.plan_name}</p>
                            <p style={s.mealCardDate}>
                              Wallet: ₹{Number(m.wallet_balance ?? 0).toFixed(2)} · Meal price: ₹{Number(m.meal_price ?? 0).toFixed(0)}
                            </p>
                            <button style={s.optOutBtn} onClick={() => setTab('wallet')}>
                              💳 Recharge Wallet to Enable QR
                            </button>
                          </div>
                        );
                      }
                      return (
                        <div style={s.mealCardConfirmed}>
                          <p style={s.mealCardHeading}>✅ Today's meal confirmed — Show QR to collect</p>
                          <div style={s.qrWrap}>
                            <QRCodeSVG value={JSON.stringify({ token: m.qr_token, date: m.date })} size={200} />
                          </div>
                          <p style={s.mealCardPlan}>{m.plan_name}</p>
                          <p style={s.mealCardDate}>{fmtDate(m.date)}</p>
                        </div>
                      );
                    }
                    if (m.status === 'collected') {
                      return (
                        <div style={s.mealCardCollected}>
                          <p style={s.mealCardHeading}>✅ Collected</p>
                          <p style={s.mealCardPlan}>{m.plan_name}</p>
                        </div>
                      );
                    }
                    if (m.status === 'no_show') {
                      return (
                        <div style={s.mealCardNoShow}>
                          <p style={s.mealCardHeading}>❌ Missed</p>
                          <p style={s.mealCardPlan}>{m.plan_name}</p>
                        </div>
                      );
                    }
                    if (m.status === 'opted_out') {
                      return (
                        <div style={s.mealCardOptedOut}>
                          <p style={s.mealCardHeading}>⏭️ Opted out</p>
                          <p style={s.mealCardPlan}>{m.plan_name}</p>
                        </div>
                      );
                    }
                    return null;
                  })()
                ) : (
                  <p style={s.noMealText}>No meal scheduled today</p>
                )}

                {todayMeal.tomorrow ? (
                  (() => {
                    const m = todayMeal.tomorrow;
                    if (m.status === 'pending' && m.can_opt_out) {
                      const sub = mySubs.find((s) => s.id === m.subscription_id);
                      const credit = sub ? Number(sub.customer_price_per_day).toFixed(0) : null;
                      return (
                        <div style={s.mealCardPending}>
                          <p style={s.mealCardHeading}>Tomorrow's meal — Opt out by 6:00 AM</p>
                          <p style={s.mealCardPlan}>{m.plan_name}</p>
                          <p style={s.mealCardDate}>{fmtDate(m.date)}</p>
                          <button
                            style={{ ...s.optOutBtn, opacity: optingOut ? 0.6 : 1 }}
                            disabled={optingOut}
                            onClick={() => doOptOut(m.id)}
                          >
                            {optingOut ? 'Opting out...' : `⏭️ Opt Out Tomorrow's Meal${credit ? ` (+₹${credit} to wallet)` : ''}`}
                          </button>
                        </div>
                      );
                    }
                    if ((m.status === 'pending' && !m.can_opt_out) || m.status === 'confirmed') {
                      return (
                        <div style={s.mealCardConfirmed}>
                          <p style={s.mealCardHeading}>✅ Tomorrow's meal confirmed</p>
                          <p style={s.mealCardPlan}>{m.plan_name}</p>
                          <p style={s.mealCardDate}>{fmtDate(m.date)}</p>
                        </div>
                      );
                    }
                    if (m.status === 'opted_out') {
                      return (
                        <div style={s.mealCardOptedOut}>
                          <p style={s.mealCardHeading}>⏭️ Opted out for tomorrow</p>
                          <p style={s.mealCardPlan}>{m.plan_name}</p>
                        </div>
                      );
                    }
                    return null;
                  })()
                ) : (
                  <p style={s.noMealText}>No meal scheduled tomorrow</p>
                )}
              </div>
            )}

            {subsLoading ? <p style={s.loadingText}>Loading your plans...</p> : (
            mySubs.length === 0 ? (
              <div style={s.empty}><p style={s.emptyText}>You haven't subscribed to any meal plans yet.</p></div>
            ) : (
              mySubs.map((sub) => (
                <div key={sub.id} style={s.planCard}>
                  <div style={s.planCardTop}>
                    <div>
                      <h3 style={s.planName}>{sub.plan_name}</h3>
                      <p style={s.planDates}>{fmtDate(sub.start_date)} → {fmtDate(sub.end_date)}</p>
                    </div>
                    <span style={{ ...s.statusBadge, background: sub.status === 'active' ? '#4caf50' : sub.status === 'cancelled' ? '#e53935' : '#9e9e9e' }}>
                      {sub.status}
                    </span>
                  </div>
                  <div style={s.planStats}>
                    <div style={s.planStat}><span style={s.planStatLabel}>Days Remaining</span><span style={s.daysRemainingBadge}>{sub.days_remaining}</span></div>
                    <div style={s.planStat}><span style={s.planStatLabel}>Completed</span><span style={s.planStatValue}>{sub.days_completed}</span></div>
                    <div style={s.planStat}><span style={s.planStatLabel}>Opted Out</span><span style={s.planStatValue}>{sub.days_opted_out}</span></div>
                  </div>
                  <div style={s.planStats}>
                    <div style={s.planStat}><span style={s.planStatLabel}>Total Paid</span><span style={s.planStatValue}>₹{Number(sub.amount_paid).toFixed(0)}</span></div>
                    <div style={s.planStat}><span style={s.planStatLabel}>Wallet Used</span><span style={s.planStatValue}>₹{Number(sub.wallet_used).toFixed(0)}</span></div>
                  </div>
                  <button style={s.viewDaysBtn} onClick={() => setViewDaysFor(sub)}>View Days</button>
                </div>
              ))
            )
          )}
          </>
        )}

        {tab === 'wallet' && (
          <div>
            <div style={s.walletBalanceCard}>
              <p style={s.walletBalanceLabel}>Your Wallet Balance</p>
              <p style={{ ...s.walletBalanceValue, color: Number(wallet.balance) >= 0 ? '#4caf50' : '#e53935' }}>
                ₹{Number(wallet.balance).toFixed(2)}
              </p>
              {Number(wallet.available_balance) !== Number(wallet.balance) && (
                <p style={s.walletAvailableNote}>
                  ₹{Number(wallet.available_balance || 0).toFixed(2)} available for a new plan or menu order — the rest is reserved for your other active plan's remaining days
                </p>
              )}
            </div>

            <form onSubmit={doRecharge} style={{ ...s.planCard, borderLeftColor: '#4caf50', marginBottom: '20px' }}>
              <h3 style={{ ...s.planName, marginBottom: '10px' }}>💳 Recharge Wallet</h3>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                {[100, 200, 500].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setRechargeAmount(String(amt))}
                    style={{
                      flex: 1,
                      padding: '8px',
                      borderRadius: '8px',
                      border: '1.5px solid #02457A',
                      background: Number(rechargeAmount) === amt ? '#02457A' : 'white',
                      color: Number(rechargeAmount) === amt ? 'white' : '#02457A',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                    }}
                  >
                    +₹{amt}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="number"
                  min="1"
                  max="50000"
                  step="1"
                  value={rechargeAmount}
                  onChange={(e) => setRechargeAmount(e.target.value)}
                  placeholder="Amount (₹)"
                  style={{ ...s.input, flex: 1 }}
                  required
                />
                <button
                  type="submit"
                  disabled={recharging}
                  style={{ ...s.payBtn, flex: 1, opacity: recharging ? 0.6 : 1 }}
                >
                  {recharging ? 'Processing...' : `Recharge ₹${Number(rechargeAmount || 0).toFixed(0)}`}
                </button>
              </div>
            </form>
            <h2 style={s.sectionTitle}>Transaction History</h2>
            {(!wallet.transactions || wallet.transactions.length === 0) ? (
              <div style={s.empty}><p style={s.emptyText}>No wallet transactions yet.</p></div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={s.table}>
                  <thead>
                    <tr style={s.tableHeader}>
                      <th style={s.th}>Date</th><th style={s.th}>Type</th><th style={s.th}>Amount</th><th style={s.th}>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wallet.transactions.map((tx) => (
                      <tr key={tx.id} style={s.tr}>
                        <td style={s.td}>{new Date(tx.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                        <td style={s.td}>{tx.type}</td>
                        <td style={{ ...s.td, color: Number(tx.amount) >= 0 ? '#4caf50' : '#e53935', fontWeight: 'bold' }}>
                          {Number(tx.amount) >= 0 ? '+' : ''}₹{Number(tx.amount).toFixed(2)}
                        </td>
                        <td style={s.td}>{tx.reason || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {subscribeFor && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <h2 style={s.modalTitle}>Subscribe: {subscribeFor.name}</h2>
            <p style={s.modalSub}>
              {fmtDate(subscribeFor.start_date)} → {fmtDate(subscribeFor.end_date)} · {subscribeFor.total_days} days · ₹{Number(subscribeFor.customer_price_per_day).toFixed(0)}/day
            </p>

            <label style={s.fieldLabel}>Name<span style={{ color: 'red' }}> *</span></label>
            <input style={{ ...s.input, ...(formErrors.name ? s.inputError : {}) }} value={employeeForm.name}
              onChange={(e) => {
                setEmployeeForm({ ...employeeForm, name: e.target.value });
                setFormErrors({ ...formErrors, name: false });
              }} />
            <label style={s.fieldLabel}>Email<span style={{ color: 'red' }}> *</span></label>
            <input type="email" style={{ ...s.input, ...(formErrors.email ? s.inputError : {}) }} value={employeeForm.email}
              onChange={(e) => {
                setEmployeeForm({ ...employeeForm, email: e.target.value });
                setFormErrors({ ...formErrors, email: false });
              }} />
            <label style={s.fieldLabel}>Phone Number<span style={{ color: 'red' }}> *</span></label>
            <input type="tel" maxLength={10} style={{ ...s.input, ...(formErrors.phone ? s.inputError : {}) }} value={employeeForm.phone}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                setEmployeeForm({ ...employeeForm, phone: digits });
                setFormErrors({ ...formErrors, phone: false });
              }} />
            <label style={s.fieldLabel}>Phase<span style={{ color: 'red' }}> *</span></label>
            <select
              style={{ ...s.input, ...(formErrors.phase ? s.inputError : {}) }}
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
            <label style={s.fieldLabel}>PIS ID<span style={{ color: 'red' }}> *</span></label>
            <input style={{ ...s.input, ...(formErrors.pis_id ? s.inputError : {}) }} value={employeeForm.pis_id}
              onChange={(e) => {
                setEmployeeForm({ ...employeeForm, pis_id: e.target.value });
                setFormErrors({ ...formErrors, pis_id: false });
              }} />
            <label style={s.fieldLabel}>Building<span style={{ color: 'red' }}> *</span></label>
            <input style={{ ...s.input, ...(formErrors.building ? s.inputError : {}) }} value={employeeForm.building}
              onChange={(e) => {
                setEmployeeForm({ ...employeeForm, building: e.target.value });
                setFormErrors({ ...formErrors, building: false });
              }} />
            <label style={s.fieldLabel}>Floor<span style={{ color: 'red' }}> *</span></label>
            <select
              style={{ ...s.input, ...(formErrors.floor ? s.inputError : {}) }}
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
            <label style={s.fieldLabel}>Department<span style={{ color: 'red' }}> *</span></label>
            <input style={{ ...s.input, ...(formErrors.department ? s.inputError : {}) }} value={employeeForm.department}
              onChange={(e) => {
                setEmployeeForm({ ...employeeForm, department: e.target.value });
                setFormErrors({ ...formErrors, department: false });
              }} />

            <div style={s.breakdown}>
              <div style={s.breakdownRow}><span>Plan cost</span><span>₹{totalCost.toFixed(2)}</span></div>
              {walletDebt > 0 && (
                <div style={{ ...s.breakdownRow, color: '#c62828' }}>
                  <span>Pending wallet dues</span>
                  <span>+₹{walletDebt.toFixed(2)}</span>
                </div>
              )}
              <div style={{ ...s.breakdownRow, ...s.breakdownTotal }}><span>Pay now</span><span>₹{payNow.toFixed(2)}</span></div>
            </div>

            <div style={s.modalActions}>
              <button style={s.cancelBtn} onClick={() => setSubscribeFor(null)} disabled={subscribing}>Cancel</button>
              <button style={{ ...s.payBtn, opacity: subscribing ? 0.6 : 1 }} onClick={doSubscribe} disabled={subscribing}>
                {subscribing ? 'Processing...' : 'Proceed to Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {viewDaysFor && (
        <div style={s.modal}>
          <div style={s.modalContent}>
            <div style={s.modalHeaderRow}>
              <h2 style={s.modalTitle}>{viewDaysFor.plan_name} — Days</h2>
              <button style={s.closeBtn} onClick={() => setViewDaysFor(null)}>✕</button>
            </div>
            <div style={s.daysList}>
              {viewDaysFor.days.map((d) => (
                <div key={d.id} style={s.dayRow}>
                  <span>{fmtDate(d.date)}</span>
                  <span style={{ ...s.dayStatusBadge, background: dayStatusColor(d.status) }}>{d.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  container: { minHeight: '100vh', background: '#D6EBEE' },
  loadingScreen: { display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', color: '#02457A' },
  header: { background: '#02457A', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  backBtn: { background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: '10px', padding: '8px 14px', color: 'white', fontSize: '14px', cursor: 'pointer' },
  headerTitle: { fontSize: '20px', color: 'white', fontWeight: 'bold' },

  tabs: { background: 'white', display: 'flex', borderBottom: '1px solid #D6EBEE' },
  tab: { flex: 1, padding: '14px', border: 'none', background: 'none', color: '#018ABE', fontSize: '14px', cursor: 'pointer' },
  tabActive: { flex: 1, padding: '14px', border: 'none', background: 'none', color: '#02457A', fontSize: '14px', fontWeight: 'bold', borderBottom: '3px solid #02457A', cursor: 'pointer' },

  body: { padding: '16px', maxWidth: '560px', margin: '0 auto' },
  loadingText: { textAlign: 'center', color: '#018ABE', padding: '40px' },
  empty: { textAlign: 'center', padding: '60px 20px' },
  emptyText: { color: '#018ABE', fontSize: '15px' },

  planCard: { background: 'white', borderRadius: '14px', borderLeft: '5px solid #02457A', padding: '18px', marginBottom: '14px', boxShadow: '0 1px 6px rgba(0,0,0,0.07)' },
  planCardTop: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px', gap: '10px' },
  planName: { fontSize: '17px', fontWeight: 'bold', color: '#001B48', marginBottom: '4px' },
  planDates: { fontSize: '13px', color: '#018ABE' },
  subscribedBadge: { background: '#e8f5e9', color: '#4caf50', padding: '4px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold', whiteSpace: 'nowrap' },
  statusBadge: { padding: '4px 10px', borderRadius: '20px', color: 'white', fontSize: '11px', fontWeight: 'bold', textTransform: 'uppercase', whiteSpace: 'nowrap' },

  planStats: { display: 'flex', flexWrap: 'wrap', gap: '14px', marginBottom: '10px', paddingTop: '10px', borderTop: '1px solid #f0f6f8' },
  planStat: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '90px' },
  planStatLabel: { fontSize: '11px', color: '#97CADB', fontWeight: 'bold', textTransform: 'uppercase' },
  planStatValue: { fontSize: '15px', color: '#001B48', fontWeight: '600' },
  planStatValueBig: { fontSize: '18px', color: '#02457A', fontWeight: 'bold' },
  daysRemainingBadge: { fontSize: '16px', color: '#4caf50', fontWeight: 'bold' },

  subscribeDeadline: { fontSize: '12px', color: '#ff9800', fontWeight: '600', marginBottom: '12px' },
  subscribeBtn: { width: '100%', padding: '12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  subscribeBtnDisabled: { background: '#D6EBEE', color: '#97CADB', cursor: 'not-allowed' },
  viewDaysBtn: { width: '100%', padding: '10px', background: '#D6EBEE', color: '#02457A', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' },

  walletBalanceCard: { background: 'white', borderRadius: '14px', padding: '28px', textAlign: 'center', marginBottom: '20px', boxShadow: '0 1px 6px rgba(0,0,0,0.07)' },
  walletBalanceLabel: { fontSize: '13px', color: '#018ABE', marginBottom: '8px', fontWeight: '600' },
  walletBalanceValue: { fontSize: '40px', fontWeight: 'bold' },
  walletAvailableNote: { fontSize: '12px', color: '#888', marginTop: '8px', lineHeight: 1.4 },
  sectionTitle: { fontSize: '15px', fontWeight: 'bold', color: '#001B48', margin: '0 0 10px' },

  table: { width: '100%', borderCollapse: 'collapse', background: 'white', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 1px 6px rgba(0,0,0,0.07)' },
  tableHeader: { background: '#02457A' },
  th: { padding: '12px 14px', textAlign: 'left', color: 'white', fontWeight: 'bold', fontSize: '12px', whiteSpace: 'nowrap' },
  tr: { borderBottom: '1px solid #D6EBEE' },
  td: { padding: '12px 14px', fontSize: '13px', color: '#001B48', whiteSpace: 'nowrap' },

  modal: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' },
  modalContent: { background: 'white', borderRadius: '18px', padding: '26px', width: '100%', maxWidth: '420px', maxHeight: '90vh', overflowY: 'auto' },
  modalHeaderRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' },
  modalTitle: { fontSize: '19px', fontWeight: 'bold', color: '#001B48' },
  modalSub: { fontSize: '13px', color: '#018ABE', marginBottom: '18px' },
  closeBtn: { background: '#f0f6f8', border: 'none', borderRadius: '50%', width: '30px', height: '30px', fontSize: '14px', cursor: 'pointer' },

  fieldLabel: { display: 'block', fontSize: '12px', fontWeight: 'bold', color: '#02457A', margin: '12px 0 5px' },
  input: { width: '100%', padding: '11px', border: '1.5px solid #D6EBEE', borderRadius: '8px', fontSize: '15px', color: '#001B48', boxSizing: 'border-box', fontFamily: 'inherit' },
  inputError: { border: '1.5px solid #e53935' },

  walletSection: { marginTop: '18px', padding: '12px 14px', background: '#f0f6f8', borderRadius: '10px' },
  walletCheckboxRow: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#001B48', fontWeight: '600', cursor: 'pointer' },
  walletNote: { fontSize: '12px', color: '#018ABE', marginTop: '6px', marginLeft: '24px' },

  breakdown: { marginTop: '18px', padding: '14px', background: '#D6EBEE', borderRadius: '10px' },
  breakdownRow: { display: 'flex', justifyContent: 'space-between', fontSize: '14px', color: '#001B48', padding: '3px 0' },
  breakdownTotal: { fontWeight: 'bold', fontSize: '16px', borderTop: '1px solid rgba(0,27,72,0.15)', marginTop: '6px', paddingTop: '8px' },

  modalActions: { display: 'flex', gap: '10px', marginTop: '20px' },
  cancelBtn: { flex: 1, padding: '12px', background: '#D6EBEE', color: '#02457A', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },
  payBtn: { flex: 2, padding: '12px', background: '#02457A', color: 'white', border: 'none', borderRadius: '10px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' },

  daysList: { display: 'flex', flexDirection: 'column', gap: '6px' },
  dayRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: '#f0f6f8', borderRadius: '8px', fontSize: '14px', color: '#001B48' },
  dayStatusBadge: { padding: '3px 10px', borderRadius: '20px', color: 'white', fontSize: '11px', fontWeight: 'bold', textTransform: 'uppercase' },

  todayMealSection: { marginBottom: '20px' },
  noMealText: { fontSize: '13px', color: '#97CADB', padding: '14px 4px', fontStyle: 'italic' },

  mealCardConfirmed: { background: '#e8f5e9', border: '2px solid #4caf50', borderRadius: '14px', padding: '18px', marginBottom: '12px', textAlign: 'center' },
  mealCardCollected: { background: '#f5f5f5', border: '2px solid #9e9e9e', borderRadius: '14px', padding: '18px', marginBottom: '12px', textAlign: 'center' },
  mealCardNoShow: { background: '#ffebee', border: '2px solid #e53935', borderRadius: '14px', padding: '18px', marginBottom: '12px', textAlign: 'center' },
  mealCardOptedOut: { background: '#fff3e0', border: '2px solid #ff9800', borderRadius: '14px', padding: '18px', marginBottom: '12px', textAlign: 'center' },
  mealCardPending: { background: '#fff3e0', border: '2px solid #ff9800', borderRadius: '14px', padding: '18px', marginBottom: '12px', textAlign: 'center' },

  mealCardHeading: { fontSize: '15px', fontWeight: 'bold', color: '#001B48', marginBottom: '8px' },
  mealCardPlan: { fontSize: '14px', color: '#02457A', fontWeight: '600' },
  mealCardDate: { fontSize: '12px', color: '#018ABE', marginTop: '2px' },
  qrWrap: { display: 'flex', justifyContent: 'center', margin: '12px 0' },

  optOutBtn: { marginTop: '14px', width: '100%', padding: '12px', background: '#ff9800', color: 'white', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' },
};
