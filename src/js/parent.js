// The "grown-up corner": a press-and-hold lock button that opens settings and
// the only way to exit while the toddler lock is engaged.

const STORAGE_KEY = 'click-clack-settings';
const HOLD_MS = 3000;

export const DEFAULT_SETTINGS = { volume: 80, notes: true, pad: true, speak: false };

function invoke(command, args) {
  const tauri = window.__TAURI__?.core;
  return tauri ? tauri.invoke(command, args) : Promise.reject(new Error('not running in Tauri'));
}

export class ParentControls {
  constructor({ onChange }) {
    this.onChange = onChange;
    this.button = document.getElementById('parent-lock');
    this.progress = this.button.querySelector('.progress');
    this.panel = document.getElementById('parent-panel');
    this.settings = this.#load();
    this.holdStart = 0;
    this.frame = 0;
    this.#bindHold();
    this.#bindPanel();
    this.#syncInputs();
    this.#refreshLockStatus();
  }

  get isOpen() {
    return !this.panel.hidden;
  }

  #load() {
    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  #save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Storage may be unavailable; settings still apply for this session.
    }
  }

  #setProgress(fraction) {
    const length = this.progress.getTotalLength?.() ?? 132;
    this.progress.style.strokeDasharray = `${length}`;
    this.progress.style.strokeDashoffset = `${length * (1 - fraction)}`;
  }

  #bindHold() {
    const cancel = () => {
      cancelAnimationFrame(this.frame);
      this.holdStart = 0;
      this.button.classList.remove('holding');
      this.#setProgress(0);
    };
    const tick = () => {
      const fraction = Math.min(1, (performance.now() - this.holdStart) / HOLD_MS);
      this.#setProgress(fraction);
      if (fraction >= 1) {
        cancel();
        this.open();
      } else {
        this.frame = requestAnimationFrame(tick);
      }
    };
    this.button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.button.setPointerCapture?.(e.pointerId);
      this.holdStart = performance.now();
      this.button.classList.add('holding');
      this.frame = requestAnimationFrame(tick);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.button.addEventListener(type, cancel);
    }
    this.#setProgress(0);
  }

  #bindPanel() {
    this.panel.querySelectorAll('[data-setting]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.setting;
        this.settings[key] = input.type === 'checkbox' ? input.checked : Number(input.value);
        this.#save();
        this.onChange({ ...this.settings });
      });
    });
    this.panel.querySelector('#grant-access').addEventListener('click', () => {
      invoke('open_accessibility_settings').catch(() => {});
    });
    this.panel.querySelector('#resume').addEventListener('click', () => this.close());
    this.panel.querySelector('#exit').addEventListener('click', () => {
      invoke('quit_app').catch(() => window.close());
    });
    this.panel.addEventListener('pointerdown', (e) => {
      if (e.target === this.panel) this.close();
    });
  }

  #syncInputs() {
    this.panel.querySelectorAll('[data-setting]').forEach((input) => {
      const value = this.settings[input.dataset.setting];
      if (input.type === 'checkbox') input.checked = Boolean(value);
      else input.value = String(value);
    });
  }

  #refreshLockStatus() {
    invoke('lock_status')
      .then((status) => this.#showLockStatus(status))
      .catch(() => this.#showLockStatus({ locked: false }));
  }

  #showLockStatus({ locked, keyboard, platform }) {
    const text = this.panel.querySelector('#lock-status');
    const grant = this.panel.querySelector('#grant-access');
    grant.hidden = !(locked && keyboard === 'needs-permission' && platform === 'macos');
    if (!locked) {
      text.textContent = 'Toddler lock is off (windowed or browser mode).';
    } else if (keyboard === 'active') {
      text.textContent = 'Toddler lock is on: only letters and numbers work, every other key is blocked.';
    } else if (keyboard === 'needs-permission') {
      text.textContent =
        'To block every other key (like Spotlight or Mission Control), allow Click Clack under Privacy & Security → Accessibility.';
    } else if (keyboard === 'limited') {
      text.textContent = 'Toddler lock is on. On Wayland, some desktop shortcuts may still work.';
    } else {
      text.textContent = 'Toddler lock is on, but system shortcuts could not be blocked on this computer.';
    }
  }

  open() {
    clearTimeout(this.hideTimer);
    this.#syncInputs();
    this.#refreshLockStatus();
    this.panel.hidden = false;
    requestAnimationFrame(() => this.panel.classList.add('visible'));
  }

  close() {
    this.panel.classList.remove('visible');
    this.hideTimer = setTimeout(() => {
      this.panel.hidden = true;
    }, 250);
    document.activeElement?.blur?.();
  }
}
