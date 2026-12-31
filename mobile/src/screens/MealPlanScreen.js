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
import { Ionicons } from '@expo/vector-icons';
import { openRazorpayCheckout, formatRazorpayError } from '../razorpay';
import API from '../api';
import { Colors } from '../colors';
import CustomerBottomNav from '../components/CustomerBottomNav';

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

const fmtWindowDeadline = (isoValue) => {
  if (!isoValue) return null;
  const d = new Date(isoValue);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
};

const fmtCutoffLabel = (value) => {
  if (!value) return '';
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value).trim());
  if (!m) return String(value);
  const h = Number(m[1]);
  const mm = m[2];
  if (Number.isNaN(h) || h < 0 || h > 23) return String(value);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mm} ${suffix}`;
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

const Badge = ({ text, color, icon }) => (
  <View style={[styles.badge, { backgroundColor: color + '22', borderColor: color, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
    {!!icon && <Ionicons name={icon} size={12} color={color} />}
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
  const [rechargeAmount, setRechargeAmount] = useState('');
  const [recharging, setRecharging] = useState(false);

  // Subscribe modal
  const [showSubscribeModal, setShowSubscribeModal] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [subForm, setSubForm] = useState({ name: '', email: '', phone: '', pisId: '', phase: '', floor: '' });
  const [floors, setFloors] = useState([]);
  const [useWallet, setUseWallet] = useState(false);
  const [acceptedPenalty, setAcceptedPenalty] = useState(false);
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
    setSubForm({ name: '', email: '', phone: '', pisId: '', phase: '', floor: '' });
    setUseWallet(false);
    setAcceptedPenalty(false);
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
    const { name, email, phone, pisId, phase, floor } = subForm;
    if (!name.trim()) return Alert.alert('Required', 'Please enter your name.');
    if (!email.trim() || !/\S+@\S+\.\S+/.test(email)) return Alert.alert('Required', 'Please enter a valid email address.');
    if (!/^\d{10}$/.test(phone)) return Alert.alert('Required', 'Please enter a valid 10-digit phone number.');
    if (!pisId.trim()) return Alert.alert('Required', 'Please enter your PIS ID.');
    if (!phase) return Alert.alert('Required', 'Please select Phase 1 or Phase 2.');
    if (!floor) return Alert.alert('Required', 'Please select a floor.');
    if (!acceptedPenalty) {
      return Alert.alert(
        'Acknowledgement Required',
        'Please acknowledge the no-show penalty policy before proceeding.'
      );
    }

    setSubscribing(true);
    try {
      const res = await API.post(`/meal-plans/${selectedPlan.id}/subscribe`, {
        name,
        email,
        phone,
        pis_id: pisId,
        phase,
        floor,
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
          const paymentData = await openRazorpayCheckout(options);
          await API.post(`/meal-plans/subscriptions/${subscription.id}/verify-payment`, {
            razorpay_payment_id: paymentData.razorpay_payment_id,
            razorpay_order_id: paymentData.razorpay_order_id,
            razorpay_signature: paymentData.razorpay_signature,
          });
          Alert.alert('Success', 'You have successfully subscribed to the meal plan.');
        } catch (payErr) {
          // There's no cancel endpoint for meal-plan subscriptions — a
          // stale pending one is auto-cleaned up by the backend the next
          // time the customer tries to subscribe to this plan. Wait 3s
          // first in case this fired right after a genuinely successful
          // payment (same delay web's MealPlanSubscribe.js uses), then
          // just refresh and let the customer know.
          await new Promise((resolve) => setTimeout(resolve, 3000));
          const { cancelled, title, message } = formatRazorpayError(
            payErr,
            'Payment could not be completed. Please try again.'
          );
          Alert.alert(
            title,
            cancelled ? 'You cancelled the payment. You can try subscribing again.' : message
          );
          await fetchAll();
          setSubscribing(false);
          return;
        }
      } else {
        Alert.alert('Success', 'You have successfully subscribed to the meal plan.');
      }

      setShowSubscribeModal(false);
      await fetchAll();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not subscribe. Please try again.');
    } finally {
      setSubscribing(false);
    }
  };

  // ── wallet recharge ────────────────────────────────────────────────────────

  const handleRecharge = async () => {
    const amt = Number(rechargeAmount);
    if (!Number.isFinite(amt) || amt < 1) {
      return Alert.alert('Invalid Amount', 'Please enter a valid amount (minimum ₹1).');
    }
    if (amt > 50000) {
      return Alert.alert('Limit Exceeded', 'Maximum recharge is ₹50,000 per transaction.');
    }

    setRecharging(true);
    try {
      const res = await API.post('/meal-plans/my-wallet/recharge', { amount: amt });
      const { razorpay_order_id, amount, currency, key_id } = res.data;
      const options = {
        description: `Wallet Recharge (₹${amt.toFixed(2)})`,
        currency: currency || 'INR',
        key: key_id,
        amount,
        order_id: razorpay_order_id,
        name: 'Pavin Cafeteria',
        prefill: {},
        theme: { color: Colors.primary },
      };
      try {
        const paymentData = await openRazorpayCheckout(options);
        await API.post('/meal-plans/my-wallet/verify-recharge', {
          razorpay_order_id: paymentData.razorpay_order_id,
          razorpay_payment_id: paymentData.razorpay_payment_id,
          razorpay_signature: paymentData.razorpay_signature,
        });
        Alert.alert('Success', `₹${amt.toFixed(2)} added to your wallet!`);
        setRechargeAmount('');
        await fetchAll();
      } catch (payErr) {
        const { cancelled, title, message } = formatRazorpayError(
          payErr,
          'Wallet recharge could not be completed. Please try again.'
        );
        Alert.alert(
          title,
          cancelled ? 'Wallet recharge was cancelled. No money was deducted.' : message
        );
      }
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not start wallet recharge.');
    } finally {
      setRecharging(false);
    }
  };

  // ── opt-out ────────────────────────────────────────────────────────────────

  const handleOptOut = async (dayId, isTomorrow, mealType) => {
    const mealWord = mealType === 'dinner' ? 'Dinner' : 'Meal';
    const whenWord = isTomorrow ? "tomorrow's" : "today's";
    Alert.alert(
      `Opt Out ${isTomorrow ? 'Tomorrow' : 'Today'}`,
      `Are you sure you want to skip ${whenWord} ${mealWord.toLowerCase()}? (No wallet deduction)`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Skip ${mealWord}`,
          style: 'destructive',
          onPress: async () => {
            try {
              await API.post(`/meal-plans/days/${dayId}/opt-out`);
              Alert.alert('Done', `You have opted out of ${whenWord} ${mealWord.toLowerCase()}.`);
              await fetchAll();
            } catch (err) {
              Alert.alert('Error', err.response?.data?.error || err.response?.data?.message || 'Could not opt out.');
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
    const alreadySubscribed = !!plan.my_subscription_id && plan.my_subscription_payment_status === 'paid';
    const isDinner = plan.meal_type === 'dinner';
    const deadline = fmtWindowDeadline(plan.subscription_end);
    return (
      <SectionCard key={plan.id} style={styles.planCard}>
        <View style={styles.planHeader}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <View style={styles.planTitleRow}>
              <Text style={styles.planName}>{plan.name}</Text>
              <Badge
                icon={isDinner ? 'moon-outline' : 'sunny-outline'}
                text={isDinner ? 'Dinner' : 'Lunch'}
                color={isDinner ? Colors.medium : Colors.primary}
              />
            </View>
            <Text style={styles.planDuration}>
              {plan.total_days} days · Subsidy: {fmt(plan.employee_subsidy_per_day)}/day
            </Text>
          </View>
          <View style={styles.planPriceBox}>
            <Text style={styles.planPrice}>{fmt(totalCost)}</Text>
            <Text style={styles.planPerDay}>{fmt(plan.customer_price_per_day)}/day</Text>
          </View>
        </View>
        {plan.description ? <Text style={styles.planDesc}>{plan.description}</Text> : null}
        <View style={styles.planMeta}>
          {!!plan.start_date && (
            <View style={styles.inlineIconRow}>
              <Ionicons name="calendar-outline" size={14} color={Colors.subtext} />
              <Text style={styles.planMetaText}>{fmtDate(plan.start_date)} → {fmtDate(plan.end_date)}</Text>
            </View>
          )}
          {!!deadline && (
            <View style={styles.inlineIconRow}>
              <Ionicons name="hourglass-outline" size={14} color={Colors.warning} />
              <Text style={styles.planDeadlineText}>Subscribe by: {deadline}</Text>
            </View>
          )}
        </View>
        <TouchableOpacity
          style={[styles.subscribeBtn, styles.inlineIconCenter, alreadySubscribed && styles.subscribeBtnDisabled]}
          onPress={() => (!alreadySubscribed ? openSubscribeModal(plan) : null)}
          disabled={alreadySubscribed}
        >
          {alreadySubscribed && <Ionicons name="checkmark-circle-outline" size={17} color={Colors.white} />}
          <Text style={styles.subscribeBtnText}>{alreadySubscribed ? 'Subscribed' : 'Subscribe Now'}</Text>
        </TouchableOpacity>
      </SectionCard>
    );
  };

  const renderMealDayCard = (m, isTomorrow) => {
    const isDinner = m.meal_type === 'dinner';
    const typeIcon = isDinner ? 'moon-outline' : 'sunny-outline';
    const typeLabel = isDinner ? 'Dinner' : 'Lunch';
    const whenTitle = isTomorrow ? ' Tomorrow' : '';
    const mealWord = isDinner ? 'Dinner' : 'Meal';

    if (m.status === 'pending' && m.can_opt_out) {
      const cutoffText = m.cutoff_label || fmtCutoffLabel(m.cutoff_time) || 'the cutoff time';
      const penaltyAmt = Number(m.penalty_amount || 0);
      return (
        <View key={m.id} style={[styles.mealSubCard, styles.mealCardPending]}>
          <View style={styles.inlineIconRow}>
            <Ionicons name={typeIcon} size={15} color={Colors.warning} />
            <Text style={[styles.mealCardHeading, { color: Colors.warning, marginBottom: 0 }]}>
              {typeLabel}{whenTitle} — Opt out by {cutoffText}
            </Text>
          </View>
          <Text style={[styles.todayMealName, { marginTop: 6 }]}>{m.plan_name}</Text>
          <Text style={styles.mealCardDate}>{fmtDate(m.date)}</Text>
          {penaltyAmt > 0 && (
            <View style={styles.penaltyStrip}>
              <Text style={styles.penaltyStripText}>
                Not eating {isTomorrow ? 'tomorrow' : 'today'}? Opt out before {cutoffText} — missing this meal deducts {fmt(penaltyAmt)}.
              </Text>
            </View>
          )}
          <TouchableOpacity
            style={[styles.optOutBtn, styles.inlineIconCenter]}
            onPress={() => handleOptOut(m.id, isTomorrow, m.meal_type)}>
            <Ionicons name="play-skip-forward-outline" size={15} color={Colors.warning} />
            <Text style={styles.optOutBtnText}>
              {`Opt Out ${isTomorrow ? "Tomorrow's" : "Today's"} ${mealWord} (No Deduction)`}
            </Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (!isTomorrow && (m.insufficient_balance || (m.status === 'confirmed' && !m.qr_token))) {
      const nsCount = Number(m.no_show_count ?? todayMeal?.no_show_count ?? 0);
      const nsTotal = Number(m.no_show_total ?? todayMeal?.no_show_total ?? 0);
      return (
        <View key={m.id} style={[styles.mealSubCard, styles.mealCardError]}>
          <View style={styles.inlineIconRow}>
            <Ionicons name="warning-outline" size={15} color={Colors.error} />
            <Text style={[styles.mealCardHeading, { color: Colors.error, marginBottom: 0 }]}>
              {typeLabel} — Insufficient Wallet Balance
            </Text>
          </View>
          <Text style={[styles.todayMealName, { marginTop: 6 }]}>{m.plan_name}</Text>
          <Text style={styles.mealCardDate}>
            Wallet: {fmt(m.wallet_balance ?? 0)} · Meal price: {fmt(m.meal_price ?? 0)}
          </Text>
          {nsCount > 0 && (
            <View style={styles.noShowHintBox}>
              <Text style={styles.noShowHintText}>
                Includes {nsCount} no-show {nsCount === 1 ? 'penalty' : 'penalties'} = −{fmt(nsTotal)}
              </Text>
            </View>
          )}
          <View style={styles.dangerActionsRow}>
            <TouchableOpacity style={[styles.viewPlansMiniBtn, { flex: 1 }]} onPress={() => setTab('plans')}>
              <Text style={styles.viewPlansMiniBtnText}>View Plans</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.walletHistoryBtn, { flex: 1 }]} onPress={() => setTab('wallet')}>
              <Text style={styles.walletHistoryBtnText}>View Wallet History</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    if (m.status === 'confirmed' && !isTomorrow) {
      const qrValue = JSON.stringify({ token: m.qr_token, date: m.date });
      return (
        <View key={m.id} style={[styles.mealSubCard, styles.mealCardConfirmed]}>
          <View style={styles.inlineIconRow}>
            <Ionicons name="checkmark-circle-outline" size={15} color={Colors.success} />
            <Text style={[styles.mealCardHeading, { color: Colors.success, marginBottom: 0 }]}>
              {typeLabel} — Confirmed — Show QR to collect
            </Text>
          </View>
          <View style={styles.qrContainer}>
            <View style={styles.qrBox}>
              <QRCode value={qrValue} size={185} color={Colors.dark} backgroundColor="#ffffff" />
            </View>
          </View>
          <Text style={styles.todayMealName}>{m.plan_name}</Text>
          <Text style={styles.mealCardDate}>{fmtDate(m.date)}</Text>
        </View>
      );
    }

    if ((m.status === 'pending' && !m.can_opt_out) || (isTomorrow && m.status === 'confirmed')) {
      return (
        <View key={m.id} style={[styles.mealSubCard, styles.mealCardConfirmed]}>
          <View style={styles.inlineIconRow}>
            <Ionicons name="checkmark-circle-outline" size={15} color={Colors.success} />
            <Text style={[styles.mealCardHeading, { color: Colors.success, marginBottom: 0 }]}>
              {typeLabel}{whenTitle} — {isTomorrow ? 'Confirmed' : "Today's meal confirmed"}
            </Text>
          </View>
          <Text style={[styles.todayMealName, { marginTop: 6 }]}>{m.plan_name}</Text>
          <Text style={styles.mealCardDate}>{fmtDate(m.date)}</Text>
        </View>
      );
    }

    if (m.status === 'collected') {
      return (
        <View key={m.id} style={[styles.mealSubCard, styles.mealCardConfirmed]}>
          <View style={styles.inlineIconRow}>
            <Ionicons name="checkmark-circle-outline" size={15} color={Colors.success} />
            <Text style={[styles.mealCardHeading, { color: Colors.success, marginBottom: 0 }]}>
              {typeLabel} — Collected
            </Text>
          </View>
          <Text style={[styles.todayMealName, { marginTop: 6 }]}>{m.plan_name}</Text>
        </View>
      );
    }

    if (m.status === 'no_show') {
      return (
        <View key={m.id} style={[styles.mealSubCard, styles.mealCardError]}>
          <View style={styles.inlineIconRow}>
            <Ionicons name="close-circle-outline" size={15} color={Colors.error} />
            <Text style={[styles.mealCardHeading, { color: Colors.error, marginBottom: 0 }]}>
              {typeLabel} — Missed
            </Text>
          </View>
          <Text style={[styles.todayMealName, { marginTop: 6 }]}>{m.plan_name}</Text>
        </View>
      );
    }

    if (m.status === 'opted_out') {
      return (
        <View key={m.id} style={[styles.mealSubCard, styles.mealCardOptedOut]}>
          <View style={styles.inlineIconRow}>
            <Ionicons name="play-skip-forward-outline" size={15} color={Colors.subtext} />
            <Text style={[styles.mealCardHeading, { color: Colors.subtext, marginBottom: 0 }]}>
              {typeLabel}{whenTitle} — Opted out
            </Text>
          </View>
          <Text style={[styles.todayMealName, { marginTop: 6 }]}>{m.plan_name}</Text>
        </View>
      );
    }

    return null;
  };

  // Supports both new meals arrays (today_meals / tomorrow_meals for Lunch + Dinner)
  // and legacy single today / tomorrow objects from /meal-plans/today-meal.
  const renderTodayCard = () => {
    if (!todayMeal) return null;
    const todayList = todayMeal.today_meals || (todayMeal.today ? [todayMeal.today] : []);
    const tomorrowList = todayMeal.tomorrow_meals || (todayMeal.tomorrow ? [todayMeal.tomorrow] : []);
    if (todayList.length === 0 && tomorrowList.length === 0) return null;

    const allMeals = [...todayList, ...tomorrowList];
    const lowWalletMeal = allMeals.find(
      (item) => Number(item?.penalty_amount || 0) > 0 && Number(item?.wallet_balance ?? 0) < Number(item.penalty_amount)
    );

    return (
      <SectionCard style={styles.todayCard}>
        {!!lowWalletMeal && (
          <View style={styles.lowWalletBanner}>
            <Ionicons name="warning-outline" size={18} color="#92400e" style={{ marginTop: 1 }} />
            <Text style={styles.lowWalletBannerText}>
              Balance {fmt(lowWalletMeal.wallet_balance ?? 0)} is below the {fmt(lowWalletMeal.penalty_amount)} no-show penalty for {lowWalletMeal.plan_name}.
            </Text>
          </View>
        )}
        <View style={styles.todayHeader}>
          <Text style={styles.todayTitle}>Today's Meal</Text>
        </View>
        {todayList.length === 0 ? (
          <Text style={styles.emptyText}>No meal scheduled today</Text>
        ) : (
          todayList.map((m) => renderMealDayCard(m, false))
        )}

        <View style={styles.todayDivider} />
        <Text style={styles.todayTitle}>Tomorrow's Meal</Text>
        {tomorrowList.length === 0 ? (
          <Text style={styles.emptyText}>No meal scheduled tomorrow</Text>
        ) : (
          tomorrowList.map((m) => renderMealDayCard(m, true))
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
          <Text
            style={[
              styles.walletBalance,
              { color: Number(wallet?.balance || 0) < 0 ? Colors.error : Colors.success },
            ]}>
            {fmt(wallet?.balance || 0)}
          </Text>
          {!!wallet?.updated_at && (
            <Text style={styles.walletUpdated}>Updated {fmtDateTime(wallet.updated_at)}</Text>
          )}
          {Number(wallet?.available_balance) !== Number(wallet?.balance || 0) && (
            <Text style={styles.walletAvailableNote}>
              {fmt(wallet?.available_balance || 0)} available for a new plan — the rest is reserved for your other active plan's remaining days
            </Text>
          )}
        </SectionCard>

        {/* Add Money to Wallet Card */}
        <SectionCard style={styles.rechargeCard}>
          <Text style={styles.rechargeTitle}>Add Money to Wallet</Text>
          <Text style={styles.rechargeSub}>Instant top-up via Razorpay (₹1 – ₹50,000)</Text>
          <View style={styles.rechargePresetRow}>
            {[100, 200, 500, 1000].map((preset) => {
              const active = Number(rechargeAmount) === preset;
              return (
                <TouchableOpacity
                  key={preset}
                  style={[styles.rechargeChip, active && styles.rechargeChipActive]}
                  onPress={() => setRechargeAmount(String(preset))}
                  disabled={recharging}
                >
                  <Text style={[styles.rechargeChipText, active && styles.rechargeChipTextActive]}>
                    +₹{preset}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.rechargeInputRow}>
            <TextInput
              style={styles.rechargeInput}
              placeholder="Enter amount (₹)"
              placeholderTextColor={Colors.light}
              keyboardType="numeric"
              value={rechargeAmount}
              onChangeText={(v) => setRechargeAmount(v.replace(/[^0-9.]/g, ''))}
              editable={!recharging}
            />
            <TouchableOpacity
              style={[styles.rechargeBtn, (recharging || !rechargeAmount) && { opacity: 0.55 }]}
              onPress={handleRecharge}
              disabled={recharging || !rechargeAmount}
            >
              {recharging ? (
                <ActivityIndicator color={Colors.white} size="small" />
              ) : (
                <Text style={styles.rechargeBtnText}>Add Money</Text>
              )}
            </TouchableOpacity>
          </View>
          <View style={[styles.inlineIconRow, { alignItems: 'flex-start', marginTop: 10 }]}>
            <Ionicons name="information-circle-outline" size={15} color={Colors.subtext} style={{ marginTop: 1 }} />
            <Text style={styles.rechargeNote}>
              Added funds automatically clear any negative balance first, and your remaining active plan days stay reserved when subscribing to a new plan.
            </Text>
          </View>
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
          <Ionicons name="arrow-back" size={22} color={Colors.pale} />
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
                <Ionicons name="fast-food-outline" size={44} color={Colors.light} style={{ marginBottom: 12 }} />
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
                <Ionicons name="clipboard-outline" size={44} color={Colors.light} style={{ marginBottom: 12 }} />
                <Text style={styles.emptyTitle}>No Subscriptions</Text>
                <Text style={styles.emptyText}>Subscribe to a meal plan to get started.</Text>
                <TouchableOpacity style={styles.subscribeBtn} onPress={() => setTab('plans')}>
                  <Text style={styles.subscribeBtnText}>Browse Plans</Text>
                </TouchableOpacity>
              </SectionCard>
            ) : (
              <>
                <Text style={styles.sectionTitle}>Subscribed Plans</Text>
                <View style={styles.sharedWalletDisclaimer}>
                  <Ionicons name="information-circle-outline" size={16} color={Colors.primary} style={{ marginTop: 1 }} />
                  <Text style={styles.sharedWalletDisclaimerText}>
                    <Text style={{ fontWeight: '700', color: Colors.dark }}>Shared Wallet Policy: </Text>
                    If no-show penalties exceed the amount reserved for your current active plan, the extra amount will be deducted from your shared wallet balance (including funds paid for any upcoming subscribed meal plan). Opt out before your plan's cutoff time to avoid deductions.
                  </Text>
                </View>
                {mySubscriptions.map(renderSubscriptionCard)}
              </>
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
              {!!selectedPlan && (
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

              <Text style={styles.fieldLabel}>Floor *</Text>
              <TouchableOpacity style={[styles.input, styles.pickerBtn]} onPress={() => setShowFloorPicker(true)}>
                <Text style={subForm.floor ? styles.pickerSelected : styles.pickerPlaceholder}>
                  {subForm.floor || 'Select floor'}
                </Text>
                <Text style={styles.pickerChevron}>▾</Text>
              </TouchableOpacity>

              {/* Wallet toggle */}
              {walletAvailable > 0 && (
                <TouchableOpacity style={styles.walletToggleRow} onPress={() => setUseWallet((v) => !v)}>
                  <View style={[styles.checkbox, useWallet && styles.checkboxChecked]}>
                    {!!useWallet && <Text style={styles.checkmark}>✓</Text>}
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

              {/* Mandatory No-Show Penalty Acknowledgement */}
              {!!selectedPlan && (
                <TouchableOpacity
                  style={[styles.penaltyAckBox, acceptedPenalty && styles.penaltyAckBoxChecked]}
                  onPress={() => setAcceptedPenalty((v) => !v)}
                  activeOpacity={0.85}
                >
                  <View style={[styles.penaltyAckCheck, acceptedPenalty && styles.penaltyAckCheckActive]}>
                    {acceptedPenalty && <Text style={styles.checkmark}>✓</Text>}
                  </View>
                  <Text style={[styles.penaltyAckText, acceptedPenalty && styles.penaltyAckTextChecked]}>
                    {`I understand that if I don't opt out before the cutoff time (${selectedPlan.cutoff_label || fmtCutoffLabel(selectedPlan.cutoff_time) || 'the plan cutoff'}), a ${fmt(selectedPlan.penalty_amount || 0)} no-show penalty will be deducted from my wallet.`}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.subscribeBtn, (subscribing || !acceptedPenalty) && { opacity: 0.55 }]}
                onPress={handleSubscribe}
                disabled={subscribing || !acceptedPenalty}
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
                    day.status === 'confirmed' ? Colors.medium :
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

      <CustomerBottomNav navigation={navigation} activeRoute="MealPlan" />
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  loadingText: { marginTop: 12, color: Colors.subtext, fontSize: 15 },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: Colors.hero,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(214, 236, 244, 0.16)',
  },
  backBtn: { width: 40, height: 40, justifyContent: 'center' },
  backIcon: { fontSize: 28, color: Colors.pale, fontWeight: '300', lineHeight: 32 },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: Colors.white },

  // Tab bar
  tabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.white,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabActive: { borderBottomWidth: 3, borderBottomColor: Colors.primary, backgroundColor: Colors.surface },
  tabLabel: { fontSize: 13, color: Colors.subtext, fontWeight: '600' },
  tabLabelActive: { color: Colors.primary, fontWeight: '700' },

  // Scroll
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 110 },

  // Cards
  card: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.dark,
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 8,
    elevation: 2,
  },

  // Plan card
  planCard: {},
  planHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  planTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  planName: { fontSize: 17, fontWeight: '700', color: Colors.dark },
  planDuration: { fontSize: 13, color: Colors.subtext, marginTop: 3 },
  planPriceBox: { alignItems: 'flex-end' },
  planPrice: { fontSize: 20, fontWeight: '800', color: Colors.primary },
  planPerDay: { fontSize: 11, color: Colors.subtext, marginTop: 2 },
  planDesc: { fontSize: 14, color: Colors.subtext, lineHeight: 20, marginBottom: 10 },
  planMeta: { gap: 4, marginBottom: 14 },
  planMetaText: { fontSize: 13, color: Colors.subtext },
  planDeadlineText: { fontSize: 12.5, color: Colors.warning, fontWeight: '600' },

  // Subscribe button
  subscribeBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  subscribeBtnText: { color: Colors.white, fontSize: 15, fontWeight: '700' },
  subscribeBtnDisabled: { backgroundColor: Colors.light },

  // Today / Tomorrow meal cards
  todayCard: { borderLeftWidth: 4, borderLeftColor: Colors.medium },
  todayHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  todayTitle: { fontSize: 12.5, fontWeight: '800', color: Colors.primary, textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 8 },
  todayDivider: { height: 1, backgroundColor: Colors.border, marginVertical: 14 },
  todayMealName: { fontSize: 16.5, fontWeight: '700', color: Colors.dark, marginBottom: 2 },
  mealSubCard: {
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  mealCardPending: { borderColor: '#fcd34d', backgroundColor: '#fffbeb' },
  mealCardConfirmed: { borderColor: '#bbf7d0', backgroundColor: '#f0fdf4' },
  mealCardError: { borderColor: '#fecaca', backgroundColor: '#fef2f2' },
  mealCardOptedOut: { borderColor: Colors.border, backgroundColor: Colors.surface },
  mealCardHeading: { fontSize: 13.5, fontWeight: '700', marginBottom: 6 },
  mealCardDate: { fontSize: 13, color: Colors.subtext, marginTop: 2 },
  qrContainer: { alignItems: 'center', paddingVertical: 12 },
  qrLabel: { fontSize: 13, color: Colors.subtext, marginBottom: 10 },
  qrBox: {
    padding: 14,
    backgroundColor: Colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.dark,
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 2,
  },
  optOutBtn: {
    borderWidth: 1.5,
    borderColor: Colors.warning,
    backgroundColor: Colors.white,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  optOutBtnText: { color: Colors.warning, fontSize: 13.5, fontWeight: '700' },
  viewPlansMiniBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  viewPlansMiniBtnText: { color: Colors.white, fontSize: 13.5, fontWeight: '700' },

  // Subscription card
  subCard: {},
  subRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 },
  subPlanName: { fontSize: 16, fontWeight: '700', color: Colors.dark },
  subDate: { fontSize: 12, color: Colors.subtext, marginTop: 3 },
  subStats: { flexDirection: 'row', backgroundColor: Colors.surface, borderRadius: 12, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  subStat: { flex: 1, alignItems: 'center' },
  subStatVal: { fontSize: 20, fontWeight: '800', color: Colors.dark },
  subStatLabel: { fontSize: 11, color: Colors.subtext, marginTop: 2 },
  subStatDivider: { width: 1, backgroundColor: Colors.border },
  subFinancials: { flexDirection: 'row', gap: 16, marginBottom: 8 },
  subFinancialText: { fontSize: 12, color: Colors.subtext },
  viewDaysBtn: { alignItems: 'center', paddingVertical: 8 },
  viewDaysBtnText: { color: Colors.medium, fontSize: 14, fontWeight: '700' },

  // Wallet
  walletCard: { alignItems: 'center', paddingVertical: 24, borderTopWidth: 4, borderTopColor: Colors.primary },
  walletLabel: { fontSize: 12.5, color: Colors.subtext, textTransform: 'uppercase', letterSpacing: 0.7, fontWeight: '700', marginBottom: 8 },
  walletBalance: { fontSize: 36, fontWeight: '800', color: Colors.dark },
  walletUpdated: { fontSize: 12, color: Colors.subtext, marginTop: 6 },
  walletAvailableNote: { fontSize: 12, color: Colors.subtext, marginTop: 8, lineHeight: 17, textAlign: 'center' },
  walletNotice: {
    marginTop: 14,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
    width: '100%',
  },
  walletNoticeText: { fontSize: 12.5, color: Colors.primary, lineHeight: 18, textAlign: 'center', fontWeight: '500' },
  txnCard: { paddingVertical: 12 },
  txnRow: { flexDirection: 'row', alignItems: 'center' },
  txnDesc: { fontSize: 14, color: Colors.dark, fontWeight: '600' },
  txnDate: { fontSize: 12, color: Colors.subtext, marginTop: 2 },
  txnAmount: { fontSize: 16, fontWeight: '700' },

  // Badge
  badge: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },

  // Section title
  sectionTitle: { fontSize: 13, fontWeight: '800', color: Colors.primary, textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 10, marginTop: 4 },

  // Empty state
  emptyCard: { alignItems: 'center', paddingVertical: 40 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: Colors.dark, marginBottom: 6 },
  emptyText: { fontSize: 14, color: Colors.subtext, textAlign: 'center', lineHeight: 20 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11, 45, 51, 0.55)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '90%',
  },
  modalHandle: { width: 40, height: 4, backgroundColor: Colors.border, borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: Colors.dark, marginBottom: 16 },
  modalPlanPreview: { backgroundColor: Colors.surface, marginBottom: 18 },
  modalPlanName: { fontSize: 16, fontWeight: '700', color: Colors.dark },
  modalPlanPrice: { fontSize: 14, color: Colors.medium, fontWeight: '600', marginTop: 3 },

  // Form
  fieldLabel: { fontSize: 13, fontWeight: '700', color: Colors.primary, marginBottom: 6, marginTop: 14 },
  input: {
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.dark,
    backgroundColor: Colors.surface,
  },
  pickerBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pickerSelected: { fontSize: 15, color: Colors.dark },
  pickerPlaceholder: { fontSize: 15, color: Colors.light },
  pickerChevron: { fontSize: 16, color: Colors.subtext },
  phaseRow: { flexDirection: 'row', gap: 10, marginBottom: 4 },
  phasePill: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  phasePillActive: { backgroundColor: Colors.primary },
  phasePillInactive: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  phasePillTextActive: { color: Colors.white, fontWeight: '700', fontSize: 14 },
  phasePillTextInactive: { color: Colors.subtext, fontWeight: '600', fontSize: 14 },

  // Wallet toggle
  walletToggleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderTopWidth: 1, borderTopColor: Colors.border, marginTop: 14 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: Colors.light, alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  checkmark: { color: Colors.white, fontSize: 13, fontWeight: '700' },
  walletToggleLabel: { fontSize: 15, fontWeight: '600', color: Colors.dark },
  walletToggleSub: { fontSize: 13, color: Colors.subtext, marginTop: 1 },

  // Price breakdown
  priceBreakdown: { backgroundColor: Colors.surface, marginTop: 16, marginBottom: 4 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 },
  priceLabel: { fontSize: 14, color: Colors.subtext },
  priceVal: { fontSize: 14, color: Colors.dark, fontWeight: '600' },
  priceTotalRow: { borderTopWidth: 1, borderTopColor: Colors.border, marginTop: 6, paddingTop: 10 },
  priceTotalLabel: { fontSize: 15, fontWeight: '700', color: Colors.dark },
  priceTotalVal: { fontSize: 17, fontWeight: '800', color: Colors.primary },

  // Cancel button
  cancelBtn: { paddingVertical: 13, alignItems: 'center', marginTop: 10 },
  cancelBtnText: { fontSize: 15, color: Colors.subtext, fontWeight: '600' },

  // Floor picker sheet
  pickerSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '70%',
  },
  pickerTitle: { fontSize: 17, fontWeight: '700', color: Colors.dark, marginBottom: 14 },
  pickerOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  pickerOptionSelected: { backgroundColor: Colors.pale },
  pickerOptionText: { fontSize: 15, color: Colors.dark },
  pickerOptionTextSelected: { color: Colors.primary, fontWeight: '700' },
  pickerOptionCheck: { color: Colors.primary, fontSize: 16, fontWeight: '700' },

  // Days modal
  daysSubtitle: { fontSize: 13, color: Colors.subtext, marginBottom: 14, marginTop: -10 },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  dayDate: { fontSize: 14, color: Colors.dark },

  inlineIconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  inlineIconCenter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },

  // No-Show Penalty Awareness
  lowWalletBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 11,
    marginBottom: 12,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#f59e0b',
    backgroundColor: '#fffbeb',
  },
  lowWalletBannerText: {
    flex: 1,
    color: '#92400e',
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  penaltyStrip: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#fcd34d',
    backgroundColor: '#fef9c3',
  },
  penaltyStripText: {
    color: '#854d0e',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
    textAlign: 'center',
  },
  noShowHintBox: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: 'rgba(185, 28, 28, 0.08)',
  },
  noShowHintText: {
    color: '#991b1b',
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  dangerActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  walletHistoryBtn: {
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: '#dc2626',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  walletHistoryBtnText: {
    color: '#b91c1c',
    fontSize: 13.5,
    fontWeight: '700',
  },
  penaltyAckBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 14,
    marginBottom: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#f59e0b',
    backgroundColor: '#fffbeb',
  },
  penaltyAckBoxChecked: {
    borderColor: '#15803d',
    backgroundColor: '#f0fdf4',
  },
  penaltyAckCheck: {
    width: 21,
    height: 21,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#d97706',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  penaltyAckCheckActive: {
    backgroundColor: '#15803d',
    borderColor: '#15803d',
  },
  penaltyAckText: {
    flex: 1,
    fontSize: 12.5,
    color: '#78350f',
    fontWeight: '600',
    lineHeight: 18,
  },
  penaltyAckTextChecked: {
    color: '#14532d',
  },

  // Wallet Recharge Card
  rechargeCard: {
    borderWidth: 1.5,
    borderColor: '#cde3e7',
  },
  rechargeTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.dark,
  },
  rechargeSub: {
    fontSize: 12.5,
    color: Colors.subtext,
    marginTop: 2,
    marginBottom: 12,
  },
  rechargePresetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  rechargeChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#c5e2e7',
    backgroundColor: Colors.surface,
  },
  rechargeChipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  rechargeChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  rechargeChipTextActive: {
    color: Colors.white,
  },
  rechargeInputRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  rechargeInput: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14.5,
    fontWeight: '600',
    color: Colors.dark,
    backgroundColor: Colors.surface,
  },
  rechargeBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 104,
  },
  rechargeBtnText: {
    color: Colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  rechargeNote: {
    flex: 1,
    fontSize: 12,
    color: Colors.subtext,
    lineHeight: 17,
  },

  // Shared Wallet Policy Disclaimer (My Plans)
  sharedWalletDisclaimer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    marginBottom: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  sharedWalletDisclaimerText: {
    flex: 1,
    fontSize: 12.5,
    color: '#334155',
    lineHeight: 18,
  },
});