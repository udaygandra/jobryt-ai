/**
 * Jobryt AI - Applications Pipeline & Real-World Application Tracker
 * Implements the LinkedIn / Indeed style application lifecycle:
 *   [Tailored / Ready] -> [Applied] -> [Interviewing] -> [Offer] -> [Rejected / Archived]
 */

let currentAppliedFilter = 'all';
let allRawAppliedJobs = [];
window.appliedScoreFilter = 'all';
window.appliedBoardFilter = 'all';
window.appliedSortBy = 'date_desc';
window.appliedCurrentPage = 1;
window.appliedPageSize = 50;
const appliedJobsCache = new Map();

// Privacy-first local A/B UX experiment harness (zero external trackers)
const UX_EXPERIMENTS_KEY = 'jobryt_ux_experiments';
function loadUxExperiments() {
  try {
    const raw = localStorage.getItem(UX_EXPERIMENTS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return {
    variants: { card_density: 'full_toolbar', followup_nudge: 'nudge_7d' },
    metrics: { stageUpdates: 0, notesSaved: 0, followUpClicks: 0, manualAdds: 0 }
  };
}
function saveUxExperiments(state) {
  try { localStorage.setItem(UX_EXPERIMENTS_KEY, JSON.stringify(state)); } catch (_) {}
}
function trackLocalUxMetric(metricName) {
  const st = loadUxExperiments();
  st.metrics = st.metrics || {};
  st.metrics[metricName] = (Number(st.metrics[metricName]) || 0) + 1;
  saveUxExperiments(st);
}
function toggleAppliedCardDensity() {
  const st = loadUxExperiments();
  st.variants = st.variants || {};
  st.variants.card_density = st.variants.card_density === 'compact_toolbar' ? 'full_toolbar' : 'compact_toolbar';
  saveUxExperiments(st);
  const btn = document.getElementById('btn-toggle-applied-density');
  if (btn) btn.textContent = st.variants.card_density === 'compact_toolbar' ? 'Layout: Compact' : 'Layout: Expanded';
  applyAppliedFiltersAndSort(false);
}
window.toggleAppliedCardDensity = toggleAppliedCardDensity;
window.jobrytExperiments = { load: loadUxExperiments, track: trackLocalUxMetric };

function escapeAttrId(id) {
  return escapeHtml(String(id || '')).replace(/'/g, '&#39;');
}

function toSlimAppliedCacheRecord(j) {
  if (!j || typeof j !== 'object') return j;
  return {
    id: j.id,
    job_id: j.job_id,
    title: j.title,
    company: j.company,
    location: j.location,
    job_url: j.job_url,
    source: j.source,
    match_score: j.match_score,
    ats_keyword_fit: j.ats_keyword_fit,
    tailored_summary: typeof j.tailored_summary === 'string' ? j.tailored_summary.slice(0, 600) : '',
    pdf_filename: j.pdf_filename,
    docx_filename: j.docx_filename || null,
    applied_at: j.applied_at,
    updated_at: j.updated_at,
    follow_up_date: j.follow_up_date,
    interview_date: j.interview_date,
    status: j.status,
    notes: typeof j.notes === 'string' ? j.notes.slice(0, 800) : '',
    status_history_json: j.status_history_json || null,
    is_profile_mismatch: Boolean(j.is_profile_mismatch),
    profile_owner_name: j.profile_owner_name || '',
    linked_contacts: Array.isArray(j.linked_contacts) ? j.linked_contacts.slice(0, 5) : [],
    included_artifacts: Array.isArray(j.included_artifacts) ? j.included_artifacts : []
  };
}

function isFollowUpDue(app) {
  const status = String(app?.status || 'Applied').toLowerCase();
  if (status === 'rejected' || status === 'archived' || status === 'offer') return false;
  const today = new Date().toISOString().slice(0, 10);
  if (app.follow_up_date && String(app.follow_up_date).slice(0, 10) <= today) return true;
  if (status === 'applied' && app.applied_at) {
    const ageDays = (Date.now() - new Date(app.applied_at).getTime()) / (1000 * 60 * 60 * 24);
    if (Number.isFinite(ageDays) && ageDays >= 7) return true;
  }
  return false;
}

function updateAppliedFunnelAndStageCounts(jobs) {
  const list = Array.isArray(jobs) ? jobs : [];
  const counts = { all: list.length, tailored: 0, applied: 0, interviewing: 0, offer: 0, rejected: 0 };
  let followUpsDue = 0;

  for (const j of list) {
    const s = String(j.status || 'applied').toLowerCase();
    if (s.startsWith('tailor') || s === 'draft') counts.tailored++;
    else if (s.startsWith('interview')) counts.interviewing++;
    else if (s.startsWith('offer')) counts.offer++;
    else if (s.startsWith('reject') || s.startsWith('archiv')) counts.rejected++;
    else counts.applied++;
    if (isFollowUpDue(j)) followUpsDue++;
  }

  document.querySelectorAll('.btn-applied-filter').forEach(btn => {
    const key = String(btn.dataset.filter || '').toLowerCase();
    const baseLabel = btn.dataset.baseLabel || btn.textContent.replace(/\s*\(\d+\)\s*$/, '').trim();
    btn.dataset.baseLabel = baseLabel;
    if (counts[key] !== undefined) {
      btn.textContent = `${baseLabel} (${counts[key]})`;
    }
  });

  const strip = document.getElementById('applied-funnel-strip');
  if (strip) {
    strip.classList.toggle('hidden', list.length === 0);
  }
  const submittedPool = Math.max(1, list.length - counts.tailored);
  const interviewRate = list.length > 0 ? Math.round(((counts.interviewing + counts.offer) / submittedPool) * 100) : 0;
  const rateEl = document.getElementById('applied-metric-interview-rate');
  if (rateEl) rateEl.textContent = `${interviewRate}%`;
  const offersEl = document.getElementById('applied-metric-offers');
  if (offersEl) offersEl.textContent = counts.offer;
  const dueEl = document.getElementById('applied-metric-followups-due');
  if (dueEl) dueEl.textContent = followUpsDue;
  const densityBtn = document.getElementById('btn-toggle-applied-density');
  if (densityBtn) {
    const st = loadUxExperiments();
    densityBtn.textContent = st.variants?.card_density === 'compact_toolbar' ? 'Layout: Compact' : 'Layout: Expanded';
  }
}

function setAppliedScoreFilter(score) {
  window.appliedScoreFilter = score;
  window.appliedCurrentPage = 1;
  document.querySelectorAll('.applied-score-btn').forEach(btn => {
    const isMatch = btn.getAttribute('data-applied-score') === String(score);
    btn.className = isMatch
      ? 'applied-score-btn px-2.5 py-1 rounded text-[11px] font-medium bg-[#242830] text-[#E8E6E1] transition-all'
      : 'applied-score-btn px-2.5 py-1 rounded text-[11px] font-medium text-[#9AA0A6] hover:text-[#E8E6E1] transition-all';
  });
  applyAppliedFiltersAndSort();
}
window.setAppliedScoreFilter = setAppliedScoreFilter;

function onAppliedBoardFilterChange(source) {
  window.appliedBoardFilter = source;
  window.appliedCurrentPage = 1;
  applyAppliedFiltersAndSort();
}

function onAppliedSortChange(sortBy) {
  window.appliedSortBy = sortBy;
  applyAppliedFiltersAndSort();
}

function changeAppliedPage(page) {
  window.appliedCurrentPage = Number(page);
  applyAppliedFiltersAndSort(false);
  const container = document.getElementById('applied-filter-bar');
  if (container) container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function changeAppliedPageSize(size) {
  window.appliedPageSize = size === 'all' ? 'all' : Number(size);
  window.appliedCurrentPage = 1;
  applyAppliedFiltersAndSort();
}

function populateAppliedBoardFilter(jobs) {
  const select = document.getElementById('applied-board-filter');
  if (!select) return;
  const currentVal = window.appliedBoardFilter || 'all';

  const boardCounts = {};
  jobs.forEach(j => {
    const src = (j.source || j.job_board || '').trim();
    if (src) {
      boardCounts[src] = (boardCounts[src] || 0) + 1;
    }
  });

  const sortedBoards = Object.keys(boardCounts).sort();
  let html = `<option value="all">All Job Boards (${jobs.length})</option>`;
  sortedBoards.forEach(b => {
    const selected = b === currentVal ? 'selected' : '';
    html += `<option value="${escapeHtml(b)}" ${selected}>${escapeHtml(b)} (${boardCounts[b]})</option>`;
  });
  select.innerHTML = html;
}

function hydrateFromCachedAppliedJobs() {
  try {
    const raw = localStorage.getItem('jobryt_cached_applied_jobs');
    if (!raw) return false;
    const jobs = JSON.parse(raw);
    if (Array.isArray(jobs) && jobs.length > 0) {
      allRawAppliedJobs = jobs;
      appliedJobsCache.clear();
      jobs.forEach(j => appliedJobsCache.set(String(j.id), j));

      const totalCount = jobs.length;
      const tabCount = document.getElementById('tab-count-applied');
      if (tabCount) tabCount.innerText = totalCount;
      const metricApplied = document.getElementById('metric-applied');
      if (metricApplied) metricApplied.innerText = totalCount;
      const appliedBadge = document.getElementById('applied-count-badge');
      if (appliedBadge) appliedBadge.innerText = `${totalCount} applications`;
      const aBadge = document.getElementById('tab-count-applied-badge');
      if (aBadge) aBadge.innerText = totalCount;
      const sideApplied = document.getElementById('side-count-applied');
      if (sideApplied) sideApplied.innerText = totalCount;
      const sideAppliedMetric = document.getElementById('side-metric-applied');
      if (sideAppliedMetric) sideAppliedMetric.innerText = totalCount;

      applyAppliedFiltersAndSort(true);
      return true;
    }
  } catch (e) {
    console.warn('hydrateFromCachedAppliedJobs error:', e);
  }
  return false;
}
window.hydrateFromCachedAppliedJobs = hydrateFromCachedAppliedJobs;

async function loadAppliedJobs(filterStatus = null, silent = false, preloadedApplied = null) {
  const container = document.getElementById('applied-jobs-list');
  if (!container) return;

  if (filterStatus) {
    currentAppliedFilter = filterStatus;
  }

  const hasExisting = container.querySelectorAll('[data-applied-id]').length > 0;
  if (!silent && !hasExisting && !Array.isArray(preloadedApplied)) {
    container.innerHTML = `
      <div class="skeleton-card skeleton-shimmer space-y-3.5 mb-4">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-lg skeleton-box"></div>
            <div class="space-y-1.5">
              <div class="w-48 h-4 skeleton-box"></div>
              <div class="w-32 h-3 skeleton-box"></div>
            </div>
          </div>
          <div class="w-24 h-6 rounded-full skeleton-box"></div>
        </div>
        <div class="w-full h-10 skeleton-box rounded-md"></div>
      </div>
      <div class="skeleton-card skeleton-shimmer space-y-3.5">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-lg skeleton-box"></div>
            <div class="space-y-1.5">
              <div class="w-40 h-4 skeleton-box"></div>
              <div class="w-28 h-3 skeleton-box"></div>
            </div>
          </div>
          <div class="w-24 h-6 rounded-full skeleton-box"></div>
        </div>
        <div class="w-full h-10 skeleton-box rounded-md"></div>
      </div>
    `;
  }

  try {
    if (Array.isArray(preloadedApplied)) {
      allRawAppliedJobs = preloadedApplied;
    } else {
      const res = await fetch('/api/jobs/applied');
      const data = await res.json();
      allRawAppliedJobs = data.jobs || [];
    }

    appliedJobsCache.clear();
    allRawAppliedJobs.forEach(j => appliedJobsCache.set(String(j.id), j));

    try {
      if (allRawAppliedJobs.length > 0) {
        // Slim cache avoids blowing past Chrome's 5MB localStorage quota (strips pdf_base64, raw_jd_text, resume_json)
        localStorage.setItem('jobryt_cached_applied_jobs', JSON.stringify(allRawAppliedJobs.map(toSlimAppliedCacheRecord)));
      } else {
        localStorage.removeItem('jobryt_cached_applied_jobs');
      }
    } catch (_) { }

    const totalCount = allRawAppliedJobs.length;
    const tabCount = document.getElementById('tab-count-applied');
    if (tabCount) tabCount.innerText = totalCount;
    const metricApplied = document.getElementById('metric-applied');
    if (metricApplied) metricApplied.innerText = totalCount;
    const appliedBadge = document.getElementById('applied-count-badge');
    if (appliedBadge) appliedBadge.innerText = `${totalCount} applications`;
    const aBadge = document.getElementById('tab-count-applied-badge');
    if (aBadge) aBadge.innerText = totalCount;
    const sideApplied = document.getElementById('side-count-applied');
    if (sideApplied) sideApplied.innerText = totalCount;
    const sideAppliedMetric = document.getElementById('side-metric-applied');
    if (sideAppliedMetric) sideAppliedMetric.innerText = totalCount;
    if (typeof activeTab !== 'undefined' && activeTab === 'applied') {
      const mobHeaderCount = document.getElementById('mobile-active-section-count');
      if (mobHeaderCount) mobHeaderCount.innerText = totalCount;
    }

    applyAppliedFiltersAndSort(true);
  } catch (e) {
    if (e && (e.name === 'AbortError' || /NetworkError when attempting to fetch|Load failed/i.test(String(e.message || '')))) {
      return;
    }
    console.error('loadAppliedJobs error:', e);
  }
}

function applyAppliedFiltersAndSort(syncBoards = true) {
  const container = document.getElementById('applied-jobs-list');
  if (!container) return;

  if (syncBoards) {
    populateAppliedBoardFilter(allRawAppliedJobs);
    updateAppliedFunnelAndStageCounts(allRawAppliedJobs);
  }

  const searchInput = document.getElementById('applied-search-input');
  const query = (searchInput ? searchInput.value : '').toLowerCase().trim();
  const boardFilter = window.appliedBoardFilter || 'all';
  const sortBy = window.appliedSortBy || 'relevance';

  // 1. Filter
  let filtered = allRawAppliedJobs.filter(app => {
    // Stage Filter (supports 'active', 'saved', 'applied', 'interviewing', 'offer', 'closed')
    if (currentAppliedFilter && currentAppliedFilter !== 'all') {
      const f = currentAppliedFilter.toLowerCase();
      const s = (app.status || 'applied').toLowerCase();
      if (f === 'active') {
        if (!s.startsWith('interview') && !s.startsWith('offer') && !isFollowUpDue(app)) return false;
      } else if (f === 'saved' || f === 'tailored') {
        if (s !== 'saved' && !s.startsWith('tailor') && s !== 'draft') return false;
      } else if (f === 'closed' || f === 'rejected') {
        if (!s.startsWith('ghost') && !s.startsWith('reject') && !s.startsWith('archiv')) return false;
      } else if (s !== f && !s.startsWith(f)) {
        return false;
      }
    }

    // Text Search Match (title, company, location, notes, tailored summary)
    if (query) {
      const title = (app.title || '').toLowerCase();
      const company = (app.company || '').toLowerCase();
      const location = (app.location || '').toLowerCase();
      const notes = (app.notes || '').toLowerCase();
      const summary = (app.tailored_summary || '').toLowerCase();
      if (!title.includes(query) && !company.includes(query) && !location.includes(query) && !notes.includes(query) && !summary.includes(query)) {
        return false;
      }
    }

    // Score Threshold Filter
    if (window.appliedScoreFilter && window.appliedScoreFilter !== 'all') {
      const minScore = Number(window.appliedScoreFilter);
      const score = Number(app.match_score ?? app.score ?? app.overall_score) || 0;
      if (score < minScore) return false;
    }

    // Board Source Filter Match
    if (boardFilter !== 'all') {
      const src = (app.source || app.job_board || '').trim();
      if (src !== boardFilter) return false;
    }

    return true;
  });

  // 2. Multi-Criterion Sorting
  filtered.sort((a, b) => {
    if (sortBy === 'scanned_time' || sortBy === 'scanned_desc') {
      const timeA = new Date(a.scanned_at || a.scannedAt || a.created_at || a.applied_at || a.created || 0).getTime() || 0;
      const timeB = new Date(b.scanned_at || b.scannedAt || b.created_at || b.applied_at || b.created || 0).getTime() || 0;
      if (timeB !== timeA) return timeB - timeA;
    } else if (sortBy === 'skills') {
      const scoreA = Number(a.score_breakdown?.skills_match ?? a.skills_score ?? a.ats_keyword_fit ?? a.match_score) || 0;
      const scoreB = Number(b.score_breakdown?.skills_match ?? b.skills_score ?? b.ats_keyword_fit ?? b.match_score) || 0;
      if (scoreB !== scoreA) return scoreB - scoreA;
    } else if (sortBy === 'distance') {
      const isRemoteA = a.is_remote || /(remote|anywhere|telecommute)/i.test(a.location || '');
      const isRemoteB = b.is_remote || /(remote|anywhere|telecommute)/i.test(b.location || '');
      const distA = isRemoteA ? 0 : (Number(a.distance_km) || 999);
      const distB = isRemoteB ? 0 : (Number(b.distance_km) || 999);
      if (distA !== distB) return distA - distB;
    } else if (sortBy === 'date_desc') {
      const dateA = new Date(a.applied_at || a.created || 0).getTime() || 0;
      const dateB = new Date(b.applied_at || b.created || 0).getTime() || 0;
      if (dateB !== dateA) return dateB - dateA;
    } else {
      // Default: Match score
      const scoreA = Number(a.match_score ?? a.score ?? a.overall_score) || 0;
      const scoreB = Number(b.match_score ?? b.score ?? b.overall_score) || 0;
      if (scoreB !== scoreA) return scoreB - scoreA;
    }
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  // 3. Pagination Math & Boundary Clamping
  const totalItems = filtered.length;
  const pageSize = window.appliedPageSize === 'all' ? totalItems || 1 : (Number(window.appliedPageSize) || 10);
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  if (window.appliedCurrentPage > totalPages) {
    window.appliedCurrentPage = totalPages;
  }
  if (window.appliedCurrentPage < 1) {
    window.appliedCurrentPage = 1;
  }

  const startIndex = (window.appliedCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  const pageSlice = window.appliedPageSize === 'all' ? filtered : filtered.slice(startIndex, endIndex);

  // 4. Update Header Badge & Pagination UI
  const badge = document.getElementById('applied-filtered-count');
  if (badge) {
    const hasScoreFilter = window.appliedScoreFilter && window.appliedScoreFilter !== 'all';
    if (query || (currentAppliedFilter && currentAppliedFilter !== 'all') || boardFilter !== 'all' || hasScoreFilter) {
      badge.textContent = `Showing ${filtered.length} of ${allRawAppliedJobs.length}`;
    } else {
      badge.textContent = `Showing all (${allRawAppliedJobs.length})`;
    }
  }

  renderAppliedTodayStrip(allRawAppliedJobs);
  renderAppliedPipelineBar(allRawAppliedJobs);
  renderAppliedPagination(totalItems, window.appliedCurrentPage, totalPages, startIndex, endIndex);

  if (allRawAppliedJobs.length === 0) {
    container.innerHTML = `
      <div data-applied-empty-state="empty-tracker" class="jr-empty-studio">
        <div class="jr-empty-studio-inner">
          <div class="jr-empty-studio-icon" aria-hidden="true">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
            </svg>
          </div>
          <div>
            <h3 class="jr-empty-studio-title">No tracked applications yet</h3>
            <p class="jr-empty-studio-sub">Tailor a resume from Find Jobs, import any job URL, or log an external application to track every stage and recruiter outreach in one place.</p>
          </div>
          <div class="jr-empty-studio-actions">
            <button type="button" onclick="if (typeof selectNavTab === 'function') selectNavTab('feed');" class="jr-btn-primary">
              <span>Find Jobs</span>
            </button>
            <button type="button" onclick="if (typeof openManualAppliedModal === 'function') openManualAppliedModal();" class="jr-btn-secondary">
              <span>+ Log External Job</span>
            </button>
            <button type="button" onclick="if (typeof selectNavTab === 'function') selectNavTab('custom');" class="jr-btn-ghost">
              <span>Tailor Any Job</span>
            </button>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (totalItems === 0) {
    container.innerHTML = `
      <div data-applied-empty-state="filter-zero" class="jr-empty-studio">
        <div class="jr-empty-studio-inner">
          <div class="jr-empty-studio-icon" aria-hidden="true">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"/>
            </svg>
          </div>
          <div>
            <h3 class="jr-empty-studio-title">No applications match your current filters</h3>
            <p class="jr-empty-studio-sub">Try clearing your search query, selecting "All" stages, or choosing a different job board.</p>
          </div>
          <div class="jr-empty-studio-actions">
            <button type="button" onclick="resetAppliedFilters()" class="jr-btn-primary">
              <span>Reset Filters</span>
            </button>
          </div>
        </div>
      </div>
    `;
    return;
  }

  renderAppliedTrackerView(filtered, pageSlice, container);
}

function resetAppliedFilters() {
  const input = document.getElementById('applied-search-input');
  if (input) input.value = '';
  const boardSel = document.getElementById('applied-board-filter');
  if (boardSel) boardSel.value = 'all';
  const sortSel = document.getElementById('applied-sort-select');
  if (sortSel) sortSel.value = 'relevance';

  window.appliedBoardFilter = 'all';
  window.appliedSortBy = 'relevance';
  window.appliedScoreFilter = 'all';
  window.appliedCurrentPage = 1;
  document.querySelectorAll('.applied-score-btn').forEach(btn => {
    const isAll = btn.getAttribute('data-applied-score') === 'all';
    btn.className = isAll
      ? 'applied-score-btn px-2.5 py-1 rounded text-[11px] font-medium bg-[#242830] text-[#E8E6E1] transition-all'
      : 'applied-score-btn px-2.5 py-1 rounded text-[11px] font-medium text-[#9AA0A6] hover:text-[#E8E6E1] transition-all';
  });
  filterAppliedJobs('all');
}

function renderAppliedPagination(totalItems, currentPage, totalPages, startIndex, endIndex) {
  const container = document.getElementById('applied-pagination-container');
  if (!container) return;

  if (totalItems === 0) {
    container.classList.add('hidden');
    return;
  }
  container.classList.remove('hidden');

  // Update Summary Info
  const startEl = document.getElementById('applied-page-start');
  const endEl = document.getElementById('applied-page-end');
  const totalEl = document.getElementById('applied-page-total');
  if (startEl) startEl.textContent = totalItems === 0 ? 0 : startIndex + 1;
  if (endEl) endEl.textContent = endIndex;
  if (totalEl) totalEl.textContent = totalItems;

  const pagesContainer = document.getElementById('applied-pagination-pages');
  if (!pagesContainer) return;

  let html = '';

  // Prev Button
  html += `
    <button type="button" onclick="changeAppliedPage(${currentPage - 1})" ${currentPage <= 1 ? 'disabled' : ''}
      class="pagination-btn flex items-center gap-1" title="Previous Page">
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
      </svg>
      <span>Prev</span>
    </button>
  `;

  // Numbered Page Buttons with Smart Ellipsis
  const maxButtons = 5;
  let startPage = Math.max(1, currentPage - 2);
  let endPage = Math.min(totalPages, startPage + maxButtons - 1);
  if (endPage - startPage < maxButtons - 1) {
    startPage = Math.max(1, endPage - maxButtons + 1);
  }

  if (startPage > 1) {
    html += `<button type="button" onclick="changeAppliedPage(1)" class="pagination-btn">1</button>`;
    if (startPage > 2) {
      html += `<span class="px-1 text-[#5F6B76] text-xs select-none">...</span>`;
    }
  }

  for (let p = startPage; p <= endPage; p++) {
    const isActive = p === currentPage;
    html += `
      <button type="button" onclick="changeAppliedPage(${p})"
        class="pagination-btn ${isActive ? 'pagination-active' : ''}">
        ${p}
      </button>
    `;
  }

  if (endPage < totalPages) {
    if (endPage < totalPages - 1) {
      html += `<span class="px-1 text-[#5F6B76] text-xs select-none">...</span>`;
    }
    html += `<button type="button" onclick="changeAppliedPage(${totalPages})" class="pagination-btn">${totalPages}</button>`;
  }

  // Next Button
  html += `
    <button type="button" onclick="changeAppliedPage(${currentPage + 1})" ${currentPage >= totalPages ? 'disabled' : ''}
      class="pagination-btn flex items-center gap-1" title="Next Page">
      <span>Next</span>
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
      </svg>
    </button>
  `;

  pagesContainer.innerHTML = html;
}

function renderAppliedCards(applied, container) {
  try {
    const uxState = loadUxExperiments();
    const isCompactLayout = uxState.variants?.card_density === 'compact_toolbar';
    const showFollowUpNudge = uxState.variants?.followup_nudge !== 'passive_date';

    container.innerHTML = applied.map(app => {
      const safeId = escapeAttrId(app.id);
      const appliedDate = app.applied_at ? new Date(app.applied_at).toLocaleDateString() : 'Recent';
      const pdfFilename = app.pdf_filename;
      const pdfDownloadUrl = pdfFilename ? `/api/resume/download/${encodeURIComponent(pdfFilename)}` : null;
      const docxFilename = app.docx_filename || (pdfFilename && /\.pdf$/i.test(pdfFilename) ? pdfFilename.replace(/\.pdf$/i, '.docx') : null);
      const docxDownloadUrl = docxFilename ? `/api/resume/download/${encodeURIComponent(docxFilename)}` : null;
      const jobUrl = app.job_url || app.redirect_url || '';
      const currentStatus = app.status || 'Applied';
      const notes = app.notes || '';
      const followUpDate = app.follow_up_date ? String(app.follow_up_date).slice(0, 10) : '';
      const interviewDate = app.interview_date ? String(app.interview_date).slice(0, 10) : '';
      const dueNow = showFollowUpNudge && isFollowUpDue(app);

      let statusHistory = [];
      try {
        const parsedHist = JSON.parse(app.status_history_json || '[]');
        if (Array.isArray(parsedHist)) statusHistory = parsedHist;
      } catch (_) {}

      return `
        <div id="applied-card-${safeId}" data-applied-id="${safeId}" class="glass-card glass-card-hover rounded-xl p-4 sm:p-5 border border-white/[0.07] space-y-3.5 transition-all">
          <!-- TIER 1: Header (Title & Company on Left, Metrics & Stage on Right) -->
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <!-- Left: Job Title & Company -->
            <div class="space-y-0.5 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-base sm:text-lg font-bold text-white tracking-tight leading-snug truncate" title="${escapeHtml(app.title)}">
                  ${escapeHtml(app.title)}
                </h3>
                ${dueNow ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#D9A441]/15 text-[#D9A441] border border-[#D9A441]/30">Follow up due</span>` : ''}
                ${interviewDate ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#1C1F24] text-[#CBD5E1] border border-[#2B3036]">Interview: ${escapeHtml(interviewDate)}</span>` : ''}
              </div>
              <div class="flex items-center gap-2 text-xs font-medium text-slate-300 flex-wrap">
                <span class="text-slate-200 font-semibold">${escapeHtml(app.company)}</span>
                <span class="text-slate-600">•</span>
                <span class="text-slate-400 flex items-center gap-1">
                  <svg class="w-3.5 h-3.5 text-slate-500 inline" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                  ${escapeHtml(app.location || 'Remote')}
                </span>
              </div>
            </div>

            <!-- Right: Lifecycle Stage & Metrics -->
            <div class="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
              <!-- Stage Selector Pill -->
              <div class="flex items-center gap-1.5 bg-[#111317] px-2.5 py-1 rounded-lg border border-[#2B3036] shadow-xs">
                <span class="text-[10px] uppercase font-bold text-[#9AA0A6] tracking-wider">Stage:</span>
                <select onchange="updateApplicationStatus('${safeId}', this.value)" class="bg-transparent text-xs text-[#E8E6E1] font-semibold focus:outline-none cursor-pointer">
                  <option value="Applied" ${currentStatus === 'Applied' ? 'selected' : ''} class="bg-[#1C1F24] text-[#E8E6E1]">Applied (Submitted)</option>
                  <option value="Tailored" ${/tailored/i.test(currentStatus) ? 'selected' : ''} class="bg-[#1C1F24] text-[#D9A441]">Tailored (Ready to Submit)</option>
                  <option value="Interviewing" ${/interview/i.test(currentStatus) ? 'selected' : ''} class="bg-[#1C1F24] text-[#E8E6E1]">Interviewing</option>
                  <option value="Offer" ${/offer/i.test(currentStatus) ? 'selected' : ''} class="bg-[#1C1F24] text-emerald-400">Offer Received</option>
                  <option value="Rejected" ${/reject/i.test(currentStatus) ? 'selected' : ''} class="bg-[#1C1F24] text-rose-400">Archived / Rejected</option>
                </select>
              </div>

              ${Number(app.match_score) > 0 ? `
              <!-- Match Score Badge -->
              <div class="px-2 py-1 rounded-lg bg-[#111317] border border-[#2B3036] text-[11px] font-mono text-[#9AA0A6] tabular-nums">
                Match: <b class="text-[#E8E6E1]">${Number(app.match_score)}/100</b>
              </div>` : ''}

              ${Number(app.ats_keyword_fit) > 0 ? `
              <!-- ATS Fit Badge -->
              <div class="px-2 py-1 rounded-lg bg-[#111317] border border-[#2B3036] text-[11px] font-mono text-[#9AA0A6] tabular-nums">
                ATS: <b class="text-[#E8E6E1]">${Number(app.ats_keyword_fit)}%</b>
              </div>` : ''}

              <!-- Date Badge -->
              <div class="text-[11px] text-[#9AA0A6] font-mono tabular-nums px-1 hidden sm:inline">
                ${escapeHtml(appliedDate)}
              </div>
            </div>
          </div>

          <!-- TIER 2: Executive Pitch / Summary -->
          ${app.tailored_summary ? `
            <div class="pitch-summary-card w-full p-2.5 sm:p-3 rounded-lg bg-[#111317]/60 border border-[#2B3036]/80 border-l-2 border-l-[#D9A441] space-y-1 transition-all">
              <div class="flex items-center justify-between text-[10.5px] font-mono">
                <span class="font-semibold tracking-wider text-[#D9A441] uppercase text-[10px]">Tailored Summary</span>
              </div>
              <p id="pitch-text-${safeId}" class="text-xs text-slate-300 leading-relaxed font-normal line-clamp-2 transition-all select-text">
                "${escapeHtml(app.tailored_summary)}"
              </p>
              ${app.tailored_summary.length > 130 ? `
                <div class="flex items-center justify-end pt-0.5">
                  <button type="button" onclick="togglePitchExpand('${safeId}')" id="pitch-btn-${safeId}" class="text-[10.5px] font-semibold text-[#D9A441] hover:text-[#E8BD65] flex items-center gap-1 cursor-pointer transition-colors focus:outline-none">
                    <span id="pitch-label-${safeId}">Read full pitch</span>
                    <svg id="pitch-icon-${safeId}" class="w-3 h-3 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
                  </button>
                </div>
              ` : ''}
            </div>
          ` : ''}

          <!-- TIER 3: Calm, Unified Action Toolbar (Neutral at Rest -> Warm Gold Fill on Hover) -->
          <div class="pt-2.5 border-t border-white/[0.06] flex items-center justify-between flex-wrap gap-2">
            <!-- Primary Application & Outreach Actions -->
            <div class="flex items-center gap-1.5 flex-wrap">
              <!-- Job Posting Link -->
              ${sanitizeExternalUrl(jobUrl) ? `
                <a href="${escapeHtml(sanitizeExternalUrl(jobUrl))}" target="_blank" rel="noopener noreferrer" class="btn-listing-action btn-card-action btn-card-joblink px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5" title="Open Original Posting">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
                  <span>Job Link</span>
                </a>
              ` : `
                <a href="https://www.google.com/search?q=${encodeURIComponent((app.title || '') + ' ' + (app.company || '') + ' job')}" target="_blank" rel="noopener noreferrer" class="btn-listing-action btn-card-action btn-card-jobsearch px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5" title="Find job posting on Google">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
                  <span>Search Job</span>
                </a>
              `}

              <!-- PDF Resume Download -->
              ${pdfDownloadUrl ? `
                <a href="${pdfDownloadUrl}" target="_blank" download class="btn-listing-action btn-card-action btn-card-pdf px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 active:scale-95 cursor-pointer">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                  <span>PDF Resume</span>
                </a>
              ` : ''}

              <!-- Word (.docx) Resume Download -->
              ${docxDownloadUrl ? `
                <a href="${docxDownloadUrl}" target="_blank" download class="btn-listing-action btn-card-action btn-card-docx px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 active:scale-95 cursor-pointer" title="Download Editable Word Resume (.docx)">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                  <span>Word (.docx)</span>
                </a>
              ` : ''}

              <!-- View Tailored Kit / Tailor Resume (hidden on cross-profile applications) -->
              ${app.is_profile_mismatch ? '' : ((pdfDownloadUrl || docxDownloadUrl || app.cover_letter || app.tailored_summary) ? `
                <button type="button" onclick="openSavedApplicationPackage('${safeId}')" class="btn-listing-action btn-card-action btn-card-open-package px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 active:scale-95 cursor-pointer" title="View saved Resume, Skill Match, Cover Letter, Q&A & STAR, and Referrals">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"/></svg>
                  <span>View Tailored Kit</span>
                </button>
              ` : `
                <button type="button" onclick="tailorSavedApplication('${safeId}')" class="btn-listing-action btn-card-action btn-card-tailor-saved px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 active:scale-95 cursor-pointer" title="Generate tailored PDF/Word resume, cover letter & Q&A for this tracked job">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
                  <span>Tailor Resume</span>
                </button>
              `)}

              ${!isCompactLayout ? `
              <!-- Cover Letter Preview -->
              <button type="button" onclick="previewCardLetter('${safeId}')" class="btn-listing-action btn-card-action btn-card-coverletter px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 active:scale-95 cursor-pointer" title="View & Copy Tailored Cover Letter">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
                <span>Cover Letter</span>
              </button>

              <!-- Gap Resolution Drawer Button -->
              <button type="button" data-drawer-btn="gaps" aria-expanded="false" onclick="toggleCardGaps('${safeId}')" class="btn-listing-action btn-card-action btn-card-gaps px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 active:scale-95 cursor-pointer" title="Target Gaps & Verification Questions">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                <span>Gaps &amp; Questions</span>
              </button>
              ` : ''}

              <!-- Referrals & Outreach Modal Trigger -->
              <button type="button" onclick="openCardRecruitersModal('${safeId}')" class="btn-listing-action btn-card-action btn-find-recruiters px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 active:scale-95 cursor-pointer" title="Open Referrals & Outreach popup">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"/></svg>
                <span>${dueNow ? 'Follow Up & Referrals' : 'Referrals & Outreach'}</span>
              </button>
            </div>

            <!-- Right Actions: Notes & Tracking + Delete -->
            <div class="flex items-center gap-1.5">
              <button type="button" data-drawer-btn="notes" aria-expanded="false" onclick="toggleCardNotes('${safeId}')" class="btn-listing-action btn-card-action btn-card-notes px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 active:scale-95 cursor-pointer" title="Dates, Stage History & Interview Notes">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                <span>Notes &amp; Dates${notes || followUpDate || interviewDate ? ' ·' : ''}</span>
              </button>
              <button type="button" onclick="deleteApplicationRecord('${safeId}')" class="px-2 py-1.5 rounded-lg text-xs font-medium bg-[#1C1F24] hover:bg-rose-500/15 text-[#9AA0A6] hover:text-rose-400 border border-[#2B3036] hover:border-rose-500/30 transition-colors cursor-pointer" title="Remove application from tracker" aria-label="Remove application">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
              </button>
            </div>
          </div>

          <!-- Inline Gaps & Interview Questions Drawer (Exclusive Accordion) -->
          <div id="gaps-drawer-${safeId}" class="card-gaps-drawer hidden pt-3 border-t border-[#2B3036]/60 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-semibold text-[#E8E6E1] uppercase tracking-wider">Gaps &amp; Interview Questions</span>
              <button type="button" onclick="closeAllCardDrawers('${safeId}')" class="p-1 rounded text-[#9AA0A6] hover:text-[#E8E6E1] hover:bg-[#242830] cursor-pointer" aria-label="Close drawer">&times;</button>
            </div>
            <div class="p-3.5 rounded-xl bg-[#111317] border border-[#2B3036] text-xs space-y-2.5">
              ${(Array.isArray(app.unmatched_requirements) && app.unmatched_requirements.length > 0) ? `
                <div>
                  <div class="text-[11px] font-semibold text-[#D9A441] mb-1">Unmatched JD Requirements:</div>
                  <ul class="list-disc list-inside space-y-0.5 text-slate-300">
                    ${app.unmatched_requirements.map(req => `<li>${escapeHtml(req)}</li>`).join('')}
                  </ul>
                </div>
              ` : `
                <div class="text-emerald-400 font-medium">✓ All core requirements evidenced in your verified profile.</div>
              `}
              ${(Array.isArray(app.suggested_skills_to_confirm) && app.suggested_skills_to_confirm.length > 0) ? `
                <div class="pt-2 border-t border-[#242830]">
                  <div class="text-[11px] font-semibold text-[#E8E6E1] mb-1">Adjacent Skills to Confirm:</div>
                  <ul class="list-disc list-inside space-y-0.5 text-slate-300">
                    ${app.suggested_skills_to_confirm.map(s => `<li>${escapeHtml(s)}</li>`).join('')}
                  </ul>
                </div>
              ` : ''}
              ${(Array.isArray(app.metric_questions) && app.metric_questions.length > 0) ? `
                <div class="pt-2 border-t border-[#242830]">
                  <div class="text-[11px] font-semibold text-emerald-400 mb-1">Quantified Metric Prompts:</div>
                  <ul class="list-disc list-inside space-y-0.5 text-slate-300">
                    ${app.metric_questions.map(m => `<li>${escapeHtml(m)}</li>`).join('')}
                  </ul>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- Inline Notes, Dates & Stage Timeline Drawer (Exclusive Accordion) -->
          <div id="notes-drawer-${safeId}" class="card-notes-drawer hidden pt-3 border-t border-[#2B3036]/60 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-semibold text-[#E8E6E1] uppercase tracking-wider">Notes &amp; Dates</span>
              <button type="button" onclick="closeAllCardDrawers('${safeId}')" class="p-1 rounded text-[#9AA0A6] hover:text-[#E8E6E1] hover:bg-[#242830] cursor-pointer" aria-label="Close drawer">&times;</button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label class="flex items-center gap-2 bg-[#111317] px-2.5 py-1.5 rounded-md border border-[#2B3036]">
                <span class="text-[11px] text-[#9AA0A6] shrink-0">Follow-Up:</span>
                <input id="followup-input-${safeId}" type="date" value="${escapeHtml(followUpDate)}" class="bg-transparent text-xs text-[#E8E6E1] outline-none flex-1">
              </label>
              <label class="flex items-center gap-2 bg-[#111317] px-2.5 py-1.5 rounded-md border border-[#2B3036]">
                <span class="text-[11px] text-[#9AA0A6] shrink-0">Interview:</span>
                <input id="interview-input-${safeId}" type="date" value="${escapeHtml(interviewDate)}" class="bg-transparent text-xs text-[#E8E6E1] outline-none flex-1">
              </label>
            </div>
            <div class="flex gap-2">
              <textarea id="notes-input-${safeId}" rows="2" class="card-notes-textarea flex-1 px-3 py-1.5 rounded-md bg-[#111317] border border-[#2B3036] text-xs text-[#E8E6E1] placeholder:text-[#5F6B76] focus:border-[#D9A441] outline-none" placeholder="Add recruiter contact, screening date, questions asked, or referral notes...">${escapeHtml(notes)}</textarea>
              <button type="button" onclick="saveApplicationTracking('${safeId}')" class="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#D9A441] hover:bg-[#C59132] text-[#14161A] shrink-0 self-end cursor-pointer">Save</button>
            </div>
            ${statusHistory.length > 0 ? `
              <div class="pt-1 text-[11px] text-[#9AA0A6] flex items-center gap-1.5 flex-wrap">
                <span class="font-semibold text-slate-400">Timeline:</span>
                ${statusHistory.slice(-5).map(h => `<span class="px-1.5 py-0.5 rounded bg-[#111317] border border-[#2B3036] font-mono text-[10px]">${escapeHtml(h.status)} · ${escapeHtml(String(h.at || '').slice(0, 10))}</span>`).join('<span class="text-slate-600">→</span>')}
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');
  } catch (e) {
    if (e && (e.name === 'AbortError' || /NetworkError when attempting to fetch|Load failed/i.test(String(e.message || '')))) {
      return;
    }
    console.error('loadAppliedJobs error:', e);
  }
}

async function updateApplicationStatus(jobId, newStatus) {
  try {
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus })
    });
    const data = await res.json();
    if (data.success) {
      trackLocalUxMetric('stageUpdates');
      showToast(`Status updated to "${newStatus}"`, 'success');
      await loadAppliedJobs(null, true);
    } else {
      showToast(data.error || 'Failed to update status', 'error');
    }
  } catch (err) {
    showToast('Network error: ' + err.message, 'error');
  }
}

async function saveApplicationTracking(jobId) {
  const notesEl = document.getElementById(`notes-input-${jobId}`);
  const followUpEl = document.getElementById(`followup-input-${jobId}`);
  const interviewEl = document.getElementById(`interview-input-${jobId}`);
  const payload = {
    notes: notesEl ? notesEl.value.trim() : '',
    follow_up_date: followUpEl ? followUpEl.value.trim() : '',
    interview_date: interviewEl ? interviewEl.value.trim() : ''
  };
  try {
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/tracking`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      trackLocalUxMetric('notesSaved');
      showToast('Tracking dates & notes saved', 'success');
      await loadAppliedJobs(null, true);
    } else {
      showToast(data.error || 'Failed to save tracking details', 'error');
    }
  } catch (err) {
    showToast('Network error: ' + err.message, 'error');
  }
}
window.saveApplicationTracking = saveApplicationTracking;

async function deleteApplicationRecord(jobId) {
  const app = appliedJobsCache.get(String(jobId));
  const label = app ? `"${app.title}" at ${app.company}` : 'this application';
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    if (!window.confirm(`Remove ${label} from My Applications?`)) return;
  }
  try {
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success !== false) {
      showToast('Application removed from tracker', 'success');
      await loadAppliedJobs(null, true);
      if (typeof loadStatus === 'function') loadStatus();
    } else {
      showToast(data.error || 'Failed to remove application', 'error');
    }
  } catch (err) {
    showToast('Network error: ' + err.message, 'error');
  }
}
window.deleteApplicationRecord = deleteApplicationRecord;

function openManualAppliedModal() {
  const modal = document.getElementById('manual-applied-modal');
  if (modal) {
    if (modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }
    modal.classList.remove('hidden');
  }
}
function closeManualAppliedModal() {
  const modal = document.getElementById('manual-applied-modal');
  if (modal) modal.classList.add('hidden');
  const form = document.getElementById('manual-applied-form');
  if (form) form.reset();
}
async function submitManualAppliedJob(event) {
  if (event) event.preventDefault();
  const payload = {
    title: document.getElementById('manual-app-title')?.value?.trim() || '',
    company: document.getElementById('manual-app-company')?.value?.trim() || '',
    location: document.getElementById('manual-app-location')?.value?.trim() || 'Unspecified',
    status: document.getElementById('manual-app-status')?.value || 'Applied',
    job_url: document.getElementById('manual-app-url')?.value?.trim() || '',
    follow_up_date: document.getElementById('manual-app-followup')?.value?.trim() || '',
    notes: document.getElementById('manual-app-notes')?.value?.trim() || ''
  };
  try {
    const res = await fetch('/api/jobs/applied/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok && data.success) {
      trackLocalUxMetric('manualAdds');
      closeManualAppliedModal();
      showToast(`Logged "${payload.title}" at ${payload.company}`, 'success');
      await loadAppliedJobs(null, true);
      if (typeof loadStatus === 'function') loadStatus();
    } else {
      showToast(data.error || 'Could not log application', 'error');
    }
  } catch (err) {
    showToast('Network error: ' + err.message, 'error');
  }
}
window.openManualAppliedModal = openManualAppliedModal;
window.closeManualAppliedModal = closeManualAppliedModal;
window.submitManualAppliedJob = submitManualAppliedJob;

function closeAllCardDrawers(jobId) {
  const card = document.getElementById(`applied-card-${jobId}`);
  const gapsDrawer = document.getElementById(`gaps-drawer-${jobId}`);
  const notesDrawer = document.getElementById(`notes-drawer-${jobId}`);
  if (gapsDrawer) gapsDrawer.classList.add('hidden');
  if (notesDrawer) notesDrawer.classList.add('hidden');
  if (card) {
    card.querySelectorAll('[data-drawer-btn]').forEach(btn => {
      btn.classList.remove('btn-drawer-active');
      btn.setAttribute('aria-expanded', 'false');
    });
  }
}
window.closeAllCardDrawers = closeAllCardDrawers;

function toggleAppliedCardDrawer(jobId, drawerType) {
  const drawerId = drawerType === 'gaps' ? `gaps-drawer-${jobId}` : `notes-drawer-${jobId}`;
  const drawer = document.getElementById(drawerId);
  if (!drawer) return;
  const willOpen = drawer.classList.contains('hidden');
  closeAllCardDrawers(jobId);
  if (willOpen) {
    drawer.classList.remove('hidden');
    const card = document.getElementById(`applied-card-${jobId}`);
    const trigger = card?.querySelector(`[data-drawer-btn="${drawerType}"]`);
    if (trigger) {
      trigger.classList.add('btn-drawer-active');
      trigger.setAttribute('aria-expanded', 'true');
    }
  }
}
window.toggleAppliedCardDrawer = toggleAppliedCardDrawer;

function toggleCardNotes(jobId) {
  toggleAppliedCardDrawer(jobId, 'notes');
}
window.toggleCardNotes = toggleCardNotes;

function toggleCardGaps(jobId) {
  toggleAppliedCardDrawer(jobId, 'gaps');
}
window.toggleCardGaps = toggleCardGaps;

async function saveApplicationNotes(jobId) {
  const input = document.getElementById(`notes-input-${jobId}`);
  if (!input) return;
  const notes = input.value.trim();

  try {
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes })
    });
    const data = await res.json();
    if (data.success) {
      showToast('Note saved successfully', 'success');
      await loadAppliedJobs();
    } else {
      showToast(data.error || 'Failed to save note', 'error');
    }
  } catch (err) {
    showToast('Network error: ' + err.message, 'error');
  }
}

function filterAppliedJobs(status) {
  currentAppliedFilter = status;
  window.appliedCurrentPage = 1;
  // Update button highlights
  document.querySelectorAll('.btn-applied-filter').forEach(btn => {
    if (btn.dataset.filter === status) {
      btn.className = 'btn-applied-filter shrink-0 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#D9A441] text-[#14161A] shadow-xs cursor-pointer';
    } else {
      btn.className = 'btn-applied-filter shrink-0 px-3 py-1.5 rounded-md text-xs font-medium bg-[#1C1F24] text-[#9AA0A6] hover:text-[#E8E6E1] border border-[#2B3036] cursor-pointer';
    }
  });

  if (allRawAppliedJobs && allRawAppliedJobs.length > 0) {
    applyAppliedFiltersAndSort(false);
  } else {
    loadAppliedJobs(status);
  }
}

function togglePitchExpand(appId) {
  const textEl = document.getElementById(`pitch-text-${appId}`);
  const labelEl = document.getElementById(`pitch-label-${appId}`);
  const iconEl = document.getElementById(`pitch-icon-${appId}`);
  if (!textEl) return;
  const isClamped = textEl.classList.contains('line-clamp-2');
  if (isClamped) {
    textEl.classList.remove('line-clamp-2');
    if (labelEl) labelEl.textContent = 'Collapse pitch';
    if (iconEl) iconEl.classList.add('rotate-180');
  } else {
    textEl.classList.add('line-clamp-2');
    if (labelEl) labelEl.textContent = 'Read full pitch';
    if (iconEl) iconEl.classList.remove('rotate-180');
  }
}

function previewCardLetter(appId) {
  const app = appliedJobsCache.get(String(appId));
  if (!app) return;
  previewLetter(app.title || '', app.company || '', app.cover_letter || '');
}

// Referrals & Outreach Modal Popup (replaces inline card stacking)
function ensureAppliedReferralsModal() {
  let modal = document.getElementById('applied-referrals-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'applied-referrals-modal';
  modal.className = 'jr-modal-overlay fixed inset-0 z-50 hidden items-center justify-center p-4 bg-black/70 backdrop-blur-xs';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'applied-referrals-modal-title');
  modal.innerHTML = `
    <div id="applied-referrals-modal-panel" class="jr-modal-panel w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl bg-[#16191E] border border-[#2B3036] shadow-2xl overflow-hidden">
      <div class="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#2B3036] bg-[#14161A]">
        <div class="min-w-0">
          <h3 id="applied-referrals-modal-title" class="text-sm sm:text-base font-bold text-[#E8E6E1] truncate">Referrals &amp; Outreach</h3>
          <p id="applied-referrals-modal-sub" class="text-xs text-[#9AA0A6] truncate mt-0.5"></p>
        </div>
        <button type="button" onclick="closeCardRecruitersModal()" class="w-8 h-8 rounded-lg flex items-center justify-center text-[#9AA0A6] hover:text-[#E8E6E1] hover:bg-[#242830] border border-transparent hover:border-[#2B3036] transition-colors cursor-pointer text-lg leading-none" aria-label="Close Referrals & Outreach">&times;</button>
      </div>
      <div id="applied-referrals-modal-body" class="p-5 overflow-y-auto flex-1 text-xs text-[#9AA0A6]"></div>
    </div>
  `;
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeCardRecruitersModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
      closeCardRecruitersModal();
    }
  });
  document.body.appendChild(modal);
  return modal;
}

function closeCardRecruitersModal() {
  const modal = document.getElementById('applied-referrals-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  document.body.classList.remove('jr-modal-open');
}
window.closeCardRecruitersModal = closeCardRecruitersModal;

async function openCardRecruitersModal(appId) {
  closeAllCardDrawers(appId);
  const modal = ensureAppliedReferralsModal();
  const titleEl = document.getElementById('applied-referrals-modal-title');
  const subEl = document.getElementById('applied-referrals-modal-sub');
  const bodyEl = document.getElementById('applied-referrals-modal-body');

  const app = appliedJobsCache.get(String(appId)) || {};
  const company = app.company || '';
  const location = app.location || '';
  const title = app.title || '';

  if (titleEl) titleEl.textContent = company ? `Referrals & Outreach · ${company}` : 'Referrals & Outreach';
  if (subEl) subEl.textContent = [title, location].filter(Boolean).join(' • ');

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  document.body.classList.add('jr-modal-open');

  if (!bodyEl) return;
  if (typeof window.renderUnifiedOutreachWidget === 'function') {
    try {
      await window.renderUnifiedOutreachWidget(bodyEl, {
        company,
        role: title,
        location,
        stage: app?.status || 'Applied',
        appliedJobId: String(appId || '')
      });
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        bodyEl.innerHTML = `<p class="text-rose-400 text-xs">${escapeHtml(err.message || 'Unable to load outreach tools right now. Please try again.')}</p>`;
      }
    }
    return;
  }
  bodyEl.innerHTML = `<p class="text-xs text-[#9AA0A6]">Outreach module unavailable.</p>`;
}
window.openCardRecruitersModal = openCardRecruitersModal;

async function toggleCardRecruiters(appId) {
  return openCardRecruitersModal(appId);
}
window.toggleCardRecruiters = toggleCardRecruiters;

async function copyRecruiterNote(appId) {
  const noteEl = document.getElementById(`recruiter-note-${appId}`);
  if (!noteEl) return;
  const noteText = noteEl.textContent.trim();
  const ok = typeof window.copyTextSafe === 'function' ? await window.copyTextSafe(noteText) : false;
  if (ok) {
    showToast('LinkedIn outreach note copied to clipboard!', 'success');
  } else {
    showToast('Could not copy note automatically — please select and copy.', 'error');
  }
}

async function openSavedApplicationPackage(appId) {
  if (!appId) return;
  const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
  try {
    const res = await fetcher(`/api/jobs/applied/${encodeURIComponent(appId)}/package`, {}, { timeoutMs: 12000, retries: 1 });
    const data = await res.json();
    if (!data.success || !data.package) {
      if (typeof showToast === 'function') showToast(data.error || 'Could not load saved tailored kit.', 'error');
      return;
    }
    if (!data.package.hasTailoredPackage) {
      if (typeof showToast === 'function') showToast('No tailored resume saved yet — generating one now...', 'info');
      return tailorSavedApplication(appId);
    }
    if (typeof showApplicationPrompt === 'function') {
      showApplicationPrompt(data.package, {
        committed: true,
        jobId: appId,
        readOnlyProfileMismatch: Boolean(data.package.is_profile_mismatch)
      });
    } else if (typeof previewCardLetter === 'function') {
      previewCardLetter(appId);
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message || 'Failed to load saved tailored kit.', 'error');
  }
}
window.openSavedApplicationPackage = openSavedApplicationPackage;

async function tailorSavedApplication(appId) {
  if (!appId) return;
  const app = appliedJobsCache.get(String(appId));
  if (!app) return;
  const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
  const controller = new AbortController();
  if (typeof showTailoringProgressModal === 'function') {
    showTailoringProgressModal(app.title || 'Target Role', app.company || 'Employer', controller);
  }
  try {
    const res = await fetcher('/api/jobs/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: appId, job: app, commit: true })
    }, { timeoutMs: 90000, retries: 0 });
    const data = await res.json();
    if (typeof hideTailoringProgressModal === 'function') hideTailoringProgressModal();
    if (data.success && data.appliedJob) {
      if (typeof showToast === 'function') showToast('Tailored resume & kit attached to your application!', 'success');
      await loadAppliedJobs();
      if (typeof showApplicationPrompt === 'function') {
        showApplicationPrompt(data.appliedJob, { committed: true, jobId: data.appliedJob.id || appId });
      }
    } else if (typeof showToast === 'function') {
      showToast(data.error || 'Could not tailor this application.', 'error');
    }
  } catch (err) {
    if (typeof hideTailoringProgressModal === 'function') hideTailoringProgressModal();
    if (typeof showToast === 'function') showToast(err.message || 'Tailoring failed.', 'error');
  }
}
window.tailorSavedApplication = tailorSavedApplication;

async function autoFillManualAppFromUrl() {
  const urlInput = document.getElementById('manual-app-url');
  const btn = document.getElementById('btn-manual-autofill');
  const url = urlInput ? urlInput.value.trim() : '';
  if (!url || !/^https?:\/\//i.test(url)) {
    if (typeof showToast === 'function') showToast('Paste a valid job URL (https://...) first.', 'error');
    return;
  }
  const orig = btn ? btn.textContent : 'Auto-fill';
  if (btn) { btn.disabled = true; btn.textContent = '...'; }
  try {
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const res = await fetcher('/api/pipeline/import-job-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    }, { timeoutMs: 20000, retries: 0 });
    const data = await res.json();
    if (data.success && data.job) {
      const titleEl = document.getElementById('manual-app-title');
      const companyEl = document.getElementById('manual-app-company');
      const locEl = document.getElementById('manual-app-location');
      if (titleEl && data.job.title) titleEl.value = data.job.title;
      if (companyEl && data.job.company) companyEl.value = data.job.company;
      if (locEl && data.job.location) locEl.value = data.job.location;
      if (typeof showToast === 'function') showToast('Auto-filled job details from URL!', 'success');
    } else if (typeof showToast === 'function') {
      showToast(data.error || 'Could not auto-fill from this URL — enter details manually.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message || 'Auto-fill failed.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = orig; }
  }
}
window.autoFillManualAppFromUrl = autoFillManualAppFromUrl;

// ============================================================================
// Phase 207: Reimagined Action-Driven Applications Tracker
// Today Strip + Pipeline Bar + Board/Table Toggle + Application Drawer + Undo
// ============================================================================

const APPLIED_VIEW_KEY = 'jobryt_applied_view_mode';
window.appliedViewMode = (function () {
  try {
    const saved = localStorage.getItem(APPLIED_VIEW_KEY);
    if (saved === 'board' || saved === 'list') return saved;
    if (saved === 'table') return 'list';
  } catch (_) {}
  return 'list';
})();
window._appliedBulkSelectedIds = new Set();
window._activeDrawerAppId = null;
window._activeDrawerTab = 'overview';
window._keyboardLiftedAppId = null;
window._kanbanColLimits = { Saved: 25, Applied: 25, Interviewing: 25, Offer: 25, Closed: 25 };

function setAppliedViewMode(mode) {
  const normalized = mode === 'table' ? 'list' : mode;
  if (normalized !== 'board' && normalized !== 'list') return;
  window.appliedViewMode = normalized;
  try { localStorage.setItem(APPLIED_VIEW_KEY, normalized); } catch (_) {}
  document.querySelectorAll('[data-applied-view]').forEach(btn => {
    const active = btn.getAttribute('data-applied-view') === normalized;
    btn.className = active
      ? 'px-2.5 py-1 rounded text-xs font-semibold bg-[#D9A441] text-[#14161A] cursor-pointer'
      : 'px-2.5 py-1 rounded text-xs font-medium text-[#9AA0A6] hover:text-[#E8E6E1] cursor-pointer';
  });
  applyAppliedFiltersAndSort(false);
}
window.setAppliedViewMode = setAppliedViewMode;

function loadMoreKanbanColumn(colKey) {
  window._kanbanColLimits[colKey] = (Number(window._kanbanColLimits[colKey]) || 25) + 25;
  applyAppliedFiltersAndSort(false);
}
window.loadMoreKanbanColumn = loadMoreKanbanColumn;

function normalizeBoardBucket(statusRaw) {
  const s = String(statusRaw || 'Applied').toLowerCase();
  if (s === 'saved' || s.startsWith('tailor') || s === 'draft') return 'Saved';
  if (s.startsWith('interview')) return 'Interviewing';
  if (s.startsWith('offer')) return 'Offer';
  if (s.startsWith('ghost') || s.startsWith('reject') || s.startsWith('archiv')) return 'Closed';
  return 'Applied';
}

function getDaysSince(isoStr) {
  if (!isoStr) return 0;
  const ms = Date.now() - new Date(isoStr).getTime();
  return Number.isFinite(ms) && ms >= 0 ? Math.floor(ms / 86400000) : 0;
}

function renderAppliedTodayStrip(jobs) {
  const el = document.getElementById('applied-today-strip');
  if (!el) return;
  const list = Array.isArray(jobs) ? jobs : [];
  if (list.length === 0) {
    el.innerHTML = '';
    return;
  }

  const nowMs = Date.now();
  const followUps = list.filter(app => {
    const st = String(app.status || 'Applied').toLowerCase();
    if (st === 'rejected' || st === 'archived' || st === 'ghosted' || st === 'offer') return false;
    const hasContacts = Array.isArray(app.linked_contacts) && app.linked_contacts.length > 0;
    return isFollowUpDue(app) && !hasContacts;
  });
  const upcomingInterviews = list.filter(app => {
    const st = String(app.status || '').toLowerCase();
    if (!st.startsWith('interview') || !app.interview_date) return false;
    const diffDays = (new Date(app.interview_date).getTime() - nowMs) / 86400000;
    return Number.isFinite(diffDays) && diffDays >= -1 && diffDays <= 7;
  });
  const goingStale = list.filter(app => {
    const st = String(app.status || 'Applied').toLowerCase();
    if (st !== 'applied') return false;
    return getDaysSince(app.stage_updated_at || app.applied_at) >= 21;
  });

  const cards = [];
  if (followUps.length > 0) {
    const first = followUps[0];
    cards.push(`
      <button type="button" onclick="openApplicationDrawer('${escapeAttrId(first.id)}', 'people')" class="jr-today-card text-left">
        <div class="min-w-0">
          <div class="text-[11px] font-mono uppercase tracking-wider text-[#D9A441]">Follow-ups due</div>
          <div class="text-xs font-semibold text-[#E8E6E1] mt-0.5 truncate">${followUps.length} role${followUps.length > 1 ? 's' : ''} ready for outreach</div>
        </div>
        <span class="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-[#D9A441]/15 text-[#D9A441] shrink-0">${followUps.length}</span>
      </button>
    `);
  }
  if (upcomingInterviews.length > 0) {
    const first = upcomingInterviews[0];
    cards.push(`
      <button type="button" onclick="openApplicationDrawer('${escapeAttrId(first.id)}', 'gaps')" class="jr-today-card text-left">
        <div class="min-w-0">
          <div class="text-[11px] font-mono uppercase tracking-wider text-[#5FA8A0]">Upcoming interviews</div>
          <div class="text-xs font-semibold text-[#E8E6E1] mt-0.5 truncate">${escapeHtml(first.company)} • ${escapeHtml(String(first.interview_date).slice(0, 10))}</div>
        </div>
        <span class="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#5FA8A0]/15 text-[#5FA8A0] shrink-0">Prep STAR</span>
      </button>
    `);
  }
  if (goingStale.length > 0) {
    const first = goingStale[0];
    cards.push(`
      <button type="button" onclick="openApplicationDrawer('${escapeAttrId(first.id)}', 'overview')" class="jr-today-card text-left">
        <div class="min-w-0">
          <div class="text-[11px] font-mono uppercase tracking-wider text-[#9AA0A6]">Going stale (21d+)</div>
          <div class="text-xs font-semibold text-[#E8E6E1] mt-0.5 truncate">${goingStale.length} role${goingStale.length > 1 ? 's' : ''} with no reply yet</div>
        </div>
        <span class="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-[#242830] text-[#E8E6E1] shrink-0">${goingStale.length}</span>
      </button>
    `);
  }

  if (cards.length === 0) {
    el.innerHTML = '';
  } else {
    el.innerHTML = `<div class="jr-today-strip">${cards.join('')}</div>`;
  }
}

function renderAppliedPipelineBar(jobs) {
  const el = document.getElementById('applied-pipeline-bar');
  const ratioEl = document.getElementById('applied-ratio-bar');
  if (!el) return;
  const list = Array.isArray(jobs) ? jobs : [];
  const counts = { all: list.length, Active: 0, Saved: 0, Applied: 0, Interviewing: 0, Offer: 0, Closed: 0 };
  for (const j of list) {
    const b = normalizeBoardBucket(j.status);
    counts[b] = (counts[b] || 0) + 1;
    const st = String(j.status || '').toLowerCase();
    if (st.startsWith('interview') || st.startsWith('offer') || isFollowUpDue(j)) {
      counts.Active++;
    }
  }
  const activeFilter = String(currentAppliedFilter || 'all').toLowerCase();
  const segments = [
    { key: 'all', label: 'All', count: counts.all },
    { key: 'active', label: '★ Active', count: counts.Active },
    { key: 'saved', label: 'Saved', count: counts.Saved },
    { key: 'applied', label: 'Applied', count: counts.Applied },
    { key: 'interviewing', label: 'Interviewing', count: counts.Interviewing },
    { key: 'offer', label: 'Offer', count: counts.Offer },
    { key: 'closed', label: 'Closed', count: counts.Closed }
  ];
  el.innerHTML = segments.map(seg => {
    const isPressed = activeFilter === seg.key || (seg.key === 'saved' && activeFilter === 'tailored') || (seg.key === 'closed' && activeFilter === 'rejected');
    return `
      <button type="button" onclick="filterAppliedJobs('${seg.key}')" aria-pressed="${isPressed ? 'true' : 'false'}" class="jr-stage-tab">
        <span>${seg.label}</span>
        <span class="jr-stage-tab-count">${seg.count}</span>
      </button>
    `;
  }).join('');

  if (ratioEl) {
    const total = Math.max(1, list.length);
    const pct = (n) => `${((n / total) * 100).toFixed(2)}%`;
    ratioEl.innerHTML = `
      <span style="width:${pct(counts.Offer)}; background:#10B981;"></span>
      <span style="width:${pct(counts.Interviewing)}; background:var(--jr-positive);"></span>
      <span style="width:${pct(counts.Applied)}; background:var(--jr-brand);"></span>
      <span style="width:${pct(counts.Saved)}; background:var(--jr-ink-muted); opacity:0.55;"></span>
      <span style="width:${pct(counts.Closed)}; background:var(--jr-hairline);"></span>
    `;
  }
}

function renderAppliedTrackerView(allFiltered, pageSlice, container) {
  const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
  const pagEl = document.getElementById('applied-pagination-container');
  document.querySelectorAll('[data-applied-view]').forEach(btn => {
    const active = btn.getAttribute('data-applied-view') === window.appliedViewMode;
    btn.className = active
      ? 'px-2.5 py-1 rounded text-xs font-semibold bg-[#D9A441] text-[#14161A] cursor-pointer'
      : 'px-2.5 py-1 rounded text-xs font-medium text-[#9AA0A6] hover:text-[#E8E6E1] cursor-pointer';
  });

  if (isDesktop && window.appliedViewMode === 'board') {
    if (pagEl) pagEl.classList.add('hidden');
    renderAppliedKanbanBoard(allFiltered, container);
    return;
  }

  if (pagEl && allFiltered.length > 0) pagEl.classList.remove('hidden');
  renderAppliedGroupedList(allFiltered, pageSlice, container);
}

function getStageTone(statusRaw) {
  const s = String(statusRaw || 'Applied').toLowerCase();
  if (s.startsWith('offer')) return 'offer';
  if (s.startsWith('interview')) return 'interview';
  if (s === 'applied') return 'applied';
  if (s.startsWith('ghost') || s.startsWith('reject') || s.startsWith('archiv')) return 'closed';
  return 'saved';
}

function renderSingleAppliedListRow(app) {
  const ringFn = typeof window.renderMatchRingSvg === 'function'
    ? window.renderMatchRingSvg
    : (s) => `<span class="font-mono text-xs">${Number(s) || 0}%</span>`;
  const sourceFn = typeof window.resolveDisplaySource === 'function'
    ? window.resolveDisplaySource
    : (j) => String(j?.source || 'Direct');
  const safeId = escapeAttrId(app.id);
  const checked = window._appliedBulkSelectedIds.has(String(app.id));
  const days = getDaysSince(app.stage_updated_at || app.applied_at);
  const initial = (String(app.company || 'E').trim().charAt(0) || 'E').toUpperCase();
  const sourceBadge = sourceFn(app);
  const currentStage = app.status || 'Applied';
  const stageTone = getStageTone(currentStage);

  return `
    <div id="applied-card-${safeId}" data-applied-id="${safeId}" data-applied-row="1" class="jr-app-list-row">
      <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleAppliedBulkItem('${safeId}', this.checked)" aria-label="Select ${escapeHtml(app.title)}" class="shrink-0 cursor-pointer">
      <span class="jr-company-monogram hidden sm:inline-flex" aria-hidden="true">${escapeHtml(initial)}</span>
      <div class="min-w-0 flex-1 cursor-pointer" onclick="openApplicationDrawer('${safeId}')">
        <div class="text-xs sm:text-[13px] font-semibold text-[#E8E6E1] truncate">${escapeHtml(app.title)}</div>
        <div class="flex items-center gap-1.5 flex-wrap text-[11px] text-[#9AA0A6] mt-0.5">
          <span class="font-medium text-[#E8E6E1] truncate max-w-[150px]">${escapeHtml(app.company)}</span>
          <span aria-hidden="true">·</span>
          <span class="truncate max-w-[140px]">${escapeHtml(app.location || 'Remote')}</span>
          <span class="jr-source-badge" data-source-badge="1">${escapeHtml(sourceBadge)}</span>
          ${app.interview_date ? `<span class="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-[#5FA8A0]/15 text-[#5FA8A0]">Interview ${escapeHtml(String(app.interview_date).slice(0, 10))}</span>` : ''}
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <!-- Tactile Color-Coded Stage Pill (visible on Desktop + Mobile, always clickable) -->
        <div class="jr-stage-pill-wrap" data-stage-tone="${stageTone}" title="Click to move to another stage">
          <span class="jr-stage-dot" aria-hidden="true"></span>
          <select aria-label="Move stage for ${escapeHtml(app.title)}" onchange="moveApplicationStageOptimistic('${safeId}', this.value)"
            class="jr-stage-pill-select" data-row-stage-select="1">
            ${['Saved', 'Tailored', 'Applied', 'Interviewing', 'Offer', 'Ghosted', 'Rejected', 'Archived'].map(st =>
              `<option value="${st}" ${String(currentStage).toLowerCase() === st.toLowerCase() ? 'selected' : ''}>${st}</option>`
            ).join('')}
          </select>
          <svg class="jr-stage-pill-chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M19 9l-7 7-7-7"/></svg>
        </div>
        ${ringFn(app.match_score || 0, { sizeClass: 'jr-ring-xs', label: `${Number(app.match_score) || 0} percent match` })}
        <span class="font-mono text-[11px] text-[#9AA0A6] w-7 text-right hidden sm:inline">${days}d</span>
        <button type="button" onclick="openApplicationDrawer('${safeId}')" class="jr-btn-secondary h-7 min-h-0 px-2.5 text-[11px]">Open</button>
      </div>
    </div>
  `;
}

function renderAppliedGroupedList(allFiltered, pageSlice, container) {
  // Priority Stage Pinning: when viewing All on page 1, pin Offer + Interviewing at the top so 2 interviews NEVER drown under 500 Applied rows
  const shouldPinPriority = (!currentAppliedFilter || currentAppliedFilter === 'all') && Number(window.appliedCurrentPage || 1) === 1;
  const priorityApps = shouldPinPriority
    ? allFiltered.filter(a => {
        const s = String(a.status || '').toLowerCase();
        return s.startsWith('offer') || s.startsWith('interview');
      })
    : [];
  const priorityIds = new Set(priorityApps.map(a => String(a.id)));
  const regularSlice = priorityIds.size > 0
    ? pageSlice.filter(a => !priorityIds.has(String(a.id)))
    : pageSlice;

  let html = `
    <div class="jr-list-col-header" aria-hidden="true">
      <span class="w-4 shrink-0"></span>
      <span class="hidden sm:inline-block w-8 shrink-0"></span>
      <span class="flex-1 min-w-0">Role &amp; Company</span>
      <span class="shrink-0 pr-2">Stage (click to move)</span>
      <span class="w-[30px] text-center shrink-0">Fit</span>
      <span class="w-7 text-right hidden sm:inline shrink-0">Age</span>
      <span class="w-[54px] text-right shrink-0">Kit</span>
    </div>
  `;
  if (priorityApps.length > 0) {
    html += `
      <div data-priority-group="1">
        <div class="jr-group-header">
          <span>★ Active Priority — Offers &amp; Interviews (${priorityApps.length})</span>
          <span class="font-mono text-[10px]">Pinned above pipeline</span>
        </div>
        ${priorityApps.map(renderSingleAppliedListRow).join('')}
      </div>
    `;
  }
  if (regularSlice.length > 0) {
    if (priorityApps.length > 0) {
      html += `
        <div class="jr-group-header">
          <span>Tracked Pipeline (${allFiltered.length - priorityApps.length})</span>
          <span class="font-mono text-[10px]">Page ${window.appliedCurrentPage || 1}</span>
        </div>
      `;
    }
    html += regularSlice.map(renderSingleAppliedListRow).join('');
  }
  container.innerHTML = html;
  updateAppliedBulkBar();
}

function renderAppliedCompactList(items, container) {
  const ringFn = typeof window.renderMatchRingSvg === 'function'
    ? window.renderMatchRingSvg
    : (s) => `<span class="font-mono text-xs font-bold">${Number(s) || 0}%</span>`;
  container.innerHTML = `
    <div class="flex flex-col gap-2">
      ${items.map(app => {
        const safeId = escapeAttrId(app.id);
        const days = getDaysSince(app.stage_updated_at || app.applied_at);
        const status = app.status || 'Applied';
        return `
          <div id="applied-card-${safeId}" data-applied-id="${safeId}" onclick="openApplicationDrawer('${safeId}')" class="jr-row">
            ${ringFn(app.match_score || 0, { sizeClass: 'jr-ring-sm', label: `${Number(app.match_score) || 0} percent match` })}
            <div class="jr-row-body">
              <div class="jr-row-title">${escapeHtml(app.title)}</div>
              <div class="jr-row-meta">
                <span class="font-semibold text-[#E8E6E1] truncate max-w-[140px]">${escapeHtml(app.company)}</span>
                <span aria-hidden="true">•</span>
                <span class="px-1.5 py-0.5 rounded bg-[#242830] text-[#E8E6E1] text-[10px] font-semibold">${escapeHtml(status)}</span>
                <span aria-hidden="true">•</span>
                <span class="font-mono">${days}d</span>
              </div>
            </div>
            <button type="button" onclick="event.stopPropagation(); openApplicationDrawer('${safeId}')" class="btn-listing-action px-2.5 py-1.5 rounded-md text-xs font-semibold shrink-0 cursor-pointer">Open</button>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

const KANBAN_COLUMNS = [
  { key: 'Saved', targetStatus: 'Saved', label: 'Saved / Tailored' },
  { key: 'Applied', targetStatus: 'Applied', label: 'Applied' },
  { key: 'Interviewing', targetStatus: 'Interviewing', label: 'Interviewing' },
  { key: 'Offer', targetStatus: 'Offer', label: 'Offer' },
  { key: 'Closed', targetStatus: 'Ghosted', label: 'Ghosted / Closed' }
];

function renderAppliedKanbanBoard(items, container) {
  const ringFn = typeof window.renderMatchRingSvg === 'function'
    ? window.renderMatchRingSvg
    : (s) => `<span class="font-mono text-xs font-bold">${Number(s) || 0}%</span>`;
  const sourceFn = typeof window.resolveDisplaySource === 'function'
    ? window.resolveDisplaySource
    : (j) => String(j?.source || 'Direct');
  const grouped = { Saved: [], Applied: [], Interviewing: [], Offer: [], Closed: [] };
  for (const app of items) {
    const b = normalizeBoardBucket(app.status);
    grouped[b].push(app);
  }

  container.innerHTML = `
    <div class="jr-kanban-board-scaled jr-kanban-board" role="region" aria-label="Application Kanban board">
      ${KANBAN_COLUMNS.map(col => {
        const colApps = grouped[col.key] || [];
        const limit = Number(window._kanbanColLimits?.[col.key]) || 25;
        const visibleApps = colApps.slice(0, limit);
        const remaining = Math.max(0, colApps.length - visibleApps.length);
        return `
          <div class="jr-kanban-col-scaled jr-kanban-col" data-kanban-col="${col.key}" data-target-status="${col.targetStatus}"
            ondragover="event.preventDefault(); this.setAttribute('data-drag-over','true')"
            ondragleave="this.removeAttribute('data-drag-over')"
            ondrop="handleKanbanDrop(event, '${col.targetStatus}', this)">
            <div class="flex items-center justify-between gap-2 px-3 py-2 border-b border-[#2B3036]/70 shrink-0">
              <span class="text-xs font-bold text-[#E8E6E1] truncate">${col.label}</span>
              <span class="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#16191E] text-[#9AA0A6]">${colApps.length}</span>
            </div>
            <div class="jr-kanban-col-scroll">
              ${visibleApps.length === 0 ? `<div class="text-[11px] text-[#9AA0A6] text-center py-6 opacity-70">Drop here</div>` : visibleApps.map(app => {
                const safeId = escapeAttrId(app.id);
                const days = getDaysSince(app.stage_updated_at || app.applied_at);
                const due = isFollowUpDue(app);
                const locked = Boolean(app.is_profile_mismatch);
                const sourceBadge = sourceFn(app);
                return `
                  <div id="applied-card-${safeId}" data-applied-id="${safeId}" data-kanban-stage="${col.key}"
                    draggable="${locked ? 'false' : 'true'}" tabindex="0"
                    ondragstart="handleKanbanDragStart(event, '${safeId}')"
                    onkeydown="handleKanbanCardKeydown(event, '${safeId}', '${col.key}')"
                    class="jr-kanban-card" aria-label="${escapeHtml(app.title)} at ${escapeHtml(app.company)}, ${escapeHtml(app.status || 'Applied')}. Press Space to move stage.">
                    <div class="flex items-start justify-between gap-2 min-w-0">
                      <div class="min-w-0 flex-1">
                        <div class="text-xs font-semibold text-[#E8E6E1] leading-snug line-clamp-2">${escapeHtml(app.title)}</div>
                        <div class="text-[11px] text-[#9AA0A6] truncate mt-0.5">${escapeHtml(app.company)}</div>
                      </div>
                      ${ringFn(app.match_score || 0, { sizeClass: 'jr-ring-xs', label: `${Number(app.match_score) || 0} percent match` })}
                    </div>
                    <div class="flex items-center justify-between gap-1.5 pt-1.5 border-t border-[#2B3036]/50 text-[11px] text-[#9AA0A6]">
                      <span class="flex items-center gap-1.5 min-w-0">
                        ${due ? '<span class="w-1.5 h-1.5 rounded-full bg-[#D9A441] shrink-0" title="Follow up due"></span>' : ''}
                        <span class="font-mono shrink-0">${days}d</span>
                        <span class="jr-source-badge truncate">${escapeHtml(sourceBadge)}</span>
                      </span>
                      <button type="button" onclick="event.stopPropagation(); openApplicationDrawer('${safeId}')" class="jr-btn-secondary h-6 min-h-0 px-2 text-[11px] shrink-0">Open</button>
                    </div>
                  </div>
                `;
              }).join('')}
              ${remaining > 0 ? `
                <button type="button" onclick="loadMoreKanbanColumn('${col.key}')" data-kanban-load-more="${col.key}"
                  class="jr-btn-secondary w-full h-8 min-h-0 text-[11px] mt-1">
                  Show 25 more (${remaining} remaining)
                </button>
              ` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function announceDnd(msg) {
  const el = document.getElementById('applied-dnd-announcer');
  if (el) el.textContent = msg;
}

function handleKanbanDragStart(evt, appId) {
  if (evt.dataTransfer) {
    evt.dataTransfer.setData('text/plain', String(appId));
    evt.dataTransfer.effectAllowed = 'move';
  }
}
window.handleKanbanDragStart = handleKanbanDragStart;

async function handleKanbanDrop(evt, targetStatus, colEl) {
  evt.preventDefault();
  if (colEl) colEl.removeAttribute('data-drag-over');
  const appId = evt.dataTransfer ? evt.dataTransfer.getData('text/plain') : '';
  if (!appId) return;
  await moveApplicationStageOptimistic(appId, targetStatus);
}
window.handleKanbanDrop = handleKanbanDrop;

async function handleKanbanCardKeydown(evt, appId, currentColKey) {
  const card = document.getElementById(`applied-card-${appId}`);
  if (evt.key === 'Enter') {
    evt.preventDefault();
    openApplicationDrawer(appId);
    return;
  }
  if (evt.key === ' ') {
    evt.preventDefault();
    if (window._keyboardLiftedAppId === appId) {
      window._keyboardLiftedAppId = null;
      if (card) card.removeAttribute('data-lifted');
      announceDnd('Dropped application card.');
    } else {
      window._keyboardLiftedAppId = appId;
      if (card) card.setAttribute('data-lifted', 'true');
      announceDnd('Lifted application card. Press Left or Right arrow to move stage, Space to drop.');
    }
    return;
  }
  if (window._keyboardLiftedAppId === appId && (evt.key === 'ArrowRight' || evt.key === 'ArrowLeft')) {
    evt.preventDefault();
    const idx = KANBAN_COLUMNS.findIndex(c => c.key === currentColKey);
    const nextIdx = evt.key === 'ArrowRight'
      ? Math.min(KANBAN_COLUMNS.length - 1, idx + 1)
      : Math.max(0, idx - 1);
    if (nextIdx !== idx) {
      const targetCol = KANBAN_COLUMNS[nextIdx];
      window._keyboardLiftedAppId = null;
      announceDnd(`Moved application to ${targetCol.label}.`);
      await moveApplicationStageOptimistic(appId, targetCol.targetStatus);
    }
  }
}
window.handleKanbanCardKeydown = handleKanbanCardKeydown;

async function moveApplicationStageOptimistic(appId, targetStatus) {
  const app = appliedJobsCache.get(String(appId));
  if (!app) return;
  const prevStatus = app.status || 'Applied';
  if (String(prevStatus).toLowerCase() === String(targetStatus).toLowerCase()) return;

  // Optimistic update
  app.status = targetStatus;
  app.stage_updated_at = new Date().toISOString();
  applyAppliedFiltersAndSort(false);

  try {
    const res = await fetch(`/api/jobs/${encodeURIComponent(appId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: targetStatus })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || `Failed to move to ${targetStatus}`);
    }
    if (typeof showToast === 'function') showToast(`Stage updated to ${targetStatus}`, 'success');
    if (window._activeDrawerAppId === String(appId)) {
      openApplicationDrawer(appId, window._activeDrawerTab);
    }
  } catch (err) {
    // Rollback optimistic change on failure
    app.status = prevStatus;
    applyAppliedFiltersAndSort(false);
    if (typeof showToast === 'function') showToast(err.message || 'Stage update failed — reverted', 'error');
  }
}
window.moveApplicationStageOptimistic = moveApplicationStageOptimistic;

function renderAppliedTable(items, container) {
  const ringFn = typeof window.renderMatchRingSvg === 'function'
    ? window.renderMatchRingSvg
    : (s) => `<span class="font-mono text-xs">${Number(s) || 0}%</span>`;
  container.innerHTML = `
    <div class="overflow-x-auto rounded-xl border border-[#2B3036] bg-[#16191E]">
      <table class="w-full text-left text-xs border-collapse">
        <thead>
          <tr class="border-b border-[#2B3036] text-[11px] font-mono uppercase text-[#9AA0A6]">
            <th class="p-3 w-8"><input type="checkbox" aria-label="Select all applications" onchange="toggleAllAppliedBulk(this.checked)"></th>
            <th class="p-3">Company</th>
            <th class="p-3">Role</th>
            <th class="p-3">Stage</th>
            <th class="p-3">Applied</th>
            <th class="p-3">Match</th>
            <th class="p-3">Contacts</th>
            <th class="p-3 text-right">Action</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[#2B3036]/60">
          ${items.map(app => {
            const safeId = escapeAttrId(app.id);
            const checked = window._appliedBulkSelectedIds.has(String(app.id));
            const appliedDate = app.applied_at ? String(app.applied_at).slice(0, 10) : '—';
            const contactsCount = Array.isArray(app.linked_contacts) ? app.linked_contacts.length : 0;
            const locked = Boolean(app.is_profile_mismatch);
            return `
              <tr id="applied-card-${safeId}" data-applied-id="${safeId}" class="hover:bg-[#242830] transition-colors">
                <td class="p-3"><input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleAppliedBulkItem('${safeId}', this.checked)" aria-label="Select ${escapeHtml(app.title)}"></td>
                <td class="p-3 font-semibold text-[#E8E6E1] max-w-[160px] truncate">${escapeHtml(app.company)}</td>
                <td class="p-3 text-[#E8E6E1] max-w-[240px] truncate">
                  <button type="button" onclick="openApplicationDrawer('${safeId}')" class="text-left font-medium hover:text-[#D9A441] cursor-pointer truncate max-w-full">${escapeHtml(app.title)}</button>
                </td>
                <td class="p-3">
                  <select ${locked ? 'disabled' : ''} onchange="moveApplicationStageOptimistic('${safeId}', this.value)" class="px-2 py-1 rounded bg-[#111317] border border-[#2B3036] text-xs text-[#E8E6E1] cursor-pointer">
                    ${['Saved', 'Tailored', 'Applied', 'Interviewing', 'Offer', 'Ghosted', 'Rejected', 'Archived'].map(st =>
                      `<option value="${st}" ${String(app.status || 'Applied').toLowerCase() === st.toLowerCase() ? 'selected' : ''}>${st}</option>`
                    ).join('')}
                  </select>
                </td>
                <td class="p-3 font-mono text-[#9AA0A6]">${escapeHtml(appliedDate)}</td>
                <td class="p-3">${ringFn(app.match_score || 0, { sizeClass: 'jr-ring-sm' })}</td>
                <td class="p-3 font-mono text-[#9AA0A6]">${contactsCount}</td>
                <td class="p-3 text-right">
                  <button type="button" onclick="openApplicationDrawer('${safeId}')" class="btn-listing-action px-2.5 py-1 rounded text-xs font-semibold cursor-pointer">Open</button>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
  updateAppliedBulkBar();
}

function toggleAppliedBulkItem(id, checked) {
  if (checked) window._appliedBulkSelectedIds.add(String(id));
  else window._appliedBulkSelectedIds.delete(String(id));
  updateAppliedBulkBar();
}
window.toggleAppliedBulkItem = toggleAppliedBulkItem;

function toggleAllAppliedBulk(checked) {
  window._appliedBulkSelectedIds.clear();
  if (checked) {
    allRawAppliedJobs.forEach(a => window._appliedBulkSelectedIds.add(String(a.id)));
  }
  applyAppliedFiltersAndSort(false);
}
window.toggleAllAppliedBulk = toggleAllAppliedBulk;

function clearAppliedBulkSelection() {
  window._appliedBulkSelectedIds.clear();
  updateAppliedBulkBar();
  applyAppliedFiltersAndSort(false);
}
window.clearAppliedBulkSelection = clearAppliedBulkSelection;

function updateAppliedBulkBar() {
  const bar = document.getElementById('applied-bulk-bar');
  const cnt = document.getElementById('applied-bulk-count');
  const size = window._appliedBulkSelectedIds.size;
  if (bar) bar.classList.toggle('hidden', size === 0);
  if (cnt) cnt.textContent = `${size} selected`;
}

async function executeBulkAppliedStage() {
  const ids = Array.from(window._appliedBulkSelectedIds);
  const sel = document.getElementById('applied-bulk-stage-select');
  const status = sel ? sel.value : 'Applied';
  if (!ids.length) return;
  try {
    const res = await fetch('/api/jobs/applied/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, action: 'stage', status })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      window._appliedBulkSelectedIds.clear();
      if (typeof showToast === 'function') showToast(`Updated ${data.updated.length} application(s) to ${status}`, 'success');
      await loadAppliedJobs();
    } else if (typeof showToast === 'function') {
      showToast(data.error || 'Bulk update failed', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Bulk update network error', 'error');
  }
}
window.executeBulkAppliedStage = executeBulkAppliedStage;

async function executeBulkAppliedSoftDelete() {
  const ids = Array.from(window._appliedBulkSelectedIds);
  if (!ids.length) return;
  try {
    const res = await fetch('/api/jobs/applied/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, action: 'soft_delete' })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      window._appliedBulkSelectedIds.clear();
      await loadAppliedJobs();
      showUndoRestoreToast(data.updated, `${data.updated.length} application(s) archived`);
    }
  } catch (_) {}
}
window.executeBulkAppliedSoftDelete = executeBulkAppliedSoftDelete;

function showUndoRestoreToast(ids, message) {
  const existing = document.getElementById('jr-undo-toast');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.id = 'jr-undo-toast';
  toast.className = 'fixed bottom-5 right-5 z-[90] flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#1C1F24] border border-[#D9A441]/50 text-xs text-[#E8E6E1] shadow-2xl';
  toast.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <button type="button" id="jr-undo-restore-btn" class="px-2.5 py-1 rounded bg-[#D9A441] text-[#14161A] font-semibold cursor-pointer">Undo</button>
  `;
  document.body.appendChild(toast);
  const timer = setTimeout(() => { if (toast.parentNode) toast.remove(); }, 5000);
  const btn = document.getElementById('jr-undo-restore-btn');
  if (btn) {
    btn.addEventListener('click', async () => {
      clearTimeout(timer);
      toast.remove();
      await fetch('/api/jobs/applied/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, action: 'restore' })
      });
      await loadAppliedJobs();
      if (typeof showToast === 'function') showToast('Restored!', 'success');
    });
  }
}

async function softDeleteSingleApplication(appId) {
  if (!appId) return;
  try {
    const res = await fetch(`/api/jobs/applied/${encodeURIComponent(appId)}/soft-delete`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok || !data.success) {
      if (typeof showToast === 'function') showToast(data.error || 'Could not archive application', 'error');
      return;
    }
    closeApplicationDrawer();
    await loadAppliedJobs();
    showUndoRestoreToast([String(appId)], 'Application archived');
  } catch (_) {
    if (typeof showToast === 'function') showToast('Network error archiving application', 'error');
  }
}
window.softDeleteSingleApplication = softDeleteSingleApplication;

async function openApplicationDrawer(appId, tab = 'overview') {
  const app = appliedJobsCache.get(String(appId));
  const backdrop = document.getElementById('jr-application-drawer');
  const panel = document.getElementById('jr-application-drawer-panel');
  if (!app || !backdrop || !panel) return;

  window._activeDrawerAppId = String(appId);
  window._activeDrawerTab = tab || 'overview';
  const safeId = escapeAttrId(app.id);
  const locked = Boolean(app.is_profile_mismatch);
  const ringFn = typeof window.renderMatchRingSvg === 'function'
    ? window.renderMatchRingSvg
    : (s) => `<span class="font-mono text-xs font-bold">${Number(s) || 0}%</span>`;
  const pdfFilename = app.pdf_filename;
  const pdfDownloadUrl = pdfFilename ? `/api/resume/download/${encodeURIComponent(pdfFilename)}` : null;
  const docxFilename = app.docx_filename || (pdfFilename && /\.pdf$/i.test(pdfFilename) ? pdfFilename.replace(/\.pdf$/i, '.docx') : null);
  const docxDownloadUrl = docxFilename ? `/api/resume/download/${encodeURIComponent(docxFilename)}` : null;
  const jobUrl = app.job_url || app.redirect_url || '';
  const safeExtUrl = typeof sanitizeExternalUrl === 'function' ? sanitizeExternalUrl(jobUrl) : '';
  const contacts = Array.isArray(app.linked_contacts) ? app.linked_contacts : [];

  const tabs = [
    { key: 'overview', label: 'Overview' },
    { key: 'documents', label: 'Documents' },
    { key: 'people', label: `People (${contacts.length})` },
    { key: 'notes', label: 'Notes & Dates' },
    { key: 'gaps', label: 'Gaps & Q&A' }
  ];

  let bodyHtml = '';
  if (tab === 'overview') {
    bodyHtml = `
      <div class="space-y-4">
        ${app.tailored_summary ? `
          <div class="p-3.5 rounded-lg bg-[#111317] border border-[#2B3036] space-y-1.5">
            <div class="text-[10px] font-mono uppercase tracking-wider text-[#D9A441]">Tailored Summary</div>
            <p class="text-xs text-[#E8E6E1] leading-relaxed">${escapeHtml(app.tailored_summary)}</p>
          </div>
        ` : ''}
        <div class="space-y-2">
          <div class="text-[11px] font-mono uppercase tracking-wider text-[#9AA0A6]">Activity Timeline</div>
          <div id="jr-drawer-timeline" class="space-y-2 text-xs text-[#9AA0A6]">Loading activity...</div>
        </div>
      </div>
    `;
  } else if (tab === 'documents') {
    bodyHtml = `
      <div class="space-y-3">
        <p class="text-xs text-[#9AA0A6]">Exact saved documents attached to this application (zero regeneration).</p>
        <div class="flex flex-wrap gap-2">
          ${pdfDownloadUrl ? `<a href="${pdfDownloadUrl}" download class="btn-listing-action px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5">PDF Resume</a>` : ''}
          ${docxDownloadUrl ? `<a href="${docxDownloadUrl}" download class="btn-listing-action px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5">Word (.docx)</a>` : ''}
          <button type="button" onclick="previewCardLetter('${safeId}')" class="btn-listing-action px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer">Cover Letter</button>
          <button type="button" onclick="openSavedApplicationPackage('${safeId}')" class="btn-listing-action px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer">View Tailored Kit</button>
        </div>
      </div>
    `;
  } else if (tab === 'people') {
    bodyHtml = `
      <div class="space-y-3">
        ${contacts.length > 0 ? contacts.map(c => `
          <div class="p-3 rounded-lg bg-[#111317] border border-[#2B3036] flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0">
              <div class="font-semibold text-[#E8E6E1] truncate">${escapeHtml(c.contact_name || 'Contact')}</div>
              <div class="text-[11px] text-[#9AA0A6] truncate">${escapeHtml(c.contact_role || c.channel || '')} • ${escapeHtml(c.status || 'to_contact')}</div>
            </div>
          </div>
        `).join('') : '<p class="text-xs text-[#9AA0A6]">No contacts saved for this company yet.</p>'}
        <button type="button" onclick="toggleAppliedRecruiterDrawer('${safeId}', '${escapeAttrId(app.company)}', '${escapeAttrId(app.title)}', '${escapeAttrId(app.location || '')}')" class="jr-btn-primary">
          Open Referrals &amp; Outreach
        </button>
      </div>
    `;
  } else if (tab === 'notes') {
    bodyHtml = `
      <div class="space-y-3 text-xs">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-[11px] text-[#9AA0A6] mb-1">Interview Date</label>
            <input type="date" id="jr-drawer-interview-date" ${locked ? 'disabled' : ''} value="${escapeHtml(String(app.interview_date || '').slice(0, 10))}" class="w-full px-3 py-2 rounded-lg bg-[#111317] border border-[#2B3036] text-[#E8E6E1]">
          </div>
          <div>
            <label class="block text-[11px] text-[#9AA0A6] mb-1">Follow-Up Date</label>
            <input type="date" id="jr-drawer-followup-date" ${locked ? 'disabled' : ''} value="${escapeHtml(String(app.follow_up_date || '').slice(0, 10))}" class="w-full px-3 py-2 rounded-lg bg-[#111317] border border-[#2B3036] text-[#E8E6E1]">
          </div>
        </div>
        <div>
          <label class="block text-[11px] text-[#9AA0A6] mb-1">Notes</label>
          <textarea id="jr-drawer-notes" rows="5" ${locked ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg bg-[#111317] border border-[#2B3036] text-[#E8E6E1]">${escapeHtml(app.notes || '')}</textarea>
        </div>
        ${!locked ? `<button type="button" onclick="saveDrawerTracking('${safeId}')" class="jr-btn-primary">Save Notes &amp; Dates</button>` : '<p class="text-[11px] text-[#9AA0A6]">Read-only (created under a previous resume profile).</p>'}
      </div>
    `;
  } else if (tab === 'gaps') {
    bodyHtml = `
      <div class="space-y-3 text-xs">
        <p class="text-[#9AA0A6]">Review your saved STAR Q&amp;A and skill gap talking points for this role.</p>
        <button type="button" onclick="openSavedApplicationPackage('${safeId}')" class="jr-btn-primary">Open Full Q&amp;A &amp; STAR Prep</button>
      </div>
    `;
  }

  panel.innerHTML = `
    <div class="p-4 border-b border-[#2B3036] flex items-start justify-between gap-3">
      <div class="flex items-start gap-3 min-w-0">
        ${ringFn(app.match_score || 0, { sizeClass: 'jr-ring-sm' })}
        <div class="min-w-0">
          <h3 id="jr-drawer-title" class="text-base font-bold text-[#E8E6E1] leading-snug break-words">${escapeHtml(app.title)}</h3>
          <div class="text-xs text-[#9AA0A6] mt-0.5">${escapeHtml(app.company)} • ${escapeHtml(app.location || 'Remote')}</div>
        </div>
      </div>
      <button type="button" onclick="closeApplicationDrawer()" aria-label="Close application drawer" class="w-8 h-8 rounded-md text-[#9AA0A6] hover:text-[#E8E6E1] flex items-center justify-center cursor-pointer shrink-0">✕</button>
    </div>

    <div class="px-4 py-3 border-b border-[#2B3036] space-y-2.5 text-xs">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span class="text-[10px] text-[#9AA0A6] font-mono uppercase tracking-wider">Move Stage (1-click)</span>
        <div class="flex items-center gap-2">
          ${safeExtUrl ? `<a href="${escapeHtml(safeExtUrl)}" target="_blank" rel="noopener noreferrer" class="jr-btn-secondary h-7 min-h-0 px-2.5 text-[11px]">Job Link ↗</a>` : ''}
          ${!locked ? `<button type="button" onclick="softDeleteSingleApplication('${safeId}')" class="jr-btn-ghost jr-btn-ghost-danger h-7 min-h-0 px-2 text-[11px]">Archive</button>` : ''}
        </div>
      </div>
      <!-- Interactive Visual Stage Stepper -->
      <div class="jr-stage-stepper" role="group" aria-label="Move application stage">
        ${['Saved', 'Applied', 'Interviewing', 'Offer', 'Ghosted', 'Rejected'].map(st => {
          const active = String(app.status || 'Applied').toLowerCase() === st.toLowerCase();
          return `<button type="button" data-drawer-stage-step="${st}" aria-pressed="${active ? 'true' : 'false'}" onclick="moveApplicationStageOptimistic('${safeId}', '${st}')" class="jr-stage-step-btn">${st}</button>`;
        }).join('')}
      </div>
      <!-- Accessible select shim for screen readers / compatibility -->
      <select id="jr-drawer-stage" class="sr-only" onchange="moveApplicationStageOptimistic('${safeId}', this.value)">
        ${['Saved', 'Tailored', 'Applied', 'Interviewing', 'Offer', 'Ghosted', 'Rejected', 'Archived'].map(st =>
          `<option value="${st}" ${String(app.status || 'Applied').toLowerCase() === st.toLowerCase() ? 'selected' : ''}>${st}</option>`
        ).join('')}
      </select>
    </div>

    <div class="px-4 pt-2 border-b border-[#2B3036] flex items-center gap-1 overflow-x-auto no-scrollbar" role="tablist">
      ${tabs.map(t => `
        <button type="button" role="tab" aria-selected="${tab === t.key ? 'true' : 'false'}"
          onclick="openApplicationDrawer('${safeId}', '${t.key}')"
          class="px-3 py-2 text-xs font-semibold border-b-2 whitespace-nowrap cursor-pointer ${tab === t.key ? 'border-[#D9A441] text-[#E8E6E1]' : 'border-transparent text-[#9AA0A6] hover:text-[#E8E6E1]'}">
          ${t.label}
        </button>
      `).join('')}
    </div>

    <div class="p-4 flex-1 overflow-y-auto">
      ${bodyHtml}
    </div>
  `;

  backdrop.setAttribute('data-open', 'true');

  if (tab === 'overview') {
    try {
      const res = await fetch(`/api/jobs/applied/${encodeURIComponent(appId)}/events?limit=30`);
      const data = await res.json();
      const tl = document.getElementById('jr-drawer-timeline');
      if (tl && window._activeDrawerAppId === String(appId)) {
        const evs = Array.isArray(data.events) ? data.events : [];
        if (evs.length === 0) {
          tl.innerHTML = `<div class="p-3 rounded-lg bg-[#111317] border border-[#2B3036]">Applied on ${escapeHtml(String(app.applied_at || '').slice(0, 10) || 'recently')}. Stage changes and notes will appear here.</div>`;
        } else {
          tl.innerHTML = evs.map(ev => {
            const label = ev.type === 'stage_changed'
              ? `Stage changed: ${ev.payload?.from || '—'} → ${ev.payload?.to || '—'}`
              : (ev.type === 'tracking_updated' ? 'Updated notes / dates' : ev.type.replace(/_/g, ' '));
            return `
              <div class="p-2.5 rounded-lg bg-[#111317] border border-[#2B3036] flex items-center justify-between gap-2">
                <span class="text-[#E8E6E1]">${escapeHtml(label)}</span>
                <span class="font-mono text-[10px] text-[#9AA0A6] shrink-0">${escapeHtml(String(ev.created_at || '').slice(0, 16).replace('T', ' '))}</span>
              </div>
            `;
          }).join('');
        }
      }
    } catch (_) {}
  }
}
window.openApplicationDrawer = openApplicationDrawer;

function closeApplicationDrawer() {
  const backdrop = document.getElementById('jr-application-drawer');
  if (backdrop) backdrop.setAttribute('data-open', 'false');
  window._activeDrawerAppId = null;
}
window.closeApplicationDrawer = closeApplicationDrawer;

async function saveDrawerTracking(appId) {
  const interview_date = document.getElementById('jr-drawer-interview-date')?.value || '';
  const follow_up_date = document.getElementById('jr-drawer-followup-date')?.value || '';
  const notes = document.getElementById('jr-drawer-notes')?.value || '';
  try {
    const res = await fetch(`/api/jobs/${encodeURIComponent(appId)}/tracking`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interview_date, follow_up_date, notes })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      if (typeof showToast === 'function') showToast(data.error || 'Could not save tracking', 'error');
      return;
    }
    const app = appliedJobsCache.get(String(appId));
    if (app) {
      app.interview_date = interview_date || null;
      app.follow_up_date = follow_up_date || null;
      app.notes = notes;
    }
    if (typeof showToast === 'function') showToast('Notes & dates saved!', 'success');
    applyAppliedFiltersAndSort(false);
  } catch (_) {
    if (typeof showToast === 'function') showToast('Network error saving tracking', 'error');
  }
}
window.saveDrawerTracking = saveDrawerTracking;

// Re-layout Board/Table vs Mobile Compact List when resizing across 1024px
if (typeof window !== 'undefined' && !window._appliedResizeBound) {
  window._appliedResizeBound = true;
  let _wasAppliedDesktop = window.innerWidth >= 1024;
  window.addEventListener('resize', () => {
    const nowDesktop = window.innerWidth >= 1024;
    if (nowDesktop !== _wasAppliedDesktop) {
      _wasAppliedDesktop = nowDesktop;
      const view = document.getElementById('view-applied');
      if (view && !view.classList.contains('hidden') && allRawAppliedJobs.length > 0) {
        applyAppliedFiltersAndSort(false);
      }
    }
  });
}


