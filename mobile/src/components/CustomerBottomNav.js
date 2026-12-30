import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../colors';

const TABS = [
  { route: 'Menu', label: 'Menu', icon: 'restaurant-outline', activeIcon: 'restaurant', publicTab: true },
  { route: 'Preorder', label: 'Preorder', icon: 'cube-outline', activeIcon: 'cube', publicTab: false },
  { route: 'MealPlan', label: 'Plans', icon: 'calendar-outline', activeIcon: 'calendar', publicTab: false },
  { route: 'Orders', label: 'Orders', icon: 'receipt-outline', activeIcon: 'receipt', publicTab: false },
  { route: 'Profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person', publicTab: false },
];

/**
 * Floating "Liquid Glass" pill-shaped bottom navigation bar for customer screens.
 * Uses only built-in RN styles + safe-area insets so it works immediately in Expo Go.
 */
export default function CustomerBottomNav({ navigation, activeRoute, isGuest = false }) {
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, 10) + (Platform.OS === 'ios' ? 2 : 6);

  const handlePress = (tab) => {
    if (tab.route === activeRoute) return;
    if (isGuest && !tab.publicTab) {
      Alert.alert(
        'Login Required',
        'Please login or create an account to continue.',
        [
          { text: 'Login', onPress: () => navigation.navigate('Login') },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
      return;
    }
    navigation.navigate(tab.route);
  };

  return (
    <View pointerEvents="box-none" style={[styles.outerWrap, { bottom: bottomOffset }]}>
      <View style={styles.pillOuter}>
        <View style={styles.pillInner}>
          {TABS.map((tab) => {
            const active = activeRoute === tab.route;
            return (
              <TouchableOpacity
                key={tab.route}
                activeOpacity={0.82}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
                onPress={() => handlePress(tab)}
              >
                <Ionicons
                  name={active ? tab.activeIcon : tab.icon}
                  size={19}
                  color={active ? '#ffffff' : '#356068'}
                />
                <Text
                  numberOfLines={1}
                  style={[styles.tabLabel, active && styles.tabLabelActive]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    alignItems: 'center',
    zIndex: 40,
  },
  // Soft tinted ambient shadow + crisp glass rim
  pillOuter: {
    width: '100%',
    maxWidth: 460,
    borderRadius: 999,
    padding: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(21, 77, 85, 0.14)',
    shadowColor: '#0a2d33',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 22,
    elevation: 14,
  },
  // Inner frosted pill container
  pillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 6,
    backgroundColor: 'rgba(246, 251, 252, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.92)',
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 4,
    borderRadius: 999,
    gap: 2,
  },
  tabBtnActive: {
    backgroundColor: Colors.primary,
    shadowColor: '#0e3b43',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 4,
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#356068',
    letterSpacing: 0.1,
  },
  tabLabelActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
});
