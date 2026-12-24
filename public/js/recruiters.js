/**
 * Jobryt AI - Unified Outreach CRM, Follow-Up Radar & Referral Accelerator
 * Single source of truth used identically across:
 *   1. #recruiters (Full Outreach Hub)
 *   2. My Applications inline recruiter drawer (applied.js)
 *   3. Apply & Tailor Popup (opportunities.js)
 */

var _outreachContacts = [];
var _currentDraftMode = 'linkedin_connect';

function switchRecruiterSubTab(tab) {
  const valid = ['find', 'radar', 'crm'];
  const active = valid.includes(tab) ? tab : 'find';
  valid.forEach(t => {
    const panel = document.getElementById(`rec-subtab-${t}`);
    const btn = document.getElementById(`rec-subtab-btn-${t}`);
    if (panel) panel.classList.toggle('hidden', t !== active);
    if (btn) {
      btn.className = t === active
        ? 'jr-seg-tab active jr-pkg-tab-active'
        : 'jr-seg-tab';
      btn.setAttribute('aria-selected', t === active ? 'true' : 'false');
    }
  });
}
window.switchRecruiterSubTab = switchRecruiterSubTab;

function toggleAddContactDrawer(forceOpen = null) {
  const drawer = document.getElementById('rec-add-contact-drawer');
  if (!drawer) return;
  if (typeof forceOpen === 'boolean') {
    drawer.classList.toggle('hidden', !forceOpen);
  } else {
    drawer.classList.toggle('hidden');
  }
}
window.toggleAddContactDrawer = toggleAddContactDrawer;

function openRecruitersForJob(company = '', roleTitle = '', city = '') {
  if (typeof switchTab === 'function') switchTab('recruiters');
  switchRecruiterSubTab('find');
  const compEl = document.getElementById('rec-company');
  const roleEl = document.getElementById('rec-role');
  const cityEl = document.getElementById('rec-city');
  if (compEl && company) compEl.value = company;
  if (roleEl && roleTitle) roleEl.value = roleTitle;
  if (cityEl && city) cityEl.value = city;
  if (company) {
    searchRecruiters();
    draftOutreachMessage(_currentDraftMode);
  }
}
window.openRecruitersForJob = openRecruitersForJob;

function openRecruitersFromDataset(el) {
  if (!el || !el.dataset) return;
  openRecruitersForJob(el.dataset.recCompany || '', el.dataset.recRole || '', el.dataset.recCity || '');
}
window.openRecruitersFromDataset = openRecruitersFromDataset;

async function loadRecruitersHub() {
  renderAppliedQuickPicks();
  await Promise.allSettled([
    loadFollowUpRadar(),
    loadOutreachContacts()
  ]);
}
window.loadRecruitersHub = loadRecruitersHub;

function renderAppliedQuickPicks() {
  const wrap = document.getElementById('rec-quick-picks');
  if (!wrap) return;
  let appliedJobs = [];
  if (typeof appliedJobsCache !== 'undefined') {
    if (appliedJobsCache instanceof Map) {
      appliedJobs = Array.from(appliedJobsCache.values());
    } else if (Array.isArray(appliedJobsCache)) {
      appliedJobs = appliedJobsCache;
    }
  }
  const pendingJobs = Array.isArray(window.allLoadedPendingJobs) && window.allLoadedPendingJobs.length
    ? window.allLoadedPendingJobs
    : (Array.isArray(window._allPendingJobs) ? window._allPendingJobs : []);

  const seen = new Set();
  const unique = [];
  for (const j of appliedJobs) {
    const key = `${(j.company || '').toLowerCase()}::${(j.title || '').toLowerCase()}`;
    if (!j.company || seen.has(key)) continue;
    seen.add(key);
    unique.push({ ...j, _pickKind: 'applied' });
    if (unique.length >= 5) break;
  }
  for (const j of pendingJobs) {
    if (unique.length >= 8) break;
    const key = `${(j.company || '').toLowerCase()}::${(j.title || '').toLowerCase()}`;
    if (!j.company || seen.has(key)) continue;
    seen.add(key);
    unique.push({ ...j, _pickKind: 'match' });
  }
  if (unique.length === 0) {
    wrap.innerHTML = '<span class="text-[11px] text-[#9AA0A6]">Run a job scan or save an application to see 1-click company referral shortcuts here.</span>';
    return;
  }
  wrap.innerHTML = unique.map(j => {
    const scoreVal = Number(j.score ?? j.match_score ?? 0);
    const pill = j._pickKind === 'applied'
      ? '<span class="text-[10px] font-mono text-[#5FA8A0]">Applied</span>'
      : (scoreVal > 0 ? `<span class="text-[10px] font-mono text-[#D9A441]">${Math.round(scoreVal)}%</span>` : '');
    return `
      <button type="button"
        data-rec-company="${escapeHtml(j.company || '')}"
        data-rec-role="${escapeHtml(j.title || '')}"
        data-rec-city="${escapeHtml(j.location || '')}"
        onclick="openRecruitersFromDataset(this)"
        class="px-2.5 py-1 rounded-full text-[11px] bg-[var(--jr-subtle)] hover:bg-[var(--jr-surface)] text-[var(--jr-ink)] border border-[var(--jr-hairline)] hover:border-[var(--jr-brand)] cursor-pointer transition-colors inline-flex items-center gap-1.5">
        <span class="font-medium">${escapeHtml(j.company)}</span>
        <span class="text-[var(--jr-ink-muted)]">· ${escapeHtml((j.title || '').slice(0, 24))}</span>
        ${pill}
      </button>
    `;
  }).join('');
}
window.renderAppliedQuickPicks = renderAppliedQuickPicks;

async function loadFollowUpRadar() {
  const container = document.getElementById('rec-followup-radar');
  if (!container) return;
  try {
    const browserTz = (() => {
      try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { return ''; }
    })();
    const tzQuery = browserTz ? `?tz=${encodeURIComponent(browserTz)}` : '';
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const res = await fetcher(`/api/recruiters/followups${tzQuery}`, {}, { timeoutMs: 12000, retries: 1 });
    const data = await res.json();
    if (!data.success) return;
    const items = data.items || [];
    const badge = document.getElementById('rec-radar-count');
    if (badge) badge.textContent = String(items.length);

    if (items.length === 0) {
      container.innerHTML = `
        <div class="p-4 rounded-lg bg-[#111317] border border-[#2B3036] text-xs text-[#9AA0A6]">
          All caught up! Active applications will automatically appear here on Day 7 (Applied) and Day 1 (Interview Thank-You).
        </div>
      `;
      return;
    }

    container.innerHTML = items.map(item => {
      const pillCls = item.urgency === 'overdue'
        ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
        : (item.urgency === 'due_today'
          ? 'bg-[#D9A441]/15 text-[#D9A441] border-[#D9A441]/30'
          : 'bg-[#5FA8A0]/15 text-[#5FA8A0] border-[#5FA8A0]/30');
      const urgencyLabel = item.urgency === 'overdue'
        ? `${Math.abs(item.days_delta)}d overdue`
        : (item.urgency === 'due_today' ? 'Due today' : `In ${item.days_delta}d`);
      const icsUrl = `/api/recruiters/followups/${encodeURIComponent(item.id)}/calendar.ics?company=${encodeURIComponent(item.company)}&role=${encodeURIComponent(item.role_title || '')}&reason=${encodeURIComponent(item.reason || '')}&date=${encodeURIComponent(item.due_date || '')}`;
      return `
        <div class="p-3.5 rounded-lg bg-[#111317] border border-[#2B3036] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-xs font-bold text-[#E8E6E1]">${escapeHtml(item.company)}</span>
              ${item.role_title ? `<span class="text-xs text-[#9AA0A6]">· ${escapeHtml(item.role_title)}</span>` : ''}
              <span class="px-2 py-0.5 rounded text-[10px] font-mono border ${pillCls}">${escapeHtml(urgencyLabel)}</span>
            </div>
            <p class="text-[11px] text-[#9AA0A6] mt-0.5">${escapeHtml(item.reason)} · Due ${escapeHtml(item.due_date)}</p>
          </div>
          <div class="flex items-center gap-2 shrink-0 flex-wrap">
            <button type="button"
              data-company="${escapeHtml(item.company || '')}"
              data-role="${escapeHtml(item.role_title || '')}"
              data-contact="${escapeHtml(item.contact_name || '')}"
              data-stage="${escapeHtml(item.stage || 'Applied')}"
              onclick="draftRadarFollowUpFromDataset(this)"
              class="px-2.5 py-1.5 rounded text-[11px] font-semibold bg-[#D9A441] hover:bg-[#C59132] text-[#14161A] cursor-pointer">
              Draft Follow-Up
            </button>
            <a href="${escapeHtml(icsUrl)}" download
              class="px-2.5 py-1.5 rounded text-[11px] font-medium bg-[#242830] hover:bg-[#2B3036] text-[#E8E6E1] border border-[#2B3036]">
              + Calendar (.ics)
            </a>
          </div>
        </div>
      `;
    }).join('');
  } catch (_) { }
}
window.loadFollowUpRadar = loadFollowUpRadar;

function draftRadarFollowUpFromDataset(el) {
  if (!el || !el.dataset) return;
  draftRadarFollowUp(el.dataset.company || '', el.dataset.role || '', el.dataset.contact || '', el.dataset.stage || 'Applied');
}
window.draftRadarFollowUpFromDataset = draftRadarFollowUpFromDataset;

function draftRadarFollowUp(company, roleTitle, contactName, stage) {
  switchRecruiterSubTab('find');
  if (document.getElementById('rec-company')) document.getElementById('rec-company').value = company || '';
  if (document.getElementById('rec-role')) document.getElementById('rec-role').value = roleTitle || '';
  if (document.getElementById('rec-contact-name-draft')) document.getElementById('rec-contact-name-draft').value = contactName || '';
  window._currentDraftStage = stage || 'Applied';
  selectOutreachMode('stage_followup');
  draftOutreachMessage('stage_followup');
}
window.draftRadarFollowUp = draftRadarFollowUp;

function buildSavedCompanyContactsStripHtml(data) {
  const contacts = Array.isArray(data?.savedCompanyContacts) ? data.savedCompanyContacts : [];
  if (contacts.length === 0) return '';
  const chips = contacts.slice(0, 6).map((c) => {
    const name = String(c.contact_name || '').trim() || 'Contact';
    const role = String(c.contact_role || '').trim();
    const status = String(c.status || 'to_contact').replace(/_/g, ' ');
    const safeUrl = (c.profile_url && /^https?:\/\//i.test(c.profile_url)) ? c.profile_url : '';
    return `
      <div class="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#16191E] border border-[#2B3036] text-xs">
        <div class="min-w-0">
          <span class="font-semibold text-[#E8E6E1]">${escapeHtml(name)}</span>
          ${role ? `<span class="text-[#9AA0A6] text-[11px]"> · ${escapeHtml(role)}</span>` : ''}
          <span class="ml-1.5 px-1.5 py-0.5 rounded text-[10px] bg-[#242830] text-[#9AA0A6] uppercase">${escapeHtml(status)}</span>
        </div>
        ${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="text-[11px] text-[#5FA8A0] hover:underline shrink-0">Profile ↗</a>` : ''}
        <button type="button" data-draft-contact-name="${escapeHtml(name)}" onclick="prefillSavedContactDraft(this)"
          class="uow-saved-contact-draft px-2 py-0.5 rounded text-[11px] font-semibold bg-[#242830] hover:bg-[#2B3036] text-[#D9A441] border border-[#2B3036] cursor-pointer shrink-0">
          Draft to ${escapeHtml(name.split(' ')[0])}
        </button>
      </div>
    `;
  }).join('');

  return `
    <div class="p-3 rounded-lg bg-[#111317] border border-[#2B3036] space-y-2" data-saved-company-contacts="true">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-semibold uppercase tracking-wider text-[#D9A441]">Saved Contacts at ${escapeHtml(data.company || 'Company')} (${contacts.length})</span>
        <span class="text-[11px] text-[#9AA0A6]">Reused across jobs at this company</span>
      </div>
      <div class="flex flex-wrap gap-2">${chips}</div>
    </div>
  `;
}

function prefillSavedContactDraft(btn) {
  const name = btn?.getAttribute('data-draft-contact-name') || '';
  if (!name) return;
  const widgetRoot = btn.closest('[data-uow-root="true"]');
  if (widgetRoot && typeof widgetRoot._draftToContact === 'function') {
    widgetRoot._draftToContact(name);
    return;
  }
  const input = document.getElementById('rec-contact-name-draft');
  if (input) {
    input.value = name;
    input.focus();
    if (typeof showToast === 'function') showToast(`Recipient pre-filled: ${name}`);
  }
}
window.prefillSavedContactDraft = prefillSavedContactDraft;

function buildPeopleDiscoveryGridHtml(data) {
  const affils = Array.isArray(data.sharedAffiliations) && data.sharedAffiliations.length > 0
    ? `Shared: ${data.sharedAffiliations.slice(0, 2).join(', ')}`
    : `Find alumni & former colleagues at ${data.company}`;
  const pillCls = 'px-3 py-2 rounded-lg bg-[#111317] border border-[#2B3036] hover:border-[#D9A441]/50 hover:bg-[#181C22] transition-colors flex items-center justify-between gap-2 text-xs font-semibold text-[#E8E6E1]';
  return `
    ${buildSavedCompanyContactsStripHtml(data)}
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">
      <a href="${escapeHtml(data.alumniColleaguesSearchUrl || data.peersSearchUrl || '#')}" target="_blank" rel="noopener noreferrer"
        class="${pillCls}" title="${escapeHtml(affils)}">
        <span class="truncate">Alumni &amp; Peers</span>
        <span class="text-[#9AA0A6] text-[11px] shrink-0">↗</span>
      </a>
      <a href="${escapeHtml(data.xRaySearchUrl || '#')}" target="_blank" rel="noopener noreferrer"
        class="${pillCls}" title="Recruiters &amp; Talent Acquisition at ${escapeHtml(data.company)}">
        <span class="truncate">Recruiters</span>
        <span class="text-[#9AA0A6] text-[11px] shrink-0">↗</span>
      </a>
      <a href="${escapeHtml(data.leadershipSearchUrl || '#')}" target="_blank" rel="noopener noreferrer"
        class="${pillCls}" title="Hiring Managers, Directors &amp; Leads at ${escapeHtml(data.company)}">
        <span class="truncate">Hiring Managers</span>
        <span class="text-[#9AA0A6] text-[11px] shrink-0">↗</span>
      </a>
      <a href="${escapeHtml(data.peersSearchUrl || data.linkedInSearchUrl || '#')}" target="_blank" rel="noopener noreferrer"
        class="${pillCls}" title="${escapeHtml(data.role || 'Peers')} at ${escapeHtml(data.company)}">
        <span class="truncate">Team Peers</span>
        <span class="text-[#9AA0A6] text-[11px] shrink-0">↗</span>
      </a>
    </div>
  `;
}

/**
 * Shared Unified Outreach & Referral Widget mounted identically across:
 *   - Apply & Tailor Popup (opportunities.js)
 *   - My Applications inline drawer (applied.js)
 */
async function renderUnifiedOutreachWidget(containerEl, { company = '', role = '', location = '', stage = 'Applied', appliedJobId = '' } = {}) {
  if (!containerEl || !company) return;
  const uid = `uow_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  containerEl.innerHTML = `
    <div class="flex items-center gap-2 py-4 text-xs text-[#9AA0A6]">
      <svg class="w-4 h-4 animate-spin text-[#D9A441]" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3"></circle>
        <path class="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"></path>
      </svg>
      <span>Loading contacts &amp; search links...</span>
    </div>
  `;

  const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
  try {
    const searchRes = await fetcher(`/api/recruiters/search?company=${encodeURIComponent(company)}&city=${encodeURIComponent(location || '')}&role=${encodeURIComponent(role || '')}`, {}, { timeoutMs: 12000, retries: 1 });
    const data = await searchRes.json();
    if (!data.success) {
      containerEl.innerHTML = `<p class="text-xs text-rose-400">${escapeHtml(data.error || 'Unable to load outreach links.')}</p>`;
      return;
    }

    containerEl.innerHTML = `
      <div class="space-y-3" id="${uid}" data-uow-root="true">
        ${buildPeopleDiscoveryGridHtml(data)}
        <div class="p-3 rounded-lg bg-[#111317] border border-[#2B3036] space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap gap-1.5">
              <button type="button" data-uow-mode="referral_request" class="uow-mode-btn px-2.5 py-1 rounded text-[11px] font-semibold bg-[#D9A441] text-[#14161A] cursor-pointer">Referral</button>
              <button type="button" data-uow-mode="linkedin_connect" class="uow-mode-btn px-2.5 py-1 rounded text-[11px] font-medium bg-[#1C1F24] text-[#CBD5E1] border border-[#2B3036] cursor-pointer">LinkedIn</button>
              <button type="button" data-uow-mode="hiring_manager_email" class="uow-mode-btn px-2.5 py-1 rounded text-[11px] font-medium bg-[#1C1F24] text-[#CBD5E1] border border-[#2B3036] cursor-pointer">Email</button>
            </div>
            <div class="flex items-center gap-1.5">
              <button type="button" class="uow-copy-btn px-2.5 py-1 rounded text-[11px] font-semibold bg-[#242830] hover:bg-[#2B3036] text-[#D9A441] border border-[#2B3036] cursor-pointer">Copy</button>
              <button type="button" class="uow-toggle-save-btn px-2.5 py-1 rounded text-[11px] font-medium bg-[#242830] hover:bg-[#2B3036] text-[#E8E6E1] border border-[#2B3036] cursor-pointer">+ Save Contact</button>
            </div>
          </div>
          <div class="relative">
            <textarea class="uow-textarea w-full px-3 py-2 rounded-md bg-[#16191E] border border-[#2B3036] text-xs text-[#E8E6E1] leading-relaxed outline-none min-h-[140px] resize-y" rows="6" placeholder="Your outreach message will appear here...">${escapeHtml(data.draftLinkedInNote || '')}</textarea>
            <div class="uow-loader-overlay hidden absolute inset-0 rounded-md bg-[#16191E]/85 backdrop-blur-[1px] items-center justify-center gap-2 text-xs text-[#D9A441] font-medium">
              <svg class="w-4 h-4 animate-spin text-[#D9A441]" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3"></circle>
                <path class="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"></path>
              </svg>
              <span class="uow-loader-label">Drafting message...</span>
            </div>
          </div>
          <div class="uow-save-drawer hidden flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 pt-2 border-t border-[#2B3036]/60">
            <input type="text" class="uow-save-name w-full sm:flex-1 sm:min-w-[140px] px-2.5 py-1.5 rounded bg-[#16191E] border border-[#2B3036] text-xs text-[#E8E6E1] outline-none" placeholder="Contact name (e.g. Alex Chen)">
            <input type="url" class="uow-save-url w-full sm:flex-1 sm:min-w-[160px] px-2.5 py-1.5 rounded bg-[#16191E] border border-[#2B3036] text-xs text-[#E8E6E1] outline-none" placeholder="LinkedIn URL (optional)">
            <button type="button" class="uow-save-btn w-full sm:w-auto px-3 py-1.5 rounded text-[11px] font-semibold bg-[#D9A441] hover:bg-[#C59132] text-[#14161A] cursor-pointer shrink-0">Save (+7d)</button>
          </div>
        </div>
      </div>
    `;

    const root = document.getElementById(uid);
    if (!root) return;
    const textarea = root.querySelector('.uow-textarea');
    const overlay = root.querySelector('.uow-loader-overlay');
    const loaderLabel = root.querySelector('.uow-loader-label');
    const copyBtn = root.querySelector('.uow-copy-btn');
    const saveDrawer = root.querySelector('.uow-save-drawer');
    const setDraftLoading = (isLoading, labelText = 'Drafting message...') => {
      if (overlay) {
        overlay.classList.toggle('hidden', !isLoading);
        overlay.classList.toggle('flex', isLoading);
      }
      if (loaderLabel) loaderLabel.textContent = labelText;
      if (textarea) textarea.disabled = isLoading;
      if (copyBtn) copyBtn.disabled = isLoading;
    };

    let activeMode = 'referral_request';
    const loadMode = async (mode, contactName = '') => {
      activeMode = mode || activeMode;
      root.querySelectorAll('.uow-mode-btn').forEach(b => {
        const active = b.getAttribute('data-uow-mode') === activeMode;
        b.className = active
          ? 'uow-mode-btn px-2.5 py-1 rounded text-[11px] font-semibold bg-[#D9A441] text-[#14161A] cursor-pointer'
          : 'uow-mode-btn px-2.5 py-1 rounded text-[11px] font-medium bg-[#1C1F24] text-[#CBD5E1] border border-[#2B3036] cursor-pointer';
      });
      setDraftLoading(true, contactName ? `Drafting message for ${contactName}...` : 'Drafting message...');
      try {
        const dRes = await fetcher('/api/recruiters/draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: activeMode, company, role_title: role, stage, contact_name: contactName || '' })
        }, { timeoutMs: 18000, retries: 1, cancelKey: `uow-draft-${uid}` });
        const d = await dRes.json();
        if (d.success && textarea) {
          textarea.value = d.subject ? `Subject: ${d.subject}\n\n${d.body}` : d.body;
        } else if (textarea) {
          textarea.value = d.error || 'AI is busy right now — please try again in a moment.';
        }
      } catch (err) {
        if (err && err.name !== 'AbortError' && textarea) {
          textarea.value = err.message || 'Taking longer than expected — please try again in a moment.';
        }
      } finally {
        setDraftLoading(false);
      }
    };
    root._draftToContact = (contactName) => loadMode(activeMode, contactName);

    root.querySelectorAll('.uow-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => loadMode(btn.getAttribute('data-uow-mode')));
    });
    root.querySelector('.uow-copy-btn')?.addEventListener('click', () => {
      const txt = textarea?.value?.trim();
      if (txt && typeof window.copyTextSafe === 'function') {
        window.copyTextSafe(txt).then((ok) => {
          if (ok && typeof showToast === 'function') showToast('Outreach message copied!');
        });
      }
    });
    root.querySelector('.uow-toggle-save-btn')?.addEventListener('click', () => {
      if (!saveDrawer) return;
      const opening = saveDrawer.classList.contains('hidden');
      saveDrawer.classList.toggle('hidden', !opening);
      saveDrawer.classList.toggle('flex', opening);
      if (opening) saveDrawer.querySelector('.uow-save-name')?.focus();
    });
    root.querySelector('.uow-save-btn')?.addEventListener('click', async () => {
      const nameVal = root.querySelector('.uow-save-name')?.value?.trim();
      const urlVal = root.querySelector('.uow-save-url')?.value?.trim() || '';
      if (!nameVal) {
        if (typeof showToast === 'function') showToast('Enter a contact name to save.', 'error');
        return;
      }
      const nextFollowup = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      const sRes = await fetch('/api/recruiters/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company,
          role_title: role,
          contact_name: nameVal,
          profile_url: urlVal,
          status: 'contacted',
          last_contacted_at: new Date().toISOString().slice(0, 10),
          next_followup_at: nextFollowup,
          applied_job_id: appliedJobId || ''
        })
      });
      const sData = await sRes.json();
      if (sData.success) {
        if (typeof showToast === 'function') showToast('Saved to Outreach CRM (+7d Follow-Up scheduled)!');
        if (root.querySelector('.uow-save-name')) root.querySelector('.uow-save-name').value = '';
        if (root.querySelector('.uow-save-url')) root.querySelector('.uow-save-url').value = '';
      } else if (typeof showToast === 'function') {
        showToast(sData.error || 'Could not save contact.', 'error');
      }
    });

    // Auto-load Warm Referral message immediately
    loadMode('referral_request');
  } catch (err) {
    containerEl.innerHTML = `<p class="text-xs text-rose-400">${escapeHtml(err.message)}</p>`;
  }
}
window.renderUnifiedOutreachWidget = renderUnifiedOutreachWidget;

async function searchRecruiters() {
  const company = document.getElementById('rec-company')?.value.trim();
  const city = document.getElementById('rec-city')?.value.trim() || '';
  const role = document.getElementById('rec-role')?.value.trim() || '';
  if (!company) {
    if (typeof showToast === 'function') showToast('Please enter a company name first.', 'error');
    return;
  }
  const resultsEl = document.getElementById('rec-results');
  if (resultsEl) {
    resultsEl.classList.remove('hidden');
    resultsEl.innerHTML = '<p class="text-xs text-[#9AA0A6] font-mono">Generating global X-Ray & alumni referral searches...</p>';
  }
  try {
    const url = `/api/recruiters/search?company=${encodeURIComponent(company)}&city=${encodeURIComponent(city)}&role=${encodeURIComponent(role)}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.success && resultsEl) {
      resultsEl.innerHTML = buildPeopleDiscoveryGridHtml(data);
    }
  } catch (err) {
    if (resultsEl) resultsEl.innerHTML = `<p class="text-xs text-rose-400">${escapeHtml(err.message)}</p>`;
  }
}
window.searchRecruiters = searchRecruiters;

function selectOutreachMode(mode) {
  _currentDraftMode = mode;
  document.querySelectorAll('[data-outreach-mode]').forEach(btn => {
    const active = btn.getAttribute('data-outreach-mode') === mode;
    btn.className = active
      ? 'px-3 py-1.5 rounded-md text-xs font-semibold bg-[#D9A441] text-[#14161A] cursor-pointer'
      : 'px-3 py-1.5 rounded-md text-xs font-medium bg-[#1C1F24] hover:bg-[#242830] text-[#CBD5E1] border border-[#2B3036] cursor-pointer';
  });
}
window.selectOutreachMode = selectOutreachMode;

async function draftOutreachMessage(modeOverride = null) {
  const mode = modeOverride || _currentDraftMode || 'linkedin_connect';
  const company = document.getElementById('rec-company')?.value.trim();
  const role_title = document.getElementById('rec-role')?.value.trim() || '';
  const contact_name = document.getElementById('rec-contact-name-draft')?.value.trim() || '';
  if (!company) {
    if (typeof showToast === 'function') showToast('Enter a target company first.', 'error');
    return;
  }
  const box = document.getElementById('rec-draft-output');
  const subjWrap = document.getElementById('rec-draft-subject-wrap');
  const subjEl = document.getElementById('rec-draft-subject');
  const counterEl = document.getElementById('rec-draft-counter');
  const loadingEl = document.getElementById('rec-draft-loading');
  const overlayEl = document.getElementById('rec-draft-loader-overlay');
  const draftBtn = document.getElementById('btn-rec-draft');

  // Clear stale subject immediately so previous mode's subject never lingers while loading
  if (subjWrap && subjEl) {
    subjWrap.classList.add('hidden');
    subjEl.value = '';
  }
  if (loadingEl) {
    loadingEl.classList.remove('hidden');
    loadingEl.classList.add('flex');
  }
  if (overlayEl) {
    overlayEl.classList.remove('hidden');
    overlayEl.classList.add('flex');
  }
  if (draftBtn) draftBtn.disabled = true;
  if (box) { box.value = ''; box.disabled = true; }

  try {
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const res = await fetcher('/api/recruiters/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode,
        company,
        role_title,
        contact_name,
        stage: window._currentDraftStage || 'Applied'
      })
    }, { timeoutMs: 18000, retries: 1, cancelKey: 'recruiter-hub-draft' });
    const data = await res.json();
    if (data.success) {
      if (box) box.value = data.body || '';
      if (subjWrap && subjEl) {
        if (data.subject) {
          subjWrap.classList.remove('hidden');
          subjEl.value = data.subject;
        } else {
          subjWrap.classList.add('hidden');
          subjEl.value = '';
        }
      }
      if (counterEl) {
        counterEl.textContent = data.max_chars
          ? `${data.char_count} / ${data.max_chars} chars (LinkedIn limit)`
          : `${data.char_count} chars`;
      }
    } else if (box) {
      box.value = data.error || 'AI is busy right now — please try again in a moment.';
    }
  } catch (err) {
    if (err && err.name !== 'AbortError' && box) {
      box.value = err.message || 'Taking longer than expected — please try again in a moment.';
    }
  } finally {
    if (loadingEl) {
      loadingEl.classList.add('hidden');
      loadingEl.classList.remove('flex');
    }
    if (overlayEl) {
      overlayEl.classList.add('hidden');
      overlayEl.classList.remove('flex');
    }
    if (box) box.disabled = false;
    if (draftBtn) draftBtn.disabled = false;
  }
}
window.draftOutreachMessage = draftOutreachMessage;

function copyOutreachDraft() {
  const subj = document.getElementById('rec-draft-subject')?.value.trim();
  const body = document.getElementById('rec-draft-output')?.value.trim();
  if (!body) return;
  const full = subj ? `Subject: ${subj}\n\n${body}` : body;
  if (typeof window.copyTextSafe === 'function') {
    window.copyTextSafe(full).then((ok) => {
      if (ok && typeof showToast === 'function') showToast('Outreach message copied!');
    });
  }
}
window.copyOutreachDraft = copyOutreachDraft;

async function loadOutreachContacts() {
  const listEl = document.getElementById('rec-contacts-list');
  if (!listEl) return;
  try {
    const res = await fetch('/api/recruiters/contacts');
    const data = await res.json();
    _outreachContacts = Array.isArray(data.contacts) ? data.contacts : [];
    const cnt = document.getElementById('rec-contacts-count');
    if (cnt) cnt.textContent = String(_outreachContacts.length);

    if (_outreachContacts.length === 0) {
      listEl.innerHTML = '<p class="text-xs text-[#9AA0A6] py-3">No saved contacts yet. Add recruiters or hiring managers below to track follow-ups.</p>';
      return;
    }

    listEl.innerHTML = _outreachContacts.map(c => `
      <div class="p-3.5 rounded-lg bg-[#111317] border border-[#2B3036] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-bold text-[#E8E6E1]">${escapeHtml(c.contact_name)}</span>
            ${c.contact_role ? `<span class="text-[11px] text-[#9AA0A6]">(${escapeHtml(c.contact_role)})</span>` : ''}
            <span class="text-[11px] font-semibold text-[#D9A441]">${escapeHtml(c.company)}</span>
            <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-[#242830] text-[#CBD5E1] border border-[#2B3036]">${escapeHtml(c.status)}</span>
          </div>
          <div class="text-[11px] text-[#9AA0A6] mt-0.5 flex items-center gap-2 flex-wrap">
            ${c.email ? `<span>${escapeHtml(c.email)}</span>` : ''}
            ${c.profile_url ? `<a href="${escapeHtml(c.profile_url)}" target="_blank" rel="noopener noreferrer" class="text-[#5FA8A0] hover:underline">Profile ↗</a>` : ''}
            ${c.next_followup_at ? `<span>· Follow-up: ${escapeHtml(c.next_followup_at)}</span>` : ''}
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" data-contact-id="${escapeHtml(c.id)}" onclick="logContactTouchpoint(this.dataset.contactId)"
            class="px-2.5 py-1 rounded text-[11px] font-medium bg-[#242830] hover:bg-[#2B3036] text-[#5FA8A0] border border-[#2B3036] cursor-pointer">
            Mark Contacted
          </button>
          <button type="button" data-contact-id="${escapeHtml(c.id)}" onclick="removeOutreachContact(this.dataset.contactId)"
            class="px-2 py-1 rounded text-[11px] bg-[#242830] hover:bg-rose-500/20 text-rose-400 border border-[#2B3036] cursor-pointer">
            Delete
          </button>
        </div>
      </div>
    `).join('');
  } catch (_) { }
}
window.loadOutreachContacts = loadOutreachContacts;

async function saveOutreachContact() {
  const company = document.getElementById('crm-company')?.value.trim() || document.getElementById('rec-company')?.value.trim();
  const contact_name = document.getElementById('crm-name')?.value.trim();
  const contact_role = document.getElementById('crm-role')?.value.trim() || '';
  const email = document.getElementById('crm-email')?.value.trim() || '';
  const profile_url = document.getElementById('crm-url')?.value.trim() || '';
  const next_followup_at = document.getElementById('crm-followup')?.value.trim() || '';

  if (!company || !contact_name) {
    if (typeof showToast === 'function') showToast('Company and Contact Name are required.', 'error');
    return;
  }
  try {
    const res = await fetch('/api/recruiters/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ company, contact_name, contact_role, email, profile_url, next_followup_at })
    });
    const data = await res.json();
    if (data.success) {
      if (typeof showToast === 'function') showToast('Contact saved to Outreach CRM!');
      ['crm-name', 'crm-role', 'crm-email', 'crm-url', 'crm-followup'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      toggleAddContactDrawer(false);
      await loadRecruitersHub();
    } else {
      if (typeof showToast === 'function') showToast(data.error || 'Could not save contact.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Error: ' + err.message, 'error');
  }
}
window.saveOutreachContact = saveOutreachContact;

async function logContactTouchpoint(id) {
  const today = new Date().toISOString().slice(0, 10);
  const next = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  try {
    const res = await fetch(`/api/recruiters/contacts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'contacted', last_contacted_at: today, next_followup_at: next })
    });
    const data = await res.json();
    if (data.success) {
      if (typeof showToast === 'function') showToast('Logged outreach — next follow-up set for +7 days.');
      await loadRecruitersHub();
    }
  } catch (_) { }
}
window.logContactTouchpoint = logContactTouchpoint;

async function removeOutreachContact(id) {
  try {
    const res = await fetch(`/api/recruiters/contacts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      if (typeof showToast === 'function') showToast('Contact removed.');
      await loadRecruitersHub();
    }
  } catch (_) { }
}
window.removeOutreachContact = removeOutreachContact;
