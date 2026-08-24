/**
 * SecureID Developer / Simulation Helper Panel & Toasts
 */
const DevDrawer = {
  drawerEl: null,
  contentEl: null,
  toastContainerEl: null,
  lastEventId: null,
  pollInterval: null,

  init() {
    this.drawerEl = document.getElementById('devDrawer');
    this.contentEl = document.getElementById('devDrawerContent');
    this.toastContainerEl = document.getElementById('toastContainer');

    const toggleBtn = document.getElementById('devToggleBtn');
    const closeBtn = document.getElementById('devDrawerClose');

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => this.toggle());
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.close());
    }

    // Auto-poll simulation events every 2 seconds
    this.pollEvents();
    this.pollInterval = setInterval(() => this.pollEvents(), 2500);
  },

  toggle() {
    if (this.drawerEl) {
      this.drawerEl.classList.toggle('open');
    }
  },

  open() {
    if (this.drawerEl) {
      this.drawerEl.classList.add('open');
    }
  },

  close() {
    if (this.drawerEl) {
      this.drawerEl.classList.remove('open');
    }
  },

  showToast(message, type = 'info', action = null) {
    if (!this.toastContainerEl) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <span>${message}</span>
      ${action ? `<button class="sim-autofill-btn" id="${action.id}">${action.label}</button>` : ''}
    `;

    this.toastContainerEl.appendChild(toast);

    if (action && action.onClick) {
      const btn = toast.querySelector(`#${action.id}`);
      if (btn) btn.addEventListener('click', action.onClick);
    }

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(50px)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 6000);
  },

  async pollEvents() {
    const res = await API.getSimulations();
    if (!res.ok || !res.data.events) return;

    const events = res.data.events;
    if (events.length === 0) {
      if (this.contentEl) {
        this.contentEl.innerHTML = `<p style="color:#94A3B8;font-size:0.85rem;">No OTP dispatches simulated yet. Complete registration or login to see live dispatches.</p>`;
      }
      return;
    }

    // Check if new event occurred
    const newest = events[0];
    if (this.lastEventId && this.lastEventId !== newest.id) {
      const isEmail = newest.channel === 'email';
      this.showToast(`📩 Simulated ${isEmail ? 'Email' : 'SMS'} received! OTP: <strong>${newest.otp}</strong>`, 'success', {
        id: `toast_fill_${newest.id}`,
        label: '⚡ Auto-Fill',
        onClick: () => {
          if (window.App && typeof window.App.autoFillOtp === 'function') {
            window.App.autoFillOtp(newest.otp);
          }
        }
      });
    }
    this.lastEventId = newest.id;

    // Render list in drawer
    if (this.contentEl) {
      this.contentEl.innerHTML = events.map(evt => `
        <div class="sim-event-card">
          <div class="sim-event-info">
            <span class="sim-badge ${evt.channel}">${evt.channel} OTP</span>
            <span style="font-size:0.75rem;color:#94A3B8;">To: ${evt.destination} &bull; ${new Date(evt.timestamp).toLocaleTimeString()}</span>
            <span style="font-size:0.75rem;color:#CBD5E1;">Purpose: ${evt.purpose}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="sim-otp-code">${evt.otp}</span>
            <button class="sim-autofill-btn" onclick="window.App.autoFillOtp('${evt.otp}')">Fill</button>
          </div>
        </div>
      `).join('');
    }
  }
};
