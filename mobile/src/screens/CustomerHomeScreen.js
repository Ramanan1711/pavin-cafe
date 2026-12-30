import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Image,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { clearSession, getUser } from '../session';
import { Colors } from '../colors';

export default function CustomerHomeScreen({ navigation }) {
  const [user, setUser] = useState({});
  const [showCafeNotice, setShowCafeNotice] = useState(false);

  useEffect(() => {
    let mounted = true;
    getUser().then((u) => {
      if (mounted) setUser(u || {});
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleLogout = async () => {
    await clearSession();
    navigation.replace('Login');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.brand}>
          <View style={styles.logoBadge}>
            <Image
              source={require('../../assets/sorgavasal-logo.jpg')}
              style={styles.logoImg}
              resizeMode="contain"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.brandTitle} numberOfLines={1}>Pavin Cafeteria</Text>
            <Text style={styles.brandSub} numberOfLines={1}>
              Sorgavasal · Welcome{user?.name ? `, ${user.name}` : ''}
            </Text>
          </View>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.8}>
          <Ionicons name="log-out-outline" size={16} color="#ffffff" />
          <Text style={styles.logoutText}>Sign out</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Intro */}
        <View style={styles.intro}>
          <View style={styles.kicker}>
            <Text style={styles.kickerText}>Choose Your Experience</Text>
          </View>
          <Text style={styles.title}>Where would you like to go?</Text>
          <Text style={styles.subtitle}>
            Select <Text style={styles.subtitleBold}>Subscription / Live</Text> for today&apos;s live menu, pre-orders &amp; meal plans, or <Text style={styles.subtitleBold}>Cafe</Text> for upcoming dine-in ordering.
          </Text>
        </View>

        {/* Option Cards */}
        <View style={styles.cardList}>
          {/* Cafe Option (Under Development) */}
          <TouchableOpacity
            style={styles.optionCard}
            onPress={() => setShowCafeNotice(true)}
            activeOpacity={0.86}
          >
            <View style={styles.cardTop}>
              <View style={styles.iconWrapMuted}>
                <Ionicons name="cafe-outline" size={26} color={Colors.primary} />
              </View>
              <View style={styles.devBadge}>
                <Text style={styles.devBadgeText}>Under Development</Text>
              </View>
            </View>
            <Text style={styles.cardTitle}>Cafe</Text>
            <Text style={styles.cardDesc}>
              Walk-in cafe ordering, beverages &amp; snacks counter. Coming soon to Pavin Cafeteria.
            </Text>
            <View style={styles.cardFooterMuted}>
              <Text style={styles.cardFooterMutedText}>View status</Text>
              <Ionicons name="arrow-forward" size={17} color={Colors.primary} />
            </View>
          </TouchableOpacity>

          {/* Subscription / Live Option */}
          <TouchableOpacity
            style={[styles.optionCard, styles.optionCardPrimary]}
            onPress={() => navigation.navigate('Menu')}
            activeOpacity={0.88}
          >
            <View style={styles.cardTop}>
              <View style={styles.iconWrapLight}>
                <Ionicons name="bag-handle-outline" size={26} color="#ffffff" />
              </View>
              <View style={styles.liveBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.liveBadgeText}>Live</Text>
              </View>
            </View>
            <Text style={[styles.cardTitle, { color: '#ffffff' }]}>Subscription / Live</Text>
            <Text style={[styles.cardDesc, { color: '#d7eef1' }]}>
              Order today&apos;s live menu, pre-order upcoming meals, manage your monthly meal plan &amp; wallet.
            </Text>
            <View style={styles.cardFooterLight}>
              <Text style={styles.cardFooterLightText}>Open Menu &amp; Plans</Text>
              <Ionicons name="arrow-forward" size={17} color="#ffffff" />
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Under Development Modal */}
      <Modal
        visible={showCafeNotice}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCafeNotice(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowCafeNotice(false)}
        >
          <TouchableOpacity
            style={styles.modalCard}
            activeOpacity={1}
            onPress={() => {}}
          >
            <View style={styles.modalIcon}>
              <Ionicons name="time-outline" size={30} color={Colors.primary} />
            </View>
            <Text style={styles.modalTitle}>Cafe — Under Development</Text>
            <Text style={styles.modalText}>
              This feature is currently under development and will be available soon. In the meantime, please use <Text style={styles.subtitleBold}>Subscription / Live</Text> to place orders and manage your meal plans.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => setShowCafeNotice(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.secondaryBtnText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => {
                  setShowCafeNotice(false);
                  navigation.navigate('Menu');
                }}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryBtnText}>Go to Live Menu</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    backgroundColor: Colors.hero,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brand: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  logoBadge: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImg: {
    height: 28,
    width: 68,
  },
  brandTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
  },
  brandSub: {
    color: '#bce4e9',
    fontSize: 12,
    marginTop: 1,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  logoutText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '700',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    paddingBottom: 32,
  },
  intro: {
    alignItems: 'center',
    marginBottom: 24,
  },
  kicker: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#dff1f3',
    marginBottom: 12,
  },
  kickerText: {
    color: Colors.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.dark,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.subtext,
    textAlign: 'center',
    lineHeight: 21,
    maxWidth: 340,
  },
  subtitleBold: {
    fontWeight: '700',
    color: Colors.dark,
  },
  cardList: {
    gap: 16,
  },
  optionCard: {
    backgroundColor: Colors.white,
    borderRadius: 20,
    padding: 22,
    borderWidth: 1.5,
    borderColor: '#cde3e7',
    shadowColor: Colors.dark,
    shadowOpacity: 0.07,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 14,
    elevation: 3,
  },
  optionCardPrimary: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
    shadowOpacity: 0.22,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  iconWrapMuted: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#e6f4f5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapLight: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  devBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#fef3c7',
    borderWidth: 1,
    borderColor: '#f59e0b',
  },
  devBadgeText: {
    color: '#92400e',
    fontSize: 10.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(34, 197, 94, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.45)',
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#4ade80',
  },
  liveBadgeText: {
    color: '#dcfce7',
    fontSize: 10.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  cardTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: Colors.dark,
    marginBottom: 6,
  },
  cardDesc: {
    fontSize: 13.5,
    color: Colors.subtext,
    lineHeight: 20,
    marginBottom: 16,
  },
  cardFooterMuted: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#e3f0f2',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardFooterMutedText: {
    color: Colors.primary,
    fontSize: 13.5,
    fontWeight: '700',
  },
  cardFooterLight: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.18)',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardFooterLightText: {
    color: '#ffffff',
    fontSize: 13.5,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(9, 36, 41, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 24,
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  modalIcon: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: '#e6f4f5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: Colors.dark,
    textAlign: 'center',
    marginBottom: 8,
  },
  modalText: {
    fontSize: 13.5,
    color: Colors.subtext,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#c6dfe3',
    backgroundColor: '#ffffff',
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: Colors.primary,
    fontSize: 13.5,
    fontWeight: '700',
  },
  primaryBtn: {
    flex: 1.4,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: Colors.primary,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 13.5,
    fontWeight: '700',
  },
});
