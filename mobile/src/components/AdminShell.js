import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
  Image,
  StatusBar,
  AppState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import {
  clearSession,
  getUser,
  getToken,
  updateCachedUser,
  isSuperAdminUser,
  canAccessAdminPage,
  firstAllowedAdminRoute,
} from '../session';

const NAV_SECTIONS = [
  {
    title: 'Overview & Orders',
    items: [
      { route: 'Admin', pagePath: '/admin', label: 'Admin Dashboard', icon: 'grid-outline' },
      { route: 'AdminOrders', pagePath: '/admin-orders', label: 'Admin Orders', icon: 'briefcase-outline' },
      { route: 'Billing', pagePath: '/billing', label: 'Counter Billing', icon: 'receipt-outline' },
      { route: 'Reports', pagePath: '/admin:reports', label: 'Reports & Analytics', icon: 'bar-chart-outline' },
    ],
  },
  {
    title: 'Subsidy & Pre-orders',
    items: [
      { route: 'MealPlansAdmin', pagePath: '/meal-plans', label: 'Meal Plans', icon: 'restaurant-outline' },
      { route: 'PreorderAdmin', pagePath: '/preorder-groups', label: 'Pre-order Groups', icon: 'cube-outline' },
      { route: 'SlotManagement', pagePath: '/slots', label: 'Pickup Slots', icon: 'time-outline' },
    ],
  },
  {
    title: 'Operations',
    items: [
      { route: 'Kitchen', pagePath: '/kitchen', label: 'Kitchen Display', icon: 'flame-outline' },
      { route: 'MealPlanKitchen', pagePath: '/meal-plan-kitchen', label: 'Meal Plan Scan', icon: 'qr-code-outline' },
      { route: 'TVDisplay', pagePath: '/tv', label: 'TV Status Board', icon: 'tv-outline' },
    ],
  },
  {
    title: 'Catalog & Users',
    items: [
      { route: 'QuantityControl', pagePath: '/quantity-control', label: 'Quantity Control', icon: 'layers-outline' },
      { route: 'Customers', pagePath: '/customers', label: 'Customers', icon: 'people-outline' },
      { route: 'AdminTickets', pagePath: '/admin-tickets', label: 'Support Tickets', icon: 'chatbubbles-outline' },
      { route: 'RoleManagement', pagePath: '/roles', label: 'Role Management', icon: 'shield-checkmark-outline', superAdminOnly: true },
      { route: 'Inventory', pagePath: '/inventory', label: 'Inventory', icon: 'clipboard-outline' },
      { route: 'Payroll', pagePath: '/payroll', label: 'Payroll', icon: 'wallet-outline' },
    ],
  },
];

const ROUTE_TO_PAGE = Object.fromEntries(
  NAV_SECTIONS.flatMap((s) => s.items.map((i) => [i.route, i.pagePath]))
);

/**
 * Shared Sorgavasal Admin Header + Slide-over Sidebar Drawer.
 */
export default function AdminShell({
  navigation,
  activeRoute,
  title,
  subtitle = 'Pavin Cafeteria',
  headerRight = null,
  children,
}) {
  const insets = useSafeAreaInsets();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [user, setUser] = useState({});

  const lastMeSyncRef = useRef(0);

  useEffect(() => {
    getUser().then((u) => setUser(u || {}));
  }, []);

  // Live permission sync via GET /api/auth/me (throttled 15s) so revoked/granted
  // pages apply immediately on mobile without requiring manual re-login.
  useEffect(() => {
    const syncPermissions = async () => {
      const token = await getToken();
      if (!token) return;
      const now = Date.now();
      if (now - lastMeSyncRef.current < 15000) return;
      lastMeSyncRef.current = now;
      try {
        const res = await API.get('/auth/me');
        const fresh = res.data;
        if (!fresh || !fresh.id) return;
        await updateCachedUser(fresh);
        setUser(fresh);
        if (fresh.role === 'admin' && !isSuperAdminUser(fresh)) {
          const currentPage = ROUTE_TO_PAGE[activeRoute];
          if (currentPage && !canAccessAdminPage(fresh, currentPage)) {
            navigation.replace(firstAllowedAdminRoute(fresh));
          }
        }
      } catch {}
    };
    syncPermissions();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncPermissions();
    });
    return () => sub.remove();
  }, [activeRoute, navigation]);

  const isSuperAdmin = isSuperAdminUser(user);
  const visibleSections = isSuperAdmin
    ? NAV_SECTIONS
    : NAV_SECTIONS
        .map((sec) => ({
          ...sec,
          items: sec.items.filter((it) => !it.superAdminOnly && canAccessAdminPage(user, it.pagePath)),
        }))
        .filter((sec) => sec.items.length > 0);
  const homeRoute = firstAllowedAdminRoute(user);

  const go = (route) => {
    setDrawerOpen(false);
    if (route === activeRoute) return;
    navigation.navigate(route);
  };

  const logout = async () => {
    setDrawerOpen(false);
    await clearSession();
    navigation.replace('Login');
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.hero} />

      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerLeft}>
          <TouchableOpacity style={styles.menuBtn} onPress={() => setDrawerOpen(true)}>
            <Ionicons name="menu-outline" size={22} color={Colors.white} />
          </TouchableOpacity>
          <View style={{ flexShrink: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
            <Text style={styles.headerSub} numberOfLines={1}>{subtitle}</Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          {headerRight}
          {activeRoute !== homeRoute && navigation.canGoBack() ? (
            <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()}>
              <Ionicons name="arrow-back" size={18} color={Colors.white} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.iconBtn} onPress={logout}>
              <Ionicons name="log-out-outline" size={19} color={Colors.white} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={{ flex: 1 }}>{children}</View>

      {/* Slide-over Sidebar Drawer */}
      <Modal
        visible={drawerOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setDrawerOpen(false)}>
        <View style={styles.drawerOverlay}>
          <View style={[styles.drawerPanel, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={[styles.drawerBrand, { paddingTop: insets.top + 14 }]}>
              <View style={styles.brandRow}>
                <View style={styles.logoWrap}>
                  <Image
                    source={require('../../assets/sorgavasal-logo.jpg')}
                    style={styles.logoImg}
                    resizeMode="contain"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.brandTitle}>Pavin Cafeteria</Text>
                  <Text style={styles.brandSub}>Admin Console</Text>
                </View>
                <TouchableOpacity onPress={() => setDrawerOpen(false)} style={styles.closeBtn}>
                  <Ionicons name="close" size={20} color={Colors.pale} />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView style={styles.drawerScroll} showsVerticalScrollIndicator={false}>
              {visibleSections.map((sec) => (
                <View key={sec.title} style={styles.section}>
                  <Text style={styles.sectionTitle}>{sec.title}</Text>
                  {sec.items.map((item) => {
                    const active = item.route === activeRoute;
                    return (
                      <TouchableOpacity
                        key={item.route}
                        style={[styles.navItem, active && styles.navItemActive]}
                        onPress={() => go(item.route)}>
                        <Ionicons
                          name={item.icon}
                          size={19}
                          color={active ? Colors.primary : Colors.subtext}
                          style={{ marginRight: 12 }}
                        />
                        <Text style={[styles.navLabel, active && styles.navLabelActive]}>
                          {item.label}
                        </Text>
                        {!!active && <View style={styles.activeDot} />}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </ScrollView>

            <View style={styles.drawerFooter}>
              <TouchableOpacity style={styles.logoutRow} onPress={logout}>
                <Ionicons name="log-out-outline" size={19} color={Colors.error} style={{ marginRight: 10 }} />
                <Text style={styles.logoutText}>Log Out</Text>
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            style={styles.drawerBackdrop}
            activeOpacity={1}
            onPress={() => setDrawerOpen(false)}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    backgroundColor: Colors.hero,
    paddingHorizontal: 14,
    paddingBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(214, 236, 244, 0.16)',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, paddingRight: 8 },
  menuBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(214, 236, 244, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 17.5, fontWeight: '800', color: Colors.white },
  headerSub: { fontSize: 11.5, color: Colors.pale, marginTop: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(214, 236, 244, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  drawerOverlay: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(11, 45, 51, 0.55)' },
  drawerBackdrop: { flex: 1 },
  drawerPanel: {
    width: 285,
    backgroundColor: Colors.white,
    height: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 16,
  },
  drawerBrand: {
    backgroundColor: Colors.dark,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoWrap: {
    backgroundColor: Colors.white,
    borderRadius: 10,
    padding: 4,
  },
  logoImg: { width: 42, height: 28 },
  brandTitle: { fontSize: 15, fontWeight: '800', color: Colors.white },
  brandSub: { fontSize: 11.5, color: Colors.pale, marginTop: 1 },
  closeBtn: { padding: 4 },
  drawerScroll: { flex: 1, paddingHorizontal: 12, paddingTop: 10 },
  section: { marginBottom: 14 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.subtext,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginLeft: 10,
    marginBottom: 6,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 2,
  },
  navItemActive: { backgroundColor: Colors.pale },
  navLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: Colors.dark },
  navLabelActive: { color: Colors.primary, fontWeight: '700' },
  activeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.primary },
  drawerFooter: {
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  logoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  logoutText: { fontSize: 14.5, fontWeight: '700', color: Colors.error },
});
