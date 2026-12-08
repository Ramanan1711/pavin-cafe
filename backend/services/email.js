const { Resend } = require('resend');
const nodemailer = require('nodemailer');

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

let transporter = null;
function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.SES_SMTP_PORT) || 587;
    transporter = nodemailer.createTransport({
      host: process.env.SES_SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.SES_SMTP_USER,
        pass: process.env.SES_SMTP_PASS,
      },
    });
  }
  return transporter;
}

function otpEmailHtml({ name, otp, intro, footer }) {
  const greetingName = name ? name.split(' ')[0] : 'there';
  return `
  <div style="background:#f5efe6;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e6d9c3;">
      <div style="background:#4a2c17;padding:24px;text-align:center;">
        <h1 style="margin:0;color:#e8c477;font-size:22px;letter-spacing:1px;">PAVIN CAFETERIA</h1>
      </div>
      <div style="padding:32px 28px;">
        <p style="color:#3a2b1c;font-size:15px;margin:0 0 16px;">Hi ${greetingName},</p>
        <p style="color:#3a2b1c;font-size:15px;margin:0 0 20px;">${intro}</p>
        <div style="background:#f5efe6;border:1px dashed #c9a35f;border-radius:10px;padding:20px;text-align:center;margin-bottom:20px;">
          <span style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#4a2c17;">${otp}</span>
        </div>
        <p style="color:#7a6a55;font-size:13px;margin:0 0 4px;">This code expires in 10 minutes.</p>
        <p style="color:#7a6a55;font-size:13px;margin:0;">${footer}</p>
      </div>
      <div style="background:#f5efe6;padding:16px;text-align:center;">
        <p style="color:#a08a68;font-size:12px;margin:0;">© Pavin Cafeteria</p>
      </div>
    </div>
  </div>`;
}

async function sendMailOrLog(email, subject, html, devLabel, otp) {
  // Try Resend first
  if (resend) {
    await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || `noreply@sorgavasalmadurai.com`,
      to: email,
      subject,
      html,
    });
    return;
  }

  // Fallback to AWS SES SMTP
  if (process.env.SES_SMTP_HOST) {
    await getTransporter().sendMail({
      from: process.env.SES_FROM_EMAIL,
      to: email,
      subject,
      html,
    });
    return;
  }

  // Dev fallback
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Email provider not configured');
  }
  console.log(`[dev] ${devLabel} for ${email}: ${otp}`);
}

async function sendOTPEmail(email, otp, name) {
  const html = otpEmailHtml({
    name,
    otp,
    intro: 'Use the verification code below to complete your sign-up:',
    footer: "If you didn't request this, you can safely ignore this email.",
  });
  await sendMailOrLog(email, 'Your Pavin Cafeteria Verification Code', html, 'Signup OTP', otp);
}

async function sendPasswordResetEmail(email, otp, name) {
  const html = otpEmailHtml({
    name,
    otp,
    intro: 'We received a request to reset your password. Use the code below to continue:',
    footer: "If you didn't request this, your password is still safe - just ignore this email.",
  });
  await sendMailOrLog(email, 'Reset Your Pavin Cafeteria Password', html, 'Password reset OTP', otp);
}

module.exports = { sendOTPEmail, sendPasswordResetEmail };