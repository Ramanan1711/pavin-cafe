import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform,
  ScrollView, StatusBar
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import API from '../api';
import { Colors } from '../colors';

const OTP_TTL_SEC = 10 * 60;
const RESEND_COOLDOWN_SEC = 30;

export default function ForgotPasswordScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState('email'); // 'email' | 'reset' | 'done'
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [expiresIn, setExpiresIn] = useState(OTP_TTL_SEC);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (step !== 'reset') return;
    const t = setInterval(() => {
      setExpiresIn((s) => Math.max(0, s - 1));
      setResendIn((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [step]);

  useEffect(() => {
    if (step !== 'done') return;
    const t = setTimeout(() => navigation.replace('Login'), 3000);
    return () => clearTimeout(t);
  }, [step, navigation]);

  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const sendOtp = async () => {
    if (!email) return setError('Enter your email address');
    setLoading(true);
    setError('');
    try {
      const res = await API.post('/auth/send-reset-otp', { email: email.trim() });
      setSuccess(res.data.message);
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setExpiresIn(OTP_TTL_SEC);
      setResendIn(RESEND_COOLDOWN_SEC);
      setStep('reset');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send reset code');
    }
    setLoading(false);
  };

  const resetPassword = async () => {
    if (!/^\d{6}$/.test(otp)) return setError('Enter the 6-digit code');
    if (expiresIn <= 0) return setError('Code expired - request a new one');
    if (newPassword.length < 6) return setError('Password must be at least 6 characters');
    if (newPassword !== confirmPassword) return setError('Passwords do not match');
    setLoading(true);
    setError('');
    try {
      await API.post('/auth/reset-password', {
        email: email.trim(), otp, new_password: newPassword,
      });
      setStep('done');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not reset password');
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
          <Text style={styles.logo}>🔑</Text>
          <Text style={styles.appName}>Pavin Cafeteria</Text>
          <Text style={styles.tagline}>Reset your password</Text>
        </View>

        <View style={styles.card}>
          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>⚠️ {error}</Text>
            </View>
          ) : null}

          {step === 'email' ? (
            <>
              <Text style={styles.title}>Forgot Password</Text>
              <Text style={styles.subtitle}>Enter your account email and we'll send you a reset code.</Text>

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

              <TouchableOpacity
                style={[styles.button, loading && styles.buttonDisabled]}
                onPress={sendOtp}
                disabled={loading}>
                <Text style={styles.buttonText}>{loading ? 'Sending...' : 'Send OTP'}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.backLink} onPress={() => navigation.goBack()}>
                <Text style={styles.backLinkText}>← Back to Login</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.title}>Enter Code & New Password</Text>
              <Text style={styles.subtitle}>{success || `If ${email} is registered, a code was sent to it.`}</Text>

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

              <Text style={styles.label}>New Password</Text>
              <View style={styles.inputBox}>
                <Text style={styles.inputIcon}>🔒</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Min. 6 characters"
                  placeholderTextColor={Colors.light}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry={!showPassword}
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeBtn}>
                  <Text style={styles.eyeIcon}>{showPassword ? '🙈' : '👁️'}</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Confirm New Password</Text>
              <View style={styles.inputBox}>
                <Text style={styles.inputIcon}>🔒</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Re-enter new password"
                  placeholderTextColor={Colors.light}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry={!showPassword}
                />
              </View>

              <TouchableOpacity
                style={[styles.button, (loading || expiresIn <= 0) && styles.buttonDisabled]}
                onPress={resetPassword}
                disabled={loading || expiresIn <= 0}>
                <Text style={styles.buttonText}>{loading ? 'Resetting...' : 'Reset Password'}</Text>
              </TouchableOpacity>

              <View style={styles.resendRow}>
                <TouchableOpacity onPress={sendOtp} disabled={loading || resendIn > 0}>
                  <Text style={[styles.resendText, resendIn > 0 && styles.resendTextDisabled]}>
                    {resendIn > 0 ? `Resend OTP in ${resendIn}s` : 'Resend OTP'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => { setStep('email'); setError(''); }}>
                  <Text style={styles.backLinkText}>← Change email</Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          {step === 'done' && (
            <View style={styles.doneBox}>
              <Text style={styles.doneIcon}>✅</Text>
              <Text style={styles.title}>Password Updated</Text>
              <Text style={styles.subtitle}>Redirecting you to login...</Text>
              <TouchableOpacity onPress={() => navigation.replace('Login')}>
                <Text style={styles.backLinkText}>Go to Login now</Text>
              </TouchableOpacity>
            </View>
          )}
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
  otpInput: { fontSize: 20, letterSpacing: 6, fontWeight: 'bold' },
  eyeBtn: { padding: 6 },
  eyeIcon: { fontSize: 18 },
  timer: { fontSize: 13, color: Colors.medium, textAlign: 'center', marginTop: -8, marginBottom: 16 },
  button: { backgroundColor: Colors.primary, borderRadius: 14, height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 8, elevation: 4 },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: Colors.white, fontSize: 17, fontWeight: 'bold', letterSpacing: 0.5 },
  backLink: { alignItems: 'center', padding: 12, marginTop: 8 },
  backLinkText: { fontSize: 13, color: Colors.subtext },
  resendRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 },
  resendText: { fontSize: 13, color: Colors.primary, fontWeight: 'bold' },
  resendTextDisabled: { color: Colors.subtext },
  doneBox: { alignItems: 'center', paddingVertical: 20 },
  doneIcon: { fontSize: 48, marginBottom: 12 },
});
