import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { setSession } from '../session';
import API, { PRIVACY_URL } from '../api';
import { Colors } from '../colors';
import AuthShell, { authStyles } from '../components/AuthShell';

const OTP_TTL_SEC = 10 * 60;
const RESEND_COOLDOWN_SEC = 30;

export default function SignupScreen({ navigation }) {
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
        name: name.trim(),
        email: email.trim(),
        password,
        otp,
      });
      await setSession(res.data.token, res.data.user);
      navigation.replace('CustomerHome');
    } catch (err) {
      setError(err.response?.data?.message || 'Signup failed');
    }
    setLoading(false);
  };

  return (
    <AuthShell
      kicker="Pavin Cafeteria"
      title="Create your account"
      tagline="Order daily meals, subscribe to lunch & dinner plans, and scan QR at pickup.">
      {step === 'details' ? (
        <>
          <Text style={authStyles.title}>Get started</Text>
          <Text style={authStyles.subtitle}>Sign up to order your favourite food.</Text>

          {error ? (
            <View style={authStyles.errorBox}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="warning-outline" size={16} color={Colors.error} />
                <Text style={authStyles.errorText}>{error}</Text>
              </View>
            </View>
          ) : null}

          <Text style={authStyles.label}>Full Name</Text>
          <View style={authStyles.inputBox}>
            <Ionicons name="person-outline" size={18} color={Colors.medium} style={{ marginRight: 10 }} />
            <TextInput
              style={authStyles.input}
              placeholder="Your full name"
              placeholderTextColor={Colors.light}
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
            />
          </View>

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

          <Text style={authStyles.label}>Password</Text>
          <View style={authStyles.inputBox}>
            <Ionicons name="lock-closed-outline" size={18} color={Colors.medium} style={{ marginRight: 10 }} />
            <TextInput
              style={authStyles.input}
              placeholder="Min. 8 characters"
              placeholderTextColor={Colors.light}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
            />
            <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={authStyles.eyeBtn}>
              <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={Colors.medium} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[authStyles.button, loading && authStyles.buttonDisabled]}
            onPress={sendOtp}
            disabled={loading}>
            <Text style={authStyles.buttonText}>{loading ? 'Sending...' : 'Send OTP'}</Text>
          </TouchableOpacity>

          <View style={authStyles.divider}>
            <View style={authStyles.dividerLine} />
            <Text style={authStyles.dividerText}>or</Text>
            <View style={authStyles.dividerLine} />
          </View>

          <TouchableOpacity style={authStyles.linkRow} onPress={() => navigation.navigate('Login')}>
            <Text style={authStyles.linkMuted}>Already have an account? </Text>
            <Text style={authStyles.linkBold}>Sign In</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <Text style={authStyles.title}>Verify your email</Text>
          <Text style={authStyles.subtitle}>We sent a 6-digit code to {email}</Text>

          {error ? (
            <View style={authStyles.errorBox}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="warning-outline" size={16} color={Colors.error} />
                <Text style={authStyles.errorText}>{error}</Text>
              </View>
            </View>
          ) : null}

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

          <TouchableOpacity
            style={[authStyles.button, (loading || expiresIn <= 0) && authStyles.buttonDisabled]}
            onPress={createAccount}
            disabled={loading || expiresIn <= 0}>
            <Text style={authStyles.buttonText}>{loading ? 'Creating account...' : 'Create Account'}</Text>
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

      <TouchableOpacity style={authStyles.policyLink} onPress={() => Linking.openURL(PRIVACY_URL)}>
        <Text style={authStyles.policyLinkText}>By continuing you agree to our Privacy Policy</Text>
      </TouchableOpacity>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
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
  changeText: {
    fontSize: 13,
    color: Colors.subtext,
  },
});
