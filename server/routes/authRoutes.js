const express = require('express');
const router = express.Router();
const config = require('../config');
const db = require('../db');
const AuthService = require('../services/authService');
const OtpService = require('../services/otpService');

// Helper to set session cookie
function setSessionCookie(res, sessionId) {
  res.cookie(config.SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: config.SESSION_TTL_MS,
    path: '/'
  });
}

// Middleware: Authenticate Session Cookie
function requireSession(req, res, next) {
  const sessionId = req.cookies[config.SESSION_COOKIE_NAME];
  if (!sessionId) {
    return res.status(401).json({
      success: false,
      error: 'UNAUTHORIZED',
      message: 'No active session found. Please login.'
    });
  }

  const session = db.findSession(sessionId);
  if (!session) {
    res.clearCookie(config.SESSION_COOKIE_NAME);
    return res.status(401).json({
      success: false,
      error: 'SESSION_EXPIRED',
      message: 'Session has expired. Please login again.'
    });
  }

  if (new Date() > new Date(session.expiresAt)) {
    db.deleteSession(sessionId);
    res.clearCookie(config.SESSION_COOKIE_NAME);
    return res.status(401).json({
      success: false,
      error: 'SESSION_EXPIRED',
      message: 'Session has expired. Please login again.'
    });
  }

  const user = db.findUserById(session.userId);
  if (!user) {
    return res.status(401).json({
      success: false,
      error: 'USER_NOT_FOUND',
      message: 'User account not found.'
    });
  }

  req.user = user;
  req.session = session;
  next();
}

// ----------------------------------------------------
// 1. REGISTRATION JOURNEY ENDPOINTS
// ----------------------------------------------------

/**
 * POST /api/register
 * Step 1 of Registration: Validates details, creates user, issues Email OTP
 */
router.post('/register', async (req, res) => {
  try {
    const { fullName, email, mobileNumber, countryCode, password } = req.body;
    const result = await AuthService.registerUser({
      fullName,
      email,
      mobileNumber,
      countryCode,
      password
    });

    if (!result.success) {
      return res.status(result.status).json(result);
    }

    return res.status(201).json(result);
  } catch (err) {
    console.error('Registration error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during registration.' });
  }
});

/**
 * POST /api/send-email-otp
 * Explicitly trigger or re-trigger Email OTP
 */
router.post('/send-email-otp', (req, res) => {
  try {
    const { userId, email } = req.body;
    let targetEmail = email;
    let targetUserId = userId;

    if (userId) {
      const user = db.findUserById(userId);
      if (user) targetEmail = user.email;
    } else if (email) {
      const user = db.findUserByEmail(email);
      if (user) targetUserId = user.id;
    }

    if (!targetEmail) {
      return res.status(400).json({ success: false, message: 'Email or User ID is required.' });
    }

    const challenge = OtpService.createChallenge({
      userId: targetUserId || 'temp_user',
      channel: 'email',
      destination: targetEmail,
      purpose: 'email_verification'
    });

    return res.json({ success: true, challenge });
  } catch (err) {
    console.error('Send Email OTP error:', err);
    return res.status(500).json({ success: false, message: 'Failed to send email OTP.' });
  }
});

/**
 * POST /api/verify-email-otp
 * Step 2 of Registration: Verifies Email OTP
 */
router.post('/verify-email-otp', (req, res) => {
  try {
    const { challengeId, otp, userId } = req.body;
    const verifyResult = OtpService.verifyOtp({ challengeId, otp });

    if (!verifyResult.success) {
      return res.status(400).json(verifyResult);
    }

    // Mark user email as verified
    const resolvedUserId = verifyResult.userId || userId;
    const user = db.findUserById(resolvedUserId);
    if (user) {
      user.emailVerified = true;
      user.updatedAt = new Date().toISOString();
      db.saveUser(user);
    }

    return res.json({
      success: true,
      status: 'EMAIL_VERIFIED',
      message: 'Email address verified successfully.',
      userId: resolvedUserId,
      nextStep: 'SMS_VERIFICATION'
    });
  } catch (err) {
    console.error('Verify Email OTP error:', err);
    return res.status(500).json({ success: false, message: 'Error verifying email OTP.' });
  }
});

/**
 * POST /api/send-sms-otp
 * Step 3 of Registration: Trigger SMS OTP
 */
router.post('/send-sms-otp', (req, res) => {
  try {
    const { userId, mobileNumber } = req.body;
    let targetMobile = mobileNumber;
    let targetUserId = userId;

    if (userId) {
      const user = db.findUserById(userId);
      if (user && user.mobileNumber) {
        targetMobile = user.mobileNumber;
      }
    }

    if (!targetMobile) {
      return res.status(400).json({ success: false, message: 'Mobile number or User ID is required.' });
    }

    const challenge = OtpService.createChallenge({
      userId: targetUserId || 'temp_user',
      channel: 'sms',
      destination: targetMobile,
      purpose: 'registration_sms'
    });

    return res.json({
      success: true,
      challenge,
      mobileNumber: targetMobile
    });
  } catch (err) {
    console.error('Send SMS OTP error:', err);
    return res.status(500).json({ success: false, message: 'Failed to send SMS OTP.' });
  }
});

/**
 * POST /api/verify-sms-otp
 * Step 3b of Registration: Verifies SMS OTP
 */
router.post('/verify-sms-otp', (req, res) => {
  try {
    const { challengeId, otp, userId } = req.body;
    const verifyResult = OtpService.verifyOtp({ challengeId, otp });

    if (!verifyResult.success) {
      return res.status(400).json(verifyResult);
    }

    const resolvedUserId = verifyResult.userId || userId;
    const user = db.findUserById(resolvedUserId);
    if (user) {
      user.mobileVerified = true;
      user.updatedAt = new Date().toISOString();
      db.saveUser(user);
    }

    return res.json({
      success: true,
      status: 'MOBILE_VERIFIED',
      message: 'Mobile number verified successfully.',
      userId: resolvedUserId,
      nextStep: 'SETUP_MFA'
    });
  } catch (err) {
    console.error('Verify SMS OTP error:', err);
    return res.status(500).json({ success: false, message: 'Error verifying SMS OTP.' });
  }
});

/**
 * POST /api/setup-authenticator
 * Step 4 of Registration: Generates TOTP secret and QR code
 */
router.post('/setup-authenticator', async (req, res) => {
  try {
    const { userId } = req.body;
    if (!userId) {
      return res.status(400).json({ success: false, message: 'User ID is required.' });
    }

    const result = await AuthService.setupAuthenticator(userId);
    if (!result.success) {
      return res.status(result.status || 400).json(result);
    }

    return res.json(result);
  } catch (err) {
    console.error('Setup Authenticator error:', err);
    return res.status(500).json({ success: false, message: 'Failed to generate Authenticator QR code.' });
  }
});

/**
 * POST /api/verify-authenticator
 * Step 4b of Registration: Verifies TOTP code and marks MFA enabled
 */
router.post('/verify-authenticator', (req, res) => {
  try {
    const { userId, token } = req.body;
    if (!userId || !token) {
      return res.status(400).json({ success: false, message: 'User ID and authenticator token are required.' });
    }

    const result = AuthService.verifyAuthenticatorCode({ userId, token });
    if (!result.success) {
      return res.status(400).json(result);
    }

    const user = db.findUserById(userId);

    return res.json({
      success: true,
      message: 'MFA successfully enabled!',
      user: AuthService.sanitizeUser(user),
      nextStep: 'REGISTRATION_SUCCESS'
    });
  } catch (err) {
    console.error('Verify Authenticator error:', err);
    return res.status(500).json({ success: false, message: 'Error verifying authenticator.' });
  }
});

/**
 * POST /api/complete-registration
 * Completes registration and marks MFA as enabled (supports SMS/Email MFA methods as well)
 */
router.post('/complete-registration', (req, res) => {
  try {
    const { userId, mfaMethod = 'sms' } = req.body;
    const user = db.findUserById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    user.mfaEnabled = true;
    user.mfaMethod = mfaMethod;
    user.updatedAt = new Date().toISOString();
    db.saveUser(user);

    return res.json({
      success: true,
      message: 'Registration completed successfully.',
      user: AuthService.sanitizeUser(user)
    });
  } catch (err) {
    console.error('Complete Registration error:', err);
    return res.status(500).json({ success: false, message: 'Error completing registration.' });
  }
});

// ----------------------------------------------------
// 2. LOGIN JOURNEY ENDPOINTS
// ----------------------------------------------------

/**
 * POST /api/login
 * Step 1 of Login: Checks credentials, triggers MFA challenge or creates session
 */
router.post('/login', async (req, res) => {
  try {
    const { identifier, password } = req.body;
    const result = await AuthService.login({ identifier, password });

    if (!result.success) {
      return res.status(result.status).json(result);
    }

    // If MFA is not required (or already verified), set session cookie
    if (!result.mfaRequired && result.session) {
      setSessionCookie(res, result.session.sessionId);
    }

    return res.status(200).json(result);
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during login.' });
  }
});

/**
 * POST /api/request-login-mfa
 * Switches or re-triggers specific MFA method during login (Email, SMS, or Authenticator)
 */
router.post('/request-login-mfa', (req, res) => {
  try {
    const { userId, method } = req.body;
    const user = db.findUserById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (method === 'authenticator') {
      return res.json({
        success: true,
        method: 'authenticator',
        message: 'Enter the code from your authenticator app.'
      });
    }

    const isSms = method === 'sms';
    const channel = isSms ? 'sms' : 'email';
    const destination = isSms ? user.mobileNumber : user.email;

    const challenge = OtpService.createChallenge({
      userId: user.id,
      channel,
      destination,
      purpose: 'login_otp'
    });

    return res.json({
      success: true,
      method,
      challenge,
      destinationMasked: OtpService.maskDestination(destination, channel)
    });
  } catch (err) {
    console.error('Request Login MFA error:', err);
    return res.status(500).json({ success: false, message: 'Failed to initiate MFA challenge.' });
  }
});

/**
 * POST /api/verify-login-otp
 * Step 2 of Login: Verifies OTP / Authenticator code and creates authenticated session
 */
router.post('/verify-login-otp', (req, res) => {
  try {
    const { userId, challengeId, otp, method = 'email' } = req.body;
    const user = db.findUserById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }

    if (method === 'authenticator') {
      const authResult = AuthService.verifyAuthenticatorCode({ userId, token: otp });
      if (!authResult.success) {
        return res.status(400).json({
          success: false,
          status: 'WRONG_OTP',
          message: 'Invalid code. Please try again.'
        });
      }
    } else {
      const verifyResult = OtpService.verifyOtp({ challengeId, otp });
      if (!verifyResult.success) {
        return res.status(400).json(verifyResult);
      }
    }

    // OTP verified successfully: Create Session
    const session = AuthService.createSession(user);
    setSessionCookie(res, session.sessionId);

    return res.json({
      success: true,
      message: 'Login successful. Welcome back!',
      user: AuthService.sanitizeUser(user),
      session: {
        sessionId: session.sessionId,
        expiresAt: session.expiresAt
      }
    });
  } catch (err) {
    console.error('Verify Login OTP error:', err);
    return res.status(500).json({ success: false, message: 'Error verifying login code.' });
  }
});

/**
 * POST /api/resend-otp
 * Universal OTP Resend endpoint respecting 25s cooldown
 */
router.post('/resend-otp', (req, res) => {
  try {
    const { challengeId, userId, channel } = req.body;
    if (!challengeId && !userId) {
      return res.status(400).json({ success: false, message: 'Challenge ID or User ID is required.' });
    }

    const result = OtpService.resendOtp({ challengeId, userId, channel });
    if (!result.success) {
      return res.status(400).json(result);
    }

    return res.json(result);
  } catch (err) {
    console.error('Resend OTP error:', err);
    return res.status(500).json({ success: false, message: 'Error resending OTP.' });
  }
});

// ----------------------------------------------------
// 3. SESSION & JWT ENDPOINTS
// ----------------------------------------------------

/**
 * GET /api/me
 * Returns the currently authenticated user based on session cookie
 */
router.get('/me', requireSession, (req, res) => {
  return res.json({
    success: true,
    user: AuthService.sanitizeUser(req.user),
    session: {
      sessionId: req.session.sessionId,
      createdAt: req.session.createdAt,
      expiresAt: req.session.expiresAt
    }
  });
});

/**
 * POST /api/logout
 * Destroys server-side session and clears cookie
 */
router.post('/logout', (req, res) => {
  const sessionId = req.cookies[config.SESSION_COOKIE_NAME];
  if (sessionId) {
    db.deleteSession(sessionId);
  }
  res.clearCookie(config.SESSION_COOKIE_NAME, { path: '/' });
  return res.json({
    success: true,
    message: 'Logged out successfully.'
  });
});

/**
 * POST /api/token
 * Issues short-lived JWT token for an active session
 */
router.post('/token', requireSession, (req, res) => {
  try {
    const jwtData = AuthService.issueJwt(req.user);
    return res.json({
      success: true,
      ...jwtData
    });
  } catch (err) {
    console.error('JWT generation error:', err);
    return res.status(500).json({ success: false, message: 'Failed to issue JWT token.' });
  }
});

/**
 * GET /api/protected
 * Validates Authorization: Bearer <JWT> header
 */
router.get('/protected', (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'MISSING_BEARER_TOKEN',
      message: 'Authorization header with Bearer token is required.'
    });
  }

  const token = authHeader.split(' ')[1];
  const verification = AuthService.verifyJwt(token);

  if (!verification.valid) {
    return res.status(401).json({
      success: false,
      error: 'INVALID_OR_EXPIRED_JWT',
      message: `JWT validation failed: ${verification.message}`
    });
  }

  const user = db.findUserById(verification.payload.sub);

  return res.json({
    success: true,
    message: 'Access granted to protected IAM resource!',
    tokenPayload: verification.payload,
    user: AuthService.sanitizeUser(user),
    serverTime: new Date().toISOString()
  });
});

// ----------------------------------------------------
// 4. DEVELOPER & DEMO SIMULATION HELPER
// ----------------------------------------------------

/**
 * GET /api/dev/simulations
 * Returns recent simulated email/SMS dispatches for visual demo testing
 */
router.get('/dev/simulations', (req, res) => {
  return res.json({
    success: true,
    events: db.simulatedDispatches
  });
});

module.exports = router;
