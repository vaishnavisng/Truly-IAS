const crypto = require('crypto');
const bcrypt = require('bcryptjs');

// In-Memory storage stores
const users = new Map();
const challenges = new Map();
const sessions = new Map();
const loginAttempts = new Map(); // identifier -> { count, lockedUntil }
const simulatedDispatches = []; // list of simulated SMS / Email events

// Pre-populate a demo user for immediate testing convenience
const demoSalt = bcrypt.genSaltSync(10);
const demoPasswordHash = bcrypt.hashSync('Password@123', demoSalt);

const demoUser = {
  id: 'usr_demo_001',
  fullName: 'Priya Sharma',
  email: 'priya.sharma@email.com',
  mobileNumber: '+91 98765 43210',
  countryCode: '+91',
  passwordHash: demoPasswordHash,
  emailVerified: true,
  mobileVerified: true,
  mfaEnabled: true,
  mfaMethod: 'authenticator', // 'authenticator' | 'sms' | 'email'
  authenticatorSecret: 'JBSWY3DPEHPK3PXP', // standard Base32 secret for demo
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

users.set(demoUser.id, demoUser);
users.set(demoUser.email.toLowerCase(), demoUser);

module.exports = {
  users,
  challenges,
  sessions,
  loginAttempts,
  simulatedDispatches,

  findUserById(id) {
    return users.get(id) || null;
  },

  findUserByEmail(email) {
    if (!email) return null;
    return users.get(email.toLowerCase().trim()) || null;
  },

  findUserByMobile(mobile) {
    if (!mobile) return null;
    const clean = mobile.replace(/[^0-9+]/g, '');
    for (const u of users.values()) {
      if (u.mobileNumber && u.mobileNumber.replace(/[^0-9+]/g, '') === clean) {
        return u;
      }
    }
    return null;
  },

  saveUser(user) {
    users.set(user.id, user);
    users.set(user.email.toLowerCase(), user);
    return user;
  },

  saveChallenge(challenge) {
    challenges.set(challenge.challengeId, challenge);
    return challenge;
  },

  findChallenge(challengeId) {
    return challenges.get(challengeId) || null;
  },

  deleteChallenge(challengeId) {
    challenges.delete(challengeId);
  },

  saveSession(sessionId, sessionData) {
    sessions.set(sessionId, sessionData);
    return sessionData;
  },

  findSession(sessionId) {
    return sessions.get(sessionId) || null;
  },

  deleteSession(sessionId) {
    sessions.delete(sessionId);
  },

  recordSimulatedDispatch(event) {
    simulatedDispatches.unshift({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      ...event
    });
    // Keep max 50 recent events
    if (simulatedDispatches.length > 50) {
      simulatedDispatches.pop();
    }
  }
};
