import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import API from '../api';
import { Colors } from '../colors';
import AuthShell, { authStyles } from '../components/AuthShell';

const OTP_TTL_SEC = 10 * 60;
const RESEND_COOLDOWN_SEC = 30;

export default function ForgotPasswordScreen({ navigation }) {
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
        email: email.trim(),
        otp,
        new_password: newPassword,
      });
      setStep('done');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not reset password');
    }
    setLoading(false);
  };

  return (
    <AuthShell
      kicker="Pavin Cafeteria"
      title="Reset your password"
      tagline="Enter your registered email to receive a 6-digit verification code.">
      {error ? (
        <View style={authStyles.errorBox}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="warning-outline" size={16} color={Colors.error} />
            <Text style={authStyles.errorText}>{error}</Text>
          </View>
        </View>
      ) : null}

      {step === 'email' && (
        <>
          <Text style={authStyles.title}>Forgot password</Text>
          <Text style={authStyles.subtitle}>Enter your account email and we'll send you a reset code.</Text>

          <Text style={authStyles.label}>Email Address</Text>
          <View style={authStyles.inputBox}>
            <Ionicons name="mail-outline" size={18} color={Colors.medium} style={{ marginRight: 10 }} />
            <TextInput
              style={authStyles.input}
              placeholder="you@email.com"
              placeholderTextColor={Colors.light}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </View>

          <TouchableOpacity
            style={[authStyles.button, loading && authStyles.buttonDisabled]}
            onPress={sendOtp}
            disabled={loading}>
            <Text style={authStyles.buttonText}>{loading ? 'Sending...' : 'Send OTP'}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.backLink} onPress={() => navigation.goBack()}>
            <Text style={styles.backLinkText}>← Back to Sign In</Text>
          </TouchableOpacity>
        </>
      )}

      {step === 'reset' && (
        <>
          <Text style={authStyles.title}>Enter code & new password</Text>
          <Text style={authStyles.subtitle}>{success || `If ${email} is registered, a code was sent to it.`}</Text>

          <Text style={authStyles.label}>Verification Code</Text>
          <View style={authStyles.inputBox}>
            <Ionicons name="key-outline" size={18} color={Colors.medium} style={{ marginRight: 10 }} />
            <TextInput
              style={[authStyles.input, authStyles.otpInput]}
              placeholder="123456"
              placeholderTextColor={Colors.light}
              value={otp}
              onChangeText={(v) => setOtp(v.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              maxLength={6}
              autoFocus
            />
          </View>
          <Text style={authStyles.timer}>
            {expiresIn > 0 ? `Code expires in ${fmt(expiresIn)}` : 'Code expired - please resend'}
          </Text>

          <Text style={authStyles.label}>New Password</Text>
          <View style={authStyles.inputBox}>
            <Ionicons name="lock-closed-outline" size={18} color={Colors.medium} style={{ marginRight: 10 }} />
            <TextInput
              style={authStyles.input}
              placeholder="Min. 6 characters"
              placeholderTextColor={Colors.light}
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry={!showPassword}
            />
            <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={authStyles.eyeBtn}>
              <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={Colors.medium} />
            </TouchableOpacity>
          </View>

          <Text style={authStyles.label}>Confirm New Password</Text>
          <View style={authStyles.inputBox}>
            <Ionicons name="lock-closed-outline" size={18} color={Colors.medium} style={{ marginRight: 10 }} />
            <TextInput
              style={authStyles.input}
              placeholder="Re-enter new password"
              placeholderTextColor={Colors.light}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showPassword}
            />
          </View>

          <TouchableOpacity
            style={[authStyles.button, (loading || expiresIn <= 0) && authStyles.buttonDisabled]}
            onPress={resetPassword}
            disabled={loading || expiresIn <= 0}>
            <Text style={authStyles.buttonText}>{loading ? 'Resetting...' : 'Reset Password'}</Text>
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
          <Ionicons name="checkmark-circle" size={54} color={Colors.success} style={{ marginBottom: 12 }} />
          <Text style={authStyles.title}>Password Updated</Text>
          <Text style={authStyles.subtitle}>Redirecting you to sign in...</Text>
          <TouchableOpacity onPress={() => navigation.replace('Login')}>
            <Text style={styles.resendText}>Go to Sign In now</Text>
          </TouchableOpacity>
        </View>
      )}
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  backLink: {
    alignItems: 'center',
    padding: 12,
    marginTop: 8,
  },
  backLinkText: {
    fontSize: 13,
    color: Colors.subtext,
    fontWeight: '600',
  },
  resendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
  },
  resendText: {
    fontSize: 13,
    color: Colors.primary,
    fontWeight: '700',
  },
  resendTextDisabled: {
    color: Colors.subtext,
  },
  doneBox: {
    alignItems: 'center',
    paddingVertical: 18,
  },
  doneIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
});
