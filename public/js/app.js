/**
 * Jobryt AI - Main Application Bootstrap & Lifecycle
 * Zero-build, high-performance vanilla architecture with SWR Caching
 */

// Shared reactive state
var activeTab = 'feed';
var currentProfile = {};
var currentSettings = {};
var currentOpenDropdown = null;

function readServerBootData() {
  try {
    const el = document.getElementById('jobryt-boot-data');
    if (!el || !el.textContent) return null;
    const parsed = JSON.parse(el.textContent);
    if (parsed && typeof parsed === 'object' && parsed.status) {
      return parsed;
    }
  } catch (err) {
    console.warn('[Bootstrap] Could not parse inline boot snapshot:', err?.message || err);
  }
  return null;
}

let _shellRevealed = false;
function revealAppShell() {
  if (_shellRevealed) return;
  _shellRevealed = true;
  if (typeof document !== 'undefined' && document.body) {
    document.body.dataset.bootState = 'ready';
    const curtain = document.getElementById('app-boot-curtain');
    if (curtain) {
      setTimeout(() => {
        try { curtain.remove(); } catch (_) { }
      }, 180);
    }
  }
}
window.revealAppShell = revealAppShell;

function detectInitialActiveTab() {
  try {
    const hash = (window.location.hash || '').toLowerCase();
    if (hash.startsWith('#settings')) return 'config';
    if (hash.startsWith('#guide') || hash.startsWith('#getting-started')) return 'guide';
    if (hash.startsWith('#applications') || hash.startsWith('#applied') || hash.startsWith('#tracker')) return 'applied';
    if (hash.startsWith('#profile') || hash.startsWith('#resume')) return 'profile';
    if (hash.startsWith('#custom') || hash.startsWith('#tailor')) return 'custom';
    if (hash.startsWith('#recruiters')) return 'recruiters';
    if (hash.startsWith('#find-jobs') || hash.startsWith('#opportunities') || hash.startsWith('#feed')) return 'feed';
    return localStorage.getItem('jobryt_active_tab') || 'feed';
  } catch (_) {
    return 'feed';
  }
}

async function applyBootstrapPayload(boot) {
  if (!boot || typeof boot !== 'object') return false;
  if (boot.status && typeof applyStatusData === 'function') {
    applyStatusData(boot.status);
    try { localStorage.setItem('jobryt_cached_status', JSON.stringify(boot.status)); } catch (_) { }
  }

  const initialTab = detectInitialActiveTab();
  const tasks = {
    profile: () => typeof loadProfile === 'function' ? loadProfile(boot.profile || null) : Promise.resolve(),
    settings: () => typeof loadSettings === 'function' ? loadSettings(boot.settings || null) : Promise.resolve(),
    aiKeys: () => typeof loadGeminiKeyPool === 'function' ? loadGeminiKeyPool(boot.aiKeys || null) : Promise.resolve(),
    pending: () => typeof loadPendingJobs === 'function' ? loadPendingJobs(true, Array.isArray(boot.pending) ? boot.pending : null, boot.settings || null) : Promise.resolve(),
    applied: () => typeof loadAppliedJobs === 'function' ? loadAppliedJobs(null, true, Array.isArray(boot.applied) ? boot.applied : null) : Promise.resolve()
  };

  // Hydrate ALL in-memory boot stores for the visible active tab + profile before revealing UI
  // (0 network calls — everything is already in `boot`! Settings sub-fetches like boards/cities run deferred.)
  const criticalKeys = initialTab === 'feed'
    ? ['profile', 'pending']
    : initialTab === 'applied'
      ? ['profile', 'applied']
      : initialTab === 'profile'
        ? ['profile']
        : initialTab === 'config'
          ? ['profile', 'aiKeys']
          : ['profile'];

  const deferredKeys = Object.keys(tasks).filter((k) => !criticalKeys.includes(k));
  await Promise.allSettled(criticalKeys.map((k) => tasks[k]()));
  window._bootHydrated = true;

  // Hydrate inactive tabs from in-memory `boot` right after first paint (still 0 network calls)
  if (deferredKeys.length > 0) {
    const runDeferred = () => {
      Promise.allSettled(deferredKeys.map((k) => tasks[k]())).then(() => {
        if (typeof updateSettingsTabBadges === 'function') updateSettingsTabBadges();
      });
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(runDeferred, { timeout: 250 });
    } else {
      setTimeout(runDeferred, 0);
    }
  }
  return true;
}

// Application Initialization (Data-First Atomic Reveal)
async function init() {
  window._bootstrapComplete = false;
  initTheme();

  // Failsafe timer: never leave user trapped behind boot curtain even if offline/degraded
  const failsafeTimer = setTimeout(revealAppShell, 3000);

  try {
    // 1. Fast Path: Server-injected initial data arrives in the very first HTML byte stream (0 blocking fetches!)
    const inlineBoot = readServerBootData();
    if (inlineBoot) {
      await applyBootstrapPayload(inlineBoot);
    } else {
      // 2. Fallback Path (e.g. Service Worker cached HTML): single-request /api/bootstrap, else parallel loaders
      let hydratedFromApi = false;
      try {
        const res = await fetch('/api/bootstrap', { cache: 'no-store' });
        if (res.ok) {
          const boot = await res.json();
          if (boot && boot.status) {
            hydratedFromApi = await applyBootstrapPayload(boot);
          }
        }
      } catch (_) { }

      if (!hydratedFromApi) {
        if (typeof hydrateFromCachedSettings === 'function') hydrateFromCachedSettings();
        if (typeof hydrateFromCachedStatus === 'function') hydrateFromCachedStatus();
        if (typeof hydrateFromCachedJobs === 'function') hydrateFromCachedJobs();
        if (typeof hydrateFromCachedAppliedJobs === 'function') hydrateFromCachedAppliedJobs();
        await Promise.allSettled([
          typeof loadStatus === 'function' ? loadStatus() : Promise.resolve(),
          typeof loadProfile === 'function' ? loadProfile() : Promise.resolve(),
          typeof loadSettings === 'function' ? loadSettings() : Promise.resolve(),
          typeof loadPendingJobs === 'function' ? loadPendingJobs(true) : Promise.resolve(),
          typeof loadAppliedJobs === 'function' ? loadAppliedJobs(null, true) : Promise.resolve()
        ]);
      }
    }

    // Restore active tab & synchronize badges BEFORE revealing UI (zero tab/badge flicker, zero duplicate fetches)
    if (typeof restoreActiveTab === 'function') {
      restoreActiveTab({ skipFetch: Boolean(window._bootHydrated) });
    }
    if (typeof updateSettingsTabBadges === 'function') {
      updateSettingsTabBadges();
    }
  } catch (err) {
    console.error('Bootstrap error:', err);
  } finally {
    window._bootstrapComplete = true;
    clearTimeout(failsafeTimer);
    revealAppShell();
    if (typeof window.reconcilePendingCountWithFeedDom === 'function' && window.currentStatus?.counts?.pending > 0) {
      window.reconcilePendingCountWithFeedDom(window.currentStatus.counts.pending);
    }
  }

  // 3. Non-blocking post-reveal lifecycle checks (never delay first paint)
  if (typeof checkFirstTimeOnboarding === 'function') {
    checkFirstTimeOnboarding();
  }
  if (typeof window.maybeStartFirstVisitTour === 'function') {
    window.maybeStartFirstVisitTour();
  }
  if (typeof checkScanStatus === 'function') {
    checkScanStatus();
  }
  initPwaSupport();
}

function initPwaSupport() {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      // Only reload on controllerchange if an EXISTING old SW was replaced (never on first-time clients.claim!)
      const hadController = Boolean(navigator.serviceWorker.controller);
      let swReloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || swReloading) return;
        swReloading = true;
        window.location.reload();
      });
      navigator.serviceWorker.register('/sw.js').then((reg) => {
        try { reg.update(); } catch (_) { }
      }).catch((err) => {
        console.warn('[PWA] Service worker registration skipped:', err?.message || err);
      });
    }

  if (typeof window !== 'undefined') {
      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        window._deferredPwaPrompt = e;
        const btn = document.getElementById('btn-pwa-install');
        if (btn) {
          btn.classList.remove('hidden');
          btn.classList.add('inline-flex');
        }
      });

      window.addEventListener('appinstalled', () => {
        window._deferredPwaPrompt = null;
        const btn = document.getElementById('btn-pwa-install');
        if (btn) {
          btn.classList.add('hidden');
          btn.classList.remove('inline-flex');
        }
      });
    }
  }

  async function triggerPwaInstall() {
    const promptEvt = window._deferredPwaPrompt;
    if (!promptEvt || typeof promptEvt.prompt !== 'function') return;
    promptEvt.prompt();
    try { await promptEvt.userChoice; } catch (_) { }
    window._deferredPwaPrompt = null;
    const btn = document.getElementById('btn-pwa-install');
    if (btn) {
      btn.classList.add('hidden');
      btn.classList.remove('inline-flex');
    }
  }
  window.triggerPwaInstall = triggerPwaInstall;

  window.addEventListener('DOMContentLoaded', init);
