const axios = require('axios');

const API_KEY = process.env.MSG91_API_KEY;
const TEMPLATE_ID = process.env.MSG91_TEMPLATE_ID;
const SENDER_ID = process.env.MSG91_SENDER_ID;

// Sends a pre-generated OTP over SMS via MSG91.
// We generate/verify the OTP ourselves; MSG91 is only the delivery channel.
async function sendOtpSms(phone, otp) {
  const mobile = phone.replace(/^\+/, '');

  if (!API_KEY || !TEMPLATE_ID) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SMS provider not configured');
    }
    console.log(`[dev] OTP for ${phone}: ${otp}`);
    return;
  }

  await axios.post(
    'https://control.msg91.com/api/v5/otp',
    { template_id: TEMPLATE_ID, mobile, otp, sender: SENDER_ID, otp_length: String(otp).length },
    { headers: { authkey: API_KEY, 'Content-Type': 'application/json' }, timeout: 10000 }
  );
}

module.exports = { sendOtpSms };
