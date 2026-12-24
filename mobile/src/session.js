import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

// The auth token lives in the OS keystore (Keychain / Keystore), never in
// AsyncStorage. The `user` object is cached in AsyncStorage for UI only and is
// NOT trusted for authorization - the backend re-checks the role on every
// privileged request.
const TOKEN_KEY = 'auth_token';
const SAVED_CREDS_KEY = 'saved_login_creds';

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

const HOME_ROUTE = { admin: 'Admin', kitchen: 'Kitchen', tv: 'TVDisplay', customer: 'Menu' };

// Where a user should land based on their role (and super-admin status).
// Accepts either a full user object or a role string for backward compatibility.
export function homeRouteFor(userOrRole) {
  const user = typeof userOrRole === 'string' ? { role: userOrRole } : (userOrRole || {});
  if (user.role === 'admin') {
    return isSuperAdminUser(user) ? 'Admin' : 'AdminOrders';
  }
  return HOME_ROUTE[user.role] || 'Menu';
}
