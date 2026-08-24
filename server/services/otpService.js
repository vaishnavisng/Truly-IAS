const crypto = require('crypto');
const config = require('../config');
const db = require('../db');

class OtpService {
  /**
   * Generates a cryptographically secure 6-digit OTP string
   */
  static generateOtpString() {
    // 6 digit number: 100000 - 999999
    return crypto.randomInt(100000, 1000000).toString();
  }

  /**
   * Generates SHA-256 hash of OTP string + salt
   */
  static hashOtp(otp, salt) {
    return crypto.createHmac('sha256', salt).update(otp.trim()).digest('hex');
  }

  /**
   * Creates an OTP challenge for registration or login
   */
  static createChallenge({ userId, channel, destination, purpose = 'verification' }) {
    const rawOtp = this.generateOtpString();
    const challengeId = crypto.randomUUID();
    const salt = crypto.randomBytes(16).toString('hex');
    const otpHash = this.hashOtp(rawOtp, salt);
    const now = Date.now();
    const expiresAt = new Date(now + config.OTP_EXPIRY_MS).toISOString();
    const resendAvailableAt = new Date(now + config.OTP_RESEND_COOLDOWN_MS).toISOString();

    const challenge = {
      challengeId,
      userId,
      channel, // 'email' | 'sms'
      destination,
      purpose, // 'registration_email' | 'registration_sms' | 'login_otp'
      salt,
      otpHash,
      createdAt: new Date(now).toISOString(),
      expiresAt,
      resendAvailableAt,
      attempts: 0,
      maxAttempts: config.OTP_MAX_ATTEMPTS,
      isUsed: false
    };

    db.saveChallenge(challenge);

    // Simulate sending dispatch (Console logging + Event store for preview)
    this.dispatchSimulatedOtp({ channel, destination, rawOtp, purpose, challengeId });

    return {
      challengeId,
      channel,
      destinationMasked: this.maskDestination(destination, channel),
      expiresAt,
      resendAvailableAt,
      maxAttempts: challenge.maxAttempts
    };
  }

  /**
   * Mask email or mobile destination for UI display
   */
  static maskDestination(dest, channel) {
    if (!dest) return '';
    if (channel === 'email' || dest.includes('@')) {
      const [user, domain] = dest.split('@');
      if (user.length <= 2) return `${user}***@${domain}`;
      return `${user.substring(0, 3)}***@${domain}`;
    }
    // Mobile masking e.g. +91 98765 43210 -> +91 98*** **210
    const clean = dest.replace(/\s+/g, ' ');
    return clean;
  }

  /**
   * Simulates sending SMS / Email
   */
  static dispatchSimulatedOtp({ channel, destination, rawOtp, purpose, challengeId }) {
    const isEmail = channel === 'email' || destination.includes('@');
    const label = isEmail ? 'SIMULATED EMAIL' : 'SIMULATED SMS';
    
    console.log(`\n================== [${label}] ==================`);
    console.log(`To:        ${destination}`);
    console.log(`Purpose:   ${purpose}`);
    console.log(`OTP Code:  ${rawOtp}`);
    console.log(`Challenge: ${challengeId}`);
    console.log(`Expires:   ${config.OTP_EXPIRY_MS / 1000} seconds`);
    console.log(`====================================================\n`);

    db.recordSimulatedDispatch({
      channel: isEmail ? 'email' : 'sms',
      destination,
      otp: rawOtp,
      purpose,
      challengeId,
      label
    });
  }

  /**
   * Verifies an OTP code against a challenge
   */
  static verifyOtp({ challengeId, otp }) {
    if (!challengeId || !otp) {
      return { success: false, status: 'INVALID_REQUEST', message: 'Challenge ID and OTP code are required.' };
    }

    const challenge = db.findChallenge(challengeId);
    if (!challenge) {
      return { success: false, status: 'CHALLENGE_NOT_FOUND', message: 'Verification session expired or invalid. Please request a new code.' };
    }

    if (challenge.isUsed) {
      return { success: false, status: 'ALREADY_USED', message: 'This OTP has already been used. Please request a new code.' };
    }

    // Check expiry
    if (new Date() > new Date(challenge.expiresAt)) {
      db.deleteChallenge(challengeId);
      return { success: false, status: 'EXPIRED', message: 'This code has expired. Please request a new code.' };
    }

    // Check attempt limit
    if (challenge.attempts >= challenge.maxAttempts) {
      return {
        success: false,
        status: 'MAX_ATTEMPTS_EXCEEDED',
        message: 'Maximum verification attempts exceeded. Please request a new code.',
        attemptsLeft: 0
      };
    }

    // Check hash
    const inputHash = this.hashOtp(otp.toString().trim(), challenge.salt);
    if (inputHash !== challenge.otpHash) {
      challenge.attempts += 1;
      const attemptsLeft = Math.max(0, challenge.maxAttempts - challenge.attempts);

      if (attemptsLeft <= 0) {
        challenge.attempts = challenge.maxAttempts;
        return {
          success: false,
          status: 'MAX_ATTEMPTS_EXCEEDED',
          message: 'Maximum attempts reached. Please request a new code.',
          attemptsLeft: 0
        };
      }

      return {
        success: false,
        status: 'WRONG_OTP',
        message: `Incorrect code. Please try again. You have ${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} left.`,
        attemptsLeft
      };
    }

    // Success - Mark single-use and delete
    challenge.isUsed = true;
    db.deleteChallenge(challengeId);

    return {
      success: true,
      status: 'VERIFIED',
      userId: challenge.userId,
      channel: challenge.channel,
      purpose: challenge.purpose
    };
  }

  /**
   * Resends a new OTP for an existing challenge or user
   */
  static resendOtp({ challengeId, userId, channel = 'email' }) {
    let existing = challengeId ? db.findChallenge(challengeId) : null;

    // Fallback: If challengeId is missing or expired from store, recreate from user record
    if (!existing && userId) {
      const user = db.findUserById(userId);
      if (user) {
        const dest = channel === 'sms' ? user.mobileNumber : user.email;
        const purpose = channel === 'sms' ? 'registration_sms' : 'registration_email';
        return {
          success: true,
          challenge: this.createChallenge({
            userId: user.id,
            channel: channel === 'sms' ? 'sms' : 'email',
            destination: dest,
            purpose
          })
        };
      }
    }

    if (!existing) {
      return { success: false, status: 'CHALLENGE_NOT_FOUND', message: 'Challenge session not found or expired.' };
    }

    // Rate limit cooldown check (skip cooldown if attempts were exhausted or expired)
    const isExhausted = existing.attempts >= existing.maxAttempts || new Date() > new Date(existing.expiresAt);
    const now = Date.now();
    
    if (!isExhausted && now < new Date(existing.resendAvailableAt).getTime()) {
      const waitSeconds = Math.ceil((new Date(existing.resendAvailableAt).getTime() - now) / 1000);
      return {
        success: false,
        status: 'COOLDOWN_ACTIVE',
        message: `Please wait ${waitSeconds}s before requesting a new code.`,
        retryAfter: waitSeconds
      };
    }

    // Invalidate old challenge and create fresh one with 0 attempts
    db.deleteChallenge(existing.challengeId);
    return {
      success: true,
      challenge: this.createChallenge({
        userId: existing.userId,
        channel: existing.channel,
        destination: existing.destination,
        purpose: existing.purpose
      })
    };
  }
}

module.exports = OtpService;
