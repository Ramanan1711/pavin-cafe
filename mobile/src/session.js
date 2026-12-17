import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

// The auth token lives in the OS keystore (Keychain / Keystore), never in
// AsyncStorage. The `user` object is cached in AsyncStorage for UI only and is
// NOT trusted for authorization - the backend re-checks the role on every
// privileged request.
const TOKEN_KEY = 'auth_token';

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

const HOME_ROUTE = { admin: 'Admin', kitchen: 'Kitchen', tv: 'TVDisplay', customer: 'Menu' };

// Where a freshly logged-in user should land, based on their role.
export function homeRouteFor(role) {
  return HOME_ROUTE[role] || 'Menu';
}
