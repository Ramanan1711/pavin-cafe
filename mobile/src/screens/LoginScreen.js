import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform,
  ScrollView, StatusBar, Linking
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setSession, homeRouteFor } from '../session';
import API, { PRIVACY_URL } from '../api';
import { Colors } from '../colors';

export default function LoginScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!email || !password) return setError('Please enter email and password');
    setLoading(true);
    setError('');
    try {
      const res = await API.post('/auth/login', { email: email.trim(), password });
      await setSession(res.data.token, res.data.user);
      navigation.replace(homeRouteFor(res.data.user.role));
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed');
    }
    setLoading(false);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.dark} />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>

        <View style={styles.top}>
          <Text style={styles.logo}>🍽️</Text>
          <Text style={styles.appName}>Pavin Cafeteria</Text>
          <Text style={styles.tagline}>Good food, fast service</Text>
          <TouchableOpacity
            style={styles.guestButtonTop}
            onPress={() => navigation.navigate('Menu', { guest: true })}>
            <Text style={styles.guestButtonTopText}>Browse Menu as Guest →</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>Welcome Back</Text>
          <Text style={styles.subtitle}>Login to your account</Text>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>⚠️ {error}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>Email Address</Text>
          <View style={styles.inputBox}>
            <Text style={styles.inputIcon}>✉️</Text>
            <TextInput
              style={styles.input}
              placeholder="you@email.com"
              placeholderTextColor={Colors.light}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </View>

          <Text style={styles.label}>Password</Text>
          <View style={styles.inputBox}>
            <Text style={styles.inputIcon}>🔒</Text>
            <TextInput
              style={styles.input}
              placeholder="Your password"
              placeholderTextColor={Colors.light}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
            />
            <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeBtn}>
              <Text style={styles.eyeIcon}>{showPassword ? '🙈' : '👁️'}</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.forgotLink} onPress={() => navigation.navigate('ForgotPassword')}>
            <Text style={styles.forgotLinkText}>Forgot Password?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={loading}>
            <Text style={styles.buttonText}>{loading ? 'Logging in...' : 'Login'}</Text>
          </TouchableOpacity>

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or</Text>
            <View style={styles.dividerLine} />
          </View>

          <TouchableOpacity style={styles.signupLink} onPress={() => navigation.navigate('Signup')}>
            <Text style={styles.signupLinkText}>Don't have an account? </Text>
            <Text style={styles.signupLinkBold}>Sign Up</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.guestButton}
            onPress={() => navigation.navigate('Menu', { guest: true })}>
            <Text style={styles.guestButtonText}>Browse Menu as Guest</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.policyLink} onPress={() => Linking.openURL(PRIVACY_URL)}>
            <Text style={styles.policyLinkText}>Privacy Policy</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark },
  scroll: { flexGrow: 1 },
  top: { paddingVertical: 32, alignItems: 'center' },
  logo: { fontSize: 64, marginBottom: 12 },
  appName: { fontSize: 28, color: Colors.white, fontWeight: 'bold', letterSpacing: 0.5, marginBottom: 6 },
  tagline: { fontSize: 14, color: Colors.light },
  card: { backgroundColor: Colors.white, borderRadius: 28, padding: 28, marginHorizontal: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 8 },
  title: { fontSize: 24, fontWeight: 'bold', color: Colors.dark, marginBottom: 4 },
  subtitle: { fontSize: 14, color: Colors.subtext, marginBottom: 24 },
  errorBox: { backgroundColor: '#ffeaea', borderRadius: 10, padding: 12, marginBottom: 16, borderLeftWidth: 4, borderLeftColor: '#e53935' },
  errorText: { color: '#e53935', fontSize: 13 },
  label: { fontSize: 13, color: Colors.primary, fontWeight: '600', marginBottom: 6, marginLeft: 2 },
  inputBox: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: Colors.pale, borderRadius: 12, paddingHorizontal: 12, marginBottom: 16, backgroundColor: '#f8fbfc', height: 52 },
  inputIcon: { fontSize: 16, marginRight: 8 },
  input: { flex: 1, fontSize: 15, color: Colors.dark },
  eyeBtn: { padding: 6 },
  eyeIcon: { fontSize: 18 },
  forgotLink: { alignSelf: 'flex-end', marginBottom: 16, marginTop: -8 },
  forgotLinkText: { fontSize: 13, color: Colors.primary, fontWeight: '600' },
  button: { backgroundColor: Colors.primary, borderRadius: 14, height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 8, elevation: 4 },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: Colors.white, fontSize: 17, fontWeight: 'bold', letterSpacing: 0.5 },
  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: 20 },
  dividerLine: { flex: 1, height: 1, backgroundColor: Colors.pale },
  dividerText: { marginHorizontal: 12, color: Colors.subtext, fontSize: 13 },
  signupLink: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  signupLinkText: { fontSize: 14, color: Colors.subtext },
  signupLinkBold: { fontSize: 14, color: Colors.primary, fontWeight: 'bold' },
  guestButton: { marginTop: 10, borderWidth: 1.5, borderColor: Colors.primary, borderRadius: 14, height: 50, alignItems: 'center', justifyContent: 'center' },
  guestButtonText: { fontSize: 15, color: Colors.primary, fontWeight: 'bold' },
  guestButtonTop: { marginTop: 12, paddingHorizontal: 20, paddingVertical: 8, borderRadius: 20, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.5)' },
  guestButtonTopText: { fontSize: 13, color: Colors.white, fontWeight: '600' },
  policyLink: { alignItems: 'center', padding: 8, marginTop: 4 },
  policyLinkText: { fontSize: 12, color: Colors.subtext, textDecorationLine: 'underline' },
});