const path = require('path');
require('dotenv').config();

module.exports = {
  PORT: process.env.PORT || 3000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  JWT_SECRET: process.env.JWT_SECRET || 'secureid_super_secret_jwt_key_2024_secure_and_reliable',
  JWT_EXPIRES_IN: '15m',
  SESSION_COOKIE_NAME: 'secureid_session',
  SESSION_SECRET: process.env.SESSION_SECRET || 'secureid_session_secret_cookie_hash_9876',
  SESSION_TTL_MS: 1000 * 60 * 60 * 24, // 24 hours
  OTP_EXPIRY_MS: 3 * 60 * 1000, // 3 minutes
  OTP_RESEND_COOLDOWN_MS: 10 * 1000, // 10 seconds (responsive fast resend)
  OTP_MAX_ATTEMPTS: 3,
  MAX_LOGIN_ATTEMPTS: 5,
  LOCKOUT_DURATION_MS: 15 * 60 * 1000 // 15 minutes
};
