const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../server/app');

let server;
let baseUrl;

test.before(async () => {
  return new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(() => {
  if (server) server.close();
});

async function apiRequest(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

test('Part 1: Registration Journey Tests', async (t) => {

  await t.test('1. Server Health Check', async () => {
    const res = await apiRequest('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'ok');
  });

  let testUser = {
    fullName: 'Priya Sharma',
    email: `priya.${Date.now()}@email.com`,
    mobileNumber: '9876543210',
    countryCode: '+91',
    password: 'Password@123'
  };

  let emailChallengeId;
  let registeredUserId;

  await t.test('2. Step 1: Submit Registration Form (Password Hash & Email OTP Challenge)', async () => {
    const res = await apiRequest('/api/register', {
      method: 'POST',
      body: testUser
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.success, true);
    assert.ok(res.data.challenge);
    assert.ok(res.data.challenge.challengeId);
    assert.equal(res.data.challenge.channel, 'email');
    // Ensure raw OTP is not leaked
    assert.equal(res.data.challenge.otp, undefined);

    emailChallengeId = res.data.challenge.challengeId;
    registeredUserId = res.data.userId;
  });

  await t.test('3. Step 2a: Email OTP - Reject Invalid Code with Attempts Counter', async () => {
    const res = await apiRequest('/api/verify-email-otp', {
      method: 'POST',
      body: {
        userId: registeredUserId,
        challengeId: emailChallengeId,
        otp: '000000'
      }
    });

    assert.equal(res.status, 400);
    assert.equal(res.data.success, false);
    assert.equal(res.data.status, 'WRONG_OTP');
    assert.equal(res.data.attemptsLeft, 2);
  });

  await t.test('4. Step 2b: Verify Correct Email OTP via Simulated Dispatch', async () => {
    const simRes = await apiRequest('/api/dev/simulations');
    const emailDispatch = simRes.data.events.find(e => e.challengeId === emailChallengeId);
    assert.ok(emailDispatch);

    const res = await apiRequest('/api/verify-email-otp', {
      method: 'POST',
      body: {
        userId: registeredUserId,
        challengeId: emailChallengeId,
        otp: emailDispatch.otp
      }
    });

    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.status, 'EMAIL_VERIFIED');
  });

  let smsChallengeId;
  await t.test('5. Step 3: Trigger & Verify Mobile SMS OTP', async () => {
    const sendRes = await apiRequest('/api/send-sms-otp', {
      method: 'POST',
      body: { userId: registeredUserId }
    });

    assert.equal(sendRes.status, 200);
    assert.ok(sendRes.data.challenge);
    smsChallengeId = sendRes.data.challenge.challengeId;

    const simRes = await apiRequest('/api/dev/simulations');
    const smsDispatch = simRes.data.events.find(e => e.challengeId === smsChallengeId);
    assert.ok(smsDispatch);

    const verifyRes = await apiRequest('/api/verify-sms-otp', {
      method: 'POST',
      body: {
        userId: registeredUserId,
        challengeId: smsChallengeId,
        otp: smsDispatch.otp
      }
    });

    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.status, 'MOBILE_VERIFIED');
  });

  let authSecret;
  await t.test('6. Step 4: Setup Authenticator App with QR Code', async () => {
    const res = await apiRequest('/api/setup-authenticator', {
      method: 'POST',
      body: { userId: registeredUserId }
    });

    assert.equal(res.status, 200);
    assert.ok(res.data.secret);
    assert.ok(res.data.qrCodeDataUrl);
    authSecret = res.data.secret;
  });

  await t.test('7. Step 4b: Verify TOTP and Complete Registration (MFA Enabled)', async () => {
    const { authenticator } = require('otplib');
    const totpToken = authenticator.generate(authSecret);

    const res = await apiRequest('/api/verify-authenticator', {
      method: 'POST',
      body: {
        userId: registeredUserId,
        token: totpToken
      }
    });

    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.user.mfaEnabled, true);
    assert.equal(res.data.user.emailVerified, true);
    assert.equal(res.data.user.mobileVerified, true);
  });
});
