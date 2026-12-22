/**
 * Jobryt AI - Instant Job Studio (#custom)
 * 1-Click URL auto-import, multilingual Skill Ledger v5 fit evaluation,
 * grounded Screening Q&A & STAR Interview Prep, and seamless Tailor / Save / Outreach links.
 */

function initCustomStudioBookmarklet() {
  const link = document.getElementById('jobryt-bookmarklet-link');
  if (link && typeof window !== 'undefined' && window.location && window.location.origin) {
    const origin = window.location.origin;
    link.href = `javascript:void(window.open('${origin}/#custom?import='+encodeURIComponent(location.href),'_blank'))`;
  }
  // Auto-import if opened via Bookmarklet (#custom?import=...)
  try {
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?import=');
    if (hash.toLowerCase().startsWith('#custom') && qIdx !== -1) {
      const importUrl = decodeURIComponent(hash.slice(qIdx + 8));
      if (/^https?:\/\//i.test(importUrl)) {
        const input = document.getElementById('cust-import-url');
        if (input) input.value = importUrl;
        setTimeout(() => importCustomJobUrl(importUrl), 150);
      }
    }
  } catch (_) { }
}
if (typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', initCustomStudioBookmarklet);
  window.addEventListener('hashchange', initCustomStudioBookmarklet);
}

async function importCustomJobUrl(explicitUrl = null) {
  const input = document.getElementById('cust-import-url');
  const statusEl = document.getElementById('cust-import-status');
  const btn = document.getElementById('btn-import-job-url');
  const rawUrl = (explicitUrl || input?.value || document.getElementById('cust-url')?.value || '').trim();

  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
    if (typeof showToast === 'function') showToast('Please paste a valid http:// or https:// job posting URL.', 'error');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Importing...';
  }
  if (statusEl) {
    statusEl.className = 'text-[11px] mt-1.5 font-mono text-[#D9A441]';
    statusEl.textContent = 'Fetching posting metadata and description...';
  }

  try {
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const res = await fetcher('/api/pipeline/import-job-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: rawUrl })
    }, { timeoutMs: 18000, retries: 1, cancelKey: 'custom-import-url' });
    const data = await res.json();
    if (data.success && data.job) {
      const j = data.job;
      if (j.title && document.getElementById('cust-title')) document.getElementById('cust-title').value = j.title;
      if (j.company && document.getElementById('cust-company')) document.getElementById('cust-company').value = j.company;
      if (j.location && document.getElementById('cust-location')) document.getElementById('cust-location').value = j.location;
      if (document.getElementById('cust-url')) document.getElementById('cust-url').value = j.url || rawUrl;
      if (j.description && document.getElementById('cust-desc')) document.getElementById('cust-desc').value = j.description;

      if (statusEl) {
        statusEl.className = 'text-[11px] mt-1.5 font-mono text-emerald-400 flex items-center flex-wrap gap-2';
        const isFollowableAts = /(?:myworkdayjobs\.com|greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com)/i.test(rawUrl);
        const esc = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');
        const followBtnHtml = (isFollowableAts && j.company)
          ? `<button type="button" data-follow-url="${esc(rawUrl)}" data-follow-company="${esc(j.company)}" onclick="followCompanyFromCustom(this)"
              class="px-2 py-0.5 rounded bg-[#242830] hover:bg-[#2B3036] text-[#D9A441] border border-[#2B3036] font-sans text-[11px] font-semibold cursor-pointer">+ Follow ${esc(j.company)}</button>`
          : '';
        const knownContactHtml = (Array.isArray(j.known_contacts) && j.known_contacts.length > 0)
          ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold bg-[#D9A441]/15 text-[#D9A441] border border-[#D9A441]/30">Known Contact: ${esc(j.known_contacts[0].contact_name || 'Contact')}${j.known_contacts.length > 1 ? ` +${j.known_contacts.length - 1}` : ''}</span>`
          : '';
        statusEl.innerHTML = `<span>Imported via ${esc(j.extraction_method || 'parser')} (${(j.description || '').length} chars). Review fields and click Evaluate Match Score.</span>${knownContactHtml}${followBtnHtml}`;
      }
      if (typeof showToast === 'function') showToast('Job details imported from URL!');
    } else {
      if (document.getElementById('cust-url')) document.getElementById('cust-url').value = rawUrl;
      if (statusEl) {
        statusEl.className = 'text-[11px] mt-1.5 font-mono text-amber-400';
        statusEl.textContent = data.error || 'Could not auto-extract this page — paste the job text below.';
      }
      if (typeof showToast === 'function') showToast(data.error || 'Paste the job description text below.', 'error');
    }
  } catch (err) {
    if (statusEl) {
      statusEl.className = 'text-[11px] mt-1.5 font-mono text-rose-400';
      statusEl.textContent = 'Network error importing URL: ' + err.message;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Import from URL';
    }
  }
}
window.importCustomJobUrl = importCustomJobUrl;

async function followCompanyFromCustom(btn) {
  const url = btn?.getAttribute('data-follow-url') || '';
  const company = btn?.getAttribute('data-follow-company') || '';
  if (!url) return;
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Adding...';
  try {
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const dRes = await fetcher('/api/settings/target-companies/detect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: url })
    }, { timeoutMs: 15000, retries: 0 });
    const d = await dRes.json();
    if (!d.success) {
      if (typeof showToast === 'function') showToast(d.error || 'Could not follow company.', 'error');
      btn.disabled = false;
      btn.textContent = orig;
      return;
    }
    const cur = Array.isArray(window.targetCompaniesList) ? window.targetCompaniesList : [];
    const nextList = [...cur, {
      id: `tc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      company: company || d.company,
      url: d.url,
      ats: d.ats,
      added_at: new Date().toISOString()
    }];
    const sRes = await fetcher('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_companies: nextList })
    }, { timeoutMs: 15000, retries: 0 });
    const sData = await sRes.json();
    if (sData.success) {
      window.targetCompaniesList = Array.isArray(sData.target_companies) ? sData.target_companies : nextList;
      if (typeof renderTargetCompaniesWatchlist === 'function') renderTargetCompaniesWatchlist();
      btn.textContent = `✓ Following ${company || d.company}`;
      if (typeof showToast === 'function') showToast(`Added ${company || d.company} (${d.ats}) to Target Companies Watchlist!`, 'success');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message || 'Could not follow company.', 'error');
    btn.disabled = false;
    btn.textContent = orig;
  }
}
window.followCompanyFromCustom = followCompanyFromCustom;

async function evaluateCustomJob() {
  const title = document.getElementById('cust-title')?.value.trim();
  const company = document.getElementById('cust-company')?.value.trim();
  const location = document.getElementById('cust-location')?.value.trim();
  const url = document.getElementById('cust-url')?.value.trim();
  const description = document.getElementById('cust-desc')?.value.trim();

  if (!title || title.length < 3) {
    if (typeof showToast === 'function') showToast('Job title is required (at least 3 characters).', 'error');
    return;
  }
  if (title.length > 150) {
    if (typeof showToast === 'function') showToast('Job title is too long (maximum 150 characters).', 'error');
    return;
  }
  if (!description || description.length < 150) {
    if (typeof showToast === 'function') showToast('Job description is too brief (minimum 150 characters). Please paste the full job posting.', 'error');
    return;
  }
  if (url && !/^https?:\/\/[^\s$.?#].[^\s]*$/i.test(url)) {
    if (typeof showToast === 'function') showToast('Invalid URL format. Please enter a link starting with http:// or https://, or leave empty.', 'error');
    return;
  }

  const resBox = document.getElementById('cust-result-box');
  if (resBox) {
    resBox.innerHTML = `
      <div class="py-8 flex flex-col items-center">
        <svg class="w-8 h-8 text-[#D9A441] animate-spin mb-3" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg>
        <p class="text-sm font-semibold text-[#E8E6E1]">Evaluating Role Fit & Required Skills...</p>
        <p class="text-xs text-[#9AA0A6] mt-1">Comparing seniority, required tools, and duties against your verified profile...</p>
      </div>
    `;
  }

  try {
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const res = await fetcher('/api/pipeline/evaluate-custom', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, company, location, url, description })
    }, { timeoutMs: 22000, retries: 1, cancelKey: 'custom-eval' });
    const data = await res.json();
    if (data.success && data.evaluatedJob && resBox) {
      const job = data.evaluatedJob;
      const score = job.score || 80;
      const isHighMatch = score >= 85;
      const scoreColor = isHighMatch
        ? 'text-emerald-400 border-emerald-500/25 bg-emerald-500/10'
        : (score >= 75 ? 'text-[#5FA8A0] border-[#5FA8A0]/25 bg-[#5FA8A0]/10' : 'text-[#D9A441] border-[#D9A441]/25 bg-[#D9A441]/10');
      const companyInitial = (job.company || 'J').trim().charAt(0).toUpperCase();
      const jdSummary = formatJobDescriptionSummary(job.description);
      const jdFullHtml = formatFullJobDescription(job.description);
      const hasFullJd = Boolean(job.description && job.description.trim().length > 50);
      const matchedSkills = (job.matched_skills || job.key_matched_skills || []).slice(0, 10);
      const missingSkills = (job.missing_skills || []).slice(0, 8);
      const sub = job.sub_scores || {};

      window._lastEvaluatedCustomJob = job;
      resBox.className = 'app-card rounded-xl p-5 border border-[#2B3036] bg-[#16191E] text-left flex flex-col gap-4';
      resBox.innerHTML = `
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-start gap-3 min-w-0 flex-1">
            <div class="w-10 h-10 rounded-lg bg-[#242830] border border-[#2B3036] text-[#D9A441] font-bold text-sm flex items-center justify-center shrink-0 select-none">
              ${escapeHtml(companyInitial)}
            </div>
            <div class="min-w-0 flex-1">
              <h3 class="text-base font-bold text-[#E8E6E1] tracking-tight leading-snug">${escapeHtml(job.title)}</h3>
              <div class="flex items-center gap-1.5 flex-wrap text-xs mt-0.5 text-[#9AA0A6]">
                <span class="font-semibold text-[#E8E6E1]">${escapeHtml(job.company)}</span>
                <span>•</span>
                <span>${escapeHtml(job.location || 'Remote / Hybrid')}</span>
              </div>
            </div>
          </div>
          <div class="shrink-0 flex flex-col items-end gap-1">
            <div class="px-2.5 py-1 text-xs font-bold rounded-lg border ${scoreColor} font-mono tabular-nums">${score}% Match</div>
            ${(sub.skills || sub.role) ? `<span class="text-[10px] font-mono text-[#9AA0A6]">Skills ${sub.skills ?? '-'}% · Role ${sub.role ?? '-'}%</span>` : ''}
          </div>
        </div>

        <!-- Clean 3-Tab Result Switcher (Eliminates vertical scroll wall) -->
        <div class="flex items-center gap-1 p-1 rounded-lg bg-[#111317] border border-[#2B3036]">
          <button type="button" id="cust-res-btn-match" onclick="switchCustomResultTab('match')"
            class="flex-1 py-1.5 px-2.5 rounded text-xs font-semibold bg-[#D9A441] text-[#14161A] cursor-pointer">Match &amp; Skills</button>
          <button type="button" id="cust-res-btn-prep" onclick="switchCustomResultTab('prep')"
            class="flex-1 py-1.5 px-2.5 rounded text-xs font-medium text-[#9AA0A6] hover:text-[#E8E6E1] cursor-pointer">Q&amp;A &amp; STAR</button>
          <button type="button" id="cust-res-btn-referrals" onclick="switchCustomResultTab('referrals')"
            class="flex-1 py-1.5 px-2.5 rounded text-xs font-medium text-[#9AA0A6] hover:text-[#E8E6E1] cursor-pointer">Referrals</button>
        </div>

        <!-- TAB 1: Match & Skills -->
        <div id="cust-res-tab-match" class="space-y-3">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div class="p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-xs">
              <div class="mb-1 text-emerald-400 font-bold uppercase text-[10px] tracking-wider">Why You Fit</div>
              <p class="text-[#CBD5E1] leading-relaxed">${escapeHtml(job.why_this_fits || 'Verified skills and experience map strongly to requirements.')}</p>
            </div>
            <div class="p-3 rounded-lg bg-amber-500/5 border border-amber-500/20 text-xs">
              <div class="mb-1 text-amber-400 font-bold uppercase text-[10px] tracking-wider">Gaps to Address</div>
              <p class="text-[#CBD5E1] leading-relaxed">${escapeHtml(job.why_not_fit_gaps || 'Review secondary requirements before submitting.')}</p>
            </div>
          </div>

          ${(matchedSkills.length || missingSkills.length) ? `
            <div class="flex items-center gap-1.5 flex-wrap">
              ${matchedSkills.map(s => `<span class="px-2 py-0.5 text-[11px] font-mono rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">${escapeHtml(s)}</span>`).join('')}
              ${missingSkills.map(s => `<span class="px-2 py-0.5 text-[11px] font-mono rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/20">Needs: ${escapeHtml(s)}</span>`).join('')}
            </div>
          ` : ''}

          <div class="p-3 rounded-lg bg-[#111317] border border-[#2B3036] space-y-1.5">
            <div id="jd-preview-custom-eval"><p class="text-xs text-[#9AA0A6] leading-relaxed line-clamp-2">${escapeHtml(jdSummary)}</p></div>
            <div id="jd-full-custom-eval" data-partial="0" class="hidden max-h-[300px] overflow-y-auto pr-1 text-xs text-[#CBD5E1] leading-relaxed">
              <div class="jd-full-content prose prose-invert max-w-none text-xs text-[#CBD5E1] leading-relaxed space-y-2">${jdFullHtml}</div>
            </div>
            ${hasFullJd ? `
              <button onclick="toggleJobDescription('custom-eval')" id="btn-toggle-jd-custom-eval" class="text-[11px] font-semibold text-[#D9A441] inline-flex items-center gap-1 cursor-pointer">
                <span>Read full description</span>
                <svg id="icon-toggle-jd-custom-eval" class="w-3 h-3 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
              </button>
            ` : ''}
          </div>
        </div>

        <!-- TAB 2: Q&A & STAR Prep -->
        <div id="cust-res-tab-prep" class="hidden space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex flex-wrap gap-1.5">
              <button type="button" onclick="askCustomScreeningQuestion('Why are you interested in this role and company?')" class="px-2.5 py-1 rounded text-[11px] bg-[#1C1F24] hover:bg-[#242830] text-[#CBD5E1] border border-[#2B3036] cursor-pointer">Why this company?</button>
              <button type="button" onclick="askCustomScreeningQuestion('Describe your most relevant project or measurable achievement for this role.')" class="px-2.5 py-1 rounded text-[11px] bg-[#1C1F24] hover:bg-[#242830] text-[#CBD5E1] border border-[#2B3036] cursor-pointer">Key achievement</button>
              <button type="button" onclick="askCustomScreeningQuestion('How do you bridge any missing requirements or ramp quickly?')" class="px-2.5 py-1 rounded text-[11px] bg-[#1C1F24] hover:bg-[#242830] text-[#CBD5E1] border border-[#2B3036] cursor-pointer">Address gap</button>
            </div>
            <button type="button" onclick="generateCustomInterviewBrief()" id="btn-custom-star-brief"
              class="px-2.5 py-1 rounded text-[11px] font-semibold bg-[#242830] hover:bg-[#2B3036] text-[#D9A441] border border-[#2B3036] cursor-pointer">
              STAR Brief
            </button>
          </div>
          <div class="flex gap-2">
            <input type="text" id="cust-prep-question" placeholder="Paste any employer application question..."
              class="flex-1 px-3 py-1.5 rounded-md bg-[#111317] border border-[#2B3036] focus:border-[#5FA8A0] text-xs text-[#E8E6E1] placeholder:text-[#5F6B76] outline-none">
            <button type="button" onclick="askCustomScreeningQuestion()" id="btn-custom-qa"
              class="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#5FA8A0] hover:bg-[#4E948C] text-[#14161A] cursor-pointer shrink-0">
              Draft
            </button>
          </div>
          <div id="cust-prep-output" class="hidden text-xs text-[#CBD5E1] space-y-2"></div>
        </div>

        <!-- TAB 3: Referrals & Outreach (Lazy-Mounted Unified Widget) -->
        <div id="cust-res-tab-referrals" class="hidden space-y-2">
          <div id="cust-res-referrals-mount"></div>
        </div>

        <!-- Clean 2-Button Primary Footer -->
        <div class="pt-3 border-t border-[#2B3036]/60 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button type="button" onclick="applyToCustomEvaluated(window._lastEvaluatedCustomJob)"
            class="py-2.5 px-4 rounded-md text-xs font-semibold bg-[#D9A441] hover:bg-[#C59132] text-[#14161A] cursor-pointer active:scale-[0.98]">
            Tailor Resume &amp; PDF
          </button>
          <button type="button" onclick="saveCustomJobToTracker(window._lastEvaluatedCustomJob)"
            class="py-2.5 px-4 rounded-md text-xs font-semibold bg-[#242830] hover:bg-[#2B3036] text-[#E8E6E1] border border-[#2B3036] cursor-pointer">
            Save to My Applications
          </button>
        </div>
      `;
      await loadStatus();
    } else if (resBox) {
      resBox.className = 'app-card rounded-xl p-5 border border-rose-500/30 bg-rose-500/10 text-left flex flex-col gap-2';
      resBox.innerHTML = `
        <div class="text-rose-400 font-bold text-xs uppercase tracking-wider">Evaluation Notice</div>
        <p class="text-xs text-rose-200 leading-relaxed">${escapeHtml(data.error || 'Evaluation could not be completed.')}</p>
      `;
    }
  } catch (e) {
    if (resBox) {
      resBox.className = 'app-card rounded-xl p-5 border border-rose-500/30 bg-rose-500/10 text-left flex flex-col gap-2';
      resBox.innerHTML = `
        <div class="text-rose-400 font-bold text-xs uppercase tracking-wider">Network Error</div>
        <p class="text-xs text-rose-200 leading-relaxed font-mono">${escapeHtml(e.message)}</p>
      `;
    }
  }
}

function switchCustomResultTab(tab) {
  const valid = ['match', 'prep', 'referrals'];
  const active = valid.includes(tab) ? tab : 'match';
  valid.forEach(t => {
    const panel = document.getElementById(`cust-res-tab-${t}`);
    const btn = document.getElementById(`cust-res-btn-${t}`);
    if (panel) panel.classList.toggle('hidden', t !== active);
    if (btn) {
      btn.className = t === active
        ? 'flex-1 py-1.5 px-2.5 rounded text-xs font-semibold bg-[#D9A441] text-[#14161A] cursor-pointer'
        : 'flex-1 py-1.5 px-2.5 rounded text-xs font-medium text-[#9AA0A6] hover:text-[#E8E6E1] cursor-pointer';
    }
  });
  if (active === 'referrals' && window._lastEvaluatedCustomJob && window._lastEvaluatedCustomJob.company) {
    const mount = document.getElementById('cust-res-referrals-mount');
    const j = window._lastEvaluatedCustomJob;
    const key = `${j.id || ''}::${j.company}`;
    if (mount && mount.dataset.loadedKey !== key && typeof window.renderUnifiedOutreachWidget === 'function') {
      mount.dataset.loadedKey = key;
      window.renderUnifiedOutreachWidget(mount, {
        company: j.company,
        role: j.title || '',
        location: j.location || '',
        stage: 'Applied'
      });
    }
  }
}
window.switchCustomResultTab = switchCustomResultTab;

async function askCustomScreeningQuestion(presetQuestion = null) {
  const job = window._lastEvaluatedCustomJob;
  const input = document.getElementById('cust-prep-question');
  const out = document.getElementById('cust-prep-output');
  const q = (presetQuestion || input?.value || '').trim();
  if (!job) return;
  if (presetQuestion && input) input.value = presetQuestion;
  if (!q || q.length < 4) {
    if (typeof showToast === 'function') showToast('Enter a screening question first.', 'error');
    return;
  }
  if (out) {
    out.classList.remove('hidden');
    out.innerHTML = '<p class="text-[#9AA0A6] font-mono">Drafting truthful profile-grounded answer...</p>';
  }
  try {
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const res = await fetcher('/api/pipeline/custom-prep', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'answer', question: q, job })
    }, { timeoutMs: 18000, retries: 1, cancelKey: 'custom-qa' });
    const data = await res.json();
    if (data.success && out) {
      window._lastCustomPrepAnswer = data.answer;
      out.innerHTML = `
        <div class="p-3 rounded-lg bg-[#16191E] border border-[#2B3036] space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10px] font-mono uppercase text-[#5FA8A0]">Grounded Answer</span>
            <button type="button" onclick="copyTextWithToast(window._lastCustomPrepAnswer, 'Answer copied!')" class="text-[11px] font-semibold text-[#D9A441] hover:underline cursor-pointer">Copy</button>
          </div>
          <p class="text-xs text-[#E8E6E1] leading-relaxed whitespace-pre-wrap">${escapeHtml(data.answer)}</p>
        </div>
      `;
    } else if (out) {
      out.innerHTML = `<p class="text-rose-400">${escapeHtml(data.error || 'Could not generate answer.')}</p>`;
    }
  } catch (err) {
    if (out) out.innerHTML = `<p class="text-rose-400">${escapeHtml(err.message)}</p>`;
  }
}
window.askCustomScreeningQuestion = askCustomScreeningQuestion;

async function generateCustomInterviewBrief() {
  const job = window._lastEvaluatedCustomJob;
  const out = document.getElementById('cust-prep-output');
  if (!job || !out) return;
  out.classList.remove('hidden');
  out.innerHTML = '<p class="text-[#9AA0A6] font-mono">Building role-specific STAR interview brief...</p>';
  try {
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const res = await fetcher('/api/pipeline/custom-prep', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'interview_brief', job })
    }, { timeoutMs: 18000, retries: 1, cancelKey: 'custom-star' });
    const data = await res.json();
    if (data.success && data.brief) {
      const qs = (data.brief.questions || []).map((item, idx) => `
        <div class="p-2.5 rounded-lg bg-[#16191E] border border-[#2B3036]">
          <div class="font-semibold text-[#E8E6E1]">${idx + 1}. ${escapeHtml(item.question)}</div>
          <div class="text-[#9AA0A6] mt-1 leading-relaxed"><strong class="text-[#5FA8A0]">STAR Angle:</strong> ${escapeHtml(item.star_angle)}</div>
        </div>
      `).join('');
      out.innerHTML = `
        <div class="space-y-2">
          ${qs}
          <div class="p-2.5 rounded-lg bg-amber-500/5 border border-amber-500/20">
            <div class="text-[10px] font-bold uppercase text-amber-400 mb-0.5">Gap Mitigation Script</div>
            <div class="text-[#CBD5E1] leading-relaxed">${escapeHtml(data.brief.gap_script || '')}</div>
          </div>
        </div>
      `;
    } else {
      out.innerHTML = `<p class="text-rose-400">${escapeHtml(data.error || 'Could not generate brief.')}</p>`;
    }
  } catch (err) {
    out.innerHTML = `<p class="text-rose-400">${escapeHtml(err.message)}</p>`;
  }
}
window.generateCustomInterviewBrief = generateCustomInterviewBrief;

function enrichCustomJobFromLiveInputs(job) {
  if (!job || typeof job !== 'object') return job;
  const liveTitle = document.getElementById('cust-title')?.value?.trim() || '';
  const liveCompany = document.getElementById('cust-company')?.value?.trim() || '';
  const liveLoc = document.getElementById('cust-location')?.value?.trim() || '';
  const liveUrl = document.getElementById('cust-url')?.value?.trim() || '';
  const isPlaceholder = (c) => !c || /^(?:employer|target company|unknown|unspecified)$/i.test(String(c).trim());
  return {
    ...job,
    title: liveTitle || job.title,
    company: (!isPlaceholder(liveCompany) ? liveCompany : job.company) || liveCompany || job.company,
    location: liveLoc || job.location || '',
    job_url: liveUrl || job.job_url || job.redirect_url || ''
  };
}

let _savingCustomToTracker = false;
async function saveCustomJobToTracker(rawJob) {
  if (!rawJob || _savingCustomToTracker) return;
  const job = enrichCustomJobFromLiveInputs(rawJob);
  _savingCustomToTracker = true;
  try {
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    // If the user already tailored this custom job, commit the exact tailored package
    // (preserving PDF, Word .docx, Cover Letter, Q&A & STAR, and match score — zero duplicate rows, zero extra AI calls)
    const lastTailored = window._lastCustomTailoredJob;
    const sameAsTailored = Boolean(
      lastTailored &&
      (
        (lastTailored.id && job.id && String(lastTailored.id) === String(job.id)) ||
        (String(lastTailored.title || '').trim().toLowerCase() === String(job.title || '').trim().toLowerCase() &&
         String(lastTailored.company || '').trim().toLowerCase() === String(job.company || '').trim().toLowerCase())
      )
    );

    if (sameAsTailored) {
      const mergedTailored = {
        ...lastTailored,
        company: (!(/^(?:employer|target company|unknown|unspecified)$/i.test(String(job.company || '').trim())) && job.company)
          ? job.company
          : lastTailored.company
      };
      const res = await fetcher('/api/jobs/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: mergedTailored.id,
          job: mergedTailored,
          commit: true,
          skipLlm: true
        })
      }, { timeoutMs: 30000, retries: 0 });
      const data = await res.json();
      if (data.success) {
        if (data.appliedJob) window._lastCustomTailoredJob = data.appliedJob;
        if (typeof showToast === 'function') showToast('Saved tailored resume & application to My Applications!');
        await loadStatus();
        await loadAppliedJobs();
      } else if (typeof showToast === 'function') {
        showToast(data.error || 'Could not save tailored application.', 'error');
      }
      return;
    }

    const res = await fetcher('/api/jobs/applied/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: job.title,
        company: job.company,
        location: job.location || '',
        job_url: job.job_url || job.redirect_url || '',
        description: job.description || '',
        match_score: Number(job.score || job.match_score || 0) || 0,
        status: 'Applied',
        notes: `Score: ${job.score || 0}% (Imported via Tailor Any Job Link)`
      })
    }, { timeoutMs: 25000, retries: 0 });
    const data = await res.json();
    if (data.success) {
      if (data.job) window._lastCustomTailoredJob = data.job;
      if (typeof showToast === 'function') {
        showToast(data.deduplicated
          ? 'Already tracked — updated with latest details (no duplicate created)!'
          : 'Saved to My Applications & Follow-Up Radar!');
      }
      await loadStatus();
      await loadAppliedJobs();
    } else {
      if (typeof showToast === 'function') showToast(data.error || 'Could not save application.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Error: ' + err.message, 'error');
  } finally {
    _savingCustomToTracker = false;
  }
}
window.saveCustomJobToTracker = saveCustomJobToTracker;

function copyTextWithToast(text, msg = 'Copied to clipboard!') {
  if (!text) return;
  if (typeof window.copyTextSafe === 'function') {
    window.copyTextSafe(text).then((ok) => {
      if (ok && typeof showToast === 'function') showToast(msg);
    });
  }
}
window.copyTextWithToast = copyTextWithToast;

async function applyToCustomEvaluated(rawJob) {
  if (!rawJob) return;
  const job = enrichCustomJobFromLiveInputs(rawJob);
  const controller = new AbortController();
  if (typeof showTailoringProgressModal === 'function') {
    showTailoringProgressModal(job.title, job.company, controller);
  }
  try {
    // Unified preview-first flow (commit: false) matching #find-jobs so user reviews PDF/diffs before committing
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const res = await fetcher('/api/jobs/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ job, commit: false })
    }, { timeoutMs: 90000, retries: 0 });
    const data = await res.json();
    if (typeof hideTailoringProgressModal === 'function') hideTailoringProgressModal();
    if (data.success) {
      window._lastCustomTailoredJob = data.appliedJob || null;
      showToast('✅ Tailored Resume & Cover Letter ready for review!');
      await loadStatus();
      if (typeof showApplicationPrompt === 'function') {
        showApplicationPrompt(data.appliedJob, { committed: false, jobId: data.appliedJob?.id || job.id });
      } else {
        switchTab('applied');
        previewLetter(data.appliedJob.title, data.appliedJob.company, data.appliedJob.cover_letter);
      }
    } else {
      showToast('Could not apply: ' + (data.error || 'Unknown error'), 'error');
    }
  } catch (e) {
    if (typeof hideTailoringProgressModal === 'function') hideTailoringProgressModal();
    if (e.name !== 'AbortError') showToast('Error: ' + e.message, 'error');
  }
}
