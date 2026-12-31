import { NativeModules } from 'react-native';

/**
 * Safely opens Razorpay native checkout without crashing Expo Go at import time.
 * Expo Go does not bundle custom native modules like RNRazorpayCheckout.
 */
export function openRazorpayCheckout(options) {
  if (!NativeModules.RNRazorpayCheckout) {
    return Promise.reject({
      description: 'Razorpay checkout requires a development or production build (not supported in Expo Go).',
    });
  }
  const RazorpayCheckout = require('react-native-razorpay').default;
  return RazorpayCheckout.open(options);
}

/**
 * Converts react-native-razorpay error objects (which on Android often contain
 * raw JSON like {"error":{"code":"BAD_REQUEST_ERROR","description":"undefined",
 * "source":"customer","step":"payment_authentication"}} when the user cancels)
 * into a clean, user-friendly Alert title and message.
 */
export function formatRazorpayError(err, fallback = 'Payment was not completed. Please try again.') {
  const apiMsg = err?.response?.data?.message;
  if (apiMsg) {
    return { cancelled: false, title: 'Payment Failed', message: apiMsg };
  }

  let parsed = null;
  const rawDesc = typeof err?.description === 'string' ? err.description.trim() : '';
  if (rawDesc.startsWith('{')) {
    try {
      const json = JSON.parse(rawDesc);
      parsed = json?.error || json;
    } catch (_) {}
  }

  const descText = String(parsed?.description || rawDesc || '').trim();
  const isUndefinedDesc = !descText || descText.toLowerCase() === 'undefined' || descText.toLowerCase() === 'null';
  const source = String(parsed?.source || '').toLowerCase();
  const reason = String(parsed?.reason || '').toLowerCase();
  const step = String(parsed?.step || '').toLowerCase();

  const isCancelled =
    err?.code === 2 ||
    err?.code === '2' ||
    /cancel/i.test(descText) ||
    reason === 'payment_cancelled' ||
    (source === 'customer' && (isUndefinedDesc || step === 'payment_authentication' || reason === 'payment_error'));

  if (isCancelled) {
    return {
      cancelled: true,
      title: 'Payment Cancelled',
      message: 'You cancelled the payment. No money was deducted.',
    };
  }

  if (!isUndefinedDesc && !descText.startsWith('{')) {
    return { cancelled: false, title: 'Payment Failed', message: descText };
  }

  return { cancelled: false, title: 'Payment Failed', message: fallback };
}
