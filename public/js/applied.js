/**
 * Jobryt AI - Applications Pipeline & Real-World Application Tracker
 * Implements the LinkedIn / Indeed style application lifecycle:
 *   [Tailored / Ready] -> [Applied] -> [Interviewing] -> [Offer] -> [Rejected / Archived]
 */

let currentAppliedFilter = 'all';
let allRawAppliedJobs = [];
window.appliedScoreFilter = 'all';
window.appliedBoardFilter = 'all';
window.appliedSortBy = 'relevance';
window.appliedCurrentPage = 1;
window.appliedPageSize = 10;
const appliedJobsCache = new Map();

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

async function loadAppliedJobs(filterStatus = null, silent = false) {
  const container = document.getElementById('applied-jobs-list');
  if (!container) return;

  if (filterStatus) {
    currentAppliedFilter = filterStatus;
  }

  const hasExisting = container.querySelectorAll('[data-applied-id]').length > 0;
  if (!silent && !hasExisting) {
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
    const res = await fetch('/api/jobs/applied');
    const data = await res.json();
    allRawAppliedJobs = data.jobs || [];

    appliedJobsCache.clear();
    allRawAppliedJobs.forEach(j => appliedJobsCache.set(String(j.id), j));

    try {
      if (allRawAppliedJobs.length > 0) {
        localStorage.setItem('jobryt_cached_applied_jobs', JSON.stringify(allRawAppliedJobs));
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
    console.error('loadAppliedJobs error:', e);
  }
}

function applyAppliedFiltersAndSort(syncBoards = true) {
  const container = document.getElementById('applied-jobs-list');
  if (!container) return;

  if (syncBoards) {
    populateAppliedBoardFilter(allRawAppliedJobs);
  }

  const searchInput = document.getElementById('applied-search-input');
  const query = (searchInput ? searchInput.value : '').toLowerCase().trim();
  const boardFilter = window.appliedBoardFilter || 'all';
  const sortBy = window.appliedSortBy || 'relevance';

  // 1. Filter
  let filtered = allRawAppliedJobs.filter(app => {
    // Stage Filter
    if (currentAppliedFilter && currentAppliedFilter !== 'all') {
      const s = (app.status || 'applied').toLowerCase();
      if (s !== currentAppliedFilter.toLowerCase() && !s.startsWith(currentAppliedFilter.toLowerCase())) {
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
    if (query || (currentAppliedFilter && currentAppliedFilter !== 'all') || boardFilter !== 'all') {
      badge.textContent = `Showing ${filtered.length} of ${allRawAppliedJobs.length}`;
    } else {
      badge.textContent = `Showing all (${allRawAppliedJobs.length})`;
    }
  }

  renderAppliedPagination(totalItems, window.appliedCurrentPage, totalPages, startIndex, endIndex);

  if (totalItems === 0) {
    container.innerHTML = `
      <div class="text-center py-16 text-slate-400 glass-card rounded-2xl border border-white/[0.07]">
        <svg class="w-12 h-12 mx-auto text-slate-600 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
        <p class="font-semibold text-slate-300">No applications match your current filters</p>
        <p class="text-xs text-slate-500 mt-1 max-w-sm mx-auto">Try resetting search, selecting "All Stages", or choosing a different job board.</p>
        <button onclick="resetAppliedFilters()" class="mt-3.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#D9A441] hover:bg-[#C59132] text-[#14161A] active:scale-95 cursor-pointer">
          Reset Filters
        </button>
      </div>
    `;
    return;
  }

  renderAppliedCards(pageSlice, container);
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
  window.appliedCurrentPage = 1;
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
    container.innerHTML = applied.map(app => {
      const appliedDate = app.applied_at ? new Date(app.applied_at).toLocaleDateString() : 'Recent';
      const pdfFilename = app.pdf_filename;
      const pdfDownloadUrl = pdfFilename ? `/api/resume/download/${encodeURIComponent(pdfFilename)}` : null;
      const jobUrl = app.job_url || app.redirect_url || '';
      const currentStatus = app.status || 'Applied';
      const notes = app.notes || '';

      // Stage Badge Color mapping
      let badgeColor = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      if (/tailored|draft/i.test(currentStatus)) {
        badgeColor = 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      } else if (/interview/i.test(currentStatus)) {
        badgeColor = 'bg-purple-500/10 text-purple-400 border-purple-500/20';
      } else if (/offer/i.test(currentStatus)) {
        badgeColor = 'bg-teal-500/10 text-teal-300 border-teal-500/20';
      } else if (/reject|archived/i.test(currentStatus)) {
        badgeColor = 'bg-rose-500/10 text-rose-400 border-rose-500/20';
      }

      return `
        <div id="applied-card-${app.id}" class="glass-card glass-card-hover rounded-xl p-4 sm:p-5 border border-white/[0.07] space-y-3.5 transition-all">
          <!-- TIER 1: Header (Title & Company on Left, Metrics & Stage on Right) -->
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <!-- Left: Job Title & Company -->
            <div class="space-y-0.5 min-w-0">
              <h3 class="text-base sm:text-lg font-bold text-white tracking-tight leading-snug truncate" title="${escapeHtml(app.title)}">
                ${escapeHtml(app.title)}
              </h3>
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
                <select onchange="updateApplicationStatus('${app.id}', this.value)" class="bg-transparent text-xs text-[#E8E6E1] font-semibold focus:outline-none cursor-pointer">
                  <option value="Applied" ${currentStatus === 'Applied' ? 'selected' : ''} class="bg-[#1C1F24] text-emerald-400">Applied (Submitted)</option>
                  <option value="Tailored" ${/tailored/i.test(currentStatus) ? 'selected' : ''} class="bg-[#1C1F24] text-amber-400">Tailored (Ready to Submit)</option>
                  <option value="Interviewing" ${/interview/i.test(currentStatus) ? 'selected' : ''} class="bg-[#1C1F24] text-purple-400">Interviewing</option>
                  <option value="Offer" ${/offer/i.test(currentStatus) ? 'selected' : ''} class="bg-[#1C1F24] text-teal-400">Offer Received 🎉</option>
                  <option value="Rejected" ${/reject/i.test(currentStatus) ? 'selected' : ''} class="bg-[#1C1F24] text-rose-400">Archived / Rejected</option>
                </select>
              </div>

              <!-- Match Score Badge -->
              <div class="px-2 py-1 rounded-lg bg-[#111317] border border-[#2B3036] text-[11px] font-mono text-slate-300 tabular-nums">
                Match: <b class="text-[#E8E6E1]">${app.match_score}/100</b>
              </div>

              <!-- ATS Fit Badge -->
              <div class="px-2 py-1 rounded-lg bg-[#111317] border border-blue-500/20 text-[11px] font-mono text-blue-400 tabular-nums">
                ATS: <b class="text-blue-300">${app.ats_keyword_fit || 90}%</b>
              </div>

              <!-- Date Badge -->
              <div class="text-[11px] text-slate-400 font-mono tabular-nums px-1 hidden sm:inline">
                ${appliedDate}
              </div>
            </div>
          </div>

          <!-- TIER 2: Full-Width Executive Pitch / Alignment Summary -->
          ${app.tailored_summary ? `
            <div class="pitch-summary-card w-full p-2.5 sm:p-3 rounded-lg bg-[#111317]/60 border border-[#2B3036]/80 border-l-2 border-l-[#D9A441] space-y-1 transition-all">
              <div class="flex items-center justify-between text-[10.5px] font-mono">
                <span class="flex items-center gap-1.5 font-bold tracking-wider text-[#D9A441] uppercase text-[10px]">
                  <svg class="w-3 h-3 text-[#D9A441]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  <span>Tailored Pitch & Executive Summary</span>
                </span>
                <span class="text-[9.5px] text-slate-400 font-sans hidden sm:inline">Role Alignment</span>
              </div>
              <p id="pitch-text-${app.id}" class="text-xs text-slate-300 leading-relaxed font-normal line-clamp-2 transition-all select-text">
                "${escapeHtml(app.tailored_summary)}"
              </p>
              ${app.tailored_summary.length > 130 ? `
                <div class="flex items-center justify-end pt-0.5">
                  <button type="button" onclick="togglePitchExpand('${app.id}')" id="pitch-btn-${app.id}" class="text-[10.5px] font-semibold text-[#D9A441] hover:text-[#E8BD65] flex items-center gap-1 cursor-pointer transition-colors focus:outline-none">
                    <span id="pitch-label-${app.id}">Read full pitch</span>
                    <svg id="pitch-icon-${app.id}" class="w-3 h-3 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
                  </button>
                </div>
              ` : ''}
            </div>
          ` : ''}

          <!-- TIER 3: Dedicated Bottom Action Toolbar -->
          <div class="pt-2 border-t border-white/[0.06] flex items-center justify-between flex-wrap gap-2">
            <!-- Primary Application & Outreach Actions -->
            <div class="flex items-center gap-2 flex-wrap">
              <!-- Job Posting Link -->
              ${sanitizeExternalUrl(jobUrl) ? `
                <a href="${escapeHtml(sanitizeExternalUrl(jobUrl))}" target="_blank" rel="noopener noreferrer" class="btn-card-action btn-card-joblink px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#9AA0A6] hover:text-[#E8E6E1] bg-[#111317] hover:bg-[#242830] border border-[#2B3036] flex items-center gap-1.5 transition-colors" title="Open Original Posting">
                  <svg class="w-3.5 h-3.5 text-[#D9A441]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
                  <span>Job Link</span>
                </a>
              ` : `
                <a href="https://www.google.com/search?q=${encodeURIComponent((app.title || '') + ' ' + (app.company || '') + ' job')}" target="_blank" rel="noopener noreferrer" class="btn-card-action btn-card-jobsearch px-2.5 py-1.5 rounded-lg text-xs font-medium text-blue-400 hover:text-blue-300 bg-[#111317] hover:bg-[#242830] border border-blue-500/30 flex items-center gap-1.5 transition-colors" title="Find job posting on Google">
                  <svg class="w-3.5 h-3.5 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
                  <span>Search Job</span>
                </a>
              `}

              <!-- PDF Resume Download -->
              ${pdfDownloadUrl ? `
                <a href="${pdfDownloadUrl}" target="_blank" download class="btn-card-pdf px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#D9A441] hover:bg-[#C59132] text-[#14161A] transition-all flex items-center gap-1.5 active:scale-95 shadow-xs cursor-pointer">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                  <span>PDF Resume</span>
                </a>
              ` : ''}

              <!-- Cover Letter Preview -->
              <button onclick="previewCardLetter('${app.id}')" class="btn-card-action btn-card-coverletter px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#242830] hover:bg-[#2B3036] text-[#E8E6E1] border border-[#2B3036] transition-all flex items-center gap-1.5 active:scale-95 cursor-pointer" title="View & Copy Tailored Cover Letter">
                <svg class="w-3.5 h-3.5 text-[#D9A441]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
                <span>Cover Letter</span>
              </button>

              <!-- Gap Resolution Drawer Button -->
              <button onclick="toggleCardGaps('${app.id}')" class="btn-card-action btn-card-gaps px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-950/30 hover:bg-amber-900/40 text-amber-300 hover:text-amber-200 border border-amber-500/30 transition-all flex items-center gap-1.5 active:scale-95 cursor-pointer" title="Target Gaps & Verification Questions">
                <svg class="w-3.5 h-3.5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                <span>Gaps &amp; Questions</span>
              </button>

              <!-- Find Recruiters Button -->
              <button onclick="toggleCardRecruiters('${app.id}')" class="btn-card-action btn-find-recruiters px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-950/40 hover:bg-sky-900/50 text-sky-300 hover:text-sky-200 border border-sky-500/30 transition-all flex items-center gap-1.5 active:scale-95 cursor-pointer" title="Find Recruiters & Hiring Managers on LinkedIn">
                <svg class="w-3.5 h-3.5 text-sky-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"/></svg>
                <span>Find Recruiters</span>
              </button>
            </div>

            <!-- Right Action: Notes Drawer Toggle -->
            <button onclick="toggleCardNotes('${app.id}')" class="btn-card-action btn-card-notes px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#242830] hover:bg-[#2B3036] text-[#E8E6E1] border border-[#2B3036] flex items-center gap-1.5 active:scale-95 cursor-pointer" title="Application & Interview Notes">
              <svg class="w-3.5 h-3.5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
              <span>Notes ${notes ? '●' : ''}</span>
            </button>
          </div>

          <!-- Inline Gaps & Interview Questions Drawer -->
          <div id="gaps-drawer-${app.id}" class="card-gaps-drawer hidden pt-3 border-t border-[#2B3036]/60 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-semibold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                <svg class="w-3.5 h-3.5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                <span>Gap Resolution &amp; Interview Grounding</span>
              </span>
              <span class="text-[10px] text-slate-500 font-mono">Zero Fabrication Invariant</span>
            </div>
            <div class="p-3.5 rounded-xl bg-[#111317] border border-[#2B3036] text-xs space-y-2.5">
              ${(Array.isArray(app.unmatched_requirements) && app.unmatched_requirements.length > 0) ? `
                <div>
                  <div class="text-[11px] font-bold text-amber-400 mb-1">Unmatched JD Requirements:</div>
                  <ul class="list-disc list-inside space-y-0.5 text-slate-300">
                    ${app.unmatched_requirements.map(req => `<li>${escapeHtml(req)}</li>`).join('')}
                  </ul>
                </div>
              ` : `
                <div class="text-emerald-400 font-medium">✓ All core requirements evidenced in your verified profile.</div>
              `}
              ${(Array.isArray(app.suggested_skills_to_confirm) && app.suggested_skills_to_confirm.length > 0) ? `
                <div class="pt-2 border-t border-[#242830]">
                  <div class="text-[11px] font-bold text-sky-400 mb-1">Adjacent Skills to Confirm:</div>
                  <ul class="list-disc list-inside space-y-0.5 text-slate-300">
                    ${app.suggested_skills_to_confirm.map(s => `<li>${escapeHtml(s)}</li>`).join('')}
                  </ul>
                </div>
              ` : ''}
              ${(Array.isArray(app.metric_questions) && app.metric_questions.length > 0) ? `
                <div class="pt-2 border-t border-[#242830]">
                  <div class="text-[11px] font-bold text-emerald-400 mb-1">Quantified Metric Prompts:</div>
                  <ul class="list-disc list-inside space-y-0.5 text-slate-300">
                    ${app.metric_questions.map(m => `<li>${escapeHtml(m)}</li>`).join('')}
                  </ul>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- Inline Notes Editor Drawer -->
          <div id="notes-drawer-${app.id}" class="card-notes-drawer hidden pt-3 border-t border-[#2B3036]/60">
            <div class="flex items-center justify-between mb-1.5">
              <span class="text-[11px] font-semibold text-[#9AA0A6] uppercase tracking-wider">Application & Interview Notes</span>
              <span class="text-[10px] text-slate-500 font-mono">Saved in SQLite</span>
            </div>
            <div class="flex gap-2">
              <textarea id="notes-input-${app.id}" rows="2" class="card-notes-textarea flex-1 px-3 py-1.5 rounded-md bg-[#111317] border border-[#2B3036] text-xs text-[#E8E6E1] placeholder:text-[#5F6B76] focus:border-[#D9A441] outline-none" placeholder="Add recruiter contact, screening date, questions asked, or referral notes...">${escapeHtml(notes)}</textarea>
              <button onclick="saveApplicationNotes('${app.id}')" class="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#D9A441] hover:bg-[#C59132] text-[#14161A] shrink-0 self-end cursor-pointer">Save Note</button>
            </div>
          </div>

          <!-- Inline Recruiter Intelligence Drawer -->
          <div id="recruiter-drawer-${app.id}" class="card-recruiter-drawer hidden pt-3 border-t border-[#2B3036]/60 space-y-3">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="w-2 h-2 rounded-full bg-sky-400"></span>
                <span class="recruiter-drawer-title text-[11px] font-semibold text-sky-300 uppercase tracking-wider">Recruiter & Hiring Intelligence — ${escapeHtml(app.company || '')}</span>
              </div>
              <span class="recruiter-drawer-badge text-[10px] text-slate-400 font-mono">100% Free • Direct LinkedIn & Google X-Ray</span>
            </div>
            <div id="recruiter-content-${app.id}" class="recruiter-content-card p-3.5 rounded-xl bg-[#111317] border border-[#2B3036] text-xs text-[#9AA0A6]">
              <div class="flex items-center gap-2 text-slate-400">
                <svg class="w-4 h-4 animate-spin text-sky-400" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg>
                <span>Loading recruiter search links and drafting outreach message...</span>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');
  } catch (e) {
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
      showToast(`Status updated to "${newStatus}"`, 'success');
      await loadAppliedJobs();
    } else {
      showToast(data.error || 'Failed to update status', 'error');
    }
  } catch (err) {
    showToast('Network error: ' + err.message, 'error');
  }
}

function toggleCardNotes(jobId) {
  const drawer = document.getElementById(`notes-drawer-${jobId}`);
  if (drawer) {
    drawer.classList.toggle('hidden');
  }
}

function toggleCardGaps(jobId) {
  const drawer = document.getElementById(`gaps-drawer-${jobId}`);
  if (!drawer) return;
  const isHidden = drawer.classList.contains('hidden');
  document.querySelectorAll('.card-gaps-drawer, .card-notes-drawer, .card-recruiter-drawer').forEach(d => {
    if (d.id !== `gaps-drawer-${jobId}`) d.classList.add('hidden');
  });
  if (isHidden) {
    drawer.classList.remove('hidden');
  } else {
    drawer.classList.add('hidden');
  }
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

// In-Card Recruiter Intelligence
const recruiterCardCache = {};

async function toggleCardRecruiters(appId) {
  const drawer = document.getElementById(`recruiter-drawer-${appId}`);
  if (!drawer) return;

  const isHidden = drawer.classList.contains('hidden');
  if (!isHidden) {
    drawer.classList.add('hidden');
    return;
  }

  drawer.classList.remove('hidden');

  const contentEl = document.getElementById(`recruiter-content-${appId}`);
  if (!contentEl) return;

  const app = appliedJobsCache.get(String(appId)) || {};
  const company = app.company || '';
  const location = app.location || '';
  const title = app.title || '';

  if (recruiterCardCache[appId]) {
    renderRecruiterContent(appId, recruiterCardCache[appId], company, title);
    return;
  }

  try {
    const res = await fetch(`/api/recruiters/search?company=${encodeURIComponent(company)}&city=${encodeURIComponent(location || '')}`);
    const data = await res.json();
    if (data.success) {
      recruiterCardCache[appId] = data;
      renderRecruiterContent(appId, data, company, title);
    } else {
      contentEl.innerHTML = `<p class="text-rose-400 text-xs">${escapeHtml(data.error || 'Failed to fetch recruiter info')}</p>`;
    }
  } catch (err) {
    contentEl.innerHTML = `<p class="text-rose-400 text-xs">Error connecting to recruiter service: ${escapeHtml(err.message)}</p>`;
  }
}

function renderRecruiterContent(appId, data, company, title) {
  const contentEl = document.getElementById(`recruiter-content-${appId}`);
  if (!contentEl) return;

  const roleText = title ? title : 'open';
  const customNote = data.draftLinkedInNote || `Hi there! I noticed your talent leadership at ${company} and recently applied for the ${roleText} position. My background aligns strongly with your team's mission. Would love to connect!`;

  contentEl.innerHTML = `
    <div class="space-y-3">
      <!-- Search Chips -->
      <div class="flex items-center gap-2 flex-wrap">
        <a href="${data.xRaySearchUrl}" target="_blank" rel="noopener noreferrer" class="chip-recruiter chip-xray px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 flex items-center gap-1.5 transition-all active:scale-95" title="Google X-Ray targeting technical recruiters & talent acquisition on LinkedIn">
          <svg class="w-3.5 h-3.5 text-sky-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          <span>Find Recruiters (Google X-Ray)</span>
        </a>
        <a href="${data.leadershipSearchUrl}" target="_blank" rel="noopener noreferrer" class="chip-recruiter chip-leadership px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/30 flex items-center gap-1.5 transition-all active:scale-95" title="Google X-Ray targeting Engineering Managers & Department Heads">
          <svg class="w-3.5 h-3.5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
          <span>Find Engineering Managers</span>
        </a>
        <a href="${data.linkedInSearchUrl}" target="_blank" rel="noopener noreferrer" class="chip-recruiter chip-linkedin px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#242830] hover:bg-[#2B3036] text-[#E8E6E1] border border-[#2B3036] flex items-center gap-1.5 transition-all active:scale-95" title="LinkedIn Direct People Search">
          <svg class="w-3.5 h-3.5 text-[#0A66C2]" fill="currentColor" viewBox="0 0 24 24"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z"/></svg>
          <span>LinkedIn People</span>
        </a>
      </div>

      <!-- Pre-drafted Outreach Message Box -->
      <div class="space-y-1.5 pt-1">
        <div class="flex items-center justify-between text-[11px]">
          <span class="recruiter-note-label font-medium text-slate-300">Tailored LinkedIn Connection Note (${customNote.length}/300 chars):</span>
          <button onclick="copyRecruiterNote('${appId}')" class="btn-copy-recruiter-note px-2.5 py-1 rounded bg-[#D9A441] hover:bg-[#C59132] text-[#14161A] font-semibold text-[11px] flex items-center gap-1 active:scale-95 transition-all cursor-pointer">
            <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"/></svg>
            <span>Copy Note</span>
          </button>
        </div>
        <div id="recruiter-note-${appId}" class="recruiter-note-box p-3 rounded-lg bg-[#0D0F12] border border-[#2B3036] text-xs text-slate-200 leading-relaxed font-sans select-all font-mono text-[11px]">
          ${escapeHtml(customNote)}
        </div>
      </div>
    </div>
  `;
}

async function copyRecruiterNote(appId) {
  const noteEl = document.getElementById(`recruiter-note-${appId}`);
  if (!noteEl) return;
  const noteText = noteEl.textContent.trim();
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(noteText);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = noteText;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    showToast('LinkedIn outreach note copied to clipboard!', 'success');
  } catch (err) {
    showToast('Failed to copy note: ' + err.message, 'error');
  }
}


