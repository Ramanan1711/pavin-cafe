# iOS App Store — Final Pre-Build Audit

**App:** Pavin Cafeteria · **Bundle ID:** `com.pavincaters.app` · **Category:** Food & Drink
**Audited:** 2026-09-06 · Expo SDK 55.0.31, RN 0.83.10, iOS deployment target 15.1, Hermes
**Updated:** 2026-09-06 — the app now includes **Razorpay payment** for food orders (see §Payments
and W7); the previous "no payment in the mobile app" statements are superseded.

---

## Verdict

The **binary/config is ready to build**. The blockers that remain are **deployment and
data/account-setup steps outside the app code** — but they *will* cause an Apple rejection if you
submit without doing them.

| | Count |
|---|---|
| 🔴 BLOCKER (fix before submitting to review) | 3 |
| 🟡 WARNING (fix before or shortly after) | 7 |
| 🟢 PASS | 24 |

---

## Payments (Razorpay) — how this is handled for App Review

The mobile app now takes payment for orders. This is **compliant without In-App Purchase**:

- **What is being sold:** prepared food from a single physical cafeteria, **collected in person at the
  counter** on a chosen pickup slot. Nothing digital is sold — no content, subscriptions, unlockable
  features, or in-app currency.
- **IAP is not required.** App Store Review Guideline **3.1.3(e)** ("Goods and Services Outside of the
  App") and **3.1.5(a)** explicitly permit an external payment method when the purchase is for
  **physical goods or services consumed outside the app**. Food ordering / physical goods collected in
  person is the textbook example. Apple's IAP (3.1.1) applies only to digital goods.
- **Processor:** **Razorpay** — a PCI-DSS Level 1 compliant payment gateway (India). Card data is
  entered in Razorpay's own checkout sheet and never touches our servers or the app.
- **Server-side integrity:** the order amount is set from the database (never the client). The app
  calls `POST /api/payment/create-order`, opens the Razorpay checkout, then `POST /api/payment/verify`,
  which does a timing-safe HMAC-SHA256 signature check **and** re-fetches the Razorpay order to confirm
  `amount_paid` / `status` before marking the order paid. A Razorpay webhook is the source of truth.
- **Failure/cancel:** the order is still created with `payment_status = 'pending'` and can be paid at
  the counter; the app shows a "Payment Failed" alert, no crash.

**Test card for App Review** (Razorpay test mode — put this in App Review Information → Notes):

| Field | Value |
|---|---|
| Card number | `5267 3181 8797 5449` |
| Expiry | `12/26` |
| CVV | `123` |
| OTP / 3-D Secure | `123456` |

> The reviewer can also simply place an order and choose to pay later at the counter — payment is not
> a hard gate on creating the order.

---

## 🔴 BLOCKERS

### B1 — Privacy policy is not live yet
`https://sorgavasalmadurai.com/privacy` currently returns the **SPA shell** (`<title>PAVIN CAFETERIA</title>`,
CRA default meta) and then client-redirects to `/login`. The new `PrivacyPolicy.js` page + `/privacy`
route exist in the codebase and are **already in `frontend/build/`**, but **that build is not deployed**.

Apple **will open this URL** during review (Guideline 5.1.1). Right now they'd see the login page.
The in-app "Privacy Policy" links (Login/Signup screens) open the same broken URL.

**Fix:** deploy the current `frontend/build/` to `sorgavasalmadurai.com` **before** submitting.
Verify afterwards: `curl -s https://sorgavasalmadurai.com/privacy | grep -o "Privacy Policy"` should match.
Consider also serving a static `/privacy` HTML from the backend *before* the SPA catch-all so no-JS
crawlers get it too.

### B2 — The live menu shows almost nothing
`GET https://sorgavasalmadurai.com/api/menu` returns **52 items but only 1 is `is_available`**. A reviewer
logging in with the demo account will see a one-item menu or the "No items available right now" empty
state. That reads as an **incomplete app (Guideline 2.1)** and is one of the most common rejection
reasons for ordering apps.

(This is almost certainly the live-menu cron — `checkLiveMenuTiming` turns items off when no
pre-order group window is active.)

**Fix:** before and during the review window, make sure a healthy set of menu items is available
(admin → toggle items on, or run an "all on" action, or ensure a live group window is active). Keep it
populated until the app is approved.

### B3 — Demo account has no order history
The demo customer (`demo@pavincafeteria.com`) can log in, but "My Orders" is empty, so the reviewer
can't see order details, the pickup QR code, or the invoice download — a large part of the app.
An empty state is technically valid, but it weakens the review and invites "we couldn't fully
evaluate your app" feedback.

**Fix:** place 2–3 orders on the demo account on production (via the app or an admin insert), leaving
at least one in an open status so the QR button shows. Also confirm `node backend/scripts/create-demo-user.js`
has been run **on production** (the account currently only definitely exists on the local DB — login
against prod did succeed, so it may already be there; re-run to be certain and to guarantee the
password).

---

## 🟡 WARNINGS

### W1 — `eas.json` production profile is minimal
Actual file:
```json
"production": { "autoIncrement": true }
```
This *does* produce a store-ready IPA (EAS `distribution` defaults to `"store"`) and a Play AAB, so it
is not broken — but the explicit version you referenced in the task is **not in the file**. Recommended:
```json
"production": {
  "autoIncrement": true,
  "ios": { "distribution": "store" },
  "android": { "buildType": "app-bundle" }
}
```
Also `"submit": { "production": {} }` is empty — `eas submit` will prompt for / fail without an App
Store Connect API key. Either add `ios.ascApiKeyPath` / `ios.appleId` / `ios.ascAppId` / `ios.appleTeamId`,
or submit the IPA manually with Transporter.

### W2 — No React error boundary — ✅ RESOLVED
`App.js` now wraps `NavigationContainer` in a top-level `<ErrorBoundary>` (class component,
`getDerivedStateFromError` + `componentDidCatch`) that shows a friendly "Something went wrong" screen
with a "Try Again" button which remounts the tree.

### W3 — Offline handling is passive
- `MenuScreen.fetchMenu()` has **no try/catch** — offline it produces an unhandled promise rejection
  (silent in release) and the screen sits on "No items available right now / Check back later", which
  is misleading rather than "you're offline".
- `OrdersScreen` / `KitchenScreen` fetches use `catch {}` (silent).
No crash, no blank white screen, no technical error text — so this is **unlikely to be rejected**, but
it's not polished. Recommended: a lightweight "Couldn't reach the server. Check your connection." state
with a retry button on Menu and Orders, and a loading indicator on first load (Menu has none; Preorder
does it correctly).

### W4 — Dead dependencies
`react-native-toast-message` and `expo-status-bar` are in `package.json` but imported **nowhere**
(screens use `Alert` and RN's `StatusBar`). Remove both to cut bundle size and review surface.

### W5 — `checkLiveMenu` calls the wrong endpoint
`MenuScreen.checkLiveMenu()` hits `GET /preorder-groups` (admin-only → 403 for customers, swallowed by
`catch {}`), so the "🟢 Live menu opens at …" banner never appears for customers. It should call
`GET /preorder-groups/active`. Silent failure, no broken UI — low review risk, but it's a feature that
doesn't work.

### W6 — `ReportsScreen.js:33` logs the raw error object
`console.error(err)` on an admin-only screen. Not user-visible and the reviewer's customer account
can't reach it, but gate it behind `if (__DEV__)` for cleanliness.

### W7 — Razorpay requires a fresh native build + production keys
`react-native-razorpay@3.0.0` was added. It is a **native module**, so:
- It is **not** in the `app.json` `plugins` array (the package ships no Expo config plugin — adding it
  there breaks `expo prebuild` / `expo-doctor`). Autolinking picks it up during prebuild — no config
  change needed or wanted.
- The payment flow **cannot run in Expo Go or the current dev client** — you must run a fresh
  `eas build` (which prebuilds, pod-installs and autolinks it) and test on that build.
- `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` must be set on the production
  backend, and the Razorpay webhook (`/api/payment/webhook`) configured in the Razorpay dashboard.
- For App Review, either keep Razorpay in **test mode** with the test card above, or use live keys and
  rely on the "pay at counter" fallback. `expo-doctor` still passes 20/20 with the package added.

---

## 🟢 PASS — verified against the generated iOS build

### app.json / Info.plist (prebuilt and inspected)
- ✅ `CFBundleDisplayName` = **"Pavin Cafeteria"**
- ✅ `CFBundleIdentifier` → `com.pavincaters.app`
- ✅ `CFBundleShortVersionString` = **1.0.0**, `CFBundleVersion` = 1
- ✅ `ITSAppUsesNonExemptEncryption` = **false** (HTTPS/standard crypto only — correct answer)
- ✅ `NSAppTransportSecurity.NSAllowsArbitraryLoads` = **false** (ATS enforced, no cleartext)
- ✅ **`NSCameraUsageDescription` is the ONLY usage-description key** — "Used to scan QR codes for order pickup"
- ✅ **No `NSMicrophoneUsageDescription`** (expo-camera `microphonePermission: false`, `recordAudioAndroid: false`)
- ✅ **No `NSPhotoLibraryUsageDescription`** (removed)
- ✅ **No `NSFaceIDUsageDescription`** (expo-secure-store `faceIDPermission: false`)
- ✅ `UIUserInterfaceStyle` = **Light** (forced; matches the light-only UI)
- ✅ `supportsTablet` = **false** → iPhone-only; iPad screenshots not required
- ✅ Portrait only
- ✅ **Splash screen generates correctly** — `UILaunchStoryboardName` = `SplashScreen`, storyboard +
  color/image assets present. No white-screen-on-launch.
- ✅ App icon is **1024×1024, opaque RGB, no alpha channel** (`assets/icon.png`)
- ✅ iOS deployment target **15.1** (well above the iOS 14 target you mentioned)
- ✅ `expo-doctor`: **20/20 checks pass**

### Apple guideline checklist
- ✅ **1.5 Developer info** — support email `sorgavasalmadurai@gmail.com` present (also add a Support URL in ASC)
- ✅ **2.1 Completeness** — core flow implemented: browse menu → cart → pick slot → place order →
  order list → pickup QR → invoice PDF. Not placeholder. *(subject to B2/B3 data being present)*
- ✅ **2.3.1 Accurate metadata** — app is a cafeteria ordering app; nothing in the UI over-claims. It
  is fine (and accurate) to say the app lets you "order and pay for" cafeteria food for counter
  pickup. Avoid "best/free/#1" wording.
- ✅ **3.1.1 / 3.1.3(e) / 3.1.5(a) Payments** — Razorpay checkout for **physical prepared food
  collected in person**. This is a "goods and services outside the app" purchase, **exempt from IAP**.
  No digital goods, subscriptions, or in-app currency anywhere. See the §Payments section above for
  the full rationale and the review test card.
- ✅ **4.0 Design** — consistent visual system, real content, no broken layouts found in code review.
- ✅ **4.2 Minimum functionality** — native app (camera QR scan, cart, PDF/print, keychain storage),
  not a web wrapper. *(newly-enrolled accounts get extra scrutiny here, but this clears the bar.)*
- ✅ **4.8 Sign in with Apple** — **not required**: auth is first-party email/password + first-party
  phone OTP; no Google/Facebook/Apple third-party social login.
- ✅ **5.1.1(v) Account deletion** — "Delete My Account" is on the **My Orders** screen (renders whether
  or not the user has orders), shows an `Alert` "This cannot be undone…" confirmation, calls
  `DELETE /api/auth/account`, clears the keychain, and resets to Login. Backend soft-deletes:
  anonymises name/email/phone, disables login, cancels pending orders, purges OTP sessions. Verified
  end-to-end against the running backend.
- ✅ **5.1.2 Data use** — data collected: name, email, phone (optional), order history. Shared with
  AWS SES (email) and MSG91 (SMS) as processors only; no sale, no ad/analytics SDKs, no tracking →
  no ATT prompt. (Declare this in ASC Privacy + the privacy policy — both now cover it.)
- ✅ **No private APIs** — dependency set is standard Expo + React Navigation + well-known community
  libs (svg, qrcode-svg, screens, safe-area-context, async-storage, datetimepicker, camera, print,
  sharing, secure-store, file-system, xlsx, react-native-razorpay). None use private APIs. Razorpay's
  iOS SDK is a public payment SDK and is App Store-permitted for physical-goods payments.
- ✅ **No other-platform references** — grep for "Android", "Google Play", "Play Store", "Expo",
  "React Native" in UI strings: **none**.
- ✅ **No beta/test/demo/TODO/placeholder language** visible to users.
- ✅ **Error messages are user-friendly** — every user-facing failure shows
  `err.response?.data?.message || "<plain fallback>"`; the backend now returns generic messages
  ("Could not load orders", "Something went wrong"), never SQL/stack detail.
- ✅ **Empty states** — Menu ("No items available right now"), Orders ("No orders yet" + Order Now),
  Pre-orders ("No pre-orders available right now"). Kitchen/Admin are role-gated and unreachable with
  the demo account (roleGate bounces non-authorised roles to their home screen — no crash).
- ✅ **Age rating 4+** — no objectionable content, no UGC, no in-app browser, no gambling.

---

## Answers to your specific questions

**Is the app ready for the iOS build?** — **Yes, the binary is ready** (`expo-doctor` 20/20 with
Razorpay added). Build the IPA now if you want, but do **not submit it to App Review** until B1
(deploy privacy policy), B2 (populate menu), B3 (demo orders) and W7 (Razorpay prod keys + webhook,
and testing the checkout on the EAS build) are done, and ideally W1.

**Exact EAS build command:**
```bash
cd ~/cafeteria-app/PavinCafeteria

# one-time: log in and let EAS create the App ID + Distribution cert + provisioning profile
eas login
eas whoami          # confirm this account owns projectId 4e6f04ff-97f1-489d-b218-d07b3d6c211f
eas credentials      # (optional) inspect/aut o-generate iOS credentials interactively

# build the store IPA (EAS generates App ID / cert / profile automatically on first run)
eas build --platform ios --profile production
```
On first run EAS asks to create the Apple **App ID** (`com.pavincaters.app`), a **Distribution
Certificate**, and an **App Store Provisioning Profile** — answer yes to all; it stores them for you.
You need your Apple Developer account credentials (or an App Store Connect API key) ready.

**After the build:**
```bash
# option A — let EAS upload to App Store Connect
eas submit --platform ios --latest
# option B — download the .ipa from the EAS build page and upload with Transporter
```

---

## App Store Connect setup steps

1. **apple.com/developer → Certificates, IDs & Profiles** — you can skip manual creation; `eas build`
   makes the App ID, Distribution cert and provisioning profile for you. (If you prefer manual: create
   an **App ID** for `com.pavincaters.app`, Explicit, with the **Associated Domains**/**Push** etc.
   *off* — this app needs none.)

2. **appstoreconnect.apple.com → Apps → +** → **New App**
   - Platform: iOS
   - Name: **Pavin Cafeteria**
   - Primary language: **English (U.S.)**
   - Bundle ID: **com.pavincaters.app** (select from the list once the App ID exists)
   - SKU: **pavincafeteria2026**
   - User access: Full Access

3. **App Information**
   - Category: Primary **Food & Drink**, Secondary **Lifestyle**
   - Content Rights: does not use third-party content → No
   - Age Rating: answer all "None" → **4+**
   - Privacy Policy URL: **https://sorgavasalmadurai.com/privacy** (must be live — B1)

4. **Pricing and Availability** — Free; all territories (or restrict to India if intended).

5. **App Privacy** (the questionnaire)
   - Data collected: **Contact Info** → Name, Email, Phone Number; **Purchases** → "Purchase History"
     (the orders)
   - For each: **Linked to the user**, **Not used for tracking**, purpose = **App Functionality**
   - **Payments:** card/payment details are collected **by Razorpay directly** in its own checkout
     sheet and are **not** collected by, transmitted to, or stored by this app or its backend — so
     "Payment Info" is **not** declared as collected by us. Razorpay is the merchant's payment
     processor (a data processor), named in the privacy policy.
   - Third-party partners: none for tracking/ads. SES/MSG91/Razorpay are processors — not "data
     sharing" in Apple's sense, but all are named in the privacy policy.

6. **Prepare the 1.0.0 version page**
   - **Screenshots** — required set for an iPhone-only app:
     - **6.9"** — 1320 × 2868 (iPhone 16 Pro Max) — **required**, 2–10 images
     - **6.5"** — 1290 × 2796 (iPhone 14/15 Pro Max) — recommended; Apple will down-scale the 6.9"
       set if omitted, but supplying it avoids letterboxing
     - No iPad screenshots (supportsTablet = false)
     - Suggested shots: menu with items, cart/checkout with slot picker, order placed + pickup QR,
       "My Orders" list, order detail / invoice
   - **Promotional text / Description** — describe it as a cafeteria **ordering, payment & pickup**
     app. You may state that customers order and pay for food (via Razorpay) for counter pickup.
     No "best/free/#1" wording.
   - **Keywords** — e.g. `cafeteria,canteen,food order,pickup,pre-order,meal`
   - **Support URL** — required. Use `https://sorgavasalmadurai.com/privacy` or a simple contact page.
   - **Marketing URL** — optional.
   - **Version:** 1.0.0 · **What's New:** "Initial release of Pavin Cafeteria ordering app."
   - **Build:** select the build from EAS once it finishes processing.

7. **App Review Information**
   - Sign-in required: **Yes**
   - Demo account: **demo@pavincafeteria.com** / **Demo@1234**
   - Notes: *"This is a cafeteria ordering app for an institution. Login is required as it is an
     internal ordering system. Demo credentials provided above.*
     *Payment: orders are for physical prepared food collected in person at the cafeteria counter
     (a chosen pickup time slot). Payment is by Razorpay (PCI-DSS compliant gateway) — this is a
     purchase of physical goods/services consumed outside the app and is handled outside In-App
     Purchase per Guidelines 3.1.3(e) / 3.1.5(a). No digital goods, subscriptions, or in-app currency
     are sold. Payment is optional to place an order — an order can also be paid for at the counter.*
     *Razorpay test card: 5267 3181 8797 5449, expiry 12/26, CVV 123, OTP/3-D Secure 123456.*
     *Account deletion: My Orders → Delete My Account."*
   - Contact: your name, phone, **sorgavasalmadurai@gmail.com**

8. **Export Compliance** — "Does your app use encryption?" → **standard encryption only (HTTPS)** →
   exempt (matches `ITSAppUsesNonExemptEncryption: false`).

9. Submit for Review. First review for a newly-enrolled account: 1–3 days typical.

---

## Do-before-submit checklist

- [ ] **B1** Deploy `frontend/build/` → verify `https://sorgavasalmadurai.com/privacy` shows the policy
- [ ] **B2** Menu populated with available items (keep it populated through review)
- [ ] **B3** `create-demo-user.js` run on production + 2–3 demo orders placed on that account
- [ ] Run the 4 pending DB migrations on production (`account_deletion`, `email_signup_otp`,
      `password_reset_otp`, `kitchen_preorder_summary`)
- [ ] **W7**: set `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` on the prod
      backend; configure the `/api/payment/webhook` endpoint in the Razorpay dashboard; decide
      test-mode vs live keys for review
- [ ] W1: expand `eas.json` production/submit profile (optional but recommended)
- [x] W2: error boundary added to `App.js`
- [ ] `eas build --platform ios --profile production` (this prebuilds + autolinks react-native-razorpay)
- [ ] Test the Razorpay checkout on the EAS build (does NOT work in Expo Go / dev client) with the
      test card above
- [ ] App Privacy: add **Purchases → Purchase History**; confirm Payment Info is NOT declared (Razorpay
      collects it directly)
- [ ] Put the Razorpay test card in App Store Connect → App Review Information → Notes
- [ ] Screenshots captured on a 6.9" simulator with populated data
- [ ] App Store Connect app record created + all metadata + review notes filled
