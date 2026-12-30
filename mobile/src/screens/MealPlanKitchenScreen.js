import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Modal,
  Alert,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import AppIcon from '../components/AppIcon';
import { clearSession } from '../session';

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const fmtTodayIST = () =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

export default function MealPlanKitchenScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [stats, setStats] = useState({ collected_today: 0, confirmed_today: 0, total_today: 0 });
  const [scanLoading, setScanLoading] = useState(false);
  const [result, setResult] = useState(null); // { type: 'success' | 'warning' | 'error', ... }
  const [showCamera, setShowCamera] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const scannedRef = useRef(false);
  const clearTimerRef = useRef(null);
  const hidInputRef = useRef(null);
  const [hidValue, setHidValue] = useState('');
  const [hidFocused, setHidFocused] = useState(false);

  const fetchStats = useCallback(() => {
    API.get('/meal-plans/today-stats')
      .then((res) => setStats(res.data || { collected_today: 0, confirmed_today: 0, total_today: 0 }))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 15000);
    return () => clearInterval(interval);
  }, [fetchStats]);

  useEffect(() => () => {
    if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
  }, []);

  const scheduleClear = (ms) => {
    if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    clearTimerRef.current = setTimeout(() => setResult(null), ms);
  };

  const openScanner = async () => {
    if (!permission?.granted) {
      const perm = await requestPermission();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Camera permission is required to scan meal QR codes.');
        return;
      }
    }
    scannedRef.current = false;
    setResult(null);
    setShowCamera(true);
  };

  const processScannedToken = async (raw) => {
    const match = String(raw || '').match(UUID_RE);
    if (!match) return;
    setScanLoading(true);
    try {
      const res = await API.post(`/meal-plans/scan/${match[0]}`);
      setResult({ type: 'success', ...res.data });
      scheduleClear(5000);
      fetchStats();
    } catch (err) {
      const message = err.response?.data?.message || 'Could not process scan';
      const status = err.response?.status;
      const type = status === 409 && /already been collected/i.test(message) ? 'warning' : 'error';
      setResult({ type, message });
      scheduleClear(3500);
    } finally {
      setScanLoading(false);
    }
  };

  const handleBarCodeScanned = async ({ data }) => {
    if (scannedRef.current) return;
    const match = String(data || '').match(UUID_RE);
    if (!match) return;
    scannedRef.current = true;
    setShowCamera(false);
    await processScannedToken(match[0]);
  };

  const handleHidSubmit = () => {
    const val = hidValue;
    setHidValue('');
    if (!scanLoading && !result && !showCamera) processScannedToken(val);
  };

  const logout = async () => {
    await clearSession();
    navigation.replace('Login');
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.dark} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerLeft}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <AppIcon name="utensils" size={18} color={Colors.white} />
            <Text style={styles.headerTitle}>Meal Plan Scan</Text>
          </View>
          <View style={styles.dateBadge}>
            <Text style={styles.dateBadgeText}>{fmtTodayIST()}</Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity style={[styles.navBtn, { flexDirection: 'row', alignItems: 'center', gap: 4 }]} onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={15} color={Colors.white} />
            <Text style={styles.navBtnText}>Kitchen</Text>
          </TouchableOpacity>
          {!navigation.canGoBack() && (
            <TouchableOpacity style={styles.navBtn} onPress={logout}>
              <Ionicons name="log-out-outline" size={17} color={Colors.white} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.statsBar}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{stats.collected_today}</Text>
          <Text style={styles.statLabel}>Collected</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{stats.confirmed_today}</Text>
          <Text style={styles.statLabel}>Confirmed</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{stats.total_today}</Text>
          <Text style={styles.statLabel}>Total Today</Text>
        </View>
      </View>

      <View style={styles.body}>
        {scanLoading ? (
          <View style={styles.resultCard}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={[styles.resultHeading, { marginTop: 12 }]}>Looking up meal…</Text>
          </View>
        ) : result ? (
          <View
            style={[
              styles.resultCard,
              result.type === 'success'
                ? styles.resultSuccess
                : result.type === 'warning'
                ? styles.resultWarning
                : styles.resultError,
            ]}>
            {result.type === 'success' ? (
              <>
                <Text style={styles.resultCustomer}>{result.customer_name}</Text>
                <Text style={styles.resultPlan}>{result.plan_name}</Text>
                <Text style={styles.resultDate}>{result.date}</Text>
                <View style={[styles.resultBadge, { backgroundColor: Colors.success, flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                  <AppIcon name="check-circle" size={15} color={Colors.white} />
                  <Text style={styles.resultBadgeText}>Collected</Text>
                </View>
              </>
            ) : (
              <>
                <View
                  style={[
                    styles.resultBadge,
                    { backgroundColor: result.type === 'warning' ? Colors.warning : Colors.error },
                  ]}>
                  <Text style={styles.resultBadgeText}>
                    {result.type === 'warning' ? 'Already Collected' : 'Error'}
                  </Text>
                </View>
                <Text style={styles.resultMessage}>{result.message}</Text>
              </>
            )}

            <TouchableOpacity style={[styles.scanAgainBtn, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }]} onPress={openScanner}>
              <AppIcon name="camera" size={17} color={Colors.white} />
              <Text style={styles.scanAgainText}>Scan Next QR</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.scanArea}>
            <TouchableOpacity
              style={[styles.hidPill, hidFocused ? styles.hidPillReady : styles.hidPillIdle]}
              onPress={() => hidInputRef.current?.focus()}>
              <Text style={[styles.hidPillText, { color: hidFocused ? '#4caf50' : '#ff9800' }]}>
                {hidFocused ? 'USB / BT Scanner Ready' : 'Tap to arm USB / BT Scanner'}
              </Text>
              <TextInput
                ref={hidInputRef}
                value={hidValue}
                onChangeText={setHidValue}
                onSubmitEditing={handleHidSubmit}
                onFocus={() => setHidFocused(true)}
                onBlur={() => setHidFocused(false)}
                showSoftInputOnFocus={false}
                blurOnSubmit={false}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.hidHiddenInput}
              />
            </TouchableOpacity>
            <View style={{ marginBottom: 12 }}>
              <AppIcon name="camera" size={48} color={Colors.primary} />
            </View>
            <Text style={styles.scanInstruction}>Scan employee's Lunch or Dinner QR code</Text>
            <TouchableOpacity style={[styles.cameraBtn, { flexDirection: 'row', alignItems: 'center', gap: 8 }]} onPress={openScanner}>
              <Ionicons name="qr-code-outline" size={18} color={Colors.white} />
              <Text style={styles.cameraBtnText}>Scan with Camera</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <Modal visible={showCamera} animationType="slide">
        <View style={[styles.scannerContainer, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.scannerHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <AppIcon name="camera" size={19} color={Colors.white} />
              <Text style={styles.scannerTitle}>Scan Meal QR</Text>
            </View>
            <TouchableOpacity style={styles.closeScanBtn} onPress={() => setShowCamera(false)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="close" size={16} color={Colors.white} />
                <Text style={styles.closeScanText}>Close</Text>
              </View>
            </TouchableOpacity>
          </View>
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleBarCodeScanned}
          />
          <Text style={styles.scanHint}>Point camera at the employee's meal QR code</Text>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#071b20' },
  header: {
    backgroundColor: Colors.dark,
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(214,236,244,0.16)',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  headerTitle: { fontSize: 18, color: Colors.white, fontWeight: 'bold' },
  dateBadge: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  dateBadgeText: { color: Colors.pale, fontSize: 11.5, fontWeight: '600' },
  headerRight: { flexDirection: 'row', gap: 8 },
  navBtn: {
    backgroundColor: 'rgba(214,236,244,0.16)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  navBtnText: { color: Colors.white, fontSize: 13, fontWeight: '600' },

  statsBar: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 18 },
  statCard: {
    flex: 1,
    backgroundColor: Colors.hero,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  statValue: { fontSize: 28, fontWeight: '800', color: Colors.pale, marginBottom: 4 },
  statLabel: { fontSize: 11, color: Colors.light, textTransform: 'uppercase', fontWeight: '700' },

  body: { flex: 1, padding: 16, justifyContent: 'center' },
  hidPill: {
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 14,
    marginBottom: 16,
    borderWidth: 1,
  },
  hidPillReady: { backgroundColor: 'rgba(76,175,80,0.14)', borderColor: 'rgba(76,175,80,0.45)' },
  hidPillIdle: { backgroundColor: 'rgba(255,152,0,0.14)', borderColor: 'rgba(255,152,0,0.45)' },
  hidPillText: { fontSize: 12, fontWeight: '700' },
  hidHiddenInput: { width: 1, height: 1, opacity: 0, position: 'absolute' },
  scanArea: {
    backgroundColor: Colors.hero,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: Colors.medium,
    borderRadius: 20,
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  scanIcon: { fontSize: 56, marginBottom: 12 },
  scanInstruction: { fontSize: 15.5, color: Colors.pale, textAlign: 'center', marginBottom: 22 },
  cameraBtn: {
    backgroundColor: Colors.medium,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 26,
  },
  cameraBtnText: { color: Colors.white, fontSize: 15.5, fontWeight: 'bold' },

  resultCard: {
    backgroundColor: Colors.white,
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
  },
  resultSuccess: { borderWidth: 3, borderColor: Colors.success },
  resultWarning: { borderWidth: 3, borderColor: Colors.warning },
  resultError: { borderWidth: 3, borderColor: Colors.error },
  resultCustomer: { fontSize: 24, fontWeight: '800', color: Colors.dark, marginBottom: 6, textAlign: 'center' },
  resultPlan: { fontSize: 15, color: Colors.primary, fontWeight: '600', marginBottom: 4, textAlign: 'center' },
  resultDate: { fontSize: 13, color: Colors.medium, marginBottom: 16 },
  resultBadge: { borderRadius: 20, paddingVertical: 7, paddingHorizontal: 18 },
  resultBadgeText: { color: Colors.white, fontSize: 14, fontWeight: '700' },
  resultMessage: { fontSize: 15, color: Colors.dark, marginTop: 14, textAlign: 'center' },
  resultHeading: { fontSize: 16, color: Colors.dark, fontWeight: '700' },
  scanAgainBtn: {
    marginTop: 22,
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 24,
  },
  scanAgainText: { color: Colors.white, fontSize: 14.5, fontWeight: '700' },

  scannerContainer: { flex: 1, backgroundColor: '#000' },
  scannerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20 },
  scannerTitle: { fontSize: 18, color: Colors.white, fontWeight: 'bold' },
  closeScanBtn: { backgroundColor: Colors.error, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14 },
  closeScanText: { color: Colors.white, fontSize: 14, fontWeight: 'bold' },
  camera: { flex: 1 },
  scanHint: { textAlign: 'center', color: Colors.pale, padding: 20, fontSize: 14 },
});
