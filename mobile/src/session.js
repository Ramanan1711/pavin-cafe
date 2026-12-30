import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

// The auth token lives in the OS keystore (Keychain / Keystore), never in
// AsyncStorage. The `user` object is cached in AsyncStorage for UI only and is
// NOT trusted for authorization - the backend re-checks permissions live.
const TOKEN_KEY = 'auth_token';
const SAVED_CREDS_KEY = 'saved_login_creds';

export const ASSIGNABLE_ADMIN_SECTIONS = [
  {
    title: 'Overview',
    items: [
      {
        path: '/admin',
        route: 'Admin',
        label: 'Admin Dashboard',
        icon: 'grid-outline',
        subPages: [
          { id: 'menu', label: 'Menu' },
          { id: 'orders', label: 'Orders' },
          { id: 'add', label: 'Add Item' },
          { id: 'reports', label: 'Reports' },
          { id: 'feedback', label: 'Feedback' },
        ],
      },
      { path: '/admin-orders', route: 'AdminOrders', label: 'Admin Orders', icon: 'briefcase-outline' },
      { path: '/billing', route: 'Billing', label: 'Counter Billing', icon: 'receipt-outline' },
    ],
  },
  {
    title: 'Subsidy & Pre-orders',
    items: [
      {
        path: '/meal-plans',
        route: 'MealPlansAdmin',
        label: 'Meal Plans',
        icon: 'restaurant-outline',
        subPages: [
          { id: 'active', label: 'Active Plans' },
          { id: 'create', label: 'Create Plan' },
          { id: 'subscribers', label: 'Subscribers' },
          { id: 'wallet', label: 'Wallet Overview' },
          { id: 'floors', label: 'Floors' },
          { id: 'reports', label: 'Reports' },
        ],
      },
      { path: '/preorder-groups', route: 'PreorderAdmin', label: 'Pre-order Groups', icon: 'cube-outline' },
      { path: '/slots', route: 'SlotManagement', label: 'Pickup Slots', icon: 'time-outline' },
    ],
  },
  {
    title: 'Operations',
    items: [
      { path: '/kitchen', route: 'Kitchen', label: 'Kitchen Display', icon: 'flame-outline' },
      { path: '/meal-plan-kitchen', route: 'MealPlanKitchen', label: 'Meal Plan Scan', icon: 'qr-code-outline' },
      { path: '/tv', route: 'TVDisplay', label: 'TV Status Board', icon: 'tv-outline' },
    ],
  },
  {
    title: 'Catalog & Users',
    items: [
      { path: '/quantity-control', route: 'QuantityControl', label: 'Quantity Control', icon: 'layers-outline' },
      {
        path: '/inventory',
        route: 'Inventory',
        label: 'Inventory',
        icon: 'clipboard-outline',
        subPages: [
          { id: 'stock', label: 'Stock Remaining' },
          { id: 'purchases', label: 'Weekly Purchases' },
          { id: 'usage', label: 'Food Preparing' },
          { id: 'recipes', label: 'Recipes' },
          { id: 'links', label: 'Menu Links' },
          { id: 'summary', label: 'Expense Summary' },
          { id: 'insights', label: 'Profit & Loss' },
        ],
      },
      {
        path: '/payroll',
        route: 'Payroll',
        label: 'Payroll',
        icon: 'wallet-outline',
        subPages: [
          { id: 'employees', label: 'Staff & ID QR' },
          { id: 'attendance', label: 'Attendance & Scanner' },
          { id: 'ot', label: 'OT Approvals' },
          { id: 'advances', label: 'Advances' },
          { id: 'salary', label: 'Salary & Payslips' },
        ],
      },
      { path: '/customers', route: 'Customers', label: 'Customers', icon: 'people-outline' },
      { path: '/admin-tickets', route: 'AdminTickets', label: 'Support Tickets', icon: 'chatbubbles-outline' },
    ],
  },
];

export const ASSIGNABLE_ADMIN_PAGES = ASSIGNABLE_ADMIN_SECTIONS.flatMap((sec) => sec.items);

const PATH_TO_ROUTE = Object.fromEntries(ASSIGNABLE_ADMIN_PAGES.map((p) => [p.path, p.route]));

export async function saveRememberedLogin(email, password) {
  try {
    await SecureStore.setItemAsync(SAVED_CREDS_KEY, JSON.stringify({ email, password }));
  } catch {}
}

export async function getRememberedLogin() {
  try {
    const raw = await SecureStore.getItemAsync(SAVED_CREDS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function clearRememberedLogin() {
  await SecureStore.deleteItemAsync(SAVED_CREDS_KEY).catch(() => {});
}

export async function setSession(token, user) {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  await AsyncStorage.setItem('user', JSON.stringify(user ?? {}));
}

export async function updateCachedUser(user) {
  await AsyncStorage.setItem('user', JSON.stringify(user ?? {})).catch(() => {});
}

export async function getToken() {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function getUser() {
  try {
    const raw = await AsyncStorage.getItem('user');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function clearSession() {
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
  await AsyncStorage.removeItem('user').catch(() => {});
}

export function isSuperAdminUser(user) {
  return Boolean(
    user?.role === 'admin' && (
      user?.is_super_admin === true ||
      Number(user?.id) === 24 ||
      String(user?.email || '').toLowerCase() === 'admin@pavincafeteria.com'
    )
  );
}

export function isRegularAdminUser(user) {
  return user?.role === 'admin' && !isSuperAdminUser(user);
}

export function getAllowedPages(user) {
  if (isSuperAdminUser(user)) return ['*'];
  if (Array.isArray(user?.allowed_pages) && user.allowed_pages.length > 0) {
    return user.allowed_pages;
  }
  return ['/admin-orders'];
}

export function canAccessAdminPage(user, path) {
  if (user?.role !== 'admin') return false;
  if (isSuperAdminUser(user)) return true;
  if (path === '/roles') return false;
  const pages = getAllowedPages(user);
  if (pages.includes('*') || pages.includes(path)) return true;
  const prefix = `${path}:`;
  return pages.some((p) => String(p).startsWith(prefix));
}

export function canAccessSubPage(user, path, subId) {
  if (user?.role !== 'admin') return false;
  if (isSuperAdminUser(user)) return true;
  const pages = getAllowedPages(user);
  return pages.includes('*') || pages.includes(path) || pages.includes(`${path}:${subId}`);
}

export function firstAllowedSubPage(user, path, defaultTab) {
  const def = ASSIGNABLE_ADMIN_PAGES.find((p) => p.path === path);
  if (!def?.subPages || def.subPages.length === 0) return defaultTab;
  if (canAccessSubPage(user, path, defaultTab)) return defaultTab;
  const first = def.subPages.find((sp) => canAccessSubPage(user, path, sp.id));
  return first ? first.id : defaultTab;
}

export function firstAllowedAdminRoute(user) {
  if (isSuperAdminUser(user)) return 'Admin';
  const pages = getAllowedPages(user);
  if (pages.includes('*')) return 'Admin';
  const firstPath = String(pages[0] || '/admin-orders').split(':')[0];
  return PATH_TO_ROUTE[firstPath] || 'AdminOrders';
}

const HOME_ROUTE = { admin: 'Admin', kitchen: 'Kitchen', tv: 'TVDisplay', customer: 'CustomerHome' };

// Where a user should land based on their role (and super-admin / allowed_pages status).
export function homeRouteFor(userOrRole) {
  const user = typeof userOrRole === 'string' ? { role: userOrRole } : (userOrRole || {});
  if (user.role === 'admin') {
    return firstAllowedAdminRoute(user);
  }
  return HOME_ROUTE[user.role] || 'Menu';
}
