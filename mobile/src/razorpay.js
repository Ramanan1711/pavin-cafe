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
