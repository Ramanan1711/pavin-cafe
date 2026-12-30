import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import { getUser, clearSession } from '../session';
import AppIcon from '../components/AppIcon';
import CustomerBottomNav from '../components/CustomerBottomNav';

export default function ProfileScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState({});
  const [deleting, setDeleting] = useState(false);

  // Subsidy Meal Feedback modal state
  const [showFeedback, setShowFeedback] = useState(false);
  const [fbLoading, setFbLoading] = useState(false);
  const [mySubs, setMySubs] = useState([]);
  const [fbSubId, setFbSubId] = useState('');
  const [fbRating, setFbRating] = useState(5);
  const [fbComment, setFbComment] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);
  const [mySubsidyFb, setMySubsidyFb] = useState([]);

  useEffect(() => {
    getUser().then(setUser);
  }, []);

  const logout = async () => {
    await clearSession();
    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
  };

  const openSubsidyFeedback = async () => {
    setShowFeedback(true);
    setFbRating(5);
    setFbComment('');
    setFbLoading(true);
    try {
      const [subsRes, fbRes] = await Promise.all([
        API.get('/meal-plans/my-subscriptions').catch(() => ({ data: { subscriptions: [] } })),
        API.get('/feedback/subsidy/my').catch(() => ({ data: [] })),
      ]);
      const subs = subsRes.data?.subscriptions || [];
      setMySubs(subs);
      setFbSubId(subs[0]?.id ? String(subs[0].id) : '');
      setMySubsidyFb(fbRes.data || []);
    } finally {
      setFbLoading(false);
    }
  };

  const submitSubsidyFb = async () => {
    if (!fbRating) return Alert.alert('Required', 'Please select a star rating.');
    setSubmittingFb(true);
    try {
      await API.post('/feedback/subsidy', {
        subscription_id: fbSubId ? Number(fbSubId) : null,
        rating: fbRating,
        comment: fbComment.trim(),
      });
      Alert.alert('Thank you!', 'Your subsidy meal feedback has been submitted.');
      setFbComment('');
      setFbRating(5);
      const fbRes = await API.get('/feedback/subsidy/my').catch(() => ({ data: [] }));
      setMySubsidyFb(fbRes.data || []);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not submit feedback');
    } finally {
      setSubmittingFb(false);
    }
  };

  const confirmDeleteAccount = () => {
    Alert.alert(
      'Delete Account?',
      'This cannot be undone. Your name, email, phone number and account access will be permanently removed, and any pending orders will be cancelled.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: runDeleteAccount },
      ],
    );
  };

  const runDeleteAccount = async () => {
    setDeleting(true);
    try {
      await API.delete('/auth/account');
      await clearSession();
      Alert.alert('Account Deleted', 'Your account and personal data have been removed.');
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    } catch (err) {
      setDeleting(false);
      Alert.alert('Error', err.response?.data?.message || 'Could not delete account');
    }
  };

  const initial = (user.name || user.email || '?').trim().charAt(0).toUpperCase();

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.hero} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={Colors.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Profile</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        <View style={styles.identityCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <Text style={styles.name}>{user.name || 'Customer'}</Text>
          {!!user.email && <Text style={styles.email}>{user.email}</Text>}
          {!!user.phone && <Text style={styles.email}>{user.phone}</Text>}
        </View>

        <TouchableOpacity style={styles.row} onPress={() => navigation.navigate('Orders')}>
          <View style={styles.rowIconBadge}>
            <Ionicons name="receipt-outline" size={18} color={Colors.primary} />
          </View>
          <Text style={styles.rowLabel}>My Orders</Text>
          <Ionicons name="chevron-forward" size={18} color={Colors.light} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.row} onPress={openSubsidyFeedback}>
          <View style={styles.rowIconBadge}>
            <Ionicons name="star-outline" size={18} color={Colors.primary} />
          </View>
          <Text style={styles.rowLabel}>Subsidy Meal Feedback</Text>
          <Ionicons name="chevron-forward" size={18} color={Colors.light} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.row} onPress={() => navigation.navigate('SupportTickets')}>
          <View style={styles.rowIconBadge}>
            <Ionicons name="chatbubble-ellipses-outline" size={18} color={Colors.primary} />
          </View>
          <Text style={styles.rowLabel}>Help &amp; Support Tickets</Text>
          <Ionicons name="chevron-forward" size={18} color={Colors.light} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.row} onPress={() => navigation.navigate('PrivacyPolicy')}>
          <View style={styles.rowIconBadge}>
            <Ionicons name="shield-checkmark-outline" size={18} color={Colors.primary} />
          </View>
          <Text style={styles.rowLabel}>Privacy Policy</Text>
          <Ionicons name="chevron-forward" size={18} color={Colors.light} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.row} onPress={() => navigation.navigate('ForgotPassword')}>
          <View style={styles.rowIconBadge}>
            <Ionicons name="key-outline" size={18} color={Colors.primary} />
          </View>
          <Text style={styles.rowLabel}>Change Password</Text>
          <Ionicons name="chevron-forward" size={18} color={Colors.light} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.row} onPress={logout}>
          <View style={styles.rowIconBadge}>
            <Ionicons name="log-out-outline" size={18} color={Colors.primary} />
          </View>
          <Text style={styles.rowLabel}>Log Out</Text>
          <Ionicons name="chevron-forward" size={18} color={Colors.light} />
        </TouchableOpacity>

        <View style={styles.dangerZone}>
          <Text style={styles.dangerTitle}>DANGER ZONE</Text>
          <TouchableOpacity
            style={[styles.deleteAccountBtn, { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }, deleting && { opacity: 0.5 }]}
            onPress={confirmDeleteAccount}
            disabled={deleting}>
            <AppIcon name="trash" size={16} color="#dc2626" />
            <Text style={styles.deleteAccountText}>
              {deleting ? 'Deleting…' : 'Delete My Account'}
            </Text>
          </TouchableOpacity>
          <Text style={styles.dangerNote}>
            Permanently deletes your account and personal data (name, email, phone). Any pending
            orders are cancelled. This action cannot be undone.
          </Text>
        </View>

        <View style={{ height: insets.bottom + 24 }} />
      </ScrollView>

      {/* Subsidy Meal Feedback Modal */}
      <Modal
        visible={showFeedback}
        animationType="slide"
        transparent
        onRequestClose={() => setShowFeedback(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 18 }]}>
            <View style={styles.modalHandle} />
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <AppIcon name="star" size={19} color={Colors.primary} />
                <Text style={[styles.modalTitle, { marginBottom: 0 }]}>Subsidy Meal Feedback</Text>
              </View>
              <Text style={styles.modalSub}>
                Share your feedback on our subsidized meal service.
              </Text>

              {fbLoading ? (
                <ActivityIndicator size="large" color={Colors.primary} style={{ marginVertical: 24 }} />
              ) : (
                <>
                  {mySubs.length > 0 && (
                    <>
                      <Text style={styles.fbLabel}>Meal Plan</Text>
                      <View style={styles.subPickerWrap}>
                        {mySubs.map((sub) => {
                          const active = fbSubId === String(sub.id);
                          return (
                            <TouchableOpacity
                              key={sub.id}
                              style={[styles.subChip, active && styles.subChipActive]}
                              onPress={() => setFbSubId(String(sub.id))}>
                              <Text style={[styles.subChipText, active && styles.subChipTextActive]}>
                                {sub.plan_name} ({sub.pis_id || 'Subscribed'})
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                        <TouchableOpacity
                          style={[styles.subChip, fbSubId === '' && styles.subChipActive]}
                          onPress={() => setFbSubId('')}>
                          <Text style={[styles.subChipText, fbSubId === '' && styles.subChipTextActive]}>
                            General Subsidy Meal
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </>
                  )}

                  <Text style={styles.fbLabel}>Rating</Text>
                  <View style={styles.starsRow}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <TouchableOpacity
                        key={star}
                        style={styles.starBtn}
                        onPress={() => setFbRating(star)}>
                        <Ionicons
                          name={star <= fbRating ? 'star' : 'star-outline'}
                          size={26}
                          color={star <= fbRating ? '#f59e0b' : Colors.light}
                        />
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.fbLabel}>Comments (Optional)</Text>
                  <TextInput
                    style={styles.fbTextarea}
                    multiline
                    maxLength={500}
                    placeholder="Share your experience (food quality, taste, portion, service)..."
                    placeholderTextColor={Colors.light}
                    value={fbComment}
                    onChangeText={setFbComment}
                    textAlignVertical="top"
                  />

                  <View style={styles.fbActions}>
                    <TouchableOpacity
                      style={[styles.fbSubmitBtn, submittingFb && { opacity: 0.6 }]}
                      onPress={submitSubsidyFb}
                      disabled={submittingFb}>
                      <Text style={styles.fbSubmitText}>
                        {submittingFb ? 'Submitting...' : 'Submit Feedback'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.fbCloseBtn}
                      onPress={() => setShowFeedback(false)}>
                      <Text style={styles.fbCloseText}>Close</Text>
                    </TouchableOpacity>
                  </View>

                  {mySubsidyFb.length > 0 && (
                    <View style={styles.historySection}>
                      <Text style={styles.historyTitle}>Your Recent Subsidy Feedback</Text>
                      {mySubsidyFb.map((item) => (
                        <View key={item.id} style={styles.historyCard}>
                          <View style={styles.historyHeader}>
                            <Text style={styles.historyStars}>
                              {`${item.rating}/5`}
                            </Text>
                            <Text style={styles.historyDate}>
                              {new Date(item.created_at).toLocaleDateString('en-IN', {
                                timeZone: 'Asia/Kolkata',
                              })}
                            </Text>
                          </View>
                          {!!item.plan_name && (
                            <Text style={styles.historyPlan}>{item.plan_name}</Text>
                          )}
                          {!!item.comment && (
                            <Text style={styles.historyComment}>{item.comment}</Text>
                          )}
                        </View>
                      ))}
                    </View>
                  )}
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <CustomerBottomNav navigation={navigation} activeRoute="Profile" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    backgroundColor: Colors.hero,
    paddingHorizontal: 20,
    paddingBottom: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: { backgroundColor: 'rgba(214,236,244,0.18)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  backText: { color: Colors.white, fontSize: 14, fontWeight: '600' },
  headerTitle: { fontSize: 20, color: Colors.white, fontWeight: 'bold' },
  body: { flex: 1, padding: 16 },
  identityCard: {
    backgroundColor: Colors.white,
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    marginBottom: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    elevation: 2,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: { color: Colors.white, fontSize: 30, fontWeight: 'bold' },
  name: { fontSize: 20, fontWeight: 'bold', color: Colors.dark, marginBottom: 4 },
  email: { fontSize: 14, color: Colors.subtext, marginTop: 2 },
  row: {
    backgroundColor: Colors.white,
    borderRadius: 14,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    elevation: 1,
  },
  rowIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Colors.pale,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  rowIcon: { fontSize: 18, marginRight: 14 },
  rowLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: Colors.dark },
  rowChevron: { fontSize: 22, color: Colors.light },
  dangerZone: { marginTop: 24, paddingTop: 20, borderTopWidth: 1, borderTopColor: Colors.border },
  dangerTitle: { fontSize: 12, fontWeight: 'bold', color: '#c62828', marginBottom: 12, letterSpacing: 0.6 },
  deleteAccountBtn: {
    borderWidth: 1.5,
    borderColor: '#c62828',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: '#fff5f5',
  },
  deleteAccountText: { color: '#c62828', fontSize: 15, fontWeight: 'bold' },
  dangerNote: { fontSize: 12, color: Colors.subtext, textAlign: 'center', marginTop: 12, lineHeight: 18 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11, 45, 51, 0.55)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '88%',
  },
  modalHandle: {
    width: 40,
    height: 4,
    backgroundColor: Colors.border,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  modalTitle: { fontSize: 20, fontWeight: '800', color: Colors.dark, marginBottom: 4 },
  modalSub: { fontSize: 13, color: Colors.subtext, marginBottom: 16 },
  fbLabel: { fontSize: 13, fontWeight: '700', color: Colors.primary, marginBottom: 8, marginTop: 10 },
  subPickerWrap: { gap: 8, marginBottom: 6 },
  subChip: {
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: Colors.surface,
  },
  subChipActive: { borderColor: Colors.primary, backgroundColor: Colors.pale },
  subChipText: { fontSize: 13.5, color: Colors.subtext, fontWeight: '600' },
  subChipTextActive: { color: Colors.dark, fontWeight: '700' },
  starsRow: { flexDirection: 'row', gap: 10, marginBottom: 6 },
  starBtn: { padding: 4 },
  starIcon: { fontSize: 32, color: Colors.border },
  starIconActive: { color: '#f59e0b' },
  fbTextarea: {
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
    minHeight: 88,
    fontSize: 14,
    color: Colors.dark,
    backgroundColor: Colors.surface,
  },
  fbActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  fbSubmitBtn: {
    flex: 2,
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  fbSubmitText: { color: Colors.white, fontSize: 14.5, fontWeight: '700' },
  fbCloseBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: Colors.surface,
  },
  fbCloseText: { color: Colors.subtext, fontSize: 14.5, fontWeight: '600' },
  historySection: {
    marginTop: 20,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  historyTitle: { fontSize: 13.5, fontWeight: '800', color: Colors.dark, marginBottom: 10 },
  historyCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  historyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  historyStars: { fontSize: 14, color: '#f59e0b', letterSpacing: 1 },
  historyDate: { fontSize: 11.5, color: Colors.subtext },
  historyPlan: { fontSize: 12.5, fontWeight: '700', color: Colors.primary, marginBottom: 2 },
  historyComment: { fontSize: 13, color: Colors.dark, lineHeight: 18 },
});
