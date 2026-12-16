import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
  RefreshControl,
  FlatList,
  Dimensions,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import RazorpayCheckout from 'react-native-razorpay';
import API from '../api';
import { Colors } from '../colors';

const { width } = Dimensions.get('window');

// ─── Tiny helpers ────────────────────────────────────────────────────────────

const fmt = (n) =>
  Number(n || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

const fmtDate = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
};

const fmtDateTime = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  return dt.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
};

// ─── Sub-components ──────────────────────────────────────────────────────────

const TabBar = ({ tabs, active, onPress }) => (
  <View style={styles.tabBar}>
    {tabs.map((t) => (
      <TouchableOpacity
        key={t.key}
        style={[styles.tab, active === t.key && styles.tabActive]}
        onPress={() => onPress(t.key)}
        activeOpacity={0.8}
      >
        <Text style={[styles.tabLabel, active === t.key && styles.tabLabelActive]}>{t.label}</Text>
      </TouchableOpacity>
    ))}
  </View>
);

const SectionCard = ({ children, style }) => (
  <View style={[styles.card, style]}>{children}</View>
);

const Badge = ({ text, color }) => (
  <View style={[styles.badge, { backgroundColor: color + '22', borderColor: color }]}>
    <Text style={[styles.badgeText, { color }]}>{text}</Text>
  </View>
);

// ─── Main Screen ─────────────────────────────────────────────────────────────

export default function MealPlanScreen({ navigation }) {
  const [tab, setTab] = useState('plans');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Available plans tab
  const [availablePlans, setAvailablePlans] = useState([]);

  // My plans tab
  const [mySubscriptions, setMySubscriptions] = useState([]);
  const [todayMeal, setTodayMeal] = useState(null);

  // Wallet tab
  const [wallet, setWallet] = useState(null);

  // Subscribe modal
  const [showSubscribeModal, setShowSubscribeModal] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [subForm, setSubForm] = useState({ name: '', email: '', phone: '', pisId: '', phase: '', building: '', floor: '', department: '' });
  const [floors, setFloors] = useState([]);
  const [useWallet, setUseWallet] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [showFloorPicker, setShowFloorPicker] = useState(false);

  // Days modal
  const [showDaysModal, setShowDaysModal] = useState(false);
  const [selectedSub, setSelectedSub] = useState(null);
  const [subDays, setSubDays] = useState([]);

  // ── fetch ─────────────────────────────────────────────────────────────────

  const fetchAll = useCallback(async () => {
    try {
      const [plansRes, subRes, walletRes, todayRes] = await Promise.allSettled([
        API.get('/meal-plans/available'),
        API.get('/meal-plans/my-subscriptions'),
        API.get('/meal-plans/my-wallet'),
        API.get('/meal-plans/today-meal'),
      ]);
      if (plansRes.status === 'fulfilled') setAvailablePlans(plansRes.value.data || []);
      if (subRes.status === 'fulfilled') setMySubscriptions(subRes.value.data?.subscriptions || []);
      if (walletRes.status === 'fulfilled') setWallet(walletRes.value.data || null);
      if (todayRes.status === 'fulfilled') setTodayMeal(todayRes.value.data || null);
    } catch (_) {}
  }, []);

  const fetchFloors = async () => {
    try {
      const res = await API.get('/meal-plans/floors');
      setFloors((res.data || []).map((f) => f.name));
    } catch (_) {}
  };

  useEffect(() => {
    (async () => {
      setLoading(true);
      await fetchAll();
      setLoading(false);
    })();
  }, [fetchAll]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  };

  // ── subscribe flow ─────────────────────────────────────────────────────────

  const openSubscribeModal = async (plan) => {
    setSelectedPlan(plan);
    setSubForm({ name: '', email: '', phone: '', pisId: '', phase: '', building: '', floor: '', department: '' });
    setUseWallet(false);
    await fetchFloors();
    setShowSubscribeModal(true);
  };

  // Available (not raw) balance - money already owed to another active plan's
  // remaining days isn't free to spend on a new subscription. Must match
  // what the backend's own subscribeMealPlan check will actually accept.
  const walletAvailable = Number(wallet?.available_balance ?? wallet?.balance ?? 0);
  const planCost = selectedPlan ? Number(selectedPlan.customer_price_per_day) * Number(selectedPlan.total_days) : 0;
  const walletDiscount = useWallet ? Math.min(walletAvailable, planCost) : 0;
  const amountDue = planCost - walletDiscount;

  const handleSubscribe = async () => {
    const { name, email, phone, pisId, phase, building, floor, department } = subForm;
    if (!name.trim()) return Alert.alert('Required', 'Please enter your name.');
    if (!email.trim() || !/\S+@\S+\.\S+/.test(email)) return Alert.alert('Required', 'Please enter a valid email address.');
    if (!/^\d{10}$/.test(phone)) return Alert.alert('Required', 'Please enter a valid 10-digit phone number.');
    if (!pisId.trim()) return Alert.alert('Required', 'Please enter your PIS ID.');
    if (!phase) return Alert.alert('Required', 'Please select Phase 1 or Phase 2.');
    if (!building.trim()) return Alert.alert('Required', 'Please enter your building.');
    if (!floor) return Alert.alert('Required', 'Please select a floor.');
    if (!department.trim()) return Alert.alert('Required', 'Please enter your department.');

    setSubscribing(true);
    try {
      const res = await API.post(`/meal-plans/${selectedPlan.id}/subscribe`, {
        name,
        email,
        phone,
        pis_id: pisId,
        phase,
        building,
        floor,
        department,
        wallet_used: walletDiscount,
      });

      const { activated, razorpay, subscription } = res.data;
      if (!activated && razorpay) {
        // Payment required
        const options = {
          description: `Meal Plan: ${selectedPlan.name}`,
          currency: razorpay.currency || 'INR',
          key: razorpay.key_id,
          amount: razorpay.amount,
          order_id: razorpay.razorpay_order_id,
          name: 'Pavin Cafeteria',
          prefill: {},
          theme: { color: Colors.primary },
        };
        try {
          const paymentData = await RazorpayCheckout.open(options);
          await API.post(`/meal-plans/subscriptions/${subscription.id}/verify-payment`, {
            razorpay_payment_id: paymentData.razorpay_payment_id,
            razorpay_order_id: paymentData.razorpay_order_id,
            razorpay_signature: paymentData.razorpay_signature,
          });
          Alert.alert('Success! 🎉', 'You have successfully subscribed to the meal plan.');
        } catch (payErr) {
          // There's no cancel endpoint for meal-plan subscriptions — a
          // stale pending one is auto-cleaned up by the backend the next
          // time the customer tries to subscribe to this plan. Wait 3s
          // first in case this fired right after a genuinely successful
          // payment (same delay web's MealPlanSubscribe.js uses), then
          // just refresh and let the customer know.
          await new Promise((resolve) => setTimeout(resolve, 3000));
          if (payErr.code !== 2) {
            Alert.alert('Payment Failed', payErr.description || 'Payment could not be completed.');
          } else {
            Alert.alert('Payment Cancelled', 'You can try subscribing again.');
          }
          await fetchAll();
          setSubscribing(false);
          return;
        }
      } else {
        Alert.alert('Success! 🎉', 'You have successfully subscribed to the meal plan.');
      }

      setShowSubscribeModal(false);
      await fetchAll();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not subscribe. Please try again.');
    } finally {
      setSubscribing(false);
    }
  };

  // ── opt-out ────────────────────────────────────────────────────────────────

  const handleOptOut = async (dayId) => {
    Alert.alert(
      'Opt Out Tomorrow',
      'Are you sure you want to skip tomorrow\'s meal?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Skip Meal',
          style: 'destructive',
          onPress: async () => {
            try {
              await API.post(`/meal-plans/days/${dayId}/opt-out`);
              Alert.alert('Done', 'You have opted out of tomorrow\'s meal.');
              await fetchAll();
            } catch (err) {
              Alert.alert('Error', err.response?.data?.error || 'Could not opt out.');
            }
          },
        },
      ]
    );
  };

  // ── view days modal ────────────────────────────────────────────────────────

  // No separate "days" endpoint exists — getMySubscriptions already embeds
  // each subscription's days array, so there's nothing to fetch here.
  const openDaysModal = (sub) => {
    setSelectedSub(sub);
    setSubDays(sub.days || []);
    setShowDaysModal(true);
  };

  // ── render helpers ─────────────────────────────────────────────────────────

  const renderPlanCard = (plan) => {
    const totalCost = Number(plan.customer_price_per_day) * Number(plan.total_days);
    const alreadySubscribed = !!plan.my_subscription_id;
    return (
      <SectionCard key={plan.id} style={styles.planCard}>
        <View style={styles.planHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.planName}>{plan.name}</Text>
            <Text style={styles.planDuration}>{plan.total_days} days</Text>
          </View>
          <View style={styles.planPriceBox}>
            <Text style={styles.planPrice}>{fmt(totalCost)}</Text>
            <Text style={styles.planPerDay}>{fmt(plan.customer_price_per_day)}/day</Text>
          </View>
        </View>
        {plan.description ? <Text style={styles.planDesc}>{plan.description}</Text> : null}
        <View style={styles.planMeta}>
          {plan.start_date && (
            <Text style={styles.planMetaText}>📅 {fmtDate(plan.start_date)} → {fmtDate(plan.end_date)}</Text>
          )}
        </View>
        <TouchableOpacity
          style={[styles.subscribeBtn, alreadySubscribed && styles.subscribeBtnDisabled]}
          onPress={() => (!alreadySubscribed ? openSubscribeModal(plan) : null)}
          disabled={alreadySubscribed}
        >
          <Text style={styles.subscribeBtnText}>{alreadySubscribed ? 'Subscribed ✅' : 'Subscribe Now'}</Text>
        </TouchableOpacity>
      </SectionCard>
    );
  };

  // today/tomorrow each look like { id, date, status, plan_name, subscription_id, qr_token, can_opt_out }
  // (tomorrow only) — see backend mealPlanController.js's getTodayMeal.
  const renderTodayCard = () => {
    if (!todayMeal || (!todayMeal.today && !todayMeal.tomorrow)) return null;
    const today = todayMeal.today;
    const tomorrow = todayMeal.tomorrow;

    return (
      <SectionCard style={styles.todayCard}>
        <View style={styles.todayHeader}>
          <Text style={styles.todayTitle}>Today's Meal</Text>
        </View>

        {!today ? (
          <Text style={styles.emptyText}>No meal scheduled today</Text>
        ) : today.status === 'confirmed' || today.status === 'collected' ? (
          <>
            <Text style={styles.todayMealName}>{today.plan_name}</Text>
            {today.status === 'collected' ? (
              <Badge text="Collected ✅" color="#22c55e" />
            ) : (
              <View style={styles.qrContainer}>
                <Text style={styles.qrLabel}>Show this QR at the counter</Text>
                <View style={styles.qrBox}>
                  <QRCode value={today.qr_token || 'invalid'} size={180} color="#1a1a1a" backgroundColor="#ffffff" />
                </View>
              </View>
            )}
          </>
        ) : today.status === 'no_show' ? (
          <Badge text="Missed ❌" color="#ef4444" />
        ) : today.status === 'opted_out' ? (
          <Badge text="Opted out ⏭" color="#94a3b8" />
        ) : (
          <Text style={styles.emptyText}>Today's meal isn't confirmed yet</Text>
        )}

        <View style={styles.todayDivider} />
        <Text style={styles.todayTitle}>Tomorrow's Meal</Text>
        {!tomorrow ? (
          <Text style={styles.emptyText}>No meal scheduled tomorrow</Text>
        ) : tomorrow.status === 'opted_out' ? (
          <Badge text="Opted out ⏭" color="#94a3b8" />
        ) : tomorrow.can_opt_out ? (
          <TouchableOpacity style={styles.optOutBtn} onPress={() => handleOptOut(tomorrow.id)}>
            <Text style={styles.optOutBtnText}>⏭ Skip Tomorrow's Meal</Text>
          </TouchableOpacity>
        ) : (
          <Badge text="Confirmed ✅" color="#22c55e" />
        )}
      </SectionCard>
    );
  };

  const renderSubscriptionCard = (sub) => {
    const statusColor = sub.status === 'active' ? '#22c55e' : sub.status === 'expired' ? '#ef4444' : '#f59e0b';
    return (
      <SectionCard key={sub.id} style={styles.subCard}>
        <View style={styles.subRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.subPlanName}>{sub.plan_name}</Text>
            <Text style={styles.subDate}>{fmtDate(sub.start_date)} → {fmtDate(sub.end_date)}</Text>
          </View>
          <Badge text={sub.status} color={statusColor} />
        </View>
        <View style={styles.subStats}>
          <View style={styles.subStat}>
            <Text style={styles.subStatVal}>{sub.days_completed || 0}</Text>
            <Text style={styles.subStatLabel}>Collected</Text>
          </View>
          <View style={styles.subStatDivider} />
          <View style={styles.subStat}>
            <Text style={styles.subStatVal}>{sub.days_opted_out || 0}</Text>
            <Text style={styles.subStatLabel}>Opted Out</Text>
          </View>
          <View style={styles.subStatDivider} />
          <View style={styles.subStat}>
            <Text style={styles.subStatVal}>{sub.days_remaining || 0}</Text>
            <Text style={styles.subStatLabel}>Remaining</Text>
          </View>
        </View>
        <View style={styles.subFinancials}>
          <Text style={styles.subFinancialText}>Paid: {fmt(sub.amount_paid)}</Text>
          {Number(sub.wallet_used) > 0 && <Text style={styles.subFinancialText}>Wallet used: {fmt(sub.wallet_used)}</Text>}
        </View>
        <TouchableOpacity style={styles.viewDaysBtn} onPress={() => openDaysModal(sub)}>
          <Text style={styles.viewDaysBtnText}>View Day-by-Day →</Text>
        </TouchableOpacity>
      </SectionCard>
    );
  };

  // GET /meal-plans/my-wallet already returns { balance, transactions } in
  // one shot (see fetchAll above) — there's no separate transactions
  // endpoint, and a transaction's sign tells credit vs debit (its `type` is
  // a free-text reason like 'debit_subscription'/'credit_optout', not the
  // literal strings 'credit'/'debit').
  const renderWalletTab = () => {
    const transactions = wallet?.transactions || [];
    return (
      <View>
        {/* Balance card */}
        <SectionCard style={styles.walletCard}>
          <Text style={styles.walletLabel}>Wallet Balance</Text>
          <Text style={styles.walletBalance}>{fmt(wallet?.balance || 0)}</Text>
          {wallet?.updated_at && (
            <Text style={styles.walletUpdated}>Updated {fmtDateTime(wallet.updated_at)}</Text>
          )}
          {Number(wallet?.available_balance) !== Number(wallet?.balance || 0) && (
            <Text style={styles.walletAvailableNote}>
              {fmt(wallet?.available_balance || 0)} available for a new plan — the rest is reserved for your other active plan's remaining days
            </Text>
          )}
        </SectionCard>

        {/* Transaction history */}
        <Text style={styles.sectionTitle}>Transaction History</Text>
        {transactions.length === 0 ? (
          <SectionCard>
            <Text style={styles.emptyText}>No transactions yet.</Text>
          </SectionCard>
        ) : (
          transactions.map((txn) => {
            const credit = Number(txn.amount) >= 0;
            return (
              <SectionCard key={txn.id} style={styles.txnCard}>
                <View style={styles.txnRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.txnDesc}>{txn.reason || txn.type}</Text>
                    <Text style={styles.txnDate}>{fmtDateTime(txn.created_at)}</Text>
                  </View>
                  <Text style={[styles.txnAmount, { color: credit ? '#22c55e' : '#ef4444' }]}>
                    {credit ? '+' : ''}{fmt(txn.amount)}
                  </Text>
                </View>
              </SectionCard>
            );
          })
        )}
      </View>
    );
  };

  // ─────────────────────────────────────────────────────────────────────────
  //  RENDER
  // ─────────────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.loadingText}>Loading meal plans…</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backIcon}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Meal Plans</Text>
        <View style={{ width: 40 }} />
      </View>

      <TabBar
        tabs={[
          { key: 'plans', label: 'Available' },
          { key: 'myplans', label: 'My Plans' },
          { key: 'wallet', label: 'Wallet' },
        ]}
        active={tab}
        onPress={setTab}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Available Plans ─────────────────────────────────────────────── */}
        {tab === 'plans' && (
          <View>
            {availablePlans.length === 0 ? (
              <SectionCard style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>🍱</Text>
                <Text style={styles.emptyTitle}>No Plans Available</Text>
                <Text style={styles.emptyText}>Check back later for meal plan options.</Text>
              </SectionCard>
            ) : (
              availablePlans.map(renderPlanCard)
            )}
          </View>
        )}

        {/* ── My Plans ──────────────────────────────────────────────────── */}
        {tab === 'myplans' && (
          <View>
            {renderTodayCard()}
            {mySubscriptions.length === 0 ? (
              <SectionCard style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>📋</Text>
                <Text style={styles.emptyTitle}>No Subscriptions</Text>
                <Text style={styles.emptyText}>Subscribe to a meal plan to get started.</Text>
                <TouchableOpacity style={styles.subscribeBtn} onPress={() => setTab('plans')}>
                  <Text style={styles.subscribeBtnText}>Browse Plans</Text>
                </TouchableOpacity>
              </SectionCard>
            ) : (
              mySubscriptions.map(renderSubscriptionCard)
            )}
          </View>
        )}

        {/* ── Wallet ────────────────────────────────────────────────────── */}
        {tab === 'wallet' && renderWalletTab()}
      </ScrollView>

      {/* ── Subscribe Modal ───────────────────────────────────────────────── */}
      <Modal visible={showSubscribeModal} animationType="slide" transparent onRequestClose={() => setShowSubscribeModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>Subscribe to Plan</Text>
              {selectedPlan && (
                <SectionCard style={styles.modalPlanPreview}>
                  <Text style={styles.modalPlanName}>{selectedPlan.name}</Text>
                  <Text style={styles.modalPlanPrice}>{fmt(planCost)} · {selectedPlan.total_days} days</Text>
                </SectionCard>
              )}

              <Text style={styles.fieldLabel}>Name *</Text>
              <TextInput
                style={styles.input}
                value={subForm.name}
                onChangeText={(v) => setSubForm((f) => ({ ...f, name: v }))}
                placeholder="Enter your full name"
                placeholderTextColor="#999"
              />

              <Text style={styles.fieldLabel}>Email *</Text>
              <TextInput
                style={styles.input}
                value={subForm.email}
                onChangeText={(v) => setSubForm((f) => ({ ...f, email: v }))}
                placeholder="Enter your email"
                placeholderTextColor="#999"
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <Text style={styles.fieldLabel}>Phone Number *</Text>
              <TextInput
                style={styles.input}
                value={subForm.phone}
                onChangeText={(v) => setSubForm((f) => ({ ...f, phone: v.replace(/\D/g, '').slice(0, 10) }))}
                placeholder="10-digit mobile number"
                placeholderTextColor="#999"
                keyboardType="phone-pad"
                maxLength={10}
              />

              <Text style={styles.fieldLabel}>PIS ID *</Text>
              <TextInput
                style={styles.input}
                value={subForm.pisId}
                onChangeText={(v) => setSubForm((f) => ({ ...f, pisId: v }))}
                placeholder="Enter your PIS ID"
                placeholderTextColor="#999"
              />

              <Text style={styles.fieldLabel}>Phase *</Text>
              <View style={styles.phaseRow}>
                {['Phase 1', 'Phase 2'].map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.phasePill, subForm.phase === p ? styles.phasePillActive : styles.phasePillInactive]}
                    onPress={() => setSubForm((f) => ({ ...f, phase: p }))}
                  >
                    <Text style={subForm.phase === p ? styles.phasePillTextActive : styles.phasePillTextInactive}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Building *</Text>
              <TextInput
                style={styles.input}
                value={subForm.building}
                onChangeText={(v) => setSubForm((f) => ({ ...f, building: v }))}
                placeholder="e.g. Block A"
                placeholderTextColor="#999"
              />

              <Text style={styles.fieldLabel}>Floor *</Text>
              <TouchableOpacity style={[styles.input, styles.pickerBtn]} onPress={() => setShowFloorPicker(true)}>
                <Text style={subForm.floor ? styles.pickerSelected : styles.pickerPlaceholder}>
                  {subForm.floor || 'Select floor'}
                </Text>
                <Text style={styles.pickerChevron}>▾</Text>
              </TouchableOpacity>

              <Text style={styles.fieldLabel}>Department *</Text>
              <TextInput
                style={styles.input}
                value={subForm.department}
                onChangeText={(v) => setSubForm((f) => ({ ...f, department: v }))}
                placeholder="e.g. Engineering"
                placeholderTextColor="#999"
              />

              {/* Wallet toggle */}
              {walletAvailable > 0 && (
                <TouchableOpacity style={styles.walletToggleRow} onPress={() => setUseWallet((v) => !v)}>
                  <View style={[styles.checkbox, useWallet && styles.checkboxChecked]}>
                    {useWallet && <Text style={styles.checkmark}>✓</Text>}
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.walletToggleLabel}>Use wallet balance</Text>
                    <Text style={styles.walletToggleSub}>Available: {fmt(walletAvailable)}</Text>
                  </View>
                </TouchableOpacity>
              )}

              {/* Price breakdown */}
              <SectionCard style={styles.priceBreakdown}>
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>Plan price</Text>
                  <Text style={styles.priceVal}>{fmt(planCost)}</Text>
                </View>
                {walletDiscount > 0 && (
                  <View style={styles.priceRow}>
                    <Text style={[styles.priceLabel, { color: '#22c55e' }]}>Wallet discount</Text>
                    <Text style={[styles.priceVal, { color: '#22c55e' }]}>-{fmt(walletDiscount)}</Text>
                  </View>
                )}
                <View style={[styles.priceRow, styles.priceTotalRow]}>
                  <Text style={styles.priceTotalLabel}>Amount due</Text>
                  <Text style={styles.priceTotalVal}>{amountDue === 0 ? 'Free' : fmt(amountDue)}</Text>
                </View>
              </SectionCard>

              <TouchableOpacity
                style={[styles.subscribeBtn, subscribing && { opacity: 0.6 }]}
                onPress={handleSubscribe}
                disabled={subscribing}
              >
                {subscribing ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.subscribeBtnText}>
                    {amountDue === 0 ? 'Subscribe Free' : `Pay ${fmt(amountDue)}`}
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowSubscribeModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── Floor Picker Modal ─────────────────────────────────────────────── */}
      <Modal visible={showFloorPicker} animationType="fade" transparent onRequestClose={() => setShowFloorPicker(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.pickerSheet}>
            <Text style={styles.pickerTitle}>Select Floor</Text>
            <ScrollView>
              {floors.map((f) => (
                <TouchableOpacity
                  key={f}
                  style={[styles.pickerOption, subForm.floor === f && styles.pickerOptionSelected]}
                  onPress={() => {
                    setSubForm((sf) => ({ ...sf, floor: f }));
                    setShowFloorPicker(false);
                  }}
                >
                  <Text style={[styles.pickerOptionText, subForm.floor === f && styles.pickerOptionTextSelected]}>
                    {f}
                  </Text>
                  {subForm.floor === f && <Text style={styles.pickerOptionCheck}>✓</Text>}
                </TouchableOpacity>
              ))}
              {floors.length === 0 && <Text style={styles.emptyText}>No floors available.</Text>}
            </ScrollView>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowFloorPicker(false)}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── Days Modal ─────────────────────────────────────────────────────── */}
      <Modal visible={showDaysModal} animationType="slide" transparent onRequestClose={() => setShowDaysModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{selectedSub?.plan_name}</Text>
            <Text style={styles.daysSubtitle}>
              {fmtDate(selectedSub?.start_date)} → {fmtDate(selectedSub?.end_date)}
            </Text>
            <FlatList
                data={subDays}
                keyExtractor={(d) => String(d.id)}
                style={{ maxHeight: 400 }}
                renderItem={({ item: day }) => {
                  const dayStatusColor =
                    day.status === 'collected' ? '#22c55e' :
                    day.status === 'confirmed' ? '#018ABE' :
                    day.status === 'opted_out' ? '#94a3b8' :
                    day.status === 'no_show' ? '#ef4444' : '#f59e0b';
                  return (
                    <View style={styles.dayRow}>
                      <Text style={styles.dayDate}>{fmtDate(day.date)}</Text>
                      <Badge text={day.status} color={dayStatusColor} />
                    </View>
                  );
                }}
                ListEmptyComponent={<Text style={styles.emptyText}>No day records found.</Text>}
              />
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowDaysModal(false)}>
              <Text style={styles.cancelBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f7' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f5f5f7' },
  loadingText: { marginTop: 12, color: '#666', fontSize: 15 },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e5ea',
  },
  backBtn: { width: 40, height: 40, justifyContent: 'center' },
  backIcon: { fontSize: 28, color: Colors.primary, fontWeight: '300', lineHeight: 32 },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: '#1a1a1a' },

  // Tab bar
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e5ea',
  },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabActive: { borderBottomWidth: 2, borderBottomColor: Colors.primary },
  tabLabel: { fontSize: 13, color: '#888', fontWeight: '500' },
  tabLabelActive: { color: Colors.primary, fontWeight: '600' },

  // Scroll
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 32 },

  // Cards
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 2,
  },

  // Plan card
  planCard: {},
  planHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  planName: { fontSize: 17, fontWeight: '700', color: '#1a1a1a' },
  planDuration: { fontSize: 13, color: '#888', marginTop: 2 },
  planPriceBox: { alignItems: 'flex-end' },
  planPrice: { fontSize: 20, fontWeight: '800', color: Colors.primary },
  planPerDay: { fontSize: 11, color: '#999', marginTop: 2 },
  planDesc: { fontSize: 14, color: '#555', lineHeight: 20, marginBottom: 10 },
  planMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  planMetaText: { fontSize: 13, color: '#666' },

  // Subscribe button
  subscribeBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  subscribeBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  subscribeBtnDisabled: { backgroundColor: '#b9c3cc' },

  // Today card
  todayCard: { borderLeftWidth: 4, borderLeftColor: '#22c55e' },
  todayHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  todayTitle: { fontSize: 13, fontWeight: '600', color: '#22c55e', textTransform: 'uppercase', letterSpacing: 0.5 },
  todayDivider: { height: 1, backgroundColor: '#e5e5ea', marginVertical: 14 },
  todayMealName: { fontSize: 18, fontWeight: '700', color: '#1a1a1a', marginBottom: 4 },
  todayMealDesc: { fontSize: 14, color: '#666', marginBottom: 14 },
  qrContainer: { alignItems: 'center', paddingVertical: 16 },
  qrLabel: { fontSize: 13, color: '#666', marginBottom: 14 },
  qrBox: {
    padding: 16,
    backgroundColor: '#fff',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 3,
  },
  qrSub: { marginTop: 10, fontSize: 13, color: '#888', fontWeight: '500' },
  optOutBtn: {
    borderWidth: 1.5,
    borderColor: '#f59e0b',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 12,
  },
  optOutBtnText: { color: '#f59e0b', fontSize: 14, fontWeight: '600' },

  // Subscription card
  subCard: {},
  subRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 },
  subPlanName: { fontSize: 16, fontWeight: '700', color: '#1a1a1a' },
  subDate: { fontSize: 12, color: '#888', marginTop: 3 },
  subStats: { flexDirection: 'row', backgroundColor: '#f8f8fa', borderRadius: 10, padding: 12, marginBottom: 12 },
  subStat: { flex: 1, alignItems: 'center' },
  subStatVal: { fontSize: 20, fontWeight: '800', color: '#1a1a1a' },
  subStatLabel: { fontSize: 11, color: '#888', marginTop: 2 },
  subStatDivider: { width: 1, backgroundColor: '#e5e5ea' },
  subFinancials: { flexDirection: 'row', gap: 16, marginBottom: 8 },
  subFinancialText: { fontSize: 12, color: '#888' },
  viewDaysBtn: { alignItems: 'center', paddingVertical: 8 },
  viewDaysBtnText: { color: Colors.primary, fontSize: 14, fontWeight: '600' },

  // Wallet
  walletCard: { alignItems: 'center', paddingVertical: 28 },
  walletLabel: { fontSize: 13, color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  walletBalance: { fontSize: 36, fontWeight: '800', color: '#1a1a1a' },
  walletUpdated: { fontSize: 12, color: '#aaa', marginTop: 6 },
  walletAvailableNote: { fontSize: 12, color: '#888', marginTop: 8, lineHeight: 17, textAlign: 'center' },
  txnCard: { paddingVertical: 12 },
  txnRow: { flexDirection: 'row', alignItems: 'center' },
  txnDesc: { fontSize: 14, color: '#1a1a1a', fontWeight: '500' },
  txnDate: { fontSize: 12, color: '#999', marginTop: 2 },
  txnAmount: { fontSize: 16, fontWeight: '700' },

  // Badge
  badge: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: { fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },

  // Section title
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10, marginTop: 4 },

  // Empty state
  emptyCard: { alignItems: 'center', paddingVertical: 40 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#1a1a1a', marginBottom: 6 },
  emptyText: { fontSize: 14, color: '#888', textAlign: 'center', lineHeight: 20 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    maxHeight: '90%',
  },
  modalHandle: { width: 40, height: 4, backgroundColor: '#e5e5ea', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 20, fontWeight: '700', color: '#1a1a1a', marginBottom: 16 },
  modalPlanPreview: { backgroundColor: '#f8f8fa', marginBottom: 18 },
  modalPlanName: { fontSize: 16, fontWeight: '700', color: '#1a1a1a' },
  modalPlanPrice: { fontSize: 14, color: '#666', marginTop: 3 },

  // Form
  fieldLabel: { fontSize: 13, fontWeight: '600', color: '#555', marginBottom: 6, marginTop: 14 },
  input: {
    borderWidth: 1.5,
    borderColor: '#e5e5ea',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#1a1a1a',
    backgroundColor: '#fafafa',
  },
  pickerBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pickerSelected: { fontSize: 15, color: '#1a1a1a' },
  pickerPlaceholder: { fontSize: 15, color: '#999' },
  pickerChevron: { fontSize: 16, color: '#999' },
  phaseRow: { flexDirection: 'row', gap: 10, marginBottom: 4 },
  phasePill: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  phasePillActive: { backgroundColor: Colors.primary },
  phasePillInactive: { backgroundColor: '#f0f0f0' },
  phasePillTextActive: { color: '#fff', fontWeight: '700', fontSize: 14 },
  phasePillTextInactive: { color: '#555', fontWeight: '600', fontSize: 14 },

  // Wallet toggle
  walletToggleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderTopWidth: 1, borderTopColor: '#f0f0f0', marginTop: 14 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#ccc', alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  checkmark: { color: '#fff', fontSize: 13, fontWeight: '700' },
  walletToggleLabel: { fontSize: 15, fontWeight: '600', color: '#1a1a1a' },
  walletToggleSub: { fontSize: 13, color: '#888', marginTop: 1 },

  // Price breakdown
  priceBreakdown: { backgroundColor: '#f8f8fa', marginTop: 16, marginBottom: 4 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 },
  priceLabel: { fontSize: 14, color: '#666' },
  priceVal: { fontSize: 14, color: '#1a1a1a', fontWeight: '500' },
  priceTotalRow: { borderTopWidth: 1, borderTopColor: '#e5e5ea', marginTop: 6, paddingTop: 10 },
  priceTotalLabel: { fontSize: 15, fontWeight: '700', color: '#1a1a1a' },
  priceTotalVal: { fontSize: 17, fontWeight: '800', color: Colors.primary },

  // Cancel button
  cancelBtn: { paddingVertical: 13, alignItems: 'center', marginTop: 10 },
  cancelBtnText: { fontSize: 15, color: '#888', fontWeight: '500' },

  // Floor picker sheet
  pickerSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    maxHeight: '70%',
  },
  pickerTitle: { fontSize: 17, fontWeight: '700', color: '#1a1a1a', marginBottom: 14 },
  pickerOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  pickerOptionSelected: { backgroundColor: Colors.primary + '11' },
  pickerOptionText: { fontSize: 15, color: '#1a1a1a' },
  pickerOptionTextSelected: { color: Colors.primary, fontWeight: '600' },
  pickerOptionCheck: { color: Colors.primary, fontSize: 16, fontWeight: '700' },

  // Days modal
  daysSubtitle: { fontSize: 13, color: '#888', marginBottom: 14, marginTop: -10 },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f5f5f7' },
  dayDate: { fontSize: 14, color: '#1a1a1a' },
});