/**
 * Jobryt AI - Core Utilities & UI Helpers
 * Lightweight, zero-dependency helper functions
 */

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  try {
    localStorage.setItem('jobryt_theme', theme);
  } catch (_) { }
  if (typeof JobrytStore !== 'undefined') {
    JobrytStore.setState({ theme });
  }
  const sun = document.getElementById('theme-icon-sun');
  const moon = document.getElementById('theme-icon-moon');
  const toggleBtn = document.getElementById('theme-toggle');
  const sideThemeLabel = document.getElementById('side-theme-label');
  if (theme === 'light') {
    if (sun) sun.classList.add('hidden');
    if (moon) moon.classList.remove('hidden');
    if (toggleBtn) toggleBtn.setAttribute('title', 'Switch to Dark mode');
    if (sideThemeLabel) sideThemeLabel.innerText = 'Switch to Dark Mode';
  } else {
    if (sun) sun.classList.remove('hidden');
    if (moon) moon.classList.add('hidden');
    if (toggleBtn) toggleBtn.setAttribute('title', 'Switch to Light mode');
    if (sideThemeLabel) sideThemeLabel.innerText = 'Switch to Light Mode';
  }
}

let _themeTransitionTimer = null;
let _themeVeilTimer = null;

function triggerThemeVeil() {
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
  } catch (_) { }
  let veil = document.getElementById('jr-theme-veil');
  if (veil) veil.remove();
  veil = document.createElement('div');
  veil.id = 'jr-theme-veil';
  veil.setAttribute('aria-hidden', 'true');
  document.body.appendChild(veil);
  if (_themeVeilTimer) clearTimeout(_themeVeilTimer);
  _themeVeilTimer = setTimeout(() => {
    const el = document.getElementById('jr-theme-veil');
    if (el) el.remove();
    _themeVeilTimer = null;
  }, 880);
}

function animateThemeToggleIcon() {
  const toggleBtn = document.getElementById('theme-toggle');
  if (!toggleBtn) return;
  toggleBtn.classList.remove('jr-theme-icon-animating');
  // Force reflow so rapid re-toggles replay the icon animation cleanly
  void toggleBtn.offsetWidth;
  toggleBtn.classList.add('jr-theme-icon-animating');
  setTimeout(() => toggleBtn.classList.remove('jr-theme-icon-animating'), 560);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  const prefersReduced = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const commit = () => {
    applyTheme(next);
    animateThemeToggleIcon();
  };

  if (prefersReduced) {
    commit();
    showToast(next === 'light' ? 'Switched to Light theme' : 'Switched to Dark theme');
    return;
  }

  triggerThemeVeil();

  if (typeof document.startViewTransition === 'function') {
    try {
      document.startViewTransition(() => {
        commit();
      });
    } catch (_) {
      document.documentElement.classList.add('jr-theme-transitioning');
      commit();
      if (_themeTransitionTimer) clearTimeout(_themeTransitionTimer);
      _themeTransitionTimer = setTimeout(() => {
        document.documentElement.classList.remove('jr-theme-transitioning');
        _themeTransitionTimer = null;
      }, 860);
    }
  } else {
    document.documentElement.classList.add('jr-theme-transitioning');
    commit();
    if (_themeTransitionTimer) clearTimeout(_themeTransitionTimer);
    _themeTransitionTimer = setTimeout(() => {
      document.documentElement.classList.remove('jr-theme-transitioning');
      _themeTransitionTimer = null;
    }, 860);
  }

  showToast(next === 'light' ? 'Switched to Light theme' : 'Switched to Dark theme');
}

function initTheme() {
  let saved = 'dark';
  try {
    saved = localStorage.getItem('jobryt_theme') || 'dark';
  } catch (_) { }
  applyTheme(saved);
}

// ── Phase 218: Unified Scan Alert Controller (Single Source of Truth) ──────
const JobrytAlerts = (() => {
  const PREFS_STORAGE_KEY = 'jobryt_notification_prefs';
  const LAST_ALERTED_SCAN_KEY = 'jobryt_last_alerted_scan_id';
  const DEFAULT_PREFS = Object.freeze({
    sound_enabled: false,
    browser_push_enabled: false,
    only_if_matches: true
  });

  let _audioCtx = null;
  let _audioUnlockBound = false;
  let _memoryLastAlertedId = null;

  function normalizePrefs(raw) {
    const obj = (raw && typeof raw === 'object') ? raw : {};
    return {
      sound_enabled: Boolean(obj.sound_enabled),
      browser_push_enabled: Boolean(obj.browser_push_enabled),
      only_if_matches: obj.only_if_matches !== undefined ? Boolean(obj.only_if_matches) : true
    };
  }

  function readBootNotifications() {
    try {
      const el = document.getElementById('jobryt-boot-data');
      if (!el || !el.textContent) return null;
      const boot = JSON.parse(el.textContent);
      if (boot && boot.settings && boot.settings.notifications && typeof boot.settings.notifications === 'object') {
        return normalizePrefs(boot.settings.notifications);
      }
    } catch (_) { }
    return null;
  }

  function readStoredPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_STORAGE_KEY);
      if (raw) return normalizePrefs(JSON.parse(raw));
    } catch (_) { }
    return null;
  }

  // Hydrate synchronously on boot: server-rendered #jobryt-boot-data wins over localStorage
  let _prefs = readBootNotifications() || readStoredPrefs() || { ...DEFAULT_PREFS };
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(_prefs));
  } catch (_) { }

  function getPrefs() {
    return { ..._prefs };
  }

  function setPrefs(next) {
    _prefs = normalizePrefs(next);
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(_prefs));
    } catch (_) { }
    return getPrefs();
  }

  function hasAnyEnabled() {
    return Boolean(_prefs.sound_enabled || _prefs.browser_push_enabled);
  }

  function getLastAlertedScanId() {
    try {
      const stored = localStorage.getItem(LAST_ALERTED_SCAN_KEY);
      if (stored) return stored;
    } catch (_) { }
    return _memoryLastAlertedId;
  }

  function setLastAlertedScanId(scanId) {
    const val = String(scanId || '').trim();
    _memoryLastAlertedId = val || null;
    try {
      if (val) localStorage.setItem(LAST_ALERTED_SCAN_KEY, val);
      else localStorage.removeItem(LAST_ALERTED_SCAN_KEY);
    } catch (_) { }
  }

  function ensureAudioContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!_audioCtx) _audioCtx = new AudioCtx();
    return _audioCtx;
  }

  function bindAudioUnlockOnce() {
    if (_audioUnlockBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    _audioUnlockBound = true;
    const unlock = () => {
      try {
        const ctx = ensureAudioContext();
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => { });
        }
      } catch (_) { }
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
  }
  bindAudioUnlockOnce();

  async function playSound(qualifiedCount = 1) {
    try {
      const ctx = ensureAudioContext();
      if (!ctx) return false;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => { });
      }

      // Route through a soft DynamicsCompressor limiter so the chime is punchy & audible with zero clipping
      const master = ctx.createDynamicsCompressor
        ? ctx.createDynamicsCompressor()
        : ctx.createGain();
      if (master.threshold) {
        master.threshold.setValueAtTime(-10, ctx.currentTime);
        master.knee.setValueAtTime(12, ctx.currentTime);
        master.ratio.setValueAtTime(6, ctx.currentTime);
        master.attack.setValueAtTime(0.003, ctx.currentTime);
        master.release.setValueAtTime(0.15, ctx.currentTime);
      }
      master.connect(ctx.destination);

      const now = ctx.currentTime;
      const notes = qualifiedCount > 0 ? [523.25, 659.25, 783.99] : [440.0, 523.25]; // C5-E5-G5 or A4-C5
      notes.forEach((freq, idx) => {
        const startAt = now + idx * 0.13;

        // Primary body tone (warm triangle/sine blend for strong perceived loudness)
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startAt);
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime(0.65, startAt + 0.015);
        gain.gain.setValueAtTime(0.55, startAt + 0.095);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.52);
        osc.connect(gain);
        gain.connect(master);
        osc.start(startAt);
        osc.stop(startAt + 0.54);

        // Bright 2x harmonic bell overtone in the 1-2 kHz ear-sensitivity sweet spot
        const overtone = ctx.createOscillator();
        const overGain = ctx.createGain();
        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(freq * 2, startAt);
        overGain.gain.setValueAtTime(0.0001, startAt);
        overGain.gain.linearRampToValueAtTime(0.24, startAt + 0.012);
        overGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.32);
        overtone.connect(overGain);
        overGain.connect(master);
        overtone.start(startAt);
        overtone.stop(startAt + 0.34);
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function showNotification({ qualifiedCount = 0, totalFetched = 0, topRole = '' } = {}) {
    try {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
      const title = qualifiedCount > 0
        ? `Jobryt AI: ${qualifiedCount} new match${qualifiedCount === 1 ? '' : 'es'} ready`
        : 'Jobryt AI: Job scan complete';
      const body = qualifiedCount > 0
        ? (topRole ? `Top match: ${topRole}. Click to review & apply early.` : `Found ${qualifiedCount} matching roles from ${totalFetched} scanned listings.`)
        : `Scanned ${totalFetched} listings — no new matches above your threshold.`;
      const options = {
        body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: 'jobryt-scan-complete',
        renotify: true,
        data: { url: '/#find-jobs' }
      };
      if (navigator.serviceWorker && typeof navigator.serviceWorker.getRegistration === 'function') {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && reg.active && typeof reg.showNotification === 'function') {
            await reg.showNotification(title, options);
            return true;
          }
        } catch (_) {
          // Fall through cleanly to native window.Notification
        }
      }
      const n = new Notification(title, options);
      n.onclick = () => {
        try {
          window.focus();
          window.location.hash = '#find-jobs';
        } catch (_) { }
        n.close();
      };
      return true;
    } catch (_) {
      return false;
    }
  }

  function extractCompletedScanId(data) {
    if (!data || data.status !== 'completed') return '';
    return String(data.scanId || data.state?.scanId || data.completedAt || data.lastScanTimestamp || '').trim();
  }

  /**
   * Canonical scan-completion state machine.
   * - Never swallows a scan we observed running (`wasRunning === true`).
   * - Seeds historical scanId silently ONLY on first-ever idle boot (`!wasRunning && !storedId`).
   * - Deduplicates across page reloads and multiple open tabs via localStorage.
   */
  function onScanStatus(data, { wasRunning = false } = {}) {
    const scanId = extractCompletedScanId(data);
    if (!scanId) return { isNewCompletion: false, alerted: false, qualifiedCount: 0 };

    const lastAlertedId = getLastAlertedScanId();

    // First-ever idle boot: record historical scan silently so reloads don't replay old alerts
    if (!wasRunning && !lastAlertedId) {
      setLastAlertedScanId(scanId);
      return { isNewCompletion: false, alerted: false, qualifiedCount: 0 };
    }

    // Already alerted for this exact scanId (e.g., another tab or prior poll tick)
    if (scanId === lastAlertedId) {
      return { isNewCompletion: false, alerted: false, qualifiedCount: 0 };
    }

    // Genuine newly completed scan (manual, Run Now, or scheduled cron)
    setLastAlertedScanId(scanId);
    const qualifiedCount = Number(data.stats?.qualifiedCount || 0);
    const totalFetched = Number(data.stats?.totalFetched || 0);
    const prefs = getPrefs();
    const shouldDispatch = !prefs.only_if_matches || qualifiedCount > 0;
    let alerted = false;

    if (shouldDispatch) {
      if (prefs.sound_enabled) {
        playSound(qualifiedCount);
        alerted = true;
      }
      if (prefs.browser_push_enabled) {
        showNotification({ qualifiedCount, totalFetched });
        alerted = true;
      }
    }

    return { isNewCompletion: true, alerted, qualifiedCount, totalFetched };
  }

  return {
    getPrefs,
    setPrefs,
    hasAnyEnabled,
    getLastAlertedScanId,
    setLastAlertedScanId,
    playSound,
    showNotification,
    onScanStatus
  };
})();

window.JobrytAlerts = JobrytAlerts;
window.playScanCompleteSound = (count) => JobrytAlerts.playSound(count);
window.showBrowserScanNotification = (summary) => JobrytAlerts.showNotification(summary);

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const normalizedType = ['error', 'warning', 'info'].includes(type) ? type : 'success';

  let iconSvg = '';
  if (normalizedType === 'success') {
    iconSvg = '<svg class="toast-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" /></svg>';
  } else if (normalizedType === 'error') {
    iconSvg = '<svg class="toast-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>';
  } else if (normalizedType === 'warning') {
    iconSvg = '<svg class="toast-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>';
  } else {
    iconSvg = '<svg class="toast-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>';
  }

  const toast = document.createElement('div');
  toast.className = `toast-notification toast-${normalizedType} transform transition-all duration-300 translate-y-2 opacity-0`;
  toast.innerHTML = `${iconSvg}<span class="toast-message">${escapeHtml(message)}</span>`;

  // Instant dismiss on user click
  toast.addEventListener('click', () => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 250);
  });

  container.appendChild(toast);
  requestAnimationFrame(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  });

  setTimeout(() => {
    if (toast.parentElement) {
      toast.classList.add('opacity-0', 'translate-y-2');
      setTimeout(() => toast.remove(), 250);
    }
  }, 4000);
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const base = (typeof window !== 'undefined' && window.location && window.location.origin) ? window.location.origin : 'https://localhost';
    const parsed = new URL(trimmed, base);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch (_) { }
  return '';
}

function previewLetter(title, company, text) {
  const modalTitle = document.getElementById('letter-modal-title');
  const modalSub = document.getElementById('letter-modal-sub');
  const modalBody = document.getElementById('letter-modal-body');
  const modal = document.getElementById('letter-modal');
  if (modalTitle) modalTitle.innerText = `${title} @ ${company}`;
  if (modalSub) modalSub.innerText = 'Tailored Cover Letter';
  if (modalBody) modalBody.innerText = text || 'No letter content available.';
  if (modal) modal.classList.remove('hidden');
}

async function copyTextSafe(text) {
  const val = String(text ?? '');
  if (!val) return false;
  try {
    if (window.isSecureContext && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(val);
      return true;
    }
  } catch (_) { }
  try {
    const ta = document.createElement('textarea');
    ta.value = val;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, val.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return Boolean(ok);
  } catch (_) {
    return false;
  }
}
window.copyTextSafe = copyTextSafe;

async function copyCoverLetter() {
  const body = document.getElementById('letter-modal-body');
  if (!body) return;
  const text = body.innerText;
  await copyTextSafe(text);
  const btnText = document.getElementById('copy-btn-text');
  if (btnText) {
    btnText.innerText = 'Copied to Clipboard!';
    setTimeout(() => btnText.innerText = 'Copy Cover Letter', 2000);
  }
}

function formatJsonEditor() {
  try {
    const raw = document.getElementById('prof-json')?.value.trim();
    if (!raw) return;
    const parsed = JSON.parse(raw);
    document.getElementById('prof-json').value = JSON.stringify(parsed, null, 2);
    showToast('JSON formatted cleanly.');
  } catch (err) {
    showToast('Invalid JSON: ' + err.message, 'error');
  }
}

/**
 * Action-Button Field Validation Engine
 * Validates fields only when user explicitly clicks an action button.
 * Non-intrusive: attaches one-time event listeners to clear error rings on first correction.
 */
function clearFieldError(el) {
  if (!el) return;
  el.classList.remove('border-rose-500', 'focus:border-rose-500', 'ring-1', 'ring-rose-500/40');
  const parent = el.closest('.form-group') || el.parentElement;
  if (parent) {
    const existingMsg = parent.querySelector('.field-validation-error-msg');
    if (existingMsg) existingMsg.remove();
  }
}

function showFieldError(el, message) {
  if (!el) return;
  el.classList.add('border-rose-500', 'focus:border-rose-500', 'ring-1', 'ring-rose-500/40');
  const parent = el.closest('.form-group') || el.parentElement;
  if (parent) {
    let existingMsg = parent.querySelector('.field-validation-error-msg');
    if (!existingMsg) {
      existingMsg = document.createElement('p');
      existingMsg.className = 'field-validation-error-msg text-[11px] text-rose-400 mt-1 font-medium flex items-center gap-1 transition-all';
      parent.appendChild(existingMsg);
    }
    existingMsg.innerHTML = `<svg class="w-3.5 h-3.5 shrink-0 text-rose-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg><span>${escapeHtml(message)}</span>`;
  }

  const clearHandler = () => {
    clearFieldError(el);
    el.removeEventListener('input', clearHandler);
    el.removeEventListener('change', clearHandler);
  };
  el.addEventListener('input', clearHandler);
  el.addEventListener('change', clearHandler);
}

function validateFormFields(rules) {
  if (!Array.isArray(rules)) return true;
  let firstInvalidEl = null;
  let allValid = true;

  for (const rule of rules) {
    const el = typeof rule.field === 'string'
      ? (document.getElementById(rule.field) || document.querySelector(rule.field))
      : rule.field;

    let val = rule.getValue ? rule.getValue() : (el ? el.value : '');
    let isInvalid = false;
    let errorMsg = rule.message || 'This field is required.';

    if (rule.type === 'required') {
      if (typeof val === 'string' ? !val.trim() : !val) {
        isInvalid = true;
      }
    } else if (rule.type === 'email') {
      const emailStr = (val || '').trim();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailStr || !emailRegex.test(emailStr)) {
        isInvalid = true;
        errorMsg = rule.message || 'Please provide a valid email address.';
      }
    } else if (rule.type === 'list_min') {
      const list = Array.isArray(val) ? val : [];
      const min = rule.min || 1;
      if (list.length < min) {
        isInvalid = true;
        errorMsg = rule.message || `Please add at least ${min} item${min > 1 ? 's' : ''}.`;
      }
    } else if (rule.type === 'custom' && typeof rule.test === 'function') {
      if (!rule.test(val)) {
        isInvalid = true;
      }
    }

    if (isInvalid) {
      allValid = false;
      const targetEl = el || (rule.container ? document.querySelector(rule.container) : null);
      if (targetEl) {
        showFieldError(targetEl, errorMsg);
        if (!firstInvalidEl) firstInvalidEl = targetEl;
      }
    } else if (el) {
      clearFieldError(el);
    }
  }

  if (firstInvalidEl && typeof firstInvalidEl.scrollIntoView === 'function') {
    firstInvalidEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (typeof firstInvalidEl.focus === 'function') {
      try { firstInvalidEl.focus(); } catch (_) { }
    }
  }

  return allValid;
}

if (typeof window !== 'undefined') {
  window.clearFieldError = clearFieldError;
  window.showFieldError = showFieldError;
  window.validateFormFields = validateFormFields;
}

/**
 * Jobryt AI - Lightweight Micro-Reactive Observable State Store
 * Provides predictable state management, event-driven subscriptions,
 * zero-overhead unidirectional data flow, and instant DevTools inspection.
 */
class ObservableStore {
  constructor(initialState = {}) {
    this._state = {
      activeTab: 'feed',
      countryScope: 'AUTO',
      theme: 'dark',
      pendingJobs: [],
      appliedJobs: [],
      candidate: null,
      settings: null,
      ...initialState
    };
    this._listeners = new Set();
  }

  getState() {
    return { ...this._state };
  }

  setState(patch) {
    if (!patch || typeof patch !== 'object') return;
    const prevState = { ...this._state };
    this._state = { ...this._state, ...patch };

    // Automatic persistence for key state fields
    try {
      if ('theme' in patch && patch.theme) {
        localStorage.setItem('jobryt_theme', patch.theme);
      }
      if ('activeTab' in patch && patch.activeTab) {
        localStorage.setItem('jobryt_active_tab', patch.activeTab);
      }
      if ('pendingJobs' in patch && Array.isArray(patch.pendingJobs)) {
        if (patch.pendingJobs.length > 0) {
          localStorage.setItem('jobryt_cached_pending_jobs', JSON.stringify(patch.pendingJobs));
        } else {
          localStorage.removeItem('jobryt_cached_pending_jobs');
        }
      }
    } catch (_) { }

    // Notify subscribers
    for (const listener of this._listeners) {
      try {
        listener(this._state, prevState);
      } catch (err) {
        console.error('Store listener error:', err);
      }
    }
  }

  subscribe(listener) {
    if (typeof listener !== 'function') return () => { };
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }
}

// Global Singleton Instance & DevTools Inspector
const JobrytStore = new ObservableStore();
if (typeof window !== 'undefined') {
  window.JobrytStore = JobrytStore;
  window.__JOBRYT_STORE__ = JobrytStore;
  try {
    Object.defineProperty(window, '__JOBRYT_STATE__', {
      get() { return JobrytStore.getState(); },
      configurable: true
    });
  } catch (_) { }
}

// ── Global Resilient API Fetch Helper (Phase 184) ───────────────────────────
// Provides automatic client-side timeout, 1-retry on transient timeout/502/503/504,
// and cancelKey stale-request cancellation so rapid clicks never race or hang spinners.
const _activeApiFetchControllers = new Map();

async function apiFetch(url, fetchOpts = {}, { timeoutMs = 22000, retries = 1, cancelKey = null } = {}) {
  if (cancelKey && _activeApiFetchControllers.has(cancelKey)) {
    try { _activeApiFetchControllers.get(cancelKey).abort(new Error('Superseded by newer request')); } catch (_) { }
    _activeApiFetchControllers.delete(cancelKey);
  }

  const maxAttempts = Math.max(1, 1 + (Number(retries) || 0));
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    if (cancelKey) _activeApiFetchControllers.set(cancelKey, controller);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { controller.abort(new Error('Client timeout')); } catch (_) { }
    }, timeoutMs);

    try {
      const res = await fetch(url, { ...fetchOpts, signal: controller.signal });
      clearTimeout(timer);
      if (cancelKey && _activeApiFetchControllers.get(cancelKey) === controller) {
        _activeApiFetchControllers.delete(cancelKey);
      }
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      if (cancelKey && _activeApiFetchControllers.get(cancelKey) === controller) {
        _activeApiFetchControllers.delete(cancelKey);
      }
      // If superseded by a newer click (not a timeout), bubble AbortError silently
      if (!timedOut && err && err.name === 'AbortError') {
        throw err;
      }
      lastError = timedOut
        ? new Error('Taking longer than expected — AI is busy right now. Please try again in a moment.')
        : (err || new Error('Network error — please try again shortly.'));
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      throw lastError;
    }
  }
  throw lastError || new Error('Request failed — please try again shortly.');
}

if (typeof window !== 'undefined') {
  window.apiFetch = apiFetch;
}
