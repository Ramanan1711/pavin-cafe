import React from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../colors';

const EFFECTIVE_DATE = 'September 6, 2026';
const CONTACT_EMAIL = 'sorgavasalmadurai@gmail.com';
const RAZORPAY_PRIVACY_URL = 'https://razorpay.com/privacy/';

export default function PrivacyPolicyScreen({ navigation }) {
  const insets = useSafeAreaInsets();

  const openEmail = () => Linking.openURL(`mailto:${CONTACT_EMAIL}`);
  const openRazorpay = () => Linking.openURL(RAZORPAY_PRIVACY_URL);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.hero} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={Colors.white} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Privacy Policy</Text>
          <Text style={styles.headerSub}>Effective {EFFECTIVE_DATE}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 28 }}
        showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.p}>
            This Privacy Policy explains what information the Pavin Cafeteria (Sorgavasal) app and
            website collect, how we use it, and the choices you have. Pavin Cafeteria is a food
            ordering and pre-ordering service for our cafeteria, including menu ordering, scheduled
            pre-orders, meal plans, and QR-code pickup.
          </Text>

          <Text style={styles.h2}>1. Information We Collect</Text>
          <Text style={styles.li}>• <Text style={styles.bold}>Account details</Text> — your name, email address, and (if you sign in by phone) your mobile number.</Text>
          <Text style={styles.li}>• <Text style={styles.bold}>Order history</Text> — the items you order, pickup slots, order status, and bill numbers.</Text>
          <Text style={styles.li}>• <Text style={styles.bold}>Verification data</Text> — one-time passcodes (OTPs) generated to verify your email or phone during sign-up, login, and password reset. OTPs are stored only as a hash and expire within 10 minutes.</Text>
          <Text style={styles.li}>• <Text style={styles.bold}>Technical data</Text> — standard request information (such as IP address) needed to operate the service and apply rate limiting.</Text>
          <Text style={styles.p}>
            We do <Text style={styles.bold}>not</Text> collect location data, contacts, or advertising
            identifiers, and we do not use third-party analytics or advertising SDKs.
          </Text>

          <Text style={styles.h2}>2. How We Use Your Information</Text>
          <Text style={styles.li}>• To process and fulfil your food orders, pre-orders, and meal plans.</Text>
          <Text style={styles.li}>• To create and manage your account, and to authenticate you.</Text>
          <Text style={styles.li}>• To show your order history, generate receipts, and handle support tickets.</Text>
          <Text style={styles.li}>• To keep the service secure (fraud prevention and rate limiting).</Text>
          <Text style={styles.p}>We do not use your information for advertising or profiling.</Text>

          <Text style={styles.h2}>3. Where Your Data Is Stored</Text>
          <Text style={styles.p}>
            Your data is stored on Amazon Web Services (AWS) infrastructure in the EU (Stockholm)
            region. Data is encrypted in transit (HTTPS/TLS). Authentication tokens on your device
            are stored in the operating system&apos;s secure keychain / keystore.
          </Text>

          <Text style={styles.h2}>4. Service Providers</Text>
          <Text style={styles.p}>
            We share limited data only with providers necessary to deliver our service. We do not
            sell your personal data to anyone.
          </Text>
          <Text style={styles.li}>• <Text style={styles.bold}>Amazon Web Services (SES)</Text> — delivers verification and password-reset emails.</Text>
          <Text style={styles.li}>• <Text style={styles.bold}>MSG91</Text> — delivers SMS one-time passcodes when you sign in by phone.</Text>
          <Text style={styles.li}>
            • <Text style={styles.bold}>Razorpay</Text> — processes online payments directly under{' '}
            <Text style={styles.link} onPress={openRazorpay}>their privacy policy</Text>. We do not
            receive or store your full card/UPI details.
          </Text>

          <Text style={styles.h2}>5. Data Retention</Text>
          <Text style={styles.p}>
            We keep your account data while your account is active. Completed order records may be
            retained in anonymised form for accounting and tax purposes, with personal identifiers
            removed.
          </Text>

          <Text style={styles.h2}>6. Deleting Your Account</Text>
          <Text style={styles.p}>
            You can delete your account anytime inside the app: go to <Text style={styles.bold}>My Profile</Text> and
            tap <Text style={styles.bold}>&ldquo;Delete My Account&rdquo;</Text>. This permanently
            removes your name, email, and phone number, disables login, and cancels any pending
            orders. You may also email{' '}
            <Text style={styles.link} onPress={openEmail}>{CONTACT_EMAIL}</Text>.
          </Text>

          <Text style={styles.h2}>7. Your Rights</Text>
          <Text style={styles.p}>
            You may request access to, correction of, or deletion of your personal data by emailing{' '}
            <Text style={styles.link} onPress={openEmail}>{CONTACT_EMAIL}</Text>.
          </Text>

          <Text style={styles.h2}>8. Children</Text>
          <Text style={styles.p}>
            Pavin Cafeteria is not directed to children under 13, and we do not knowingly collect
            personal data from them.
          </Text>

          <Text style={styles.h2}>9. Changes to This Policy</Text>
          <Text style={styles.p}>
            We may update this policy from time to time. Material changes will be reflected by an
            updated effective date at the top of this page.
          </Text>

          <Text style={styles.h2}>10. Contact</Text>
          <Text style={styles.p}>
            Questions about this policy or your data? Email{' '}
            <Text style={styles.link} onPress={openEmail}>{CONTACT_EMAIL}</Text>.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    backgroundColor: Colors.hero,
    paddingHorizontal: 14,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(214, 236, 244, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: Colors.white },
  headerSub: { fontSize: 12, color: Colors.pale, marginTop: 1 },
  body: { flex: 1 },
  card: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 20,
  },
  h2: { fontSize: 15.5, fontWeight: '800', color: Colors.primary, marginTop: 16, marginBottom: 6 },
  p: { fontSize: 13.5, lineHeight: 20, color: Colors.text, marginBottom: 8 },
  li: { fontSize: 13.5, lineHeight: 20, color: Colors.text, marginBottom: 6, paddingLeft: 4 },
  bold: { fontWeight: '800' },
  link: { color: Colors.medium, fontWeight: '700', textDecorationLine: 'underline' },
});
