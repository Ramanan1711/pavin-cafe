# Pavin Caters — App Store & Play Store Compliance Audit

**Date:** 2026-09-06
**Audited build:** `PavinCafeteria/` — Expo SDK 55.0.31, React Native 0.83.10
**App name (store):** Pavin Caters
**Bundle ID (iOS):** `com.pavincaters.app`
**Package (Android):** `com.eric64.PavinCafeteria`
**Payments in mobile binary:** NONE (order now, pay at counter on pickup)

---

## Verdict: NOT READY FOR SUBMISSION

**7 blocking failures** must be fixed first. Payment/IAP is a non-issue (the mobile app takes no payments). Sign in with Apple is not required (first-party auth only).

| | Count |
|---|---|
| ❌ FAIL (blocks submission) | 7 |
| ⚠️ WARNING (fix soon, may not reject) | 12 |
| ✅ PASS | 22 |

---

## ❌ FAIL — must fix before submission

### F1. No account deletion — Apple 5.1.1(v) + Google Play (HARD BLOCK, both stores)
The app lets users create accounts (email + OTP signup, phone OTP). Apple has **required in-app account deletion since June 2022**; Google Play requires it in-app **and** via a public web URL.

- Backend `routes/auth.js` has no delete endpoint.
- Mobile app has no settings/profile screen and no delete option anywhere.

**Fix:**
1. Backend: add `DELETE /api/auth/account` (auth-required) that deletes the user's row and cascades / anonymizes their `orders` (keep order records for accounting but null the FK or replace name/email/phone with `deleted`).
2. Mobile: add a "Delete Account" action (a Settings screen or a button on the Menu/Profile area) that confirms, calls the endpoint, then `clearSession()` → Login.
3. Google Play also needs a **web page** describing how to request deletion (can live at `sorgavasalmadurai.com/account-deletion`).

### F2. No privacy policy — Apple 5.1.1(i) + Google Play Data Safety (HARD BLOCK, both stores)
`https://sorgavasalmadurai.com/privacy` and `/privacy-policy` return **HTTP 200 but it's just the SPA `index.html` shell** (title "PAVIN CAFETERIA", CRA default meta) — no actual policy. The React app has no `/privacy` route, so it renders and redirects to `/login`.

The app collects: **name, email, phone number, order history**. It shares phone numbers with **MSG91** (SMS OTP) and email with **AWS SES**.

**Fix:** publish a real privacy policy at a stable URL (e.g. a static HTML page served by the backend at `/privacy`, added *before* the SPA catch-all in `server.js`). Must cover: what's collected, why, third parties (MSG91, AWS SES, Razorpay on web), retention, deletion, contact. Put the URL in App Store Connect and Play Console, and link to it from the app (login screen + delete-account screen).

### F3. App icon has an alpha channel / transparency — Apple (HARD BLOCK, iOS)
`assets/icon.png` is 1024×1024 but **99.8% of its pixels are transparent** (min alpha = 0). It's a logo on a transparent background, not an app icon. Apple: *"The large app icon… can't contain an alpha channel or transparency."*

EAS Build flattens transparency onto white for the iOS icon, so it *might* pass review — but it will look like a small logo lost in a white square, and if any edge transparency survives, App Review rejects it.

**Fix:** create a proper **opaque** 1024×1024 icon — full-bleed background colour (brand brown `#4a2c17` or blue `#001B48`), logo centred and sized to fill, **no alpha channel, no rounded corners** (Apple masks it). Replace `assets/icon.png`.

### F4. Unused microphone permission — Apple 5.1.1 / 2.5.1 + Google Play sensitive-permissions policy (both stores)
The `expo-camera` plugin is configured with **no options**, so it applies its defaults:
- Android: adds **`android.permission.RECORD_AUDIO`**
- iOS: adds **`NSMicrophoneUsageDescription`** ("Allow … to access your microphone")

The app only scans QR codes (staff Kitchen screen). It never records audio/video. Google Play flags microphone access on a food-ordering app; Apple rejects unused purpose strings.

**Fix — `app.json`:**
```json
"plugins": [
  ["expo-camera", {
    "cameraPermission": "Pavin Caters uses the camera to scan order QR codes at pickup.",
    "microphonePermission": false,
    "recordAudioAndroid": false
  }],
  ...
]
```

### F5. Unused photo-library permission (iOS) — Apple 2.5.1 / 5.1.1 (BLOCK, iOS)
`app.json` → `ios.infoPlist.NSPhotoLibraryUsageDescription = "Used to save order receipts"`. **Nothing in the app touches the photo library** — invoices are generated with `expo-print` and handed to the iOS **share sheet** via `expo-sharing` (no library access). Apple rejects apps that declare purpose strings for APIs they don't use.

**Fix:** delete the `NSPhotoLibraryUsageDescription` line from `app.json`.

### F6. App name mismatch — Apple 2.3.x (accurate metadata) + brand integrity (both stores)
`app.json` → `"name": "PavinCafeteria"`, `"slug": "PavinCafeteria"`. The **home-screen name** (and default `CFBundleDisplayName` / `android:label`) becomes **"PavinCafeteria"**, while the store listing is **"Pavin Caters"** — a different word ("Cafeteria" ≠ "Caters"), not just spacing. Every in-app screen also says "Pavin Cafeteria". A reviewer comparing the listing to the binary can flag this as misleading.

**Fix:**
- `app.json`: `"name": "Pavin Caters"` (keep `slug` as-is or set to `pavin-caters` — slug doesn't affect the binary but can't easily change once the EAS project is linked; leaving `PavinCafeteria` is harmless).
- Optionally set `ios.infoPlist.CFBundleDisplayName` / rely on `name`.
- Replace the hardcoded "Pavin Cafeteria" strings in 7 screens (see W1).

### F7. `WRITE_EXTERNAL_STORAGE` on Android — Google Play (BLOCK/declaration, Android)
The `expo-file-system` config plugin unconditionally adds:
- `android.permission.WRITE_EXTERNAL_STORAGE`
- `android.permission.READ_EXTERNAL_STORAGE`

The app only writes to the **internal cache dir** (`new File(Paths.cache, …)` for the Excel export on the staff Kitchen screen) — external storage is never used. `WRITE_EXTERNAL_STORAGE` is deprecated (no-op on Android 11+) and Play Console flags/blocks it for new apps unless justified.

**Fix:** strip both permissions with a small inline config plugin or `expo-build-properties`, e.g. add `./plugins/remove-storage-perms.js`:
```js
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');
module.exports = (config) => withAndroidManifest(config, (cfg) => {
  cfg.modResults.manifest['uses-permission'] = (cfg.modResults.manifest['uses-permission'] || [])
    .filter(p => !['android.permission.WRITE_EXTERNAL_STORAGE','android.permission.READ_EXTERNAL_STORAGE']
      .includes(p.$['android:name']));
  return cfg;
});
```
and reference it in `app.json` `plugins`. Then re-run `expo prebuild` and confirm with `npx expo config --type public`. (If the Excel export isn't essential on mobile, dropping `expo-file-system` entirely also removes the problem.)

---

## ⚠️ WARNING — should fix, unlikely to cause outright rejection

### W1. Brand name "Pavin Cafeteria" hardcoded across the app
`MenuScreen`, `LoginScreen`, `SignupScreen`, `OTPScreen`, `ForgotPasswordScreen` headers + `OrdersScreen` invoice HTML + web frontend all say "Pavin Cafeteria". Backend emails already say "PAVIN CATERS". Pick one brand and make it consistent everywhere.

### W2. No guest / browse-without-account mode
The app opens directly to the **phone-OTP login screen** (`initialRoute = 'OTP'`). No way to view the menu without an account. Apple 5.1.1(v) can require menu browsing without login for this app class; some reviewers accept an account gate for ordering apps, others don't.
- **Minimum:** provide a working demo account in App Review notes and Play Console test instructions.
- **Safer:** let users reach `MenuScreen` read-only and only prompt for login at "Place Order".

### W3. `newArchEnabled: false` on Expo SDK 55 / RN 0.83
The old React Native architecture is being removed. On SDK 55 this flag is likely ignored (New Arch forced) or triggers a prebuild warning. Remove the line (let it default) and test a dev build to confirm nothing breaks.

### W4. Android package name uses a personal namespace + old brand
`com.eric64.PavinCafeteria`. **This cannot be changed after the first Play Store publish.** If you want `com.pavincaters.app` (to match iOS and the brand), change it **now**, before the first submission. If you keep it, that's a permanent decision.

### W5. Adaptive icon foreground is the full-bleed icon
`adaptive-icon.png` is byte-identical to `icon.png` (a full 1024×1024 image). Android masks the outer ~33% into a circle/squircle/rounded-square, so logo edges/corners will be clipped. Provide a dedicated foreground with the logo inside the centre ~66% safe zone, plus a solid `backgroundColor` (currently `#ffffff`).

### W6. `eas.json` submit config is empty
`"submit": { "production": {} }`. `eas submit` will need: iOS — App Store Connect API key (`ascApiKeyPath` / issuer / key ID); Android — a Play service-account JSON (`serviceAccountKeyPath`). Add these or submit manually via Transporter / Play Console.

### W7. `favicon.png` is actually a `.ico` file (16×16 Windows icon) with a `.png` extension
Web-only asset, harmless for the mobile build, but rename/replace with a real 48×48 PNG to avoid confusion.

### W8. `console.error(err)` in `ReportsScreen.js:33`
Logs the whole error object (network errors, staff screen only). Low risk, but wrap app-wide logging so nothing sensitive lands in device logs in production, or gate it on `__DEV__`.

### W9. iOS `supportsTablet: false`
The app is iPhone-only; on iPad it runs letterboxed. Allowed, but Apple prefers native iPad support. Fine to ship as-is.

### W10. Web `index.html` metadata is unpolished
`<meta name="description" content="Web site created using create-react-app">`, `<title>PAVIN CAFETERIA</title>`. Not a mobile-store blocker, but the same domain hosts your privacy policy and marketing — clean it up.

### W11. `READ_EXTERNAL_STORAGE` (Android)
Same source as F7 (`expo-file-system` plugin). Less severe than WRITE (deprecated/ignored on API 33+), but remove it in the same fix.

### W12. Data sharing with third parties must be disclosed
Phone number → **MSG91** (India SMS). Email → **AWS SES**. (Web only: card data → **Razorpay**.) All three must appear in Google Play **Data Safety** ("shared with third parties") and Apple **Privacy Nutrition Labels**, and be named in the privacy policy (F2).

---

## ✅ PASS

### Config / `app.json` / `eas.json`
- ✅ iOS `bundleIdentifier` `com.pavincaters.app` — valid reverse-DNS, matches the brand
- ✅ Android `package` set (`com.eric64.PavinCafeteria`) — valid (naming caveat in W4)
- ✅ `version` `1.0.0`, iOS `buildNumber` `1`, `eas.json` `autoIncrement` for production
- ✅ Icon is a 1024×1024 PNG (dimensions correct; transparency is the issue — F3)
- ✅ Splash screen configured (`splash` block, `expo-splash-screen` via SDK default)
- ✅ `ITSAppUsesNonExemptEncryption: false` set (HTTPS/standard crypto only — correct)
- ✅ `orientation: portrait`, `userInterfaceStyle: light` — valid
- ✅ No dev/debug flags in the production path (`eas.json` `development` profile has `developmentClient: true`; `production` does not)
- ✅ EAS `projectId` present and linked

### Permissions
- ✅ Camera: `NSCameraUsageDescription` + `android.permission.CAMERA` declared with a usage string, and **actually used** (staff QR scan via `expo-camera` `CameraView` in `KitchenScreen`)
- ✅ `INTERNET` (Android) — expected for a networked app
- ✅ No location, contacts, calendar, Bluetooth, notifications, or tracking permissions requested

### Payments
- ✅ **The mobile binary contains no payment code** — orders are placed via `POST /orders` and paid at the counter on pickup. No Apple IAP obligation. No Razorpay SDK in the app.
- ✅ Even if in-app payment is added later: food is a physical good/service → **exempt from Apple IAP**, may use Razorpay/any processor.

### Authentication
- ✅ Email/password signup with **email OTP verification**; phone-number **OTP login**; **password reset** via email OTP — all tested working end-to-end in prior sessions
- ✅ **Sign in with Apple NOT required** — the app uses only first-party auth (own email/password + own phone OTP), no Google/Facebook/social login (Apple 4.8 only triggers on third-party social login)
- ✅ No hardcoded/test accounts or credentials in the mobile source; seeded admin was removed from the backend earlier
- ✅ Auth token stored in the OS keychain/keystore (`expo-secure-store`), not `AsyncStorage`
- ✅ OTP: bcrypt-hashed, 10-min expiry, max 5 attempts, rate-limited (3/hr per email, 30s cooldown)

### Technical
- ✅ Android `minSdk 24` (Android 7.0) — exceeds the SDK 21 recommendation
- ✅ Android `targetSdk 36` / `compileSdk 36` — meets/exceeds Google Play's API-35 requirement for new apps
- ✅ iOS deployment target ≥ 15.1 (Expo SDK 55 default) — exceeds the iOS 14 recommendation
- ✅ API calls go to `https://sorgavasalmadurai.com/api` over HTTPS — no `localhost`, IPs, ngrok, or dev URLs in the source
- ✅ No private/undocumented API usage — standard Expo + React Navigation + community modules only
- ✅ No crash-on-launch risk from the network — launch only reads a local token, wrapped in try/catch with a safe fallback
- ✅ No `google-services.json` / `GoogleService-Info.plist` / Firebase (removed in earlier work)
- ✅ Only one `console.*` call in the source (W8)

### Content / metadata
- ✅ App name has **no banned marketing terms** ("best", "free", "top", "#1", "premium", etc.)
- ✅ Category "Food & Drink" is appropriate
- ✅ Age rating **4+ / Everyone** is appropriate — no objectionable content, no user-generated content, no external web browser, no gambling
- ✅ No misleading functionality — the app does what a cafeteria ordering app is expected to do

---

## Submission checklist (after fixes)

**Both stores**
- [ ] Fix F1–F7
- [ ] Publish privacy policy + account-deletion page at stable URLs
- [ ] Prepare screenshots: iOS 6.7" (1290×2796) + 6.5" + 5.5" if supporting older; Android phone (min 2, 16:9 or 9:16) — **at least 3 each**, showing: menu/ordering, order + QR, pre-order
- [ ] App description, subtitle/short description, keywords (no competitor names, no banned terms)
- [ ] Provide a **demo login** (email + password, or a whitelisted phone number) in App Review notes / Play Console test instructions — the app has no guest mode

**Apple (App Store Connect)**
- [ ] Privacy Nutrition Labels: Contact Info (name, email, phone), Purchases/Order History → "linked to identity", "not used for tracking"
- [ ] Export compliance: "uses standard encryption only" (`ITSAppUsesNonExemptEncryption: false` already set)
- [ ] Confirm no Sign in with Apple needed (correct — no social login)

**Google (Play Console)**
- [ ] Data Safety form: collected = name, email, phone, order history; shared with MSG91 (SMS) + AWS SES (email); encrypted in transit; deletion available
- [ ] Declare no ads
- [ ] `targetSdk 36` confirmed by a production build
- [ ] Decide Android package name permanently (W4)
