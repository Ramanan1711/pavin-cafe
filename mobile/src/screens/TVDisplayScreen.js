import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import API from '../api';
import { Colors } from '../colors';
import { clearSession } from '../session';

const REFRESH_MS = 5000;

const clockFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

const elapsedLabel = (createdAt) => {
  const mins = Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000);
  if (!Number.isFinite(mins) || mins < 1) return 'just now';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h}h ${mins % 60}m`;
};

export default function TVDisplayScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [orders, setOrders] = useState([]);
  const [now, setNow] = useState(() => new Date());
  const [connIssue, setConnIssue] = useState(false);
  const loadedOnce = useRef(false);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await API.get('/tv/orders');
      setOrders(Array.isArray(res.data) ? res.data : []);
      setConnIssue(false);
      loadedOnce.current = true;
    } catch (err) {
      if (err.response?.status === 401) {
        await clearSession();
        navigation.replace('Login');
        return;
      }
      if (err.response?.status === 403) {
        navigation.replace('Menu');
        return;
      }
      setConnIssue(true);
    }
  }, [navigation]);

  useEffect(() => {
    fetchOrders();
    const poll = setInterval(fetchOrders, REFRESH_MS);
    return () => clearInterval(poll);
  }, [fetchOrders]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const readyOrders = orders.filter((o) => o.status === 'ready');

  const clearKOTs = () => {
    Alert.alert('Clear KOTs', 'Clear all pending KOTs? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.post('/orders/clear-kot');
            fetchOrders();
          } catch {
            Alert.alert('Error', 'Could not clear KOTs');
          }
        },
      },
    ]);
  };

  const logout = async () => {
    await clearSession();
    navigation.replace('Login');
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.dark} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.brandBlock}>
          <Text style={styles.brand}>🍽️ PAVIN CAFETERIA</Text>
          <Text style={styles.subtitle}>Order Status</Text>
        </View>
        <View style={styles.clockBlock}>
          <View style={styles.headerActions}>
            <TouchableOpacity style={styles.clearBtn} onPress={clearKOTs}>
              <Text style={styles.actionText}>Clear</Text>
            </TouchableOpacity>
            {navigation.canGoBack() ? (
              <TouchableOpacity style={styles.navBtn} onPress={() => navigation.goBack()}>
                <Text style={styles.actionText}>Admin</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.navBtn} onPress={logout}>
                <Text style={styles.actionText}>Logout</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.clock}>{clockFmt.format(now)}</Text>
          <Text style={[styles.clockMeta, connIssue && { color: Colors.warning }]}>
            {connIssue ? '⚠ reconnecting…' : `${readyOrders.length} ready for pickup`}
          </Text>
        </View>
      </View>

      {readyOrders.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyIcon}>🍳</Text>
          <Text style={styles.emptyText}>
            {loadedOnce.current ? 'No orders ready for pickup' : 'Loading orders…'}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.grid, { paddingBottom: insets.bottom + 24 }]}>
          {readyOrders.map((o) => (
            <View key={o.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.billNo}>#{o.bill_number}</Text>
                <View style={styles.readyBadge}>
                  <Text style={styles.readyBadgeText}>Ready for Pickup</Text>
                </View>
              </View>
              {!!o.customer_name && <Text style={styles.customerName}>{o.customer_name}</Text>}
              <Text style={styles.elapsed}>Waiting {elapsedLabel(o.created_at)}</Text>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#071b20' },
  header: {
    backgroundColor: Colors.dark,
    paddingHorizontal: 18,
    paddingBottom: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(214,236,244,0.18)',
  },
  brandBlock: { flexShrink: 1 },
  brand: { fontSize: 19, fontWeight: '800', color: Colors.white, letterSpacing: 0.6 },
  subtitle: { fontSize: 12.5, color: Colors.pale, marginTop: 2 },
  clockBlock: { alignItems: 'flex-end' },
  headerActions: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  clearBtn: {
    backgroundColor: 'rgba(229,57,53,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(229,57,53,0.55)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  navBtn: {
    backgroundColor: 'rgba(214,236,244,0.16)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  actionText: { color: Colors.white, fontSize: 12, fontWeight: '700' },
  clock: { fontSize: 16, fontWeight: '800', color: Colors.white },
  clockMeta: { fontSize: 11.5, color: '#86efac', marginTop: 2 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyIcon: { fontSize: 64, marginBottom: 12 },
  emptyText: { fontSize: 18, color: Colors.pale, fontWeight: '600', textAlign: 'center' },
  grid: { padding: 16, gap: 12 },
  card: {
    backgroundColor: Colors.hero,
    borderRadius: 18,
    padding: 18,
    borderWidth: 2,
    borderColor: '#4caf50',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  billNo: { fontSize: 26, fontWeight: '800', color: Colors.white },
  readyBadge: { backgroundColor: '#4caf50', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  readyBadgeText: { color: Colors.white, fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  customerName: { fontSize: 16, fontWeight: '600', color: Colors.pale, marginBottom: 4 },
  elapsed: { fontSize: 12.5, color: Colors.light },
});
