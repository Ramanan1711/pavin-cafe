import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform,
  ScrollView, StatusBar, Linking
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setSession } from '../session';
import API, { PRIVACY_URL } from '../api';
import { Colors } from '../colors';

const OTP_TTL_SEC = 10 * 60;
const RESEND_COOLDOWN_SEC = 30;

export default function SignupScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState('details'); // 'details' | 'otp'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [expiresIn, setExpiresIn] = useState(OTP_TTL_SEC);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (step !== 'otp') return;
    const t = setInterval(() => {
      setExpiresIn((s) => Math.max(0, s - 1));
      setResendIn((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [step]);

  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const sendOtp = async () => {
    if (!name || !email || !password) return setError('All fields are required');
    if (password.length < 8) return setError('Password must be at least 8 characters');
    setLoading(true);
    setError('');
    try {
      await API.post('/auth/send-signup-otp', { name: name.trim(), email: email.trim(), password });
      setOtp('');
      setExpiresIn(OTP_TTL_SEC);
      setResendIn(RESEND_COOLDOWN_SEC);
      setStep('otp');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send verification code');
    }
    setLoading(false);
  };

  const createAccount = async () => {
    if (!/^\d{6}$/.test(otp)) return setError('Enter the 6-digit code');
    if (expiresIn <= 0) return setError('Code expired - request a new one');
    setLoading(true);
    setError('');
    try {
      const res = await API.post('/auth/signup', {
        name: name.trim(), email: email.trim(), password, otp,
      });
      await setSession(res.data.token, res.data.user);
      navigation.replace('Menu');
    } catch (err) {
      setError(err.response?.data?.message || 'Signup failed');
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
          <Text style={styles.tagline}>Create your account</Text>
        </View>

        <View style={styles.card}>
          {step === 'details' ? (
            <>
              <Text style={styles.title}>Get Started</Text>
              <Text style={styles.subtitle}>Sign up to order your favourite food</Text>

              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>⚠️ {error}</Text>
                </View>
              ) : null}

              <Text style={styles.label}>Full Name</Text>
              <View style={styles.inputBox}>
                <Text style={styles.inputIcon}>👤</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Your full name"
                  placeholderTextColor={Colors.light}
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                />
              </View>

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
                  placeholder="Min. 8 characters"
                  placeholderTextColor={Colors.light}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeBtn}>
                  <Text style={styles.eyeIcon}>{showPassword ? '🙈' : '👁️'}</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.button, loading && styles.buttonDisabled]}
                onPress={sendOtp}
                disabled={loading}>
                <Text style={styles.buttonText}>{loading ? 'Sending...' : 'Send OTP'}</Text>
              </TouchableOpacity>

              <View style={styles.divider}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>or</Text>
                <View style={styles.dividerLine} />
              </View>

              <TouchableOpacity style={styles.loginLink} onPress={() => navigation.navigate('Login')}>
                <Text style={styles.loginLinkText}>Already have an account? </Text>
                <Text style={styles.loginLinkBold}>Login</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.title}>Verify Your Email</Text>
              <Text style={styles.subtitle}>We sent a 6-digit code to {email}</Text>

              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>⚠️ {error}</Text>
                </View>
              ) : null}

              <Text style={styles.label}>Verification Code</Text>
              <View style={styles.inputBox}>
                <Text style={styles.inputIcon}>🔑</Text>
                <TextInput
                  style={[styles.input, styles.otpInput]}
                  placeholder="123456"
                  placeholderTextColor={Colors.light}
                  value={otp}
                  onChangeText={(v) => setOtp(v.replace(/\D/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  maxLength={6}
                  autoFocus
                />
              </View>
              <Text style={styles.timer}>
                {expiresIn > 0 ? `Code expires in ${fmt(expiresIn)}` : 'Code expired - please resend'}
              </Text>

              <TouchableOpacity
                style={[styles.button, (loading || expiresIn <= 0) && styles.buttonDisabled]}
                onPress={createAccount}
                disabled={loading || expiresIn <= 0}>
                <Text style={styles.buttonText}>{loading ? 'Creating account...' : 'Create Account'}</Text>
              </TouchableOpacity>

              <View style={styles.resendRow}>
                <TouchableOpacity onPress={sendOtp} disabled={loading || resendIn > 0}>
                  <Text style={[styles.resendText, resendIn > 0 && styles.resendTextDisabled]}>
                    {resendIn > 0 ? `Resend OTP in ${resendIn}s` : 'Resend OTP'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => { setStep('details'); setError(''); }}>
                  <Text style={styles.changeText}>← Change details</Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          <TouchableOpacity style={styles.policyLink} onPress={() => Linking.openURL(PRIVACY_URL)}>
            <Text style={styles.policyLinkText}>
              By continuing you agree to our Privacy Policy
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark },
  scroll: { flexGrow: 1 },
  top: { paddingVertical: 28, alignItems: 'center' },
  logo: { fontSize: 60, marginBottom: 12 },
  appName: { fontSize: 26, color: Colors.white, fontWeight: 'bold', letterSpacing: 0.5, marginBottom: 6 },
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
  otpInput: { fontSize: 20, letterSpacing: 6, fontWeight: 'bold' },
  eyeBtn: { padding: 6 },
  eyeIcon: { fontSize: 18 },
  timer: { fontSize: 13, color: Colors.medium, textAlign: 'center', marginTop: -8, marginBottom: 16 },
  button: { backgroundColor: Colors.primary, borderRadius: 14, height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 8, elevation: 4 },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: Colors.white, fontSize: 17, fontWeight: 'bold', letterSpacing: 0.5 },
  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: 20 },
  dividerLine: { flex: 1, height: 1, backgroundColor: Colors.pale },
  dividerText: { marginHorizontal: 12, color: Colors.subtext, fontSize: 13 },
  loginLink: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  loginLinkText: { fontSize: 14, color: Colors.subtext },
  loginLinkBold: { fontSize: 14, color: Colors.primary, fontWeight: 'bold' },
  policyLink: { alignItems: 'center', marginTop: 18 },
  policyLinkText: { fontSize: 12, color: Colors.subtext, textAlign: 'center', textDecorationLine: 'underline' },
  resendRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 },
  resendText: { fontSize: 13, color: Colors.primary, fontWeight: 'bold' },
  resendTextDisabled: { color: Colors.subtext },
  changeText: { fontSize: 13, color: Colors.subtext },
});
