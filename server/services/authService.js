const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { authenticator } = require('otplib');
const qrcode = require('qrcode');
const config = require('../config');
const db = require('../db');
const OtpService = require('./otpService');

// Configure TOTP window: 1 (allows current + previous 30s interval for generous entry time)
authenticator.options = { window: 1 };

class AuthService {
  /**
   * Password validator (at least 8 chars, 1 uppercase, 1 number, 1 special char)
   */
  static validatePassword(password) {
    if (!password || typeof password !== 'string') return { valid: false, message: 'Password is required' };
    const hasMinLen = password.length >= 8;
    const hasUpper = /[A-Z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[^A-Za-z0-9]/.test(password);

    if (!hasMinLen || !hasUpper || !hasNumber || !hasSpecial) {
      return {
        valid: false,
        message: 'Password must be at least 8 characters long and contain at least 1 uppercase letter, 1 number, and 1 special character.'
      };
    }
    return { valid: true };
  }

  /**
   * Checks if an account is locked out
   */
  static checkLockout(identifier) {
    const key = identifier.toLowerCase().trim();
    const record = db.loginAttempts.get(key);
    if (!record) return { locked: false };

    if (record.lockedUntil && Date.now() < record.lockedUntil) {
      const waitMinutes = Math.ceil((record.lockedUntil - Date.now()) / (60 * 1000));
      return {
        locked: true,
        message: `Account temporarily locked due to multiple failed login attempts. Please try again in ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'}.`,
        waitMinutes
      };
    }

    if (record.lockedUntil && Date.now() >= record.lockedUntil) {
      // Lockout expired, reset
      db.loginAttempts.delete(key);
    }

    return { locked: false };
  }

  /**
   * Records a failed login attempt
   */
  static recordFailedLogin(identifier) {
    const key = identifier.toLowerCase().trim();
    const record = db.loginAttempts.get(key) || { count: 0, lockedUntil: null };
    record.count += 1;

    if (record.count >= config.MAX_LOGIN_ATTEMPTS) {
      record.lockedUntil = Date.now() + config.LOCKOUT_DURATION_MS;
      db.loginAttempts.set(key, record);
      return {
        locked: true,
        message: `Too many failed login attempts. Your account is locked for 15 minutes.`,
        attemptsRemaining: 0
      };
    }

    db.loginAttempts.set(key, record);
    return {
      locked: false,
      attemptsRemaining: config.MAX_LOGIN_ATTEMPTS - record.count
    };
  }

  /**
   * Clears failed login counter on successful login
   */
  static clearFailedLogin(identifier) {
    const key = identifier.toLowerCase().trim();
    db.loginAttempts.delete(key);
  }

  /**
   * Register Step 1: Create user and initiate Email OTP
   */
  static async registerUser({ fullName, email, mobileNumber, countryCode = '+91', password }) {
    if (!fullName || !email || !mobileNumber || !password) {
      return { success: false, status: 400, message: 'All fields are required.' };
    }

    const cleanEmail = email.toLowerCase().trim();
    const cleanMobile = `${countryCode} ${mobileNumber.replace(/[^0-9]/g, '')}`.trim();

    if (db.findUserByEmail(cleanEmail)) {
      return { success: false, status: 409, message: 'An account with this email address already exists.' };
    }

    const passCheck = this.validatePassword(password);
    if (!passCheck.valid) {
      return { success: false, status: 400, message: passCheck.message };
    }

    // Salt and hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
    const newUser = {
      id: userId,
      fullName: fullName.trim(),
      email: cleanEmail,
      mobileNumber: cleanMobile,
      countryCode,
      passwordHash,
      emailVerified: false,
      mobileVerified: false,
      mfaEnabled: false,
      mfaMethod: 'authenticator',
      authenticatorSecret: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    db.saveUser(newUser);

    // Create Email OTP challenge
    const emailChallenge = OtpService.createChallenge({
      userId: newUser.id,
      channel: 'email',
      destination: newUser.email,
      purpose: 'registration_email'
    });

    return {
      success: true,
      status: 201,
      userId: newUser.id,
      email: newUser.email,
      mobileNumber: newUser.mobileNumber,
      challenge: emailChallenge,
      nextStep: 'VERIFY_EMAIL_OTP'
    };
  }

  /**
   * Setup Authenticator App with QR Code
   */
  static async setupAuthenticator(userId) {
    const user = db.findUserById(userId);
    if (!user) {
      return { success: false, status: 404, message: 'User not found.' };
    }

    const secret = authenticator.generateSecret();
    user.tempAuthenticatorSecret = secret;
    db.saveUser(user);

    const otpauthUrl = authenticator.keyuri(user.email, 'SecureID', secret);
    const qrCodeDataUrl = await qrcode.toDataURL(otpauthUrl, {
      margin: 2,
      width: 200,
      color: {
        dark: '#1E293B',
        light: '#FFFFFF'
      }
    });

    return {
      success: true,
      secret,
      qrCodeDataUrl,
      otpauthUrl
    };
  }

  /**
   * Verify TOTP from Authenticator App
   */
  static verifyAuthenticatorCode({ userId, token }) {
    const user = db.findUserById(userId);
    if (!user) {
      return { success: false, message: 'User not found.' };
    }

    const secret = user.authenticatorSecret || user.tempAuthenticatorSecret;
    if (!secret) {
      return { success: false, message: 'Authenticator setup not initiated.' };
    }

    const isValid = authenticator.check(token.toString().trim(), secret);
    if (!isValid) {
      return { success: false, message: 'Invalid authenticator code. Please try again.' };
    }

    // Persist active secret and enable MFA
    user.authenticatorSecret = secret;
    delete user.tempAuthenticatorSecret;
    user.mfaEnabled = true;
    user.mfaMethod = 'authenticator';
    db.saveUser(user);

    return { success: true, message: 'Authenticator verified successfully.' };
  }

  /**
   * User Login: Check credentials and return MFA challenge
   */
  static async login({ identifier, password }) {
    if (!identifier || !password) {
      return { success: false, status: 400, message: 'Email/Username and password are required.' };
    }

    // Check account lockout
    const lockout = this.checkLockout(identifier);
    if (lockout.locked) {
      return { success: false, status: 423, message: lockout.message };
    }

    const user = db.findUserByEmail(identifier) || db.findUserByMobile(identifier);
    if (!user) {
      this.recordFailedLogin(identifier);
      return { success: false, status: 401, message: 'Invalid email or password. Please try again.' };
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      const failStatus = this.recordFailedLogin(identifier);
      if (failStatus.locked) {
        return { success: false, status: 423, message: failStatus.message };
      }
      return {
        success: false,
        status: 401,
        message: 'Invalid email or password. Please try again.',
        attemptsRemaining: failStatus.attemptsRemaining
      };
    }

    // Password valid: reset failed attempts
    this.clearFailedLogin(identifier);

    // Check MFA
    if (user.mfaEnabled) {
      // By default generate Email OTP challenge for login, but also provide SMS and Authenticator options
      const challenge = OtpService.createChallenge({
        userId: user.id,
        channel: 'email',
        destination: user.email,
        purpose: 'login_otp'
      });

      return {
        success: true,
        status: 200,
        mfaRequired: true,
        userId: user.id,
        availableMethods: ['email', 'sms', 'authenticator'],
        selectedMethod: 'email',
        emailMasked: OtpService.maskDestination(user.email, 'email'),
        mobileMasked: OtpService.maskDestination(user.mobileNumber, 'sms'),
        challenge
      };
    }

    // If no MFA configured (rare), create session directly
    const session = this.createSession(user);
    return {
      success: true,
      status: 200,
      mfaRequired: false,
      session,
      user: this.sanitizeUser(user)
    };
  }

  /**
   * Create an authenticated session
   */
  static createSession(user) {
    const sessionId = crypto.randomBytes(32).toString('hex');
    const sessionData = {
      sessionId,
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + config.SESSION_TTL_MS).toISOString()
    };
    db.saveSession(sessionId, sessionData);
    return sessionData;
  }

  /**
   * Issues short-lived JWT token
   */
  static issueJwt(user) {
    const payload = {
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      mfaVerified: true,
      iss: 'SecureID-IAM',
      aud: 'SecureID-Client'
    };

    const token = jwt.sign(payload, config.JWT_SECRET, {
      expiresIn: config.JWT_EXPIRES_IN
    });

    return {
      token,
      tokenType: 'Bearer',
      expiresIn: config.JWT_EXPIRES_IN,
      payload
    };
  }

  /**
   * Verifies Bearer JWT Token
   */
  static verifyJwt(token) {
    try {
      const decoded = jwt.verify(token, config.JWT_SECRET, {
        issuer: 'SecureID-IAM',
        audience: 'SecureID-Client'
      });
      return { valid: true, payload: decoded };
    } catch (err) {
      return { valid: false, error: err.name, message: err.message };
    }
  }

  /**
   * Sanitizes user object for API responses (strip passwordHash, salts, secrets)
   */
  static sanitizeUser(user) {
    if (!user) return null;
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      mobileNumber: user.mobileNumber,
      emailVerified: user.emailVerified,
      mobileVerified: user.mobileVerified,
      mfaEnabled: user.mfaEnabled,
      mfaMethod: user.mfaMethod,
      createdAt: user.createdAt
    };
  }
}

module.exports = AuthService;
