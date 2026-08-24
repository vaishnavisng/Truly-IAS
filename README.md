# SecureID — Part 1: Registration Journey

This repository contains **Part 1** of the SecureID Identity & Access Management (IAM) assignment.

## 🌟 Part 1 Features

- **Step 1: Registration Form**
  - Full Name, Email, Mobile number with country code, and salted password hashing (bcrypt).
  - Real-time password requirement checklist (8+ chars, 1 uppercase, 1 number, 1 special character).
  - Terms & conditions checkbox.
- **Step 2: Email Verification (OTP)**
  - 6-digit cryptographic server-side OTP generation.
  - HMAC-SHA256 hashed challenge storage.
  - 3-minute expiry countdown timer and 25s resend cooldown.
  - Handles invalid code, remaining attempts counter, and expired states.
- **Step 3: Mobile Verification (SMS OTP)**
  - Simulated SMS OTP dispatch.
  - Attempt limits and wrong code feedback.
  - "Wrong number? Change" link.
- **Step 4: Set Up Multi-Factor Authentication (MFA)**
  - Support for Authenticator App (TOTP with interactive QR code & manual key), SMS, or Email.
  - Verification of TOTP codes using `otplib`.
- **Step 5: Registration Success Screen**
  - Confirmed verification badges: Email verified ✓, Mobile verified ✓, MFA enabled ✓.
- **Developer Simulation Console (⚡)**
  - Bottom drawer showing simulated Email/SMS OTPs with convenient auto-fill buttons for smooth testing.
- **Web & Mobile Viewport Switcher**
  - Toggle between desktop split-screen layout and mobile frame layout.

---

## 🛠️ API Endpoints (Part 1)

```
POST /api/register                # Validate & create account, initiate Email OTP
POST /api/send-email-otp          # Trigger/resend Email OTP
POST /api/verify-email-otp        # Verify Email OTP code
POST /api/send-sms-otp            # Trigger SMS OTP
POST /api/verify-sms-otp          # Verify SMS OTP code
POST /api/setup-authenticator     # Generate TOTP secret & QR code
POST /api/verify-authenticator    # Verify TOTP code and enable MFA
POST /api/complete-registration   # Complete registration with selected MFA method
POST /api/resend-otp              # Universal OTP resend with 25s cooldown
GET  /api/dev/simulations         # Retrieve simulated dispatches for demo testing
```

---

## 🚀 Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Run Locally
```bash
npm start
# or with auto-reload:
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### 3. Run Automated Tests
```bash
npm test
```

---

## 🌐 Deployment to Vercel (Part 1)

```bash
npx vercel
```
Host at: `your-name-secureid-part1.vercel.app` (or `your-name-secureid.vercel.app`).
