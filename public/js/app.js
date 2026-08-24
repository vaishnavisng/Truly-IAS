/**
 * SecureID IAM - Part 1: Registration Journey State Machine
 * Matches Figma Registration Flow Screens
 */

window.App = {
  currentScreen: 'register_details',
  activeChallenge: null,
  activeUserId: null,
  totpInterval: null,

  async init() {
    this.initViewportSwitch();
    this.initPasswordValidation();
    this.initOtpControllers();
    this.initForms();

    this.showScreen('register_details');
    DevDrawer.init();
  },

  initViewportSwitch() {
    const webBtn = document.getElementById('viewWebBtn');
    const mobileBtn = document.getElementById('viewMobileBtn');
    const appWrapper = document.getElementById('appWrapper');

    if (webBtn && mobileBtn && appWrapper) {
      webBtn.addEventListener('click', () => {
        webBtn.classList.add('active');
        mobileBtn.classList.remove('active');
        appWrapper.className = 'web-mode';
      });

      mobileBtn.addEventListener('click', () => {
        mobileBtn.classList.add('active');
        webBtn.classList.remove('active');
        appWrapper.className = 'mobile-mode';
      });
    }
  },

  showScreen(screenId, labelOverride = null) {
    this.currentScreen = screenId;
    document.querySelectorAll('.auth-screen').forEach(screen => {
      screen.style.display = 'none';
    });

    const target = document.getElementById(`screen_${screenId}`);
    if (target) {
      target.style.display = 'block';
    }

    this.clearAlerts();
    this.updateStepperAndHeader(screenId, labelOverride);

    setTimeout(() => {
      if (target) {
        const firstInput = target.querySelector('input:not([type=hidden])');
        if (firstInput) firstInput.focus();
      }
    }, 50);
  },

  updateStepperAndHeader(screenId, labelOverride) {
    const labelEl = document.getElementById('cardScreenLabel');

    const configMap = {
      'register_details': { step: 1, label: '' },
      'register_email_otp': { step: 2, label: '2. Email Verification - OTP' },
      'register_sms_otp': { step: 3, label: '3. Mobile Verification - OTP' },
      'register_mfa_select': { step: 4, label: '4. Set up MFA' },
      'register_authenticator_qr': { step: 4, label: '5. Authenticator Setup' },
      'register_mfa_verify': { step: 4, label: '6. MFA Verification' },
      'register_success': { step: 5, label: '7. Registration Success' }
    };

    const conf = configMap[screenId] || { step: 1, label: '' };
    if (labelEl) {
      labelEl.innerText = labelOverride || conf.label;
    }

    const currentStep = conf.step;
    for (let i = 1; i <= 4; i++) {
      const item = document.getElementById(`stepItem_${i}`);
      const line = document.getElementById(`stepLine_${i}`);

      if (item) {
        item.classList.remove('active', 'completed');
        if (i === currentStep) {
          item.classList.add('active');
        } else if (i < currentStep || currentStep === 5) {
          item.classList.add('completed');
        }
      }

      if (line) {
        line.classList.remove('completed');
        if (i < currentStep || currentStep === 5) {
          line.classList.add('completed');
        }
      }
    }
  },

  initPasswordValidation() {
    const passwordInput = document.getElementById('regPassword');
    if (!passwordInput) return;

    const reqLength = document.getElementById('req_length');
    const reqUpper = document.getElementById('req_upper');
    const reqNumber = document.getElementById('req_number');
    const reqSpecial = document.getElementById('req_special');

    const updateCheck = (el, valid) => {
      if (!el) return;
      if (valid) {
        el.classList.add('valid');
        el.querySelector('.criteria-icon').innerHTML = `
          <svg viewBox="0 0 20 20"><path d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"/></svg>
        `;
      } else {
        el.classList.remove('valid');
        el.querySelector('.criteria-icon').innerHTML = `
          <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="4"/></svg>
        `;
      }
    };

    passwordInput.addEventListener('input', () => {
      const val = passwordInput.value;
      updateCheck(reqLength, val.length >= 8);
      updateCheck(reqUpper, /[A-Z]/.test(val));
      updateCheck(reqNumber, /[0-9]/.test(val));
      updateCheck(reqSpecial, /[^A-Za-z0-9]/.test(val));
    });
  },

  initOtpControllers() {
    this.regEmailOtp = new OtpInputController({
      containerId: 'regEmailOtpContainer',
      onComplete: (code) => this.handleVerifyRegisterEmailOtp(code),
      onExpire: () => this.handleEmailOtpExpired()
    });

    this.regSmsOtp = new OtpInputController({
      containerId: 'regSmsOtpContainer',
      onComplete: (code) => this.handleVerifyRegisterSmsOtp(code),
      onExpire: () => this.handleSmsOtpExpired()
    });

    this.regAuthTotp = new OtpInputController({
      containerId: 'regAuthTotpContainer',
      onComplete: (code) => this.handleVerifyRegisterAuthenticator(code)
    });
  },

  autoFillOtp(code) {
    if (this.currentScreen === 'register_email_otp') {
      this.regEmailOtp.setValue(code);
    } else if (this.currentScreen === 'register_sms_otp') {
      this.regSmsOtp.setValue(code);
    } else if (this.currentScreen === 'register_mfa_verify') {
      this.regAuthTotp.setValue(code);
    }
  },

  clearAlerts() {
    const wrongEmail = document.getElementById('regEmailWrongBanner');
    const wrongSms = document.getElementById('regSmsWrongBanner');
    const wrongAuth = document.getElementById('regAuthWrongBanner');

    if (wrongEmail) wrongEmail.style.display = 'none';
    if (wrongSms) wrongSms.style.display = 'none';
    if (wrongAuth) wrongAuth.style.display = 'none';

    const emailIcon = document.getElementById('regEmailIcon');
    if (emailIcon) emailIcon.className = 'screen-icon';

    if (this.regEmailOtp) this.regEmailOtp.setError(false);
    if (this.regSmsOtp) this.regSmsOtp.setError(false);
    if (this.regAuthTotp) this.regAuthTotp.setError(false);
  },

  initForms() {
    // Eye toggle
    document.querySelectorAll('.toggle-password-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const targetId = btn.getAttribute('data-target');
        const input = document.getElementById(targetId);
        if (input) {
          if (input.type === 'password') {
            input.type = 'text';
            btn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zm0 12.5c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>`;
          } else {
            input.type = 'password';
            btn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78l3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z"/></svg>`;
          }
        }
      });
    });

    // Clear inline field errors
    const clearFormErrors = () => {
      document.querySelectorAll('.field-error').forEach(el => {
        el.innerText = '';
        el.classList.remove('active');
      });
      document.querySelectorAll('.form-input').forEach(el => {
        el.classList.remove('input-error');
      });
    };

    const setFieldError = (fieldId, errorId, msg) => {
      const field = document.getElementById(fieldId);
      const errEl = document.getElementById(errorId);
      if (field) field.classList.add('input-error');
      if (errEl) {
        errEl.innerText = msg;
        errEl.classList.add('active');
      }
    };

    // Remove errors on input
    ['regFullName', 'regEmail', 'regMobile', 'regPassword'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', () => {
          el.classList.remove('input-error');
          const errEl = el.closest('.form-group')?.querySelector('.field-error');
          if (errEl) {
            errEl.innerText = '';
            errEl.classList.remove('active');
          }
        });
      }
    });

    const regTermsEl = document.getElementById('regTerms');
    if (regTermsEl) {
      regTermsEl.addEventListener('change', () => {
        const errTerms = document.getElementById('errTerms');
        if (errTerms) {
          errTerms.innerText = '';
          errTerms.classList.remove('active');
        }
      });
    }

    // 1. Submit Registration Form
    const regForm = document.getElementById('registerForm');
    if (regForm) {
      regForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearFormErrors();

        const fullName = document.getElementById('regFullName').value.trim();
        const email = document.getElementById('regEmail').value.trim();
        const countryCode = document.getElementById('regCountryCode').value;
        const mobileNumber = document.getElementById('regMobile').value.trim();
        const password = document.getElementById('regPassword').value;
        const terms = document.getElementById('regTerms').checked;

        if (!terms) {
          setFieldError('regTerms', 'errTerms', 'Please agree to the Terms & Conditions and Privacy Policy.');
          return;
        }

        const btn = document.getElementById('btnCreateAccount');
        btn.disabled = true;
        btn.innerHTML = 'Creating Account...';

        const res = await API.register({ fullName, email, mobileNumber, countryCode, password });
        btn.disabled = false;
        btn.innerHTML = 'Create Account';

        if (!res.ok) {
          const msg = res.data?.message || 'Registration failed.';
          const lower = msg.toLowerCase();
          if (lower.includes('email')) {
            setFieldError('regEmail', 'errEmail', msg);
          } else if (lower.includes('mobile') || lower.includes('phone')) {
            setFieldError('regMobile', 'errMobile', msg);
          } else if (lower.includes('password')) {
            setFieldError('regPassword', 'errPassword', msg);
          } else if (lower.includes('name')) {
            setFieldError('regFullName', 'errFullName', msg);
          } else {
            setFieldError('regEmail', 'errEmail', msg);
          }
          return;
        }

        this.activeUserId = res.data.userId;
        this.activeChallenge = res.data.challenge;

        document.getElementById('regEmailDisplay').innerText = res.data.email;
        this.resetEmailOtpScreen();
        this.showScreen('register_email_otp');
      });
    }

    // Resend Email OTP
    const btnResendEmail = document.getElementById('btnResendRegEmailOtp');
    if (btnResendEmail) {
      btnResendEmail.addEventListener('click', () => this.resendEmailOtp());
    }

    const btnResendExpiredEmail = document.getElementById('btnResendExpiredEmailOtp');
    if (btnResendExpiredEmail) {
      btnResendExpiredEmail.addEventListener('click', () => this.resendEmailOtp());
    }

    // Resend SMS OTP
    const btnResendSms = document.getElementById('btnResendRegSmsOtp');
    if (btnResendSms) {
      btnResendSms.addEventListener('click', () => this.resendSmsOtp());
    }

    const btnResendMaxAttemptsSms = document.getElementById('btnResendMaxAttemptsSmsOtp');
    if (btnResendMaxAttemptsSms) {
      btnResendMaxAttemptsSms.addEventListener('click', () => this.resendSmsOtp());
    }

    // Toggle Secret key display
    const btnToggleSecret = document.getElementById('btnToggleSecretKey');
    if (btnToggleSecret) {
      btnToggleSecret.addEventListener('click', (e) => {
        e.preventDefault();
        const keyBox = document.getElementById('secretKeyBox');
        if (keyBox) {
          keyBox.style.display = keyBox.style.display === 'none' ? 'flex' : 'none';
        }
      });
    }

    // Copy secret key
    const btnCopySecret = document.getElementById('btnCopySecretKey');
    if (btnCopySecret) {
      btnCopySecret.addEventListener('click', () => {
        const secret = document.getElementById('authenticatorSecretKey').innerText;
        navigator.clipboard.writeText(secret).then(() => {
          btnCopySecret.innerText = 'Copied!';
          setTimeout(() => btnCopySecret.innerText = 'Copy Key', 2000);
        });
      });
    }

    // MFA selection continue
    const btnContinueMfa = document.getElementById('btnContinueRegMfaChoice');
    if (btnContinueMfa) {
      btnContinueMfa.addEventListener('click', async () => {
        const selected = document.querySelector('input[name="regMfaOption"]:checked');
        const method = selected ? selected.value : 'authenticator';

        if (method === 'authenticator') {
          const res = await API.setupAuthenticator(this.activeUserId);
          if (res.ok) {
            document.getElementById('qrCodeImage').src = res.data.qrCodeDataUrl;
            document.getElementById('authenticatorSecretKey').innerText = res.data.secret;
            this.startTotpTimer();
            this.showScreen('register_authenticator_qr');
          }
        } else {
          const res = await API.completeRegistration(this.activeUserId, method);
          if (res.ok) {
            this.showScreen('register_success');
          }
        }
      });
    }
  },

  resetEmailOtpScreen() {
    const normalTimers = document.getElementById('regEmailNormalTimers');
    const expiredAction = document.getElementById('regEmailExpiredAction');
    const wrongBanner = document.getElementById('regEmailWrongBanner');
    if (normalTimers) normalTimers.style.display = 'block';
    if (expiredAction) expiredAction.style.display = 'none';
    if (wrongBanner) {
      wrongBanner.innerHTML = `<div>Incorrect code. Please try again.</div><div>You have <span id="regEmailAttemptsLeft">2</span> attempts left.</div>`;
      wrongBanner.style.display = 'none';
    }
    const icon = document.getElementById('regEmailIcon');
    if (icon) icon.className = 'screen-icon';

    this.regEmailOtp.clear();
    if (this.activeChallenge) {
      this.regEmailOtp.startTimers({
        expiresAt: this.activeChallenge.expiresAt,
        resendAvailableAt: this.activeChallenge.resendAvailableAt,
        expiryTimerElementId: 'regEmailExpiryTimer',
        resendButtonElementId: 'btnResendRegEmailOtp'
      });
    }
  },

  handleEmailOtpExpired() {
    document.getElementById('regEmailNormalTimers').style.display = 'none';
    document.getElementById('regEmailExpiredAction').style.display = 'block';
  },

  async resendEmailOtp() {
    const challengeId = this.activeChallenge ? this.activeChallenge.challengeId : null;
    const res = await API.resendOtp(challengeId, this.activeUserId, 'email');
    if (res.ok && res.data.challenge) {
      this.activeChallenge = res.data.challenge;
      this.resetEmailOtpScreen();
      this.updateStepperAndHeader('register_email_otp', '2. Email Verification - OTP');
      DevDrawer.showToast('New Email verification code sent!', 'success');
    } else {
      DevDrawer.showToast(res.data?.message || 'Failed to resend code.', 'error');
    }
  },

  resetSmsOtpScreen() {
    const normalTimers = document.getElementById('regSmsNormalTimers');
    const maxAttempts = document.getElementById('regSmsMaxAttemptsAction');
    const wrongBanner = document.getElementById('regSmsWrongBanner');
    if (normalTimers) normalTimers.style.display = 'block';
    if (maxAttempts) maxAttempts.style.display = 'none';
    if (wrongBanner) {
      wrongBanner.innerHTML = `<div>Incorrect code. Please try again.</div><div>You have <span id="regSmsAttemptsLeft">2</span> attempts left.</div>`;
      wrongBanner.style.display = 'none';
    }
    this.regSmsOtp.clear();
    if (this.activeChallenge) {
      this.regSmsOtp.startTimers({
        expiresAt: this.activeChallenge.expiresAt,
        resendAvailableAt: this.activeChallenge.resendAvailableAt,
        expiryTimerElementId: 'regSmsExpiryTimer',
        resendButtonElementId: 'btnResendRegSmsOtp'
      });
    }
  },

  handleSmsOtpExpired() {
    document.getElementById('regSmsNormalTimers').style.display = 'none';
    document.getElementById('regSmsMaxAttemptsAction').style.display = 'block';
  },

  async resendSmsOtp() {
    const challengeId = this.activeChallenge ? this.activeChallenge.challengeId : null;
    const res = await API.resendOtp(challengeId, this.activeUserId, 'sms');
    if (res.ok && res.data.challenge) {
      this.activeChallenge = res.data.challenge;
      this.resetSmsOtpScreen();
      this.updateStepperAndHeader('register_sms_otp', '3. Mobile Verification - OTP');
      DevDrawer.showToast('New SMS verification code sent!', 'success');
    } else {
      DevDrawer.showToast(res.data?.message || 'Failed to resend code.', 'error');
    }
  },

  startTotpTimer() {
    if (this.totpInterval) clearInterval(this.totpInterval);
    const updateTotp = () => {
      const remainingSecs = 30 - (Math.floor(Date.now() / 1000) % 30);
      const timerEl = document.getElementById('totpExpiryTimer');
      if (timerEl) {
        timerEl.innerHTML = `Codes refresh every 30s in your app &bull; Next in <strong>00:${String(remainingSecs).padStart(2, '0')}</strong>`;
      }
    };
    updateTotp();
    this.totpInterval = setInterval(updateTotp, 1000);
  },

  async handleVerifyRegisterEmailOtp(code) {
    if (!this.activeChallenge) return;
    const res = await API.verifyEmailOtp(this.activeChallenge.challengeId, code, this.activeUserId);

    if (!res.ok) {
      this.regEmailOtp.setError(true);
      const attemptsLeft = typeof res.data?.attemptsLeft === 'number' ? res.data.attemptsLeft : 0;

      if (res.data?.status === 'EXPIRED') {
        this.handleEmailOtpExpired();
      } else if (res.data?.status === 'MAX_ATTEMPTS_EXCEEDED' || attemptsLeft === 0) {
        const wrongBanner = document.getElementById('regEmailWrongBanner');
        const icon = document.getElementById('regEmailIcon');
        
        if (wrongBanner) {
          wrongBanner.innerHTML = `<div>Maximum attempts reached.</div><div>Please request a new code below.</div>`;
          wrongBanner.style.display = 'block';
        }
        if (icon) icon.className = 'screen-icon red';

        const normalTimers = document.getElementById('regEmailNormalTimers');
        const expiredAction = document.getElementById('regEmailExpiredAction');
        const expiredMsg = document.getElementById('regEmailExpiredMsg');
        if (normalTimers) normalTimers.style.display = 'none';
        if (expiredMsg) expiredMsg.innerText = 'Maximum attempts reached. Please request a new code.';
        if (expiredAction) expiredAction.style.display = 'block';

        this.updateStepperAndHeader('register_email_otp', '2a. Email OTP - Wrong Code');
      } else {
        // Show Figma 2a: Wrong Code screen
        const wrongBanner = document.getElementById('regEmailWrongBanner');
        const icon = document.getElementById('regEmailIcon');
        
        if (wrongBanner) {
          wrongBanner.innerHTML = `<div>Incorrect code. Please try again.</div><div>You have <span id="regEmailAttemptsLeft">${attemptsLeft}</span> attempt${attemptsLeft === 1 ? '' : 's'} left.</div>`;
          wrongBanner.style.display = 'block';
        }
        if (icon) icon.className = 'screen-icon red';

        this.updateStepperAndHeader('register_email_otp', '2a. Email OTP - Wrong Code');
      }
      return;
    }

    // Success -> Trigger SMS OTP (Step 3)
    this.regEmailOtp.stopTimers();
    const smsRes = await API.sendSmsOtp(this.activeUserId);
    if (smsRes.ok) {
      this.activeChallenge = smsRes.data.challenge;
      document.getElementById('regMobileDisplay').innerText = smsRes.data.mobileNumber;
      this.resetSmsOtpScreen();
      this.showScreen('register_sms_otp', '3. Mobile Verification - OTP');
    }
  },

  async handleVerifyRegisterSmsOtp(code) {
    if (!this.activeChallenge) return;
    const res = await API.verifySmsOtp(this.activeChallenge.challengeId, code, this.activeUserId);

    if (!res.ok) {
      this.regSmsOtp.setError(true);
      const attemptsLeft = typeof res.data?.attemptsLeft === 'number' ? res.data.attemptsLeft : 0;

      if (res.data?.status === 'EXPIRED') {
        this.handleSmsOtpExpired();
      } else if (res.data?.status === 'MAX_ATTEMPTS_EXCEEDED' || attemptsLeft === 0) {
        const wrongBanner = document.getElementById('regSmsWrongBanner');
        if (wrongBanner) {
          wrongBanner.innerHTML = `<div>Maximum attempts reached.</div><div>Please request a new code below.</div>`;
          wrongBanner.style.display = 'block';
        }
        document.getElementById('regSmsNormalTimers').style.display = 'none';
        document.getElementById('regSmsMaxAttemptsAction').style.display = 'block';
      } else {
        const wrongBanner = document.getElementById('regSmsWrongBanner');
        if (wrongBanner) {
          wrongBanner.innerHTML = `<div>Incorrect code. Please try again.</div><div>You have <span id="regSmsAttemptsLeft">${attemptsLeft}</span> attempt${attemptsLeft === 1 ? '' : 's'} left.</div>`;
          wrongBanner.style.display = 'block';
        }
      }
      return;
    }

    // Success -> Setup MFA (Step 4)
    this.regSmsOtp.stopTimers();
    this.showScreen('register_mfa_select', '4. Set up MFA');
  },

  async handleVerifyRegisterAuthenticator(code) {
    const res = await API.verifyAuthenticator(this.activeUserId, code);
    if (!res.ok) {
      this.regAuthTotp.setError(true);
      const wrongBanner = document.getElementById('regAuthWrongBanner');
      if (wrongBanner) wrongBanner.style.display = 'block';
      return;
    }

    if (this.totpInterval) clearInterval(this.totpInterval);
    this.showScreen('register_success', '7. Registration Success');
  }
};

document.addEventListener('DOMContentLoaded', () => {
  window.App.init();
});
