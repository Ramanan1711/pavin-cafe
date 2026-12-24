import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../colors';
import AdminShell from '../components/AdminShell';

export default function ComingSoonScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const {
    activeRoute = 'Admin',
    title = 'Coming Soon',
    subtitle = 'This module is currently under development.',
    icon = 'clipboard-outline',
    features = [],
  } = route?.params || {};

  return (
    <AdminShell
      navigation={navigation}
      activeRoute={activeRoute}
      title={title}
      subtitle="Upcoming Module">
      <ScrollView
        style={styles.body}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 28 }}
        showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={styles.iconBox}>
            <Ionicons name={icon} size={32} color={Colors.primary} />
          </View>

          <View style={styles.statusPill}>
            <Ionicons name="hourglass-outline" size={13} color="#b45309" />
            <Text style={styles.statusPillText}>Under Development</Text>
          </View>

          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          {features.length > 0 && (
            <View style={styles.featureList}>
              {features.map((f) => (
                <View key={f} style={styles.featureRow}>
                  <Ionicons name="checkmark-circle-outline" size={17} color={Colors.primary} />
                  <Text style={styles.featureText}>{f}</Text>
                </View>
              ))}
            </View>
          )}

          <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.navigate('Admin')}>
            <Text style={styles.primaryBtnText}>Back to Admin Dashboard</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  card: {
    backgroundColor: Colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 28,
    alignItems: 'center',
    marginTop: 20,
  },
  iconBox: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: '#e4f3f5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#fef3c7',
    marginBottom: 12,
  },
  statusPillText: {
    color: '#b45309',
    fontSize: 11.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  title: { fontSize: 22, fontWeight: '800', color: Colors.text, textAlign: 'center', marginBottom: 8 },
  subtitle: {
    fontSize: 14,
    color: Colors.subtext,
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 20,
  },
  featureList: { width: '100%', gap: 9, marginBottom: 24 },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 11,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  featureText: { fontSize: 13.5, fontWeight: '700', color: Colors.text },
  primaryBtn: {
    width: '100%',
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: { color: Colors.white, fontSize: 14.5, fontWeight: '800' },
});
