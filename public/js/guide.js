/**
 * public/js/guide.js — Interactive Onboarding & Workflow Guide Controller
 *
 * Walks candidates through the end-to-end Jobryt workflow:
 *  1. Import Resume -> 2. Master Profile -> 3. Search Preferences ->
 *  4. Schedule Cron / Manual Scan -> 5. Opportunities Review -> 6. Application Tracking
 */

async function refreshWorkflowGuide() {
  const guideContainer = document.getElementById('workflow-guide-content');
  if (!guideContainer) return;

  try {
    const [statusRes, profileRes, settingsRes, schedRes] = await Promise.all([
      fetch('/api/status').then(r => r.json()).catch(() => ({})),
      fetch('/api/profile').then(r => r.json()).catch(() => ({})),
      fetch('/api/settings').then(r => r.json()).catch(() => ({})),
      fetch('/api/scheduler').then(r => r.json()).catch(() => ({}))
    ]);

    const candidate = statusRes.candidate || {};
    const counts = statusRes.counts || { seen: 0, pending: 0, applied: 0, rejected: 0 };
    const hasResume = Boolean(candidate.name && candidate.name !== 'Not Configured' && (candidate.experience_count > 0 || candidate.skills_count > 0));
    const targetTitles = candidate.target_titles || [];
    const locations = candidate.locations || [];
    const minScore = settingsRes.score_threshold || 60;
    const cronSchedule = schedRes.schedule || '0 9 * * *';
    const cronDesc = schedRes.description || 'Daily at 9:00 AM';
    const cronEnabled = schedRes.enabled !== false;

    // Update Step 1 Status (Resume)
    const step1Badge = document.getElementById('guide-step1-status');
    const step1Desc = document.getElementById('guide-step1-desc');
    if (step1Badge) {
      if (hasResume) {
        step1Badge.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
        step1Badge.textContent = '✓ Ready';
        if (step1Desc) step1Desc.textContent = `Profile loaded for ${candidate.name} (${candidate.skills_count} skills).`;
      } else {
        step1Badge.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20';
        step1Badge.textContent = 'Needs Resume';
        if (step1Desc) step1Desc.textContent = 'Upload your resume once so your profile and skills stay accurate.';
      }
    }

    // Update Step 2 Status (Preferences & AI Key)
    const step3Badge = document.getElementById('guide-step3-status');
    const step3Desc = document.getElementById('guide-step3-desc');
    if (step3Badge) {
      if (targetTitles.length > 0) {
        step3Badge.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
        step3Badge.textContent = '✓ Configured';
        if (step3Desc) step3Desc.textContent = `Searching for ${targetTitles.slice(0, 2).join(', ')} in ${locations.slice(0, 2).join(', ') || 'selected areas'}.`;
      } else {
        step3Badge.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20';
        step3Badge.textContent = 'Needs Setup';
      }
    }

    // Update Step 3 Status (Matches)
    const step5Badge = document.getElementById('guide-step5-status');
    const step5Desc = document.getElementById('guide-step5-desc');
    if (step5Badge) {
      step5Badge.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20';
      step5Badge.textContent = `${counts.pending} Matches`;
      if (step5Desc) step5Desc.textContent = counts.pending > 0
        ? `${counts.pending} matched jobs ready to review and tailor in one click.`
        : 'Run a scan to get matched roles and generate a tailored resume in one click.';
    }

    // Update Step 4 Status (Applications)
    const step6Badge = document.getElementById('guide-step6-status');
    const step6Desc = document.getElementById('guide-step6-desc');
    if (step6Badge) {
      step6Badge.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20';
      step6Badge.textContent = `${counts.applied} Tracked`;
      if (step6Desc) step6Desc.textContent = 'Manage application stages, interviews, and tailored PDFs in one place.';
    }

  } catch (err) {
    console.error('refreshWorkflowGuide error:', err);
  }
}

// ==========================================
// Quick Setup & Welcome Wizard Controller
// ==========================================

let wizardCurrentStep = 1;
let wizardRolesList = [];
let wizardLocationsList = [];
let wizardSchedulePreset = 'DAILY';
let wizardCountryCode = '';
let isWizardParsingResume = false;

function openWelcomeWizard() {
  wizardCurrentStep = 1;

  // Initialize roles strictly from saved settings/profile (zero hardcoded profession defaults)
  if (Array.isArray(window.targetRolesList) && window.targetRolesList.length) {
    wizardRolesList = [...window.targetRolesList];
  } else if (typeof currentProfile !== 'undefined' && currentProfile && (currentProfile.role || currentProfile.target_titles)) {
    wizardRolesList = Array.isArray(currentProfile.target_titles) && currentProfile.target_titles.length
      ? [...currentProfile.target_titles]
      : (currentProfile.role ? [currentProfile.role] : []);
  } else {
    wizardRolesList = [];
  }

  // Initialize locations strictly from saved settings/profile (zero hardcoded city defaults)
  if (Array.isArray(window.targetLocationsList) && window.targetLocationsList.length) {
    wizardLocationsList = [...window.targetLocationsList];
  } else if (typeof currentProfile !== 'undefined' && currentProfile && currentProfile.locations && currentProfile.locations.length) {
    wizardLocationsList = [...currentProfile.locations];
  } else {
    wizardLocationsList = [];
  }

  // Detect candidate country dynamically from settings or master profile (zero hardcoded country fallback)
  let detectedCountry = '';
  if (typeof currentSettings !== 'undefined' && currentSettings && currentSettings.country_scope && currentSettings.country_scope !== 'AUTO') {
    detectedCountry = currentSettings.country_scope;
  } else if (typeof currentProfile !== 'undefined' && currentProfile) {
    if (currentProfile.contact && currentProfile.contact.country) {
      detectedCountry = currentProfile.contact.country.toUpperCase();
    } else if (Array.isArray(currentProfile.locations) && currentProfile.locations.length) {
      const locStr = currentProfile.locations.join(' ').toLowerCase();
      if (locStr.includes('usa') || locStr.includes('united states') || locStr.includes(', ca') || locStr.includes(', ny') || locStr.includes(', tx')) detectedCountry = 'US';
      else if (locStr.includes('india') || locStr.includes('bengaluru') || locStr.includes('hyderabad') || locStr.includes('delhi')) detectedCountry = 'IN';
      else if (locStr.includes('uk') || locStr.includes('london') || locStr.includes('united kingdom')) detectedCountry = 'GB';
      else if (locStr.includes('germany') || locStr.includes('berlin') || locStr.includes('munich')) detectedCountry = 'DE';
      else if (locStr.includes('canada') || locStr.includes('toronto') || locStr.includes('vancouver')) detectedCountry = 'CA';
    }
  }
  wizardCountryCode = detectedCountry;
  const countrySelect = document.getElementById('wizard-country-select');
  if (countrySelect) {
    const hasOption = Array.from(countrySelect.options).some(o => o.value === detectedCountry);
    countrySelect.value = hasOption ? detectedCountry : 'AUTO';
  }
  renderWizardLocationSuggestions(countrySelect ? countrySelect.value : detectedCountry);

  renderWizardRoles();
  renderWizardLocations();

  // Check if AI key is already connected and reflect in Step 3 badge
  checkWizardAiConnectionStatus();

  // Synchronize scheduler preset to DAILY default or current settings
  selectWizardSchedulePreset(wizardSchedulePreset);
  setupWizardInputListeners();

  const modal = document.getElementById('welcome-wizard-modal');
  if (modal) modal.classList.remove('hidden');

  goToWizardStep(1);
}

function checkWizardAiConnectionStatus() {
  const badge = document.getElementById('wizard-ai-status-badge');
  if (!badge) return;

  const isConnected = Boolean(
    window._llmKeyConnected ||
    (window.currentEnv && window.currentEnv.GEMINI_API_KEY) ||
    (typeof hasConnectedAiKey === 'function' && hasConnectedAiKey())
  );

  if (isConnected) {
    badge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/25';
    badge.innerHTML = '● Connected';
  } else {
    badge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-amber-500/10 text-amber-400 border border-amber-500/25';
    badge.innerHTML = '● Not Connected';
  }
}

function closeWelcomeWizard() {
  const modal = document.getElementById('welcome-wizard-modal');
  if (modal) modal.classList.add('hidden');
  const onboarded = localStorage.getItem('jobryt_onboarded');
  if (!onboarded) {
    localStorage.setItem('jobryt_onboarded', 'dismissed');
  }
}

function skipWelcomeWizard() {
  localStorage.setItem('jobryt_onboarded', 'dismissed');
  const modal = document.getElementById('welcome-wizard-modal');
  if (modal) modal.classList.add('hidden');
  if (typeof showToast === 'function') {
    showToast('Setup skipped. You can relaunch the wizard anytime from Settings.', 'info');
  }
}

function goToWizardStep(stepNum) {
  if (isWizardParsingResume && stepNum > 2) {
    if (typeof showToast === 'function') {
      showToast('⏳ Please wait for resume parsing to complete before proceeding.', 'warning');
    }
    return;
  }

  wizardCurrentStep = stepNum;

  // Update progress bar
  const progressBar = document.getElementById('wizard-progress-bar');
  const progressPercent = document.getElementById('wizard-progress-percentage');
  const indicatorText = document.getElementById('wizard-step-indicator-text');

  const stepTitles = [
    'Connect Your AI Scoring Engine',
    'Provide Your Resume Baseline',
    'Target Roles & Locations',
    'Automated Scan Schedule',
    'Review & Start Finding Jobs'
  ];

  const pct = Math.round((stepNum / 5) * 100);
  if (progressBar) progressBar.style.width = `${pct}%`;
  if (progressPercent) progressPercent.innerText = `${pct}%`;
  if (indicatorText) indicatorText.innerText = `Step ${stepNum} of 5: ${stepTitles[stepNum - 1]}`;

  // Toggle step panels
  for (let i = 1; i <= 5; i++) {
    const el = document.getElementById(`wizard-step-${i}`);
    if (el) {
      if (i === stepNum) el.classList.remove('hidden');
      else el.classList.add('hidden');
    }
  }

  // Hydrate live AI Pool whenever Step 1 is displayed
  if (stepNum === 1 && typeof loadWizardGeminiKeyPool === 'function') {
    loadWizardGeminiKeyPool();
  }

  // Prev button
  const prevBtn = document.getElementById('wizard-btn-prev');
  if (prevBtn) {
    if (stepNum > 1) prevBtn.classList.remove('hidden');
    else prevBtn.classList.add('hidden');
  }

  // Next vs Finish buttons
  const nextBtn = document.getElementById('wizard-btn-next');
  const finishBtn = document.getElementById('wizard-btn-finish');
  if (nextBtn && finishBtn) {
    if (stepNum === 5) {
      nextBtn.classList.add('hidden');
      finishBtn.classList.remove('hidden');
      updateWizardSummary();
    } else {
      nextBtn.classList.remove('hidden');
      finishBtn.classList.add('hidden');
    }
  }
}

function nextWizardStep() {
  if (wizardCurrentStep < 5) {
    goToWizardStep(wizardCurrentStep + 1);
  }
}

function prevWizardStep() {
  if (wizardCurrentStep > 1) {
    goToWizardStep(wizardCurrentStep - 1);
  }
}

function triggerResumeUploadFromWizard() {
  const fileInput = document.getElementById('resume-file-input');
  if (!fileInput) return;

  // One-time listener to handle wizard UI state when file is chosen
  fileInput.addEventListener('change', function onUpload(e) {
    const file = e.target.files && e.target.files[0];
    if (file) {
      isWizardParsingResume = true;

      // Disable Next button
      const nextBtn = document.getElementById('wizard-btn-next');
      if (nextBtn) {
        nextBtn.disabled = true;
        nextBtn.classList.add('opacity-50', 'cursor-not-allowed', 'pointer-events-none');
      }

      // Disable Upload button
      const uploadBtn = document.getElementById('wizard-btn-upload');
      if (uploadBtn) {
        uploadBtn.disabled = true;
        uploadBtn.classList.add('opacity-50', 'cursor-not-allowed', 'pointer-events-none');
      }

      // Display animated spinner and waiting message
      const statusEl = document.getElementById('wizard-resume-status');
      if (statusEl) {
        statusEl.className = 'text-xs text-amber-400 font-semibold flex items-center gap-2';
        statusEl.innerHTML = `
          <svg class="w-3.5 h-3.5 animate-spin text-[#D9A441] shrink-0" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
          <span>⏳ Please wait, analyzing &amp; parsing resume...</span>
        `;
      }
    }
    fileInput.removeEventListener('change', onUpload);
  }, { once: true });

  fileInput.click();
}

// Synchronize Wizard state when resume parsing completes
window.addEventListener('resume-parse-complete', (e) => {
  const detail = e.detail || {};
  isWizardParsingResume = false;

  // Re-enable Next button
  const nextBtn = document.getElementById('wizard-btn-next');
  if (nextBtn) {
    nextBtn.disabled = false;
    nextBtn.classList.remove('opacity-50', 'cursor-not-allowed', 'pointer-events-none');
  }

  // Re-enable Upload button
  const uploadBtn = document.getElementById('wizard-btn-upload');
  if (uploadBtn) {
    uploadBtn.disabled = false;
    uploadBtn.classList.remove('opacity-50', 'cursor-not-allowed', 'pointer-events-none');
  }

  const statusEl = document.getElementById('wizard-resume-status');
  if (!statusEl) return;

  if (detail.success) {
    const roles = Array.isArray(detail.targetRoles) && detail.targetRoles.length ? detail.targetRoles : [];
    const locs = Array.isArray(detail.targetLocs) && detail.targetLocs.length ? detail.targetLocs : [];

    statusEl.className = 'text-xs text-emerald-400 font-semibold flex items-center gap-1.5';
    const countText = roles.length ? ` Discovered ${roles.length} market roles.` : '';
    statusEl.innerHTML = `<span>✓</span><span>Resume parsed!${countText}</span>`;

    // Hydrate wizard roles and locations so Step 2 reflects them immediately
    if (roles.length) {
      wizardRolesList = [...roles];
      renderWizardRoles();
    }
    if (locs.length) {
      wizardLocationsList = [...locs];
      renderWizardLocations();
    }
  } else {
    statusEl.className = 'text-xs text-rose-400 font-semibold flex items-center gap-1.5';
    statusEl.innerHTML = `<span>⚠</span><span>${escapeHtml(detail.error || 'Parsing failed. Please verify format.')}</span>`;
  }
});

function setupWizardInputListeners() {
  const roleInput = document.getElementById('wizard-role-input');
  if (roleInput && !roleInput.dataset.bound) {
    roleInput.dataset.bound = 'true';
    roleInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        addWizardRole(roleInput.value);
        roleInput.value = '';
      }
    });
  }

  const locInput = document.getElementById('wizard-location-input');
  if (locInput && !locInput.dataset.bound) {
    locInput.dataset.bound = 'true';
    locInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        addWizardLocation(locInput.value);
        locInput.value = '';
      }
    });
  }
}

function addWizardRole(role) {
  if (!role || typeof role !== 'string') return;
  const clean = role.trim();
  if (!clean) return;
  if (wizardRolesList.length >= 10) {
    if (typeof showToast === 'function') {
      showToast('Maximum 10 job roles allowed.', 'warning');
    }
    return;
  }
  if (!wizardRolesList.some(r => r.toLowerCase() === clean.toLowerCase())) {
    wizardRolesList.push(clean);
    renderWizardRoles();
  }
}

function removeWizardRole(index) {
  wizardRolesList.splice(index, 1);
  renderWizardRoles();
}

function renderWizardRoles() {
  const container = document.getElementById('wizard-roles-container');
  const input = document.getElementById('wizard-role-input');
  if (!container || !input) return;

  container.querySelectorAll('.wizard-role-tag').forEach(t => t.remove());

  wizardRolesList.forEach((role, idx) => {
    const chip = document.createElement('span');
    chip.className = 'wizard-role-tag inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#242830] text-[#D9A441] border border-[#D9A441]/30';
    chip.innerHTML = `
      <span>${escapeHtml(role)}</span>
      <button type="button" onclick="removeWizardRole(${idx})" class="text-[#9AA0A6] hover:text-white ml-0.5 cursor-pointer" title="Remove">&times;</button>
    `;
    container.insertBefore(chip, input);
  });
}

function addWizardLocation(loc) {
  if (!loc || typeof loc !== 'string') return;
  const clean = loc.trim();
  if (!clean) return;
  if (wizardLocationsList.length >= 5) {
    if (typeof showToast === 'function') {
      showToast('Maximum 5 cities allowed to prevent exceeding API scoring limits.', 'warning');
    }
    return;
  }
  if (!wizardLocationsList.some(l => l.toLowerCase() === clean.toLowerCase())) {
    wizardLocationsList.push(clean);
    renderWizardLocations();
  }
}

function removeWizardLocation(index) {
  wizardLocationsList.splice(index, 1);
  renderWizardLocations();
}

function renderWizardLocations() {
  const container = document.getElementById('wizard-locations-container');
  const input = document.getElementById('wizard-location-input');
  if (!container || !input) return;

  container.querySelectorAll('.wizard-location-tag').forEach(t => t.remove());

  wizardLocationsList.forEach((loc, idx) => {
    const chip = document.createElement('span');
    chip.className = 'wizard-location-tag inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#242830] text-[#5FA8A0] border border-[#5FA8A0]/30';
    chip.innerHTML = `
      <span>${escapeHtml(loc)}</span>
      <button type="button" onclick="removeWizardLocation(${idx})" class="text-[#9AA0A6] hover:text-white ml-0.5 cursor-pointer" title="Remove">&times;</button>
    `;
    container.insertBefore(chip, input);
  });
}

async function renderWizardLocationSuggestions(countryCode) {
  const container = document.getElementById('wizard-location-suggestions');
  if (!container) return;

  const code = countryCode || wizardCountryCode || 'CA';
  const badge = document.getElementById('wizard-country-badge');
  if (badge) {
    const label = (code && code !== 'ALL' && code !== 'AUTO') ? code : 'Global';
    badge.innerText = `${label} Autocomplete`;
  }

  let hubs = [];
  try {
    const res = await fetch(`/api/settings/cities?country=${encodeURIComponent(code)}`);
    if (res.ok) {
      const data = await res.json();
      hubs = data.popular_hubs || [];
    }
  } catch (e) {
    console.warn('Error fetching wizard city hubs:', e);
  }

  if (!hubs || !hubs.length) {
    hubs = ['Remote', 'New York, NY', 'Toronto, ON', 'London, UK', 'Bengaluru, KA', 'Berlin, Germany'];
  }

  const label = (code && code !== 'ALL' && code !== 'AUTO') ? code : 'Global';
  container.innerHTML = `
    <span class="text-[11px] text-[#9AA0A6]">Top ${escapeHtml(label)} hubs:</span>
    ${hubs.slice(0, 6).map(hub => {
      const shortName = hub.split(',')[0].trim();
      return `<button type="button" onclick="addWizardLocation('${escapeHtml(hub)}')" class="text-[11px] px-2 py-0.5 rounded bg-[#242830] hover:bg-[#2B3036] text-[#E8E6E1] border border-[#2B3036] hover:border-[#5FA8A0] transition-colors cursor-pointer">+ ${escapeHtml(shortName)}</button>`;
    }).join('')}
  `;
}

async function onWizardCountryChange() {
  const select = document.getElementById('wizard-country-select');
  if (!select) return;
  wizardCountryCode = select.value;
  await renderWizardLocationSuggestions(wizardCountryCode);

  // Sync with settings dropdown if present
  const cfgScope = document.getElementById('cfg-scope');
  if (cfgScope && wizardCountryCode !== 'AUTO') {
    cfgScope.value = wizardCountryCode;
    if (typeof onCountryScopeChange === 'function') {
      onCountryScopeChange();
    }
  }
}

function onWizardLlmProviderChange() {
  const input = document.getElementById('wizard-llm-key-input');
  const helpText = document.getElementById('wizard-key-help-text');
  const keyLink = document.getElementById('wizard-key-link');

  if (input) input.placeholder = 'Paste your Google Gemini API key (AIzaSy...)';
  if (helpText) helpText.innerText = 'Free API key available at Google AI Studio.';
  if (keyLink) keyLink.href = 'https://aistudio.google.com/app/apikey';
}

function toggleWizardLlmKeyVisibility() {
  const input = document.getElementById('wizard-llm-key-input');
  if (!input) return;
  input.type = input.type === 'password' ? 'text' : 'password';
}

async function loadWizardGeminiKeyPool() {
  const tbody = document.getElementById('wizard-gemini-keys-tbody');
  const countEl = document.getElementById('wizard-pool-count');
  const capEl = document.getElementById('wizard-pool-capacity-badge');
  const statusBadge = document.getElementById('wizard-ai-status-badge');

  try {
    const res = await fetch('/api/settings/ai-keys');
    const data = await res.json();
    if (!data || !data.success) return;

    const keys = Array.isArray(data.keys) ? data.keys : [];
    const activeKeys = keys.filter(k => k.is_active && !k.needs_reentry);
    const estRpm = activeKeys.length * 15;

    if (countEl) countEl.textContent = String(keys.length);
    if (capEl) capEl.textContent = `${estRpm} RPM Capacity`;

    if (statusBadge) {
      if (activeKeys.length > 0) {
        statusBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/25';
        statusBadge.textContent = `● ${activeKeys.length} Connected`;
        window._llmKeyConnected = true;
      } else {
        statusBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-amber-500/10 text-amber-400 border border-amber-500/25';
        statusBadge.textContent = '○ Not Connected';
        window._llmKeyConnected = false;
      }
    }

    if (!tbody) return;
    if (keys.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" class="py-3.5 text-center text-[#9AA0A6] text-xs">No keys in pool yet. Add a Gmail &amp; API key above with <strong>+</strong>.</td></tr>`;
      return;
    }

    tbody.innerHTML = keys.map(k => {
      const safeId = escapeHtml(String(k.id || ''));
      const accountName = escapeHtml(k.email || k.label || 'Google Account');
      const maskedKey = escapeHtml(k.masked || '');
      let statusHtml = '';
      if (k.needs_reentry) {
        statusHtml = '<span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-rose-500/15 text-rose-400 border border-rose-500/30">⚠ RE-ENTER KEY</span>';
      } else if (!k.is_active) {
        statusHtml = '<span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#222] text-[#777] border border-[#333]">PAUSED</span>';
      } else if (k.is_cooling) {
        statusHtml = `<span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-500/15 text-amber-400 border border-amber-500/30">COOLDOWN (${Number(k.cooldown_seconds) || 0}s)</span>`;
      } else {
        statusHtml = '<span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">● ACTIVE</span>';
      }

      return `
        <tr class="hover:bg-[#14161A]/50 transition-colors">
          <td class="py-2 px-3 font-medium text-[#E8E6E1] truncate max-w-[140px]" title="${accountName}">${accountName}</td>
          <td class="py-2 px-3 font-mono text-[#D9A441] text-[11px]">${maskedKey}</td>
          <td class="py-2 px-3">${statusHtml}</td>
          <td class="py-2 px-3 text-right space-x-1 whitespace-nowrap">
            <button type="button" onclick="toggleGeminiKey('${safeId}', ${!k.is_active})"
              class="px-1.5 py-0.5 text-[10px] rounded border border-[#2B3036] hover:bg-[#1C2024] text-[#9AA0A6] hover:text-[#E8E6E1] cursor-pointer">
              ${k.is_active ? 'Pause' : 'Enable'}
            </button>
            <button type="button" onclick="deleteGeminiKey('${safeId}')"
              class="px-1.5 py-0.5 text-[10px] rounded border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 cursor-pointer">
              Remove
            </button>
          </td>
        </tr>`;
    }).join('');
  } catch (err) {
    console.warn('[Wizard] Error loading AI pool:', err.message);
  }
}
window.loadWizardGeminiKeyPool = loadWizardGeminiKeyPool;

async function verifyWizardAiKey() {
  const emailInput = document.getElementById('wizard-llm-email-input');
  const keyInput = document.getElementById('wizard-llm-key-input');
  const email = (emailInput?.value || '').trim();
  const apiKey = (keyInput?.value || '').trim();
  const feedback = document.getElementById('wizard-ai-feedback');
  const btn = document.getElementById('wizard-btn-verify-key');
  const btnText = document.getElementById('wizard-btn-verify-text');

  if (!apiKey) {
    if (feedback) {
      feedback.className = 'text-xs p-2 rounded-md border font-medium bg-rose-500/10 border-rose-500/30 text-rose-400 block';
      feedback.textContent = '⚠️ Paste a Gemini API key (AIzaSy...) first.';
    }
    return;
  }

  if (btn) btn.disabled = true;
  if (btnText) btnText.textContent = '...';
  if (feedback) feedback.className = 'hidden';

  try {
    const res = await fetch('/api/settings/ai-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey, email, label: email || 'Google Account' })
    });
    const data = await res.json();

    if (data.success) {
      window._llmKeyConnected = true;
      if (emailInput) emailInput.value = '';
      if (keyInput) keyInput.value = '';
      if (feedback) {
        feedback.className = 'text-xs p-2 rounded-md border font-medium bg-emerald-500/10 border-emerald-500/30 text-emerald-400 block';
        feedback.innerHTML = `✅ Added to AI Pool <span class="font-mono text-emerald-300">(${escapeHtml(data.maskedKey || '')})</span>`;
      }
      await loadWizardGeminiKeyPool();
      if (typeof window.loadGeminiKeyPool === 'function') await window.loadGeminiKeyPool();
      if (typeof updateSettingsTabBadges === 'function') updateSettingsTabBadges();
      if (typeof showToast === 'function') showToast('🎉 Gemini key added to AI pool!');
    } else {
      if (feedback) {
        feedback.className = 'text-xs p-2 rounded-md border font-medium bg-rose-500/10 border-rose-500/30 text-rose-400 block';
        feedback.textContent = `❌ ${data.error || 'API validation failed. Check your key.'}`;
      }
      if (typeof showToast === 'function') showToast('API key validation failed', 'error');
    }
  } catch (err) {
    if (feedback) {
      feedback.className = 'text-xs p-2 rounded-md border font-medium bg-rose-500/10 border-rose-500/30 text-rose-400 block';
      feedback.textContent = `❌ Network error: ${err.message}`;
    }
  } finally {
    if (btn) btn.disabled = false;
    if (btnText) btnText.textContent = 'Add';
  }
}

function selectWizardSchedulePreset(presetId) {
  wizardSchedulePreset = presetId;
  const presets = ['DAILY', 'TWICE', '3X', '5X', '4H'];

  presets.forEach(p => {
    const btn = document.getElementById(`wizard-preset-${p}`);
    if (!btn) return;
    if (p === presetId) {
      btn.className = 'p-3 rounded-lg border text-left transition-all border-[#D9A441] bg-[#D9A441]/10 cursor-pointer shadow-xs';
    } else {
      btn.className = 'p-3 rounded-lg border text-left transition-all border-[#2B3036] bg-[#181B20] hover:border-[#3D444D] cursor-pointer';
    }
  });
}

function updateWizardSummary() {
  const rolesEl = document.getElementById('wizard-summary-roles');
  const locsEl = document.getElementById('wizard-summary-locations');
  const schedEl = document.getElementById('wizard-summary-schedule');
  const aiEl = document.getElementById('wizard-summary-ai');

  if (rolesEl) rolesEl.innerText = wizardRolesList.length ? wizardRolesList.join(', ') : 'Open to All Roles';
  const countryTag = (wizardCountryCode && wizardCountryCode !== 'AUTO') ? ` (${wizardCountryCode})` : '';
  if (locsEl) locsEl.innerText = (wizardLocationsList.length ? wizardLocationsList.join(', ') : 'All Open Locations') + countryTag;

  const isConnected = Boolean(
    window._llmKeyConnected ||
    (window.currentEnv && window.currentEnv.GEMINI_API_KEY) ||
    (typeof hasConnectedAiKey === 'function' && hasConnectedAiKey())
  );

  if (aiEl) {
    if (isConnected) {
      const prov = document.getElementById('wizard-llm-provider')?.value || 'AI';
      aiEl.className = 'font-semibold text-emerald-400 font-mono';
      aiEl.innerText = `Connected (${prov.toUpperCase()})`;
    } else {
      aiEl.className = 'font-semibold text-[#9AA0A6] font-mono';
      aiEl.innerText = 'Not connected (optional)';
    }
  }

  const scheduleLabels = {
    'DAILY': '1x Daily Morning (8:30 AM)',
    'TWICE': '2x Morning & Evening (8:30 AM & 5:30 PM)',
    '3X': '3x Workday Pulse (8:30 AM, 1 PM, 5:30 PM)',
    '5X': '5x Peak Coverage (Every 3-4 Hours)',
    '4H': 'Every 4 Hours'
  };
  if (schedEl) schedEl.innerText = scheduleLabels[wizardSchedulePreset] || '1x Daily Morning (8:30 AM)';
}

async function finishWelcomeWizard() {
  // Sync wizard data into main app state
  if (wizardRolesList.length) {
    window.targetRolesList = [...wizardRolesList];
    if (typeof renderRoleTags === 'function') renderRoleTags();
  }
  if (wizardLocationsList.length) {
    window.targetLocationsList = [...wizardLocationsList];
    if (typeof renderLocationTags === 'function') renderLocationTags();
  }

  // Sync country scope from wizard to settings
  const countrySelect = document.getElementById('wizard-country-select');
  if (countrySelect && countrySelect.value) {
    const cfgScope = document.getElementById('cfg-scope');
    if (cfgScope) cfgScope.value = countrySelect.value;
  }

  // Default workplace to Open to All if dropdown present
  const wpSelect = document.getElementById('cfg-workplace-type');
  if (wpSelect && (!wpSelect.value || wpSelect.value === '')) {
    wpSelect.value = 'all';
  }

  // Apply scheduler preset with unified presets
  if (typeof selectSchedulerPreset === 'function') {
    selectSchedulerPreset(wizardSchedulePreset);
  }

  // Persist settings
  if (typeof saveAllSettings === 'function') {
    await saveAllSettings();
  }

  localStorage.setItem('jobryt_onboarded', 'true');
  closeWelcomeWizard();

  if (typeof showToast === 'function') {
    showToast('🚀 Setup complete! Searching for your best matches...');
  }

  // Switch to Find Jobs view
  if (typeof selectNavTab === 'function') {
    selectNavTab('feed');
  }
  if (typeof loadPendingJobs === 'function') {
    loadPendingJobs();
  }
}

async function checkFirstTimeOnboarding() {
  try {
    const onboarded = localStorage.getItem('jobryt_onboarded');
    if (onboarded === 'true' || onboarded === 'dismissed') {
      return;
    }

    // Check if user already has an active profile or roles/locations in memory
    if (window.currentProfile && (
      (Array.isArray(window.currentProfile.target_titles) && window.currentProfile.target_titles.length > 0) ||
      (Array.isArray(window.currentProfile.locations) && window.currentProfile.locations.length > 0) ||
      window.currentProfile.contact?.name
    )) {
      localStorage.setItem('jobryt_onboarded', 'true');
      return;
    }

    // Double check with backend master profile
    try {
      const res = await fetch('/api/profile');
      if (res.ok) {
        const data = await res.json();
        const prof = data.profile || data;
        if (prof && (
          (Array.isArray(prof.target_titles) && prof.target_titles.length > 0) ||
          (Array.isArray(prof.locations) && prof.locations.length > 0) ||
          prof.contact?.name
        )) {
          localStorage.setItem('jobryt_onboarded', 'true');
          return;
        }
      }
    } catch (e) {
      // Non-fatal profile check error
    }

    // Virgin setup only: trigger initial onboarding once
    setTimeout(() => {
      openWelcomeWizard();
    }, 600);
  } catch (err) {
    console.error('checkFirstTimeOnboarding error:', err);
  }
}

// Window exports
window.openWelcomeWizard = openWelcomeWizard;
window.closeWelcomeWizard = closeWelcomeWizard;
window.skipWelcomeWizard = skipWelcomeWizard;
window.addWizardRole = addWizardRole;
window.removeWizardRole = removeWizardRole;
window.addWizardLocation = addWizardLocation;
window.removeWizardLocation = removeWizardLocation;
window.onWizardCountryChange = onWizardCountryChange;
window.renderWizardLocationSuggestions = renderWizardLocationSuggestions;
window.selectWizardSchedulePreset = selectWizardSchedulePreset;
window.nextWizardStep = nextWizardStep;
window.prevWizardStep = prevWizardStep;
window.finishWelcomeWizard = finishWelcomeWizard;
window.onWizardLlmProviderChange = onWizardLlmProviderChange;
window.toggleWizardLlmKeyVisibility = toggleWizardLlmKeyVisibility;
window.verifyWizardAiKey = verifyWizardAiKey;

