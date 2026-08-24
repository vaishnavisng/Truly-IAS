/**
 * SecureID API Client
 */
const API = {
  baseUrl: '/api',

  async request(endpoint, options = {}) {
    const url = `${this.baseUrl}${endpoint}`;
    const defaultHeaders = {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    };

    const config = {
      ...options,
      headers: {
        ...defaultHeaders,
        ...(options.headers || {})
      }
    };

    if (config.body && typeof config.body === 'object') {
      config.body = JSON.stringify(config.body);
    }

    try {
      const response = await fetch(url, config);
      const data = await response.json().catch(() => ({}));
      return {
        ok: response.ok,
        status: response.status,
        data
      };
    } catch (err) {
      console.error(`API Error on [${options.method || 'GET'} ${endpoint}]:`, err);
      return {
        ok: false,
        status: 0,
        data: { message: 'Network or server connection failed.' }
      };
    }
  },

  // Registration Journey
  register(userData) {
    return this.request('/register', { method: 'POST', body: userData });
  },

  verifyEmailOtp(challengeId, otp, userId) {
    return this.request('/verify-email-otp', { method: 'POST', body: { challengeId, otp, userId } });
  },

  sendSmsOtp(userId, mobileNumber) {
    return this.request('/send-sms-otp', { method: 'POST', body: { userId, mobileNumber } });
  },

  verifySmsOtp(challengeId, otp, userId) {
    return this.request('/verify-sms-otp', { method: 'POST', body: { challengeId, otp, userId } });
  },

  setupAuthenticator(userId) {
    return this.request('/setup-authenticator', { method: 'POST', body: { userId } });
  },

  verifyAuthenticator(userId, token) {
    return this.request('/verify-authenticator', { method: 'POST', body: { userId, token } });
  },

  completeRegistration(userId, mfaMethod) {
    return this.request('/complete-registration', { method: 'POST', body: { userId, mfaMethod } });
  },

  // Login Journey
  login(identifier, password) {
    return this.request('/login', { method: 'POST', body: { identifier, password } });
  },

  requestLoginMfa(userId, method) {
    return this.request('/request-login-mfa', { method: 'POST', body: { userId, method } });
  },

  verifyLoginOtp(userId, challengeId, otp, method) {
    return this.request('/verify-login-otp', { method: 'POST', body: { userId, challengeId, otp, method } });
  },

  resendOtp(challengeId, userId, channel) {
    return this.request('/resend-otp', { method: 'POST', body: { challengeId, userId, channel } });
  },

  // Session & JWT
  getMe() {
    return this.request('/me', { method: 'GET' });
  },

  logout() {
    return this.request('/logout', { method: 'POST' });
  },

  issueToken() {
    return this.request('/token', { method: 'POST' });
  },

  getProtected(token) {
    return this.request('/protected', {
      method: 'GET',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {}
    });
  },

  // Simulation Helper
  getSimulations() {
    return this.request('/dev/simulations', { method: 'GET' });
  }
};
