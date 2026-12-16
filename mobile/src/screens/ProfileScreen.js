import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, StatusBar, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import API from '../api';
import { Colors } from '../colors';
import { getUser, clearSession } from '../session';

export default function ProfileScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState({});
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    getUser().then(setUser);
  }, []);

  const logout = async () => {
    await clearSession();
    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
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
      <StatusBar barStyle="light-content" backgroundColor={Colors.primary} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Profile</Text>
        <View style={{ width: 60 }} />
      </View>

      <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.identityCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <Text style={styles.name}>{user.name || 'Customer'}</Text>
          {!!user.email && <Text style={styles.email}>{user.email}</Text>}
          {!!user.phone && <Text style={styles.email}>{user.phone}</Text>}
        </View>

        <TouchableOpacity style={styles.row} onPress={() => navigation.navigate('Orders')}>
          <Text style={styles.rowIcon}>📋</Text>
          <Text style={styles.rowLabel}>My Orders</Text>
          <Text style={styles.rowChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.row} onPress={() => navigation.navigate('ForgotPassword')}>
          <Text style={styles.rowIcon}>🔑</Text>
          <Text style={styles.rowLabel}>Change Password</Text>
          <Text style={styles.rowChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.row} onPress={logout}>
          <Text style={styles.rowIcon}>🚪</Text>
          <Text style={styles.rowLabel}>Log Out</Text>
          <Text style={styles.rowChevron}>›</Text>
        </TouchableOpacity>

        <View style={styles.dangerZone}>
          <Text style={styles.dangerTitle}>Danger Zone</Text>
          <TouchableOpacity
            style={[styles.deleteAccountBtn, deleting && { opacity: 0.5 }]}
            onPress={confirmDeleteAccount}
            disabled={deleting}>
            <Text style={styles.deleteAccountText}>
              {deleting ? 'Deleting…' : '🗑️  Delete My Account'}
            </Text>
          </TouchableOpacity>
          <Text style={styles.dangerNote}>
            Permanently deletes your account and personal data (name, email, phone). Any pending
            orders are cancelled. This action cannot be undone.
          </Text>
        </View>

        <View style={{ height: insets.bottom + 24 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.pale },
  header: { backgroundColor: Colors.primary, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backBtn: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 10, padding: 8 },
  backText: { color: Colors.white, fontSize: 14 },
  headerTitle: { fontSize: 20, color: Colors.white, fontWeight: 'bold' },
  body: { flex: 1, padding: 16 },
  identityCard: { backgroundColor: Colors.white, borderRadius: 16, padding: 24, alignItems: 'center', marginBottom: 20, elevation: 2 },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  avatarText: { color: Colors.white, fontSize: 30, fontWeight: 'bold' },
  name: { fontSize: 20, fontWeight: 'bold', color: Colors.dark, marginBottom: 4 },
  email: { fontSize: 14, color: Colors.subtext, marginTop: 2 },
  row: { backgroundColor: Colors.white, borderRadius: 14, padding: 16, flexDirection: 'row', alignItems: 'center', marginBottom: 10, elevation: 1 },
  rowIcon: { fontSize: 18, marginRight: 14 },
  rowLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: Colors.dark },
  rowChevron: { fontSize: 22, color: Colors.light },
  dangerZone: { marginTop: 24, paddingTop: 20, borderTopWidth: 1, borderTopColor: '#b9d7dc' },
  dangerTitle: { fontSize: 13, fontWeight: 'bold', color: '#c62828', marginBottom: 12, letterSpacing: 0.5 },
  deleteAccountBtn: { borderWidth: 1.5, borderColor: '#c62828', borderRadius: 12, paddingVertical: 14, alignItems: 'center', backgroundColor: '#fff5f5' },
  deleteAccountText: { color: '#c62828', fontSize: 15, fontWeight: 'bold' },
  dangerNote: { fontSize: 12, color: '#6a8b91', textAlign: 'center', marginTop: 12, lineHeight: 18 },
});
