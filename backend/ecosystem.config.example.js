// Copy to ecosystem.config.js on the server or rely on AWS Secrets Manager
// (pavin-cafeteria/production) + backend/.env. NEVER commit real secrets.
module.exports = {
  apps: [{
    name: 'pavin-cafeteria',
    instances: 2,
    exec_mode: 'cluster',
    script: 'server.js',
    cwd: '/home/ubuntu/backend',
    env: {
      NODE_ENV: 'production',
      PORT: 3001,
      DB_HOST: 'localhost',
      DB_PORT: 5432,
      DB_NAME: 'cafeteria',
      DB_USER: 'cafeteria_user',
      DB_PASSWORD: 'change_me',
      JWT_SECRET: 'change_me_to_a_long_random_string',
      JWT_EXPIRES_IN: '30d',
      CORS_ORIGINS: 'https://sorgavasalmadurai.com,https://www.sorgavasalmadurai.com',
      RAZORPAY_KEY_ID: '',
      RAZORPAY_KEY_SECRET: '',
      RAZORPAY_WEBHOOK_SECRET: '',
      RAZORPAY_LIVE_KEY_ID: '',
      RAZORPAY_LIVE_KEY_SECRET: '',
      SES_SMTP_HOST: 'email-smtp.us-east-1.amazonaws.com',
      SES_SMTP_PORT: '587',
      SES_SMTP_USER: '',
      SES_SMTP_PASS: '',
      SES_FROM_EMAIL: 'noreply@example.com',
      RESEND_API_KEY: '',
      RESEND_FROM_EMAIL: 'noreply@example.com',
      MSG91_API_KEY: '',
      MSG91_TEMPLATE_ID: '',
      MSG91_WIDGET_ID: ''
    }
  }]
};
