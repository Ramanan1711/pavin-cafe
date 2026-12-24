import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import { getUser } from '../session';
import AdminShell from '../components/AdminShell';

const ROLE_COLORS = {
  admin: '#154d55',
  kitchen: '#e65100',
  tv: '#1b656e',
};

export function isSuperAdminUser(user) {
  return Boolean(
    user?.role === 'admin' && (
      user?.is_super_admin === true ||
      Number(user?.id) === 24 ||
      String(user?.email || '').toLowerCase() === 'admin@pavincafeteria.com'
    )
  );
}

export default function RoleManagementScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [currentUser, setCurrentUser] = useState({});
  const [checkedUser, setCheckedUser] = useState(false);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isSuperAdmin = isSuperAdminUser(currentUser);

  const loadAdmins = useCallback(async (userObj, isRefresh = false) => {
    const u = userObj || currentUser;
    if (!isSuperAdminUser(u)) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await API.get('/customers/admins');
      setUsers(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not load admin accounts');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentUser]);

  useEffect(() => {
    getUser().then((u) => {
      setCurrentUser(u || {});
      setCheckedUser(true);
      loadAdmins(u || {});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async () => {
    if (!name.trim() || !email.trim() || !password) {
      return Alert.alert('Required', 'Please enter Name, Email, and Password.');
    }
    if (password.length < 6) {
      return Alert.alert('Required', 'Password must be at least 6 characters.');
    }
    setSubmitting(true);
    try {
      await API.post('/customers/admins', {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        role: 'admin',
      });
      Alert.alert('Created', `ADMIN account created for ${name.trim()}.`);
      setName('');
      setEmail('');
      setPhone('');
      setPassword('');
      loadAdmins(currentUser, true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not create account');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = (u) => {
    Alert.alert(
      'Remove Account?',
      `Remove ${(u.role || 'admin').toUpperCase()} account "${u.name}" (${u.email})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await API.delete(`/customers/admins/${u.id}`);
              Alert.alert('Removed', `Removed ${u.name}.`);
              loadAdmins(currentUser, true);
            } catch (err) {
              Alert.alert('Error', err.response?.data?.message || 'Could not remove account');
            }
          },
        },
      ]
    );
  };

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="RoleManagement"
      title="Role Management"
      subtitle="Manage Super Admin & Admin accounts"
      headerRight={
        isSuperAdmin ? (
          <TouchableOpacity style={styles.refreshBtn} onPress={() => loadAdmins(currentUser, true)}>
            <Ionicons name="refresh" size={18} color={Colors.white} />
          </TouchableOpacity>
        ) : null
      }>
      <ScrollView
        style={styles.body}
        contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadAdmins(currentUser, true)} tintColor={Colors.primary} />
        }
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {!checkedUser ? (
          <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 40 }} />
        ) : !isSuperAdmin ? (
          <View style={styles.lockedCard}>
            <View style={styles.lockedIcon}>
              <Ionicons name="lock-closed-outline" size={30} color={Colors.primary} />
            </View>
            <Text style={styles.lockedTitle}>Super Admin Access Required</Text>
            <Text style={styles.muted}>
              Only the Super Admin (admin@pavincafeteria.com) can access Role Management.
            </Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.navigate('Admin')}>
              <Text style={styles.primaryBtnText}>Back to Admin</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Create Admin Card */}
            <View style={styles.card}>
              <View style={styles.cardTitleRow}>
                <Ionicons name="person-add-outline" size={18} color={Colors.primary} />
                <Text style={styles.cardTitle}>Create Admin Account</Text>
              </View>

              <Text style={styles.label}>Full Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Suresh Kumar"
                placeholderTextColor={Colors.light}
                value={name}
                onChangeText={setName}
              />

              <Text style={styles.label}>Email Address *</Text>
              <TextInput
                style={styles.input}
                placeholder="admin@company.com"
                placeholderTextColor={Colors.light}
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />

              <Text style={styles.label}>Phone (Optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="10-digit mobile"
                placeholderTextColor={Colors.light}
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />

              <Text style={styles.label}>Password *</Text>
              <View style={styles.pwWrap}>
                <TextInput
                  style={[styles.input, { paddingRight: 58 }]}
                  placeholder="Minimum 6 characters"
                  placeholderTextColor={Colors.light}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                />
                <TouchableOpacity style={styles.pwToggle} onPress={() => setShowPassword((v) => !v)}>
                  <Text style={styles.pwToggleText}>{showPassword ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, submitting && { opacity: 0.6 }]}
                onPress={handleCreate}
                disabled={submitting}>
                <Text style={styles.primaryBtnText}>
                  {submitting ? 'Creating…' : 'Create Admin Account'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Active Accounts Card */}
            <View style={styles.card}>
              <View style={styles.cardTitleRow}>
                <Ionicons name="shield-checkmark-outline" size={18} color={Colors.primary} />
                <Text style={styles.cardTitle}>Active Admin Accounts ({users.length})</Text>
              </View>

              {loading ? (
                <ActivityIndicator size="large" color={Colors.primary} style={{ marginVertical: 20 }} />
              ) : users.length === 0 ? (
                <Text style={styles.muted}>No admin accounts found.</Text>
              ) : (
                users.map((u) => {
                  const isSelf = Number(u.id) === Number(currentUser.id);
                  return (
                    <View key={u.id} style={styles.userRow}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <View style={styles.badgeRow}>
                          <Text style={styles.userName}>{u.name}</Text>
                          <View style={[styles.roleBadge, { backgroundColor: ROLE_COLORS[u.role] || Colors.primary }]}>
                            <Text style={styles.roleBadgeText}>{u.role}</Text>
                          </View>
                          {!!u.is_super_admin && (
                            <View style={styles.superBadge}>
                              <Text style={styles.superBadgeText}>Super Admin</Text>
                            </View>
                          )}
                          {isSelf && (
                            <View style={styles.youBadge}>
                              <Text style={styles.youBadgeText}>You</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.userMeta}>
                          {u.email}{u.phone ? ` · ${u.phone}` : ''}
                        </Text>
                      </View>
                      {!isSelf && !u.is_super_admin && (
                        <TouchableOpacity style={styles.removeBtn} onPress={() => confirmDelete(u)}>
                          <Text style={styles.removeBtnText}>Remove</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })
              )}
            </View>
          </>
        )}
      </ScrollView>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(214, 236, 244, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, padding: 14 },
  card: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 14,
  },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: Colors.text },
  label: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Colors.primary,
    marginTop: 10,
    marginBottom: 5,
    textTransform: 'uppercase',
  },
  input: {
    backgroundColor: Colors.surface,
    borderWidth: 1.2,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: Colors.text,
  },
  pwWrap: { position: 'relative' },
  pwToggle: { position: 'absolute', right: 12, top: 0, bottom: 0, justifyContent: 'center' },
  pwToggleText: { color: Colors.medium, fontWeight: '700', fontSize: 12.5 },
  primaryBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 11,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 16,
    paddingHorizontal: 20,
  },
  primaryBtnText: { color: Colors.white, fontSize: 14.5, fontWeight: '800' },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  userName: { fontSize: 14.5, fontWeight: '800', color: Colors.text },
  roleBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  roleBadgeText: { color: Colors.white, fontSize: 10.5, fontWeight: '700', textTransform: 'uppercase' },
  superBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#fef3c7',
    borderWidth: 1,
    borderColor: '#f59e0b',
  },
  superBadgeText: { color: '#92400e', fontSize: 10.5, fontWeight: '700' },
  youBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: Colors.pale },
  youBadgeText: { color: Colors.text, fontSize: 10.5, fontWeight: '700' },
  userMeta: { fontSize: 12, color: Colors.subtext, marginTop: 4 },
  removeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#fff5f5',
    borderWidth: 1,
    borderColor: '#ffcdd2',
  },
  removeBtnText: { color: '#c62828', fontSize: 12, fontWeight: '700' },
  lockedCard: {
    backgroundColor: Colors.white,
    borderRadius: 18,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 28,
  },
  lockedIcon: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: '#e6f3f5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  lockedTitle: { fontSize: 18, fontWeight: '800', color: Colors.text, marginBottom: 6, textAlign: 'center' },
  muted: { fontSize: 13.5, color: Colors.subtext, textAlign: 'center', lineHeight: 20 },
});
