/**
 * Jobryt AI - Main Application Bootstrap & Lifecycle
 * Zero-build, high-performance vanilla architecture with SWR Caching
 */

// Shared reactive state
var activeTab = 'feed';
var currentProfile = {};
var currentSettings = {};
var currentOpenDropdown = null;

// Application Initialization
async function init() {
  window._bootstrapComplete = false;
  initTheme();

  // 1. Instant Optimistic Hydration from Local Storage (0ms render on reload)
  if (typeof hydrateFromCachedSettings === 'function') {
    hydrateFromCachedSettings();
  }
  if (typeof hydrateFromCachedStatus === 'function') {
    hydrateFromCachedStatus();
  }
  if (typeof hydrateFromCachedJobs === 'function') {
    hydrateFromCachedJobs();
  }
  if (typeof hydrateFromCachedAppliedJobs === 'function') {
    hydrateFromCachedAppliedJobs();
  }
  if (typeof updateSettingsTabBadges === 'function') {
    updateSettingsTabBadges();
  }

  // Restore active tab from local storage (0ms flicker-free tab retention)
  if (typeof restoreActiveTab === 'function') {
    restoreActiveTab();
  }

  // 2. Parallel Network Bootstrap with Promise.allSettled
  try {
    await Promise.allSettled([
      typeof loadStatus === 'function' ? loadStatus() : Promise.resolve(),
      typeof loadProfile === 'function' ? loadProfile() : Promise.resolve(),
      typeof loadSettings === 'function' ? loadSettings() : Promise.resolve(),
      typeof loadPendingJobs === 'function' ? loadPendingJobs() : Promise.resolve(),
      typeof loadAppliedJobs === 'function' ? loadAppliedJobs() : Promise.resolve(),
      typeof loadTelegramStatus === 'function' ? loadTelegramStatus() : Promise.resolve()
    ]);
  } catch (err) {
    console.error('Bootstrap error:', err);
  } finally {
    window._bootstrapComplete = true;
  }

  // 3. Post-hydration onboarding & setup completeness check
  if (typeof updateSettingsTabBadges === 'function') {
    updateSettingsTabBadges();
  }
  if (typeof checkFirstTimeOnboarding === 'function') {
    checkFirstTimeOnboarding();
  }

  // 4. Active Scan Lifecycle Check (seamlessly resume watcher if scan running on backend)
  if (typeof checkScanStatus === 'function') {
    checkScanStatus();
  }
}

window.addEventListener('DOMContentLoaded', init);
