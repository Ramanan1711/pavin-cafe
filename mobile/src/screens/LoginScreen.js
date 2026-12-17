import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { setSession, homeRouteFor } from '../session';
import API, { PRIVACY_URL } from '../api';
import { Colors } from '../colors';
import AuthShell, { authStyles } from '../components/AuthShell';

export default function LoginScreen({ navigation }) {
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
    <AuthShell
      kicker="Pavin Cafeteria"
      title="Good food, fast service"
      tagline="Fresh daily meals, seamless QR pickup, and smart meal-plan wallet management."
      showPills
      topExtra={(
        <TouchableOpacity
          style={styles.guestButtonTop}
          onPress={() => navigation.navigate('Menu', { guest: true })}>
          <Text style={styles.guestButtonTopText}>Browse Menu as Guest →</Text>
        </TouchableOpacity>
      )}>
      <Text style={authStyles.title}>Welcome back</Text>
      <Text style={authStyles.subtitle}>Sign in to continue to your cafeteria account.</Text>

      {error ? (
        <View style={authStyles.errorBox}>
          <Text style={authStyles.errorText}>⚠️ {error}</Text>
        </View>
      ) : null}

      <Text style={authStyles.label}>Email</Text>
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
          placeholder="Enter your password"
          placeholderTextColor={Colors.light}
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
        />
        <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={authStyles.eyeBtn}>
          <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={Colors.medium} />
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.forgotLink} onPress={() => navigation.navigate('ForgotPassword')}>
        <Text style={styles.forgotLinkText}>Forgot Password?</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[authStyles.button, loading && authStyles.buttonDisabled]}
        onPress={handleLogin}
        disabled={loading}>
        <Text style={authStyles.buttonText}>{loading ? 'Signing in...' : 'Sign In'}</Text>
      </TouchableOpacity>

      <View style={authStyles.divider}>
        <View style={authStyles.dividerLine} />
        <Text style={authStyles.dividerText}>or</Text>
        <View style={authStyles.dividerLine} />
      </View>

      <TouchableOpacity style={authStyles.linkRow} onPress={() => navigation.navigate('Signup')}>
        <Text style={authStyles.linkMuted}>Don't have an account? </Text>
        <Text style={authStyles.linkBold}>Sign Up</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.guestButton}
        onPress={() => navigation.navigate('Menu', { guest: true })}>
        <Text style={styles.guestButtonText}>Browse Menu as Guest</Text>
      </TouchableOpacity>

      <TouchableOpacity style={authStyles.policyLink} onPress={() => Linking.openURL(PRIVACY_URL)}>
        <Text style={authStyles.policyLinkText}>Privacy Policy</Text>
      </TouchableOpacity>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  forgotLink: {
    alignSelf: 'flex-end',
    marginBottom: 14,
    marginTop: -6,
  },
  forgotLinkText: {
    fontSize: 13,
    color: Colors.medium,
    fontWeight: '700',
  },
  guestButton: {
    marginTop: 8,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderRadius: 14,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
  },
  guestButtonText: {
    fontSize: 14.5,
    color: Colors.primary,
    fontWeight: '700',
  },
  guestButtonTop: {
    marginTop: 14,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(214, 236, 244, 0.45)',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  guestButtonTopText: {
    fontSize: 12.5,
    color: Colors.white,
    fontWeight: '600',
  },
});
