import React from 'react';
import { Link } from 'react-router-dom';

const EFFECTIVE_DATE = 'September 6, 2026';
const CONTACT_EMAIL = 'sorgavasalmadurai@gmail.com';

export default function PrivacyPolicy() {
  return (
    <div style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.h1}>Privacy Policy</h1>
        <p style={styles.meta}>Pavin Cafeteria &nbsp;·&nbsp; Effective {EFFECTIVE_DATE}</p>

        <p style={styles.p}>
          This Privacy Policy explains what information the Pavin Cafeteria app and website
          (&ldquo;Pavin Cafeteria&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) collect, how we use it,
          and the choices you have. Pavin Cafeteria is a food ordering and pre-ordering service for
          our cafeteria, including menu ordering, scheduled pre-orders and QR-code pickup.
        </p>

        <h2 style={styles.h2}>1. Information We Collect</h2>
        <ul style={styles.ul}>
          <li><b>Account details</b> &mdash; your name, email address and (if you sign in by phone) your mobile number.</li>
          <li><b>Order history</b> &mdash; the items you order, pickup slots, order status and bill numbers.</li>
          <li><b>Verification data</b> &mdash; one-time passcodes (OTPs) we generate and send to verify your email or phone during sign-up, login and password reset. OTPs are stored only as a hash and expire within 10 minutes.</li>
          <li><b>Technical data</b> &mdash; standard request information (such as IP address) needed to operate the service and apply rate limiting.</li>
        </ul>
        <p style={styles.p}>
          We do <b>not</b> collect location data, contacts, photos, or advertising identifiers, and we
          do not use third-party analytics or advertising SDKs.
        </p>

        <h2 style={styles.h2}>2. How We Use Your Information</h2>
        <ul style={styles.ul}>
          <li>To process and fulfil your food orders and pre-orders.</li>
          <li>To create and manage your account, and to authenticate you (sign-up, login, password reset).</li>
          <li>To show you your order history and generate receipts.</li>
          <li>To keep the service secure (fraud and abuse prevention, rate limiting).</li>
        </ul>
        <p style={styles.p}>We do not use your information for advertising or profiling.</p>

        <h2 style={styles.h2}>3. Where Your Data Is Stored</h2>
        <p style={styles.p}>
          Your data is stored on Amazon Web Services (AWS) infrastructure in the EU (Stockholm) region.
          Data is encrypted in transit (HTTPS/TLS). Authentication tokens on your device are stored in
          the operating system&rsquo;s secure keychain / keystore.
        </p>

        <h2 style={styles.h2}>4. Service Providers</h2>
        <p style={styles.p}>
          We share limited data with the following providers strictly so they can perform a service for
          us. We do not sell your personal data to anyone.
        </p>
        <ul style={styles.ul}>
          <li><b>Amazon Web Services (SES)</b> &mdash; to deliver verification and password-reset emails (your email address).</li>
          <li><b>MSG91</b> &mdash; to deliver SMS one-time passcodes when you sign in by phone (your mobile number).</li>
          <li>
            <b>Razorpay</b> &mdash; when you pay online (on the website or in the mobile app),
             payment is processed by Razorpay and card/UPI details are handled directly by
             Razorpay under{' '}
             <a style={styles.link} href="https://razorpay.com/privacy/" target="_blank" rel="noreferrer">their privacy policy</a>.
             We do not receive or store your full payment details. To start checkout, we share
             your name, email and phone number with Razorpay to pre-fill the payment form.
          </li>
        
        </ul>

        <h2 style={styles.h2}>5. Data Retention</h2>
        <p style={styles.p}>
          We keep your account data for as long as your account is active. Completed order records may
          be retained after account deletion in an anonymised form for accounting and tax purposes, with
          your personal identifiers removed.
        </p>

        <h2 style={styles.h2}>6. Deleting Your Account</h2>
        <p style={styles.p}>
          You can delete your account at any time from inside the app: go to <b>My Orders</b> and tap
          <b> &ldquo;Delete My Account&rdquo;</b>. This permanently removes your name, email and phone
          number, disables login, and cancels any pending orders. You may also request deletion by
          emailing <a style={styles.link} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>

        <h2 style={styles.h2}>7. Your Rights</h2>
        <p style={styles.p}>
          Depending on where you live, you may have the right to access, correct, or delete your
          personal data, or to object to certain processing. To exercise these rights, contact us at{' '}
          <a style={styles.link} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>

        <h2 style={styles.h2}>8. Children</h2>
        <p style={styles.p}>
          Pavin Cafeteria is not directed to children under 13, and we do not knowingly collect
          personal data from them.
        </p>

        <h2 style={styles.h2}>9. Changes to This Policy</h2>
        <p style={styles.p}>
          We may update this policy from time to time. Material changes will be reflected by an updated
          effective date at the top of this page.
        </p>

        <h2 style={styles.h2}>10. Contact</h2>
        <p style={styles.p}>
          Questions about this policy or your data? Email{' '}
          <a style={styles.link} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>

        <p style={styles.back}>
          <Link style={styles.link} to="/login">&larr; Back to login</Link>
        </p>
      </div>
    </div>
  );
}

const styles = {
  page: { minHeight: '100vh', background: '#D6EBEE', padding: '24px 16px' },
  card: { maxWidth: '760px', margin: '0 auto', background: 'white', borderRadius: '16px', padding: '32px 28px', boxShadow: '0 1px 8px rgba(0,0,0,0.08)', color: '#1c2b33' },
  h1: { fontSize: '26px', fontWeight: 'bold', color: '#001B48', margin: '0 0 4px' },
  meta: { fontSize: '13px', color: '#5a7a82', margin: '0 0 24px' },
  h2: { fontSize: '17px', fontWeight: 'bold', color: '#02457A', margin: '24px 0 8px' },
  p: { fontSize: '14px', lineHeight: 1.65, margin: '0 0 12px' },
  ul: { fontSize: '14px', lineHeight: 1.7, margin: '0 0 12px', paddingLeft: '20px' },
  link: { color: '#018ABE', fontWeight: 600, textDecoration: 'none' },
  back: { marginTop: '28px', fontSize: '14px' },
};
