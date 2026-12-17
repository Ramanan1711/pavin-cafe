import React from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../colors';

const FEATURE_PILLS = ['Daily Menu', 'Instant QR', 'Meal Wallet'];

/**
 * Shared Sorgavasal peacock-teal layout shell for Login, Signup, and Forgot Password screens.
 */
export default function AuthShell({
  kicker = 'Pavin Cafeteria',
  title = 'Good food, fast service',
  tagline,
  showPills = false,
  topExtra = null,
  children,
}) {
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      style={authStyles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.dark} />
      <View pointerEvents="none" style={authStyles.bgGlowTop} />
      <View pointerEvents="none" style={authStyles.bgGlowBottom} />

      <ScrollView
        contentContainerStyle={[
          authStyles.scroll,
          { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={authStyles.brandPanel}>
          <View style={authStyles.logoBadge}>
            <Image
              source={require('../../assets/sorgavasal-logo.jpg')}
              style={authStyles.logoImg}
              resizeMode="contain"
            />
          </View>
          <Text style={authStyles.kicker}>{kicker}</Text>
          <Text style={authStyles.brandTitle}>{title}</Text>
          {tagline ? <Text style={authStyles.brandTagline}>{tagline}</Text> : null}

          {showPills ? (
            <View style={authStyles.pillsRow}>
              {FEATURE_PILLS.map((label) => (
                <View key={label} style={authStyles.pill}>
                  <Text style={authStyles.pillText}>{label}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {topExtra}
        </View>

        <View style={authStyles.card}>{children}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export const authStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.dark,
  },
  bgGlowTop: {
    position: 'absolute',
    top: -80,
    left: -60,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(214, 236, 244, 0.10)',
  },
  bgGlowBottom: {
    position: 'absolute',
    bottom: -90,
    right: -50,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: 'rgba(49, 146, 155, 0.22)',
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 16,
  },
  brandPanel: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 22,
    paddingHorizontal: 12,
  },
  logoBadge: {
    backgroundColor: Colors.white,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 14,
    elevation: 6,
  },
  logoImg: {
    width: 150,
    height: 52,
  },
  kicker: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.8,
    textTransform: 'uppercase',
    color: Colors.pale,
    marginBottom: 6,
  },
  brandTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.white,
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  brandTagline: {
    fontSize: 13.5,
    color: 'rgba(214, 236, 244, 0.88)',
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 320,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
  },
  pill: {
    backgroundColor: 'rgba(255, 255, 255, 0.13)',
    borderWidth: 1,
    borderColor: 'rgba(214, 236, 244, 0.28)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  pillText: {
    color: Colors.pale,
    fontSize: 11.5,
    fontWeight: '600',
  },
  card: {
    backgroundColor: Colors.white,
    borderRadius: 26,
    padding: 24,
    shadowColor: '#071e22',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.28,
    shadowRadius: 20,
    elevation: 10,
  },
  title: {
    fontSize: 23,
    fontWeight: '800',
    color: Colors.dark,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13.5,
    color: Colors.subtext,
    marginBottom: 20,
    lineHeight: 19,
  },
  errorBox: {
    backgroundColor: '#fef2f2',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: Colors.error,
  },
  errorText: {
    color: Colors.error,
    fontSize: 13,
    fontWeight: '500',
  },
  label: {
    fontSize: 12.5,
    color: Colors.primary,
    fontWeight: '700',
    marginBottom: 6,
    marginLeft: 2,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 13,
    paddingHorizontal: 12,
    marginBottom: 15,
    backgroundColor: Colors.surface,
    height: 50,
  },
  inputIcon: {
    fontSize: 15,
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: Colors.dark,
  },
  otpInput: {
    fontSize: 20,
    letterSpacing: 6,
    fontWeight: '700',
  },
  eyeBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  eyeText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.medium,
  },
  timer: {
    fontSize: 12.5,
    color: Colors.medium,
    textAlign: 'center',
    marginTop: -6,
    marginBottom: 14,
    fontWeight: '600',
  },
  button: {
    backgroundColor: Colors.primary,
    borderRadius: 14,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    shadowColor: Colors.dark,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.border,
  },
  dividerText: {
    marginHorizontal: 12,
    color: Colors.subtext,
    fontSize: 12.5,
  },
  linkRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  linkMuted: {
    fontSize: 13.5,
    color: Colors.subtext,
  },
  linkBold: {
    fontSize: 13.5,
    color: Colors.primary,
    fontWeight: '700',
  },
  policyLink: {
    alignItems: 'center',
    paddingVertical: 8,
    marginTop: 6,
  },
  policyLinkText: {
    fontSize: 12,
    color: Colors.subtext,
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
});
