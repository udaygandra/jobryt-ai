/**
 * Jobryt AI - Engine Status & Metric Aggregates with SWR Caching
 */

function applyStatusData(data) {
  if (!data) return;
  const pendingCount = data.counts?.pending ?? 0;
  const appliedCount = data.counts?.applied ?? 0;
  const seenCount = data.counts?.seen ?? 0;

  const elSeen = document.getElementById('metric-seen');
  const elPending = document.getElementById('metric-pending');
  const elApplied = document.getElementById('metric-applied');
  if (elSeen) elSeen.innerText = seenCount;
  if (elPending) elPending.innerText = pendingCount;
  if (elApplied) elApplied.innerText = appliedCount;

  // Update all pending badges & labels
  const tabPending = document.getElementById('tab-count-pending');
  if (tabPending) tabPending.innerText = pendingCount;
  const tabPendingBadge = document.getElementById('tab-count-pending-badge');
  if (tabPendingBadge) tabPendingBadge.innerText = pendingCount;
  const feedPendingChip = document.getElementById('feed-pending-chip');
  if (feedPendingChip) feedPendingChip.innerText = `${pendingCount} pending`;

  // Side drawer pending counts
  const sidePending = document.getElementById('side-count-pending');
  if (sidePending) sidePending.innerText = pendingCount;
  const sideQueueMetric = document.getElementById('side-metric-queue');
  if (sideQueueMetric) sideQueueMetric.innerText = pendingCount;

  // Update all applied badges & labels
  const tabApplied = document.getElementById('tab-count-applied');
  if (tabApplied) tabApplied.innerText = appliedCount;
  const tabAppliedBadge = document.getElementById('tab-count-applied-badge');
  if (tabAppliedBadge) tabAppliedBadge.innerText = appliedCount;
  const appliedBadgeElem = document.getElementById('applied-count-badge');
  if (appliedBadgeElem) appliedBadgeElem.innerText = `${appliedCount} applications`;

  // Side drawer applied counts
  const sideApplied = document.getElementById('side-count-applied');
  if (sideApplied) sideApplied.innerText = appliedCount;
  const sideAppliedMetric = document.getElementById('side-metric-applied');
  if (sideAppliedMetric) sideAppliedMetric.innerText = appliedCount;

  // Mobile header count
  const mobHeaderCount = document.getElementById('mobile-active-section-count');
  if (mobHeaderCount) {
    mobHeaderCount.innerText = (typeof activeTab !== 'undefined' && activeTab === 'applied') ? appliedCount : pendingCount;
  }

  // AI Connection State Synchronization across all tabs
  window.currentStatus = data;
  window._llmKeyConnected = Boolean(data.llm && data.llm.hasKey);
  if (typeof updateSettingsTabBadges === 'function') {
    updateSettingsTabBadges();
  }

  if (data.integrations?.bridgeRunning) {
    const badge = document.getElementById('tab-tg-status');
    if (badge) {
      badge.innerText = 'Online';
      badge.className = 'text-[10px] font-mono text-emerald-400 font-semibold px-1.5 py-0.2 rounded bg-emerald-500/10';
    }
    const sideTgBadge = document.getElementById('side-tg-status');
    if (sideTgBadge) {
      sideTgBadge.innerText = 'Online';
      sideTgBadge.className = 'text-[10px] font-mono text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10';
    }
  }

  reconcilePendingCountWithFeedDom(pendingCount);
  renderAppJourneyStepper(data.readiness);
  if (typeof window.updateMainUserGreeting === 'function' && data.candidate?.name) {
    window.updateMainUserGreeting(data.candidate.name);
  }
}

function updateMainUserGreeting(rawName) {
  const el = document.getElementById('main-user-greeting');
  if (!el) return;
  const clean = String(rawName || '').trim();
  const isPlaceholder = !clean || /^(your name|not configured|candidate|unknown|n\/a)$/i.test(clean);
  if (isPlaceholder) {
    el.textContent = 'Job Search Workspace';
    return;
  }
  el.textContent = `Hi, ${clean}`;
}
window.updateMainUserGreeting = updateMainUserGreeting;

function jumpToJourneyStep(tab, subtab) {
  if (typeof selectNavTab === 'function') {
    selectNavTab(tab);
  }
  if (subtab && tab === 'config' && typeof switchSettingsSubtab === 'function') {
    setTimeout(() => switchSettingsSubtab(subtab), 50);
  }
}
window.jumpToJourneyStep = jumpToJourneyStep;

function renderAppJourneyStepper(readiness) {
  const banner = document.getElementById('global-setup-banner');
  if (!banner || !readiness) return;
  if (readiness.isComplete) {
    banner.classList.add('hidden');
    return;
  }
  banner.classList.remove('hidden');
  const pill = document.getElementById('journey-progress-pill');
  if (pill) pill.textContent = `Setup ${readiness.completedCount || 0}/${readiness.totalSteps || 3}`;
  const summaryText = document.getElementById('global-setup-missing-text');
  if (summaryText && readiness.nextStep) {
    summaryText.textContent = `Next step: ${readiness.nextStep.title} — ${readiness.nextStep.hint}`;
  }
  for (const step of (readiness.steps || [])) {
    const el = document.getElementById(`journey-step-${step.id}`);
    if (!el) continue;
    const badge = el.querySelector('.journey-step-badge');
    if (step.done) {
      el.classList.remove('border-[#D9A441]/60');
      el.classList.add('border-emerald-500/30');
      if (badge) {
        badge.textContent = '✓ Done';
        badge.className = 'journey-step-badge text-[10px] font-mono text-emerald-400 font-semibold shrink-0';
      }
    } else {
      const isNext = readiness.nextStep && readiness.nextStep.id === step.id;
      el.classList.toggle('border-[#D9A441]/60', Boolean(isNext));
      el.classList.remove('border-emerald-500/30');
      if (badge) {
        badge.textContent = isNext ? 'Next →' : 'Pending';
        badge.className = isNext
          ? 'journey-step-badge text-[10px] font-mono text-[#D9A441] font-semibold shrink-0'
          : 'journey-step-badge text-[10px] font-mono text-[#9AA0A6] shrink-0';
      }
    }
  }
}
window.renderAppJourneyStepper = renderAppJourneyStepper;

async function hardRecoverJobrytApp() {
  try {
    if (typeof caches !== 'undefined' && caches.keys) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k).catch(() => {})));
    }
  } catch (_) {}
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister().catch(() => {})));
    }
  } catch (_) {}
  const targetHash = window.location.hash || '#find-jobs';
  window.location.replace(`/?recover=${Date.now()}${targetHash}`);
}
window.hardRecoverJobrytApp = hardRecoverJobrytApp;

function reconcilePendingCountWithFeedDom(pendingCount) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!window._bootstrapComplete || !(Number(pendingCount) > 0)) return;
  if (typeof activeTab !== 'undefined' && activeTab !== 'feed') return;

  const container = document.getElementById('pending-jobs-list');
  if (!container) return;
  const hasCards = container.querySelectorAll('[data-job-id]').length > 0;
  const hasFilterZero = Boolean(container.querySelector('[data-opp-empty-state="filter-zero"]'));
  if (hasCards || hasFilterZero) return;

  const now = Date.now();
  if (window._lastPendingFeedReconcileAt && (now - window._lastPendingFeedReconcileAt) < 5000) return;
  window._lastPendingFeedReconcileAt = now;

  if (typeof window.loadPendingJobs === 'function') {
    window.loadPendingJobs(true);
  } else {
    // Auto-recover once if a stale Service Worker cache served an older script bundle
    try {
      const alreadyRecovered = sessionStorage.getItem('jobryt_sw_auto_recovered');
      if (!alreadyRecovered) {
        sessionStorage.setItem('jobryt_sw_auto_recovered', String(Date.now()));
        hardRecoverJobrytApp();
        return;
      }
    } catch (_) {}
    container.innerHTML = `
      <div class="glass-card rounded-2xl p-6 text-center max-w-xl mx-auto space-y-3 my-4 border border-[#2B3036]">
        <h3 class="text-sm font-bold text-[#E8E6E1]">Opportunities module requires a page refresh</h3>
        <p class="text-xs text-[#9AA0A6]">${Number(pendingCount)} pending opportunities are ready in your queue.</p>
        <button type="button" onclick="hardRecoverJobrytApp()" class="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#D9A441] text-[#14161A] cursor-pointer">Clear Cache &amp; Reload</button>
      </div>
    `;
  }
}

function hydrateFromCachedStatus() {
  try {
    const raw = localStorage.getItem('jobryt_cached_status');
    if (raw) {
      const cached = JSON.parse(raw);
      applyStatusData(cached);
    }
  } catch (_) {}
}

async function loadStatus() {
  try {
    const res = await fetch('/api/status', { cache: 'no-store' });
    const data = await res.json();
    applyStatusData(data);
    try {
      localStorage.setItem('jobryt_cached_status', JSON.stringify(data));
    } catch (_) {}
    return data;
  } catch (e) {
    console.error('loadStatus error:', e);
    return null;
  }
}

window.loadStatus = loadStatus;
window.refreshReadinessNow = loadStatus;
window.applyStatusData = applyStatusData;
window.hydrateFromCachedStatus = hydrateFromCachedStatus;
window.reconcilePendingCountWithFeedDom = reconcilePendingCountWithFeedDom;
