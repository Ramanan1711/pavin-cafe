import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, StatusBar, TextInput
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';

export default function CustomersScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    API.get('/customers').then(res => {
      setCustomers(res.data);
      setLoading(false);
    });
  }, []);

  const filtered = customers.filter(c =>
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.email?.toLowerCase().includes(search.toLowerCase()) ||
    c.phone?.includes(search)
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.dark} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={Colors.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Customers</Text>
        <View style={{width: 40}} />
      </View>

      <View style={styles.statsBar}>
        <View style={styles.statChip}>
          <Text style={styles.statValue}>{customers.length}</Text>
          <Text style={styles.statLabel}>Total Customers</Text>
        </View>
        <View style={styles.statChip}>
          <Text style={styles.statValue}>
            ₹{customers.reduce((sum, c) => sum + parseFloat(c.total_spent || 0), 0).toFixed(0)}
          </Text>
          <Text style={styles.statLabel}>Total Revenue</Text>
        </View>
      </View>

      <View style={styles.searchBar}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={styles.searchInput}
          placeholder="Search by name, email or phone..."
          placeholderTextColor={Colors.light}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
        {filtered.map((c, index) => (
          <View key={c.id} style={styles.card}>
            <View style={styles.cardLeft}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{c.name?.charAt(0).toUpperCase()}</Text>
              </View>
            </View>
            <View style={styles.cardInfo}>
              <Text style={styles.name}>{c.name}</Text>
              {c.email ? <Text style={styles.email}>{c.email}</Text> : null}
              {c.phone ? <Text style={styles.email}>{c.phone}</Text> : null}
              {!c.email && !c.phone ? <Text style={styles.email}>-</Text> : null}
              <Text style={styles.joined}>Joined: {new Date(c.registered_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</Text>
              <Text style={styles.joined}>
                Last order: {c.last_order_date ? new Date(c.last_order_date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Never'}
              </Text>
            </View>
            <View style={styles.cardRight}>
              <Text style={styles.orders}>{c.total_orders} orders</Text>
              <Text style={styles.spent}>₹{parseFloat(c.total_spent).toFixed(0)}</Text>
            </View>
          </View>
        ))}
        {filtered.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No customers found</Text>
          </View>
        )}
        <View style={{height: insets.bottom + 20}} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { backgroundColor: Colors.hero, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backBtn: { backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 10, padding: 8 },
  backText: { color: Colors.white, fontSize: 14 },
  headerTitle: { fontSize: 18, color: Colors.white, fontWeight: 'bold' },
  statsBar: { flexDirection: 'row', padding: 16, gap: 12 },
  statChip: { flex: 1, backgroundColor: Colors.white, borderRadius: 12, padding: 14, alignItems: 'center', elevation: 2 },
  statValue: { fontSize: 20, fontWeight: 'bold', color: Colors.primary, marginBottom: 4 },
  statLabel: { fontSize: 12, color: Colors.subtext },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, marginHorizontal: 16, marginBottom: 12, borderRadius: 12, paddingHorizontal: 12, elevation: 2 },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, height: 44, fontSize: 14, color: Colors.dark },
  body: { flex: 1, paddingHorizontal: 16 },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 14, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: Colors.border, elevation: 2 },
  cardLeft: {},
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: Colors.white, fontSize: 18, fontWeight: 'bold' },
  cardInfo: { flex: 1 },
  name: { fontSize: 15, fontWeight: '600', color: Colors.dark, marginBottom: 2 },
  email: { fontSize: 12, color: Colors.subtext, marginBottom: 2 },
  joined: { fontSize: 11, color: Colors.light },
  cardRight: { alignItems: 'flex-end' },
  orders: { fontSize: 12, color: Colors.subtext, marginBottom: 4 },
  spent: { fontSize: 16, fontWeight: 'bold', color: Colors.primary },
  empty: { alignItems: 'center', padding: 40 },
  emptyText: { color: Colors.subtext, fontSize: 16 },
});