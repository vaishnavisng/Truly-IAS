/**
 * SecureID 6-Digit OTP Input & Countdown Controller
 */
class OtpInputController {
  constructor({ containerId, onComplete, onExpire, onResend }) {
    this.container = document.getElementById(containerId);
    this.onComplete = onComplete;
    this.onExpire = onExpire;
    this.onResend = onResend;
    this.timerInterval = null;
    this.resendInterval = null;
    this.expiresAt = null;
    this.resendAvailableAt = null;

    if (this.container) {
      this.initEvents();
    }
  }

  get inputs() {
    return Array.from(this.container.querySelectorAll('.otp-box'));
  }

  initEvents() {
    const boxes = this.inputs;

    boxes.forEach((box, index) => {
      // Input typing
      box.addEventListener('input', (e) => {
        const val = e.target.value;
        
        // Remove non-digits
        const cleanVal = val.replace(/\D/g, '');
        box.value = cleanVal.slice(0, 1);

        if (cleanVal && index < boxes.length - 1) {
          boxes[index + 1].focus();
        }

        this.checkCompleted();
      });

      // Keydown navigation (Backspace & Arrows)
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !box.value && index > 0) {
          boxes[index - 1].focus();
        } else if (e.key === 'ArrowLeft' && index > 0) {
          boxes[index - 1].focus();
        } else if (e.key === 'ArrowRight' && index < boxes.length - 1) {
          boxes[index + 1].focus();
        }
      });

      // Paste handling
      box.addEventListener('paste', (e) => {
        e.preventDefault();
        const pastedData = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '');
        if (!pastedData) return;

        pastedData.split('').slice(0, 6).forEach((char, i) => {
          if (boxes[i]) {
            boxes[i].value = char;
          }
        });

        const nextIndex = Math.min(pastedData.length, 5);
        boxes[nextIndex].focus();

        this.checkCompleted();
      });
    });
  }

  getValue() {
    return this.inputs.map(input => input.value).join('');
  }

  setValue(code) {
    const digits = (code || '').toString().replace(/\D/g, '').split('');
    this.inputs.forEach((input, i) => {
      input.value = digits[i] || '';
    });
    this.checkCompleted();
  }

  clear() {
    this.inputs.forEach(input => {
      input.value = '';
      input.classList.remove('is-invalid');
    });
    if (this.inputs[0]) this.inputs[0].focus();
  }

  setError(isError = true) {
    this.inputs.forEach(input => {
      if (isError) {
        input.classList.add('is-invalid');
      } else {
        input.classList.remove('is-invalid');
      }
    });
  }

  checkCompleted() {
    const val = this.getValue();
    if (val.length === 6 && typeof this.onComplete === 'function') {
      this.onComplete(val);
    }
  }

  startTimers({ expiresAt, resendAvailableAt, expiryTimerElementId, resendButtonElementId }) {
    this.stopTimers();
    this.expiresAt = new Date(expiresAt).getTime();
    this.resendAvailableAt = new Date(resendAvailableAt).getTime();

    const expiryEl = document.getElementById(expiryTimerElementId);
    const resendEl = document.getElementById(resendButtonElementId);

    const updateTimers = () => {
      const now = Date.now();
      const diffExpiry = Math.max(0, Math.floor((this.expiresAt - now) / 1000));
      const diffResend = Math.max(0, Math.floor((this.resendAvailableAt - now) / 1000));

      if (expiryEl) {
        const mins = String(Math.floor(diffExpiry / 60)).padStart(2, '0');
        const secs = String(diffExpiry % 60).padStart(2, '0');
        expiryEl.innerHTML = diffExpiry > 0 
          ? `Code expires in <strong>${mins}:${secs}</strong>` 
          : `<span style="color:var(--error-main);font-weight:600;">Code expired.</span>`;
      }

      if (resendEl) {
        if (diffResend > 0) {
          const resendSecs = String(diffResend).padStart(2, '0');
          resendEl.disabled = true;
          resendEl.innerHTML = `Resend code (00:${resendSecs})`;
          resendEl.style.cursor = 'not-allowed';
          resendEl.style.opacity = '0.6';
        } else {
          resendEl.disabled = false;
          resendEl.innerHTML = `Resend code`;
          resendEl.style.cursor = 'pointer';
          resendEl.style.opacity = '1';
        }
      }

      if (diffExpiry <= 0 && diffResend <= 0) {
        this.stopTimers();
        if (typeof this.onExpire === 'function') {
          this.onExpire();
        }
      }
    };

    updateTimers();
    this.timerInterval = setInterval(updateTimers, 1000);
  }

  stopTimers() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }
}
