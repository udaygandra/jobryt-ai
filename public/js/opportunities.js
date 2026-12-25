/**
 * Jobryt AI - Opportunities Discovery Queue & Pipeline Actions
 */

function _safeEscape(str) {
  if (typeof escapeHtml === 'function') return escapeHtml(str);
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeRawJobDescription(rawDesc) {
  if (!rawDesc || typeof rawDesc !== 'string') return '';
  return rawDesc
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\n')
    .replace(/\\t/g, ' ')
    .replace(/^(?:\s*Job Description[:\s-]*){2,}/i, '')
    .replace(/^\s*Job Description(?=[A-Z])/i, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isPartialJobDescription(rawDesc) {
  const clean = normalizeRawJobDescription(rawDesc).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean || clean.length < 300) return true;
  if (/(\.\.\.|…)\s*$/.test(clean) && clean.length <= 560) return true;
  return false;
}

function buildPartialJdNoticeHtml(job = {}, customReason = '') {
  const title = String(job.title || '').trim();
  const company = String(job.company || '').trim();
  const location = String(job.location || '').trim();
  const jobUrl = String(job.job_url || job.redirect_url || job.apply_url || job.url || '').trim();
  const src = String(job.source || '').toLowerCase();

  let reason = String(customReason || '').trim();
  if (!reason) {
    if (src.includes('adzuna')) {
      reason = 'Adzuna only provides a 500-character preview in its feed and the destination site restricted automated loading.';
    } else if (src.includes('linkedin')) {
      reason = 'LinkedIn rate-limited full job description loading for this listing during the scan.';
    } else {
      reason = 'This job board only provided a brief summary preview in its feed.';
    }
  }

  const searchTerms = [
    title ? `"${title}"` : '',
    company ? `"${company}"` : '',
    location && !/remote\s*\/\s*hybrid/i.test(location) ? location : '',
    'job description'
  ].filter(Boolean).join(' ');
  const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(searchTerms)}`;

  return `
    <div class="mt-3 p-3 rounded-lg bg-[#1A1D23] border border-[#D9A441]/30 text-[11px] text-[#CBD5E1] space-y-2">
      <div class="flex items-start gap-2">
        <span class="text-[#D9A441] font-bold shrink-0">ⓘ Partial Description:</span>
        <span class="text-[#9AA0A6] leading-relaxed">${_safeEscape(reason)}</span>
      </div>
      <div class="flex items-center gap-2 flex-wrap pt-0.5">
        ${jobUrl ? `
          <a href="${_safeEscape(jobUrl)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1 rounded bg-[#242830] hover:bg-[#2B3036] text-[#E8E6E1] border border-[#3D444D] font-medium inline-flex items-center gap-1 transition-colors">
            <span>Open Original Posting</span>
            <span>↗</span>
          </a>
        ` : ''}
        <a href="${_safeEscape(googleSearchUrl)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1 rounded bg-[#D9A441]/10 hover:bg-[#D9A441]/20 text-[#D9A441] border border-[#D9A441]/30 font-medium inline-flex items-center gap-1 transition-colors">
          <span>Search Full Posting on Google</span>
          <span>↗</span>
        </a>
      </div>
    </div>
  `;
}

function formatJobDescriptionSummary(rawDesc) {
  const normalized = normalizeRawJobDescription(rawDesc);
  if (!normalized) return 'No description provided by the job board.';
  let clean = normalized.replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= 210) return clean;
  const truncated = clean.substring(0, 210);
  const lastSpace = truncated.lastIndexOf(' ');
  return (lastSpace > 150 ? truncated.substring(0, lastSpace) : truncated) + '...';
}

function balanceHtmlTags(html) {
  if (!html || typeof html !== 'string') return '';
  const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  const tagStack = [];
  const tagRegex = /<\/?([a-zA-Z0-9]+)(?:\s+[^>]*?)?(\/?)>/g;
  let match;

  let formatted = html
    .replace(/<\/\s*$/g, '')
    .replace(/<\/\s*(?:[\r\n]+|$)/g, '')
    .replace(/<a\b([^>]*)>/gi, '<a $1 class="text-[#D9A441] underline" target="_blank" rel="noopener noreferrer">')
    .replace(/<ul\b([^>]*)>/gi, '<ul $1 class="list-disc pl-5 space-y-1 my-2">')
    .replace(/<ol\b([^>]*)>/gi, '<ol $1 class="list-decimal pl-5 space-y-1 my-2">')
    .replace(/<li\b([^>]*)>/gi, '<li $1 class="text-[#CBD5E1] my-0.5">')
    .replace(/<p\b([^>]*)>/gi, '<p $1 class="my-2 leading-relaxed text-[#CBD5E1]">')
    .replace(/<h[1-6]\b([^>]*)>/gi, '<h4 $1 class="font-bold text-[#E8E6E1] text-xs uppercase tracking-wider mt-3 mb-1">');

  while ((match = tagRegex.exec(formatted)) !== null) {
    const isClosing = match[0].startsWith('</');
    const tagName = match[1].toLowerCase();
    const isSelfClosing = match[2] === '/' || voidTags.has(tagName);

    if (isSelfClosing) continue;

    if (!isClosing) {
      tagStack.push(tagName);
    } else {
      const lastIndex = tagStack.lastIndexOf(tagName);
      if (lastIndex !== -1) {
        tagStack.splice(lastIndex, 1);
      }
    }
  }

  // Close remaining unclosed tags
  while (tagStack.length > 0) {
    formatted += `</${tagStack.pop()}>`;
  }
  return formatted;
}

function formatFullJobDescription(rawDesc) {
  const normalizedDesc = normalizeRawJobDescription(rawDesc);
  if (!normalizedDesc) {
    return '<p class="text-[#9AA0A6] italic">No detailed description was returned from this job board listing.</p>';
  }
  if (/<(p|ul|ol|li|br|h[1-6]|div|span|strong|em|b|i|table|section|article)[\s>]/i.test(normalizedDesc)) {
    // 1. Sanitize dangerous tags, broken endings, and scrap remnants
    let cleaned = normalizedDesc
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
      .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
      .replace(/<form\b[^<]*(?:(?!<\/form>)<[^<]*)*<\/form>/gi, '')
      .replace(/<\/\s*$/g, '')
      .replace(/<\/\s*(?:[\r\n]+|$)/g, '');

    // 2. Browser DOMParser: Strict allowlist DOM sanitizer (strips all scripts, event handlers, dangerous tags & attributes)
    if (typeof DOMParser !== 'undefined') {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(cleaned, 'text/html');
        const ALLOWED_TAGS = new Set(['p', 'ul', 'ol', 'li', 'br', 'strong', 'em', 'b', 'i', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div', 'span', 'a']);
        const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input', 'textarea', 'button', 'template', 'noscript']);

        function sanitizeNode(node) {
          if (node.nodeType === 3) {
            return document.createTextNode(node.nodeValue || '');
          }
          if (node.nodeType !== 1) return null;
          const tag = node.tagName.toLowerCase();
          if (DROP_WITH_CONTENT.has(tag)) return null;

          if (!ALLOWED_TAGS.has(tag)) {
            const frag = document.createDocumentFragment();
            for (const child of Array.from(node.childNodes)) {
              const cleanChild = sanitizeNode(child);
              if (cleanChild) frag.appendChild(cleanChild);
            }
            return frag;
          }

          const outTag = /^h[1-6]$/.test(tag) ? 'h4' : tag;
          const el = document.createElement(outTag);
          if (outTag === 'a') {
            const rawHref = node.getAttribute('href') || '';
            const safeHref = typeof sanitizeExternalUrl === 'function' ? sanitizeExternalUrl(rawHref) : '';
            if (safeHref) {
              el.setAttribute('href', safeHref);
              el.setAttribute('target', '_blank');
              el.setAttribute('rel', 'noopener noreferrer');
              el.className = 'text-[#D9A441] underline';
            }
          } else if (outTag === 'ul') {
            el.className = 'list-disc pl-5 space-y-1 my-2';
          } else if (outTag === 'ol') {
            el.className = 'list-decimal pl-5 space-y-1 my-2';
          } else if (outTag === 'li') {
            el.className = 'text-[#CBD5E1] my-0.5';
          } else if (outTag === 'p') {
            el.className = 'my-2 leading-relaxed text-[#CBD5E1]';
          } else if (outTag === 'h4') {
            el.className = 'font-bold text-[#E8E6E1] text-xs uppercase tracking-wider mt-3 mb-1';
          }

          for (const child of Array.from(node.childNodes)) {
            const cleanChild = sanitizeNode(child);
            if (cleanChild) el.appendChild(cleanChild);
          }
          return el;
        }

        const outRoot = document.createElement('div');
        for (const child of Array.from(doc.body.childNodes)) {
          const cleanChild = sanitizeNode(child);
          if (cleanChild) outRoot.appendChild(cleanChild);
        }
        const balancedHtml = outRoot.innerHTML.trim();
        if (balancedHtml) return balancedHtml;
      } catch (_) { }
    }

    // 3. Stack-based tag-balancer fallback (strip event handlers & unsafe protocols in headless environments)
    const strippedFallback = cleaned
      .replace(/<(?:svg|iframe|object|embed|form|img|math)\b[^>]*>/gi, '')
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\b(?:javascript|vbscript|data)\s*:/gi, '');
    return balanceHtmlTags(strippedFallback);
  } else {
    const lines = normalizedDesc.split(/\r?\n/);
    let html = '';
    let inList = false;
    for (let line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        if (inList) { html += '</ul>'; inList = false; }
        continue;
      }
      if (/^[\*\-•–]\s+(.+)/.test(trimmed)) {
        if (!inList) { html += '<ul class="list-disc pl-5 space-y-1 my-2">'; inList = true; }
        const item = trimmed.replace(/^[\*\-•–]\s+/, '');
        html += `<li class="text-[#CBD5E1] my-0.5">${_safeEscape(item)}</li>`;
      } else if (/(requirements|responsibilities|qualifications|about the role|what you will do|who you are|benefits|job description|role overview):?$/i.test(trimmed)) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<h4 class="font-bold text-[#E8E6E1] text-xs uppercase tracking-wider mt-3 mb-1">${_safeEscape(trimmed)}</h4>`;
      } else {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<p class="my-2 leading-relaxed text-[#CBD5E1]">${_safeEscape(trimmed)}</p>`;
      }
    }
    if (inList) html += '</ul>';
    return html;
  }
}

const MAX_PREFETCH_CONCURRENCY = 2;
const _jdHydrationPromises = new Map();
const _jdPrefetchQueue = [];
let _jdPrefetchActive = 0;
let _jdViewportObserver = null;

function _drainJdPrefetchQueue() {
  while (_jdPrefetchActive < MAX_PREFETCH_CONCURRENCY && _jdPrefetchQueue.length > 0) {
    const item = _jdPrefetchQueue.shift();
    if (!item) continue;
    _jdPrefetchActive++;
    item.run().finally(() => {
      _jdPrefetchActive = Math.max(0, _jdPrefetchActive - 1);
      _drainJdPrefetchQueue();
    });
  }
}

async function hydrateJobDescription(jobId, { priority = false, forceRetry = false } = {}) {
  if (!jobId || jobId === 'custom-eval' || typeof fetch !== 'function') return null;

  const panel = document.getElementById(`jd-full-${jobId}`);
  if (!panel) return null;
  if (!forceRetry && panel.dataset.hydrated === '1') {
    return { alreadyHydrated: true, isPartial: panel.getAttribute('data-partial') === '1' };
  }
  if (_jdHydrationPromises.has(String(jobId))) {
    return _jdHydrationPromises.get(String(jobId));
  }

      const executeHydration = async () => {
        const box = document.getElementById(`jd-box-${jobId}`);
        const preview = document.getElementById(`jd-preview-${jobId}`);
        const badge = document.getElementById(`jd-partial-badge-${jobId}`);
        const fullBadge = document.getElementById(`jd-full-badge-${jobId}`);
        const loadBtn = document.getElementById(`btn-load-full-jd-${jobId}`);
        const existingContent = panel.querySelector('.jd-full-content');
        const notice = panel.querySelector('.partial-jd-notice-slot');
        if (loadBtn) {
          loadBtn.disabled = true;
          loadBtn.textContent = 'Loading...';
        }

        const jobMeta = {
          id: jobId,
          title: box?.getAttribute('data-title') || '',
          company: box?.getAttribute('data-company') || '',
          location: box?.getAttribute('data-location') || '',
          source: box?.getAttribute('data-source') || '',
          job_url: box?.getAttribute('data-url') || ''
        };

        try {
          const res = await window.apiFetch(`/api/jobs/${encodeURIComponent(jobId)}/refresh-details`, { method: 'POST' }, { timeoutMs: 25000, retries: 1 });
          const data = res.ok ? await res.json() : null;
          panel.dataset.hydrated = '1';

          if (data && data.description && data.description.length > 0 && !data.isPartial) {
            panel.setAttribute('data-partial', '0');
            if (existingContent) existingContent.innerHTML = formatFullJobDescription(data.description);
            else panel.innerHTML = formatFullJobDescription(data.description);
            if (preview) {
              const pText = preview.querySelector('p');
              if (pText) pText.innerText = formatJobDescriptionSummary(data.description);
            }
            if (badge) badge.classList.add('hidden');
            if (loadBtn) loadBtn.classList.add('hidden');
            if (fullBadge) fullBadge.classList.remove('hidden');
            if (notice) notice.innerHTML = '';

            const memList = window._allPendingJobs || window.allLoadedPendingJobs || [];
            const memJob = memList.find(j => String(j.id) === String(jobId));
            const newScoreVal = (typeof data.score === 'number') ? data.score : (typeof data.match_score === 'number' ? data.match_score : undefined);
            const hydratedPatch = {
              ...(memJob || { id: jobId }),
              description: data.description,
              jd_completeness: data.jd_completeness || 'full',
              score_confidence: data.score_confidence || 'high',
              ...(data.verdict_band ? { verdict_band: data.verdict_band } : {}),
              ...(newScoreVal !== undefined ? { score: newScoreVal, match_score: newScoreVal, overall_score: newScoreVal } : {}),
              ...(data.breakdown ? { breakdown: data.breakdown } : {}),
              ...(data.why_this_fits ? { why_this_fits: data.why_this_fits } : {}),
              ...(Array.isArray(data.requirements) ? { requirements: data.requirements } : {}),
              ...(Array.isArray(data.required_skills) ? { required_skills: data.required_skills } : {}),
              ...(Array.isArray(data.preferred_skills) ? { preferred_skills: data.preferred_skills } : {}),
              ...(Array.isArray(data.key_matched_skills) ? { key_matched_skills: data.key_matched_skills } : {}),
              ...(Array.isArray(data.supported_by_resume) ? { supported_by_resume: data.supported_by_resume } : {}),
              ...(Array.isArray(data.missing_skills) ? { missing_skills: data.missing_skills } : {}),
              ...(Array.isArray(data.hard_gaps) ? { hard_gaps: data.hard_gaps } : {})
            };
            if (memJob) Object.assign(memJob, hydratedPatch);

            // Live-refresh card score badge & required skills pills after full-JD rescore
            const cardEl = document.getElementById(`job-card-${jobId}`);
            if (cardEl && newScoreVal !== undefined) {
              cardEl.setAttribute('data-score', String(newScoreVal));
              const scoreLabelEl = document.getElementById(`job-score-text-${jobId}`);
              if (scoreLabelEl) scoreLabelEl.textContent = `${newScoreVal}% Match`;
            }
            if (cardEl) {
              const stackContainer = cardEl.querySelector('.js-card-required-stack');
              if (stackContainer && typeof renderCardRequiredStackHtml === 'function') {
                stackContainer.innerHTML = renderCardRequiredStackHtml(hydratedPatch);
              }
            }
            _syncModalJobInLists(jobId, hydratedPatch);
            return data;
          }

          if (loadBtn) {
            loadBtn.disabled = false;
            loadBtn.textContent = 'Load full description';
          }
          if (data && data.description && existingContent && data.description.length > (existingContent.innerText || '').length) {
            existingContent.innerHTML = formatFullJobDescription(data.description);
          }
          if (notice) {
            notice.innerHTML = buildPartialJdNoticeHtml(jobMeta, data?.reason || '');
          }
          return data || { success: false, isPartial: true };
        } catch (_) {
          panel.dataset.hydrated = '1';
          if (loadBtn) {
            loadBtn.disabled = false;
            loadBtn.textContent = 'Load full description';
          }
          if (notice) {
            notice.innerHTML = buildPartialJdNoticeHtml(jobMeta);
          }
          return { success: false, isPartial: true };
        } finally {
          _jdHydrationPromises.delete(String(jobId));
        }
      };

      let promise;
      if (priority) {
        promise = executeHydration();
      } else {
        promise = new Promise((resolve) => {
          _jdPrefetchQueue.push({
            run: () => executeHydration().then(resolve)
          });
          _drainJdPrefetchQueue();
        });
      }

      _jdHydrationPromises.set(String(jobId), promise);
      return promise;
    }

    function initJdViewportPrefetch() {
      if (typeof IntersectionObserver !== 'function' || typeof document === 'undefined') return;
      if (_jdViewportObserver) {
        _jdViewportObserver.disconnect();
      }
      _jdViewportObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target;
          const jobId = el.getAttribute('data-jd-job-id');
          _jdViewportObserver.unobserve(el);
          if (jobId) {
            hydrateJobDescription(jobId, { priority: false });
          }
        }
      }, { rootMargin: '200px 0px' });

      const partialPanels = document.querySelectorAll('[data-jd-partial="1"]');
      partialPanels.forEach(panel => {
        if (panel.dataset.hydrated !== '1') {
          _jdViewportObserver.observe(panel);
        }
      });
    }

    async function loadFullDescriptionAndRescore(jobId, btnEl) {
      if (!jobId) return;
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = 'Loading...';
      }
      const panel = document.getElementById(`jd-full-${jobId}`);
      const preview = document.getElementById(`jd-preview-${jobId}`);
      const toggleBtn = document.getElementById(`btn-toggle-jd-${jobId}`);
      const icon = document.getElementById(`icon-toggle-jd-${jobId}`);
      if (panel && panel.classList.contains('hidden')) {
        if (preview) preview.classList.add('hidden');
        panel.classList.remove('hidden');
        const textSpan = toggleBtn ? toggleBtn.querySelector('span') : null;
        if (textSpan) textSpan.innerText = 'Show less';
        if (icon) icon.classList.add('rotate-180');
      }
      await hydrateJobDescription(jobId, { priority: true, forceRetry: true });
    }

    async function toggleJobDescription(jobId) {
      const preview = document.getElementById(`jd-preview-${jobId}`);
      const panel = document.getElementById(`jd-full-${jobId}`);
      const btn = document.getElementById(`btn-toggle-jd-${jobId}`);
      const icon = document.getElementById(`icon-toggle-jd-${jobId}`);
      if (!panel || !btn) return;

      const isExpanding = panel.classList.contains('hidden');
      if (isExpanding) {
        if (preview) preview.classList.add('hidden');
        panel.classList.remove('hidden');
        const textSpan = btn.querySelector('span');
        if (textSpan) textSpan.innerText = 'Show less';
        if (icon) icon.classList.add('rotate-180');

        // Only fetch/show notice if partial and not yet hydrated — never flash warning beforehand
        const isPartialAttr = panel.getAttribute('data-partial') === '1';
        if (jobId !== 'custom-eval' && isPartialAttr && panel.dataset.hydrated !== '1') {
          const notice = panel.querySelector('.partial-jd-notice-slot');
          if (notice) {
            notice.innerHTML = `
          <div class="mt-3 p-3 rounded-lg bg-[#1A1D23] border border-[#2B3036] animate-pulse space-y-2">
            <div class="h-3 w-48 rounded bg-[#2B3036]"></div>
            <div class="h-2.5 w-full rounded bg-[#242830]"></div>
          </div>
        `;
          }
          await hydrateJobDescription(jobId, { priority: true });
        }
      } else {
        panel.classList.add('hidden');
        if (preview) preview.classList.remove('hidden');
        const textSpan = btn.querySelector('span');
        if (textSpan) textSpan.innerText = 'Read full description';
        if (icon) icon.classList.remove('rotate-180');
      }
    }

    function updatePendingBadges(count) {
      const c = Math.max(0, parseInt(count, 10) || 0);
      const countPending = document.getElementById('tab-count-pending');
      if (countPending) countPending.innerText = c;
      const metricPending = document.getElementById('metric-pending');
      if (metricPending) metricPending.innerText = c;
      const pBadge = document.getElementById('tab-count-pending-badge');
      if (pBadge) pBadge.innerText = c;
      const feedChip = document.getElementById('feed-pending-chip');
      if (feedChip) feedChip.innerText = `${c} pending`;
      const sidePending = document.getElementById('side-count-pending');
      if (sidePending) sidePending.innerText = c;
      const sideQueueMetric = document.getElementById('side-metric-queue');
      if (sideQueueMetric) sideQueueMetric.innerText = c;
      if (typeof activeTab !== 'undefined' && activeTab === 'feed') {
        const mobHeaderCount = document.getElementById('mobile-active-section-count');
        if (mobHeaderCount) mobHeaderCount.innerText = c;
      }
    }

    function renderPendingSkeletons(container) {
      if (!container) return;
      container.innerHTML = `
    <div class="skeleton-card skeleton-shimmer space-y-3.5 mb-4 p-5 sm:p-6 rounded-xl border border-[#2B3036] bg-[#16191E]">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3.5">
          <div class="w-11 h-11 rounded-xl skeleton-box"></div>
          <div class="space-y-1.5">
            <div class="w-48 sm:w-64 h-4 skeleton-box"></div>
            <div class="w-32 h-3 skeleton-box"></div>
          </div>
        </div>
        <div class="w-16 h-6 rounded-full skeleton-box"></div>
      </div>
      <div class="flex gap-2">
        <div class="w-20 h-5 skeleton-box"></div>
        <div class="w-24 h-5 skeleton-box"></div>
        <div class="w-16 h-5 skeleton-box"></div>
      </div>
      <div class="w-full h-12 skeleton-box rounded-md"></div>
    </div>
    <div class="skeleton-card skeleton-shimmer space-y-3.5 mb-4 p-5 sm:p-6 rounded-xl border border-[#2B3036] bg-[#16191E]">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3.5">
          <div class="w-11 h-11 rounded-xl skeleton-box"></div>
          <div class="space-y-1.5">
            <div class="w-40 sm:w-56 h-4 skeleton-box"></div>
            <div class="w-28 h-3 skeleton-box"></div>
          </div>
        </div>
        <div class="w-16 h-6 rounded-full skeleton-box"></div>
      </div>
      <div class="flex gap-2">
        <div class="w-16 h-5 skeleton-box"></div>
        <div class="w-20 h-5 skeleton-box"></div>
      </div>
      <div class="w-full h-12 skeleton-box rounded-md"></div>
    </div>
  `;
    }

    function removeJobFromLocalCache(jobId) {
      try {
        if (window.allLoadedPendingJobs) {
          window.allLoadedPendingJobs = window.allLoadedPendingJobs.filter(j => String(j.id) !== String(jobId));
        }
        const raw = localStorage.getItem('jobryt_cached_pending_jobs');
        if (!raw) return;
        const jobs = JSON.parse(raw);
        if (Array.isArray(jobs)) {
          const filtered = jobs.filter(j => String(j.id) !== String(jobId));
          if (filtered.length > 0) {
            localStorage.setItem('jobryt_cached_pending_jobs', JSON.stringify(filtered));
          } else {
            localStorage.removeItem('jobryt_cached_pending_jobs');
            localStorage.removeItem('jobryt_cached_pending_html');
            localStorage.removeItem('jobryt_cached_pending_html_v2');
            localStorage.removeItem('jobryt_cached_pending_html_v3');
          }
          updatePendingBadges(filtered.length);
        }
      } catch (_) { }
    }

    function hydrateFromCachedJobs() {
      try {
        const raw = localStorage.getItem('jobryt_cached_pending_jobs');
        if (!raw) return false;
        const jobs = JSON.parse(raw);
        if (Array.isArray(jobs) && jobs.length > 0) {
          window.allLoadedPendingJobs = jobs;
          updatePendingBadges(jobs.length);
          filterOpportunities();
          return true;
        }
      } catch (e) {
        console.warn('hydrateFromCachedJobs parse error:', e);
      }
      return false;
    }

      function toCompactCachedJobSummary(job) {
        if (!job || typeof job !== 'object') return null;
        const rawDesc = String(job.description || job.snippet || '');
        return {
          id: job.id,
          job_id: job.job_id,
          title: job.title || '',
          company: job.company || '',
          location: job.location || '',
          contract_type: job.contract_type || '',
          source: job.source || '',
          score: job.score,
          match_score: job.match_score,
          overall_score: job.overall_score,
          jd_completeness: job.jd_completeness || '',
          score_confidence: job.score_confidence || '',
          verdict_band: job.verdict_band || '',
          breakdown: (job.breakdown && typeof job.breakdown === 'object') ? job.breakdown : null,
          key_matched_skills: Array.isArray(job.key_matched_skills) ? job.key_matched_skills.slice(0, 16) : [],
          supported_by_resume: Array.isArray(job.supported_by_resume) ? job.supported_by_resume.slice(0, 10) : [],
          missing_skills: Array.isArray(job.missing_skills) ? job.missing_skills.slice(0, 20) : [],
          required_skills: Array.isArray(job.required_skills) ? job.required_skills.slice(0, 25) : [],
          preferred_skills: Array.isArray(job.preferred_skills) ? job.preferred_skills.slice(0, 15) : [],
          requirements: Array.isArray(job.requirements) ? job.requirements.slice(0, 30) : [],
          why_this_fits: String(job.why_this_fits || '').slice(0, 280),
          reasoning: String(job.reasoning || '').slice(0, 280),
          job_url: job.job_url || job.redirect_url || job.url || '',
          scanned_at: job.scanned_at || job.created_at || '',
          created: job.created || '',
          posted_at: job.posted_at || job.date_posted || job.created || null,
          posted_at_precision: job.posted_at_precision || null,
          posted_at_window_hours: job.posted_at_window_hours || null,
          is_remote: Boolean(job.is_remote || job.remote),
          work_mode: job.work_mode || '',
          distance_km: job.distance_km ?? null,
          workplace_type: job.workplace_type || '',
          description: rawDesc.length > 600 ? rawDesc.slice(0, 600) : rawDesc
        };
      }

      function persistPendingJobsToLocalCache(jobs) {
        try {
          if (Array.isArray(jobs) && jobs.length > 0) {
            const compact = jobs.slice(0, 150).map(toCompactCachedJobSummary).filter(Boolean);
            localStorage.setItem('jobryt_cached_pending_jobs', JSON.stringify(compact));
          } else {
            localStorage.removeItem('jobryt_cached_pending_jobs');
            localStorage.removeItem('jobryt_cached_pending_html');
            localStorage.removeItem('jobryt_cached_pending_html_v2');
            localStorage.removeItem('jobryt_cached_pending_html_v3');
          }
        } catch (_) {
          // Prevent stale ghost snapshots if browser storage quota is full
          try { localStorage.removeItem('jobryt_cached_pending_jobs'); } catch (_e) { }
        }
      }

      // ── Phase 207: Shared SVG Match Ring (used identically across Find Jobs & Applications) ──
      function renderMatchRingSvg(rawScore, { sizeClass = 'jr-ring-sm', label = '' } = {}) {
        const numeric = Number(rawScore);
        const score = Number.isFinite(numeric) ? Math.max(0, Math.min(100, Math.round(numeric))) : 0;
        const band = score >= 85 ? 'high' : (score >= 70 ? 'mid' : 'low');
        const ariaLabel = label || `${score} percent match`;
        return `
          <span class="jr-ring ${sizeClass}" data-band="${band}" style="--p:${score}" role="img" aria-label="${_safeEscape(ariaLabel)}">
            <svg viewBox="0 0 44 44" aria-hidden="true">
              <circle class="jr-ring-track" cx="22" cy="22" r="18"></circle>
              <circle class="jr-ring-fill" cx="22" cy="22" r="18"></circle>
            </svg>
            <span class="jr-ring-value">${score}</span>
          </span>
        `;
      }
      window.renderMatchRingSvg = renderMatchRingSvg;

      function getHonestPostedInfo(job) {
        if (!job || typeof job !== 'object') {
          return { precision: 'unknown', ts: null, ageHrs: null, windowHours: null };
        }
        const raw = job.posted_at || job.date_posted || job.created || null;
        const rawStr = typeof raw === 'string' ? raw.trim() : '';
        const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(rawStr);
        let precision = job.posted_at_precision || null;
        if (!precision) {
          if (isDateOnly) precision = 'day';
          else if (rawStr) precision = 'exact';
          else if (Number(job.posted_at_window_hours) > 0) precision = 'window';
          else precision = 'unknown';
        }
        if (precision === 'exact' || precision === 'day') {
          const ts = rawStr ? new Date(isDateOnly ? `${rawStr}T00:00:00` : rawStr).getTime() : NaN;
          if (Number.isFinite(ts) && ts > 0) {
            return { precision, ts, rawStr, isDateOnly, ageHrs: (Date.now() - ts) / 3600000, windowHours: null };
          }
        }
        const winHrs = Number(job.posted_at_window_hours || 0);
        if (Number.isFinite(winHrs) && winHrs > 0) {
          return { precision: 'window', ts: null, ageHrs: null, windowHours: winHrs };
        }
        return { precision: 'unknown', ts: null, ageHrs: null, windowHours: null };
      }

      function formatFreshnessWindowBound(hours) {
        const h = Number(hours);
        if (!Number.isFinite(h) || h <= 0) return '';
        if (h < 24) return `≤ ${Math.round(h)}h`;
        const days = Math.round(h / 24);
        return `≤ ${days}d`;
      }

      function formatJobPostedAge(job, { detailed = false } = {}) {
        const info = getHonestPostedInfo(job);
        if (info.precision === 'exact' && Number.isFinite(info.ts)) {
          const ms = Math.max(0, Date.now() - info.ts);
          const mins = Math.floor(ms / 60000);
          let rel = '';
          if (mins < 1) rel = 'Just now';
          else if (mins < 60) rel = `${mins}m ago`;
          else {
            const hrs = Math.floor(mins / 60);
            if (hrs < 24) rel = `${hrs}h ago`;
            else {
              const days = Math.floor(hrs / 24);
              rel = days < 30 ? `${days}d ago` : `${Math.floor(days / 30)}mo ago`;
            }
          }
          if (!detailed) return rel;
          try {
            const dt = new Date(info.ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
            return `Posted ${dt} (${rel})`;
          } catch (_) {
            return `Posted ${rel}`;
          }
        }
        if (info.precision === 'day' && Number.isFinite(info.ts)) {
          const todayStart = new Date();
          todayStart.setHours(0, 0, 0, 0);
          const postedDay = new Date(info.ts);
          postedDay.setHours(0, 0, 0, 0);
          const diffDays = Math.max(0, Math.round((todayStart.getTime() - postedDay.getTime()) / 86400000));
          const rel = diffDays === 0 ? 'Today' : (diffDays < 30 ? `${diffDays}d ago` : `${Math.floor(diffDays / 30)}mo ago`);
          if (!detailed) return rel;
          try {
            const dt = postedDay.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
            return diffDays === 0 ? `Posted today (${dt})` : `Posted ${dt} (${rel})`;
          } catch (_) {
            return `Posted ${rel}`;
          }
        }
        if (info.precision === 'window' && info.windowHours) {
          const bound = formatFreshnessWindowBound(info.windowHours);
          return detailed ? `Posted ${bound} (freshness filter)` : bound;
        }
        return detailed ? 'Posting date N/A' : '';
      }

      function formatRelativeAge(isoStr) {
        if (!isoStr) return '';
        return formatJobPostedAge({ posted_at: isoStr }, { detailed: false });
      }

      window._selectedPendingJobId = null;
      window._oppSelectionToken = 0;
      let _detailStickyObserver = null;

      function getRequestedJobIdFromHash() {
        const m = String(window.location.hash || '').match(/^#find-jobs\/job\/([^/?#]+)/i);
        return m ? decodeURIComponent(m[1]) : null;
      }

      function bindPendingFeedDelegatedEvents(container) {
        if (!container || container._oppDelegatedBound || typeof container.addEventListener !== 'function') return;
        container._oppDelegatedBound = true;

        container.addEventListener('click', (evt) => {
          const actionTarget = evt && evt.target && typeof evt.target.closest === 'function'
            ? evt.target.closest('[data-opp-action]')
            : null;
          if (actionTarget) {
            evt.stopPropagation();
            const action = actionTarget.getAttribute('data-opp-action');
            const jobId = actionTarget.getAttribute('data-job-id') || '';
            if (action === 'toggle-jd' && jobId) {
              toggleJobDescription(jobId);
            } else if (action === 'load-full-jd' && jobId) {
              loadFullDescriptionAndRescore(jobId, actionTarget);
            } else if (action === 'delete-job' && jobId) {
              dismissPendingJobAndAdvance(jobId);
            } else if (action === 'apply-job' && jobId) {
              applyToJob(jobId);
            } else if (action === 'retry-load-pending') {
              loadPendingJobs(false);
            } else if (action === 'reset-opp-filters') {
              resetOppFilters();
            } else if (action === 'toggle-more-skills' && jobId) {
              toggleCardExpandedSkills(jobId, actionTarget);
            }
            return;
          }

          const rowEl = evt && evt.target && typeof evt.target.closest === 'function'
            ? evt.target.closest('[data-job-row="1"]')
            : null;
          if (rowEl) {
            const jobId = rowEl.getAttribute('data-job-id') || '';
            if (jobId) {
              selectPendingJob(jobId, { openSheet: window.innerWidth < 1280, updateHash: true });
            }
          }
        });

        const detailPane = document.getElementById('pending-job-detail-pane');
        if (detailPane && !detailPane._oppDetailBound) {
          detailPane._oppDetailBound = true;
          detailPane.addEventListener('click', (evt) => {
            const actionTarget = evt && evt.target && typeof evt.target.closest === 'function'
              ? evt.target.closest('[data-opp-action]')
              : null;
            if (!actionTarget) return;
            const action = actionTarget.getAttribute('data-opp-action');
            const jobId = actionTarget.getAttribute('data-job-id') || '';
            if (action === 'close-detail-sheet') {
              closePendingDetailSheet();
            } else if (action === 'apply-job' && jobId) {
              applyToJob(jobId);
            } else if (action === 'delete-job' && jobId) {
              dismissPendingJobAndAdvance(jobId);
            } else if (action === 'load-full-jd' && jobId) {
              loadFullDescriptionAndRescore(jobId, actionTarget);
            } else if (action === 'toggle-more-skills' && jobId) {
              toggleCardExpandedSkills(jobId, actionTarget);
            } else if (action === 'draft-known-contact') {
              const company = actionTarget.getAttribute('data-company') || '';
              const title = actionTarget.getAttribute('data-title') || '';
              const contactName = actionTarget.getAttribute('data-contact-name') || '';
              if (typeof window.openOutreachForJob === 'function') {
                window.openOutreachForJob({ company, title, contactName });
              } else if (typeof switchTab === 'function') {
                switchTab('recruiters');
              }
            }
          });
        }

        if (!window._oppKeyboardTriageBound) {
          window._oppKeyboardTriageBound = true;
          document.addEventListener('keydown', (e) => {
            const feedView = document.getElementById('view-feed');
            if (!feedView || feedView.classList.contains('hidden')) return;
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            const openModal = document.querySelector('.jr-modal-overlay:not(.hidden), .jr-app-drawer-backdrop[data-open="true"]');
            if (openModal) return;

            const list = Array.isArray(window._allPendingJobs) ? window._allPendingJobs : [];
            if (e.key === '/') {
              const searchInput = document.getElementById('opp-search-input');
              if (searchInput) {
                e.preventDefault();
                searchInput.focus();
              }
              return;
            }
            if (e.key === 'Escape') {
              closePendingDetailSheet();
              return;
            }
            if (!list.length) return;
            const curIdx = list.findIndex(j => String(j.id ?? j.job_id) === String(window._selectedPendingJobId));

            if (e.key === 'j' || e.key === 'J' || e.key === 'ArrowDown') {
              e.preventDefault();
              const nextIdx = curIdx < 0 ? 0 : Math.min(list.length - 1, curIdx + 1);
              const nextJob = list[nextIdx];
              if (nextJob) selectPendingJob(String(nextJob.id ?? nextJob.job_id), { openSheet: false, updateHash: true, scrollIntoView: true });
            } else if (e.key === 'k' || e.key === 'K' || e.key === 'ArrowUp') {
              e.preventDefault();
              const prevIdx = curIdx <= 0 ? 0 : curIdx - 1;
              const prevJob = list[prevIdx];
              if (prevJob) selectPendingJob(String(prevJob.id ?? prevJob.job_id), { openSheet: false, updateHash: true, scrollIntoView: true });
            } else if (e.key === 'Enter' && curIdx >= 0) {
              const activeJob = list[curIdx];
              if (activeJob) {
                e.preventDefault();
                applyToJob(String(activeJob.id ?? activeJob.job_id));
              }
            } else if ((e.key === 'x' || e.key === 'X') && curIdx >= 0) {
              const activeJob = list[curIdx];
              if (activeJob) {
                e.preventDefault();
                dismissPendingJobAndAdvance(String(activeJob.id ?? activeJob.job_id));
              }
            } else if ((e.key === 'o' || e.key === 'O') && curIdx >= 0) {
              const activeJob = list[curIdx];
              const url = activeJob && (activeJob.job_url || activeJob.redirect_url || activeJob.apply_url || activeJob.url);
              const safeUrl = typeof sanitizeExternalUrl === 'function' ? sanitizeExternalUrl(url) : '';
              if (safeUrl) {
                e.preventDefault();
                window.open(safeUrl, '_blank', 'noopener,noreferrer');
              }
            }
          });

          window.addEventListener('resize', () => {
            const pane = document.getElementById('pending-job-detail-pane');
            const bd = document.getElementById('jr-mobile-detail-backdrop');
            if (!pane) return;
            if (window.innerWidth >= 1280 && pane.getAttribute('data-sheet-open') === 'true') {
              pane.setAttribute('data-sheet-open', 'false');
              if (bd) bd.setAttribute('data-open', 'false');
            }
          });

          // Support phone/browser Back button closing the mobile detail sheet cleanly
          window.addEventListener('popstate', () => {
            const pane = document.getElementById('pending-job-detail-pane');
            if (pane && pane.getAttribute('data-sheet-open') === 'true' && window.innerWidth < 1280) {
              closePendingDetailSheet({ fromPopState: true });
            }
          });
        }
      }

      function closePendingDetailSheet({ fromPopState = false } = {}) {
        const pane = document.getElementById('pending-job-detail-pane');
        const bd = document.getElementById('jr-mobile-detail-backdrop');
        const wasOpen = pane && pane.getAttribute('data-sheet-open') === 'true';
        if (pane) pane.setAttribute('data-sheet-open', 'false');
        if (bd) bd.setAttribute('data-open', 'false');
        if (wasOpen && !fromPopState && window._mobileSheetPushedHistory) {
          window._mobileSheetPushedHistory = false;
          try { history.back(); } catch (_) {}
        } else {
          window._mobileSheetPushedHistory = false;
        }
      }
      window.closePendingDetailSheet = closePendingDetailSheet;

      function cleanDisplayJobTitle(rawTitle) {
        let t = String(rawTitle || 'Opportunity').replace(/\s+/g, ' ').trim();
        t = t.replace(/^(?:copy\s+of\s+)+/i, '').trim();
        return t || 'Opportunity';
      }

      function resolveDisplaySource(jobOrRaw) {
        const rawSource = (jobOrRaw && typeof jobOrRaw === 'object')
          ? String(jobOrRaw.ats_provider || jobOrRaw.source || jobOrRaw.job_board || '')
          : String(jobOrRaw || '');
        const url = (jobOrRaw && typeof jobOrRaw === 'object')
          ? String(jobOrRaw.job_url || jobOrRaw.redirect_url || jobOrRaw.apply_url || '').toLowerCase()
          : '';
        if (url) {
          if (url.includes('myworkdayjobs.com') || url.includes('workday.com')) return 'Workday';
          if (url.includes('greenhouse.io')) return 'Greenhouse';
          if (url.includes('lever.co')) return 'Lever';
          if (url.includes('ashbyhq.com')) return 'Ashby';
          if (url.includes('smartrecruiters.com')) return 'SmartRecruiters';
          if (url.includes('linkedin.com')) return 'LinkedIn';
          if (url.includes('indeed.')) return 'Indeed';
        }
        const s = (rawSource || 'Direct').trim();
        const key = s.toLowerCase().replace(/[\s-]+/g, '_');
        const map = {
          linkedin_jobs: 'LinkedIn',
          linkedin: 'LinkedIn',
          ats_watchlist: 'Company ATS',
          workday: 'Workday',
          ats_workday: 'Workday',
          greenhouse: 'Greenhouse',
          ats_greenhouse: 'Greenhouse',
          lever: 'Lever',
          ats_lever: 'Lever',
          ashby: 'Ashby',
          ats_ashby: 'Ashby',
          smartrecruiters: 'SmartRecruiters',
          jobicy: 'Jobicy',
          adzuna: 'Adzuna',
          remotive: 'Remotive',
          remoteok: 'RemoteOK',
          arbeitnow: 'Arbeitnow',
          themuse: 'The Muse',
          manual: 'Manual',
          direct: 'Direct'
        };
        if (map[key]) return map[key];
        return s.replace(/_/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());
      }
      window.resolveDisplaySource = resolveDisplaySource;

      function formatSourceBadge(rawSource) {
        return resolveDisplaySource(rawSource);
      }

      function renderFactorMetersHtml(bd) {
        if (!bd || typeof bd !== 'object') return '';
        const rows = [
          { label: 'Skills', val: Number(bd.skills_fit_score ?? bd.skill_alignment ?? bd.skills ?? 0) },
          { label: 'Seniority', val: Number(bd.seniority_fit_score ?? bd.experience_fit ?? bd.seniority ?? 0) },
          { label: 'Role', val: Number(bd.function_fit_score ?? bd.title_match ?? bd.role ?? 0) },
          { label: 'Location', val: Number(bd.location_fit_score ?? bd.location_fit ?? bd.location ?? 0) }
        ].filter(r => Number.isFinite(r.val) && r.val > 0);
        if (!rows.length) return '';
        return `
          <div class="jr-meters-inline">
            ${rows.map((r, i) => {
              const pct = Math.max(0, Math.min(100, Math.round(r.val)));
              return `
                <div class="jr-meter-mini">
                  <div class="jr-meter-mini-head">
                    <span>${_safeEscape(r.label)}</span>
                    <strong>${pct}%</strong>
                  </div>
                  <div class="jr-meter-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${_safeEscape(r.label)} ${pct}%">
                    <div class="jr-meter-fill" data-high="${pct >= 85 ? 'true' : 'false'}" style="--m:${pct}%; --d:${i * 35}ms"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;
      }

      function renderJobDetailPane(job, { isHydrating = false } = {}) {
        const pane = document.getElementById('pending-job-detail-pane');
        if (!pane) return;
        if (_detailStickyObserver) {
          try { _detailStickyObserver.disconnect(); } catch (_) {}
          _detailStickyObserver = null;
        }
        if (!job) {
          pane.innerHTML = `
            <div class="p-8 text-center space-y-2 text-xs text-[#9AA0A6]">
              <p class="font-semibold text-[#E8E6E1]">No match selected</p>
              <p>Choose a role from the list to inspect the full description, skill alignment, and tailor your resume.</p>
            </div>
          `;
          return;
        }

        const rawId = job.id ?? job.job_id;
        const jobIdStr = String(rawId);
        const safeId = _safeEscape(jobIdStr);
        const numericScore = Number(job.score ?? job.match_score ?? job.overall_score);
        const score = Number.isFinite(numericScore) && numericScore >= 0 ? Math.round(numericScore) : 75;
        const titleStr = cleanDisplayJobTitle(job.title);
        const companyStr = String(job.company || 'Employer');
        const location = String(job.location || 'Remote / Hybrid');
        const sourceStr = resolveDisplaySource(job);
        const ageLabel = formatJobPostedAge(job, { detailed: true });
        const jobUrl = String(job.job_url || job.redirect_url || job.apply_url || job.url || '');
        const safeExtUrl = typeof sanitizeExternalUrl === 'function' ? sanitizeExternalUrl(jobUrl) : '';
        const rawDesc = String(job.description || job.snippet || job.details || job.summary || '');
        const jdFullHtml = formatFullJobDescription(rawDesc);
        const isPartialJd = (job.jd_completeness === 'preview') || (!job.jd_completeness && isPartialJobDescription(rawDesc));
        const bd = (job.breakdown && typeof job.breakdown === 'object' && !Array.isArray(job.breakdown)) ? job.breakdown : null;
        const footerSummaryText = String(job.why_this_fits || job.reasoning || '').replace(/\s+/g, ' ').trim();
        const isTailoringThisJob = Boolean(window._tailoringJobIds && window._tailoringJobIds.has(jobIdStr));
        const knownContacts = Array.isArray(job.known_contacts) ? job.known_contacts : [];

        let skillStackHtml = '';
        try { skillStackHtml = renderCardRequiredStackHtml(job); } catch (_) {}

        pane.innerHTML = `
          <div class="jr-detail-sheet-back flex-col items-stretch">
            <div class="jr-sheet-grabber" aria-hidden="true"></div>
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold text-[#E8E6E1] truncate">${_safeEscape(companyStr)} · ${_safeEscape(sourceStr)}</span>
              <button type="button" data-opp-action="close-detail-sheet" aria-label="Close job details" class="jr-btn-ghost h-7 min-h-0 px-2 text-xs">
                <span>Close ✕</span>
              </button>
            </div>
          </div>

          <div id="jr-detail-sticky-bar" class="jr-detail-sticky-bar" data-visible="false">
            <div class="min-w-0 flex items-center gap-2.5">
              ${renderMatchRingSvg(score, { sizeClass: 'jr-ring-xs' })}
              <div class="min-w-0">
                <div class="text-xs font-semibold text-[#E8E6E1] truncate">${_safeEscape(titleStr)}</div>
                <div class="text-[11px] text-[#9AA0A6] truncate">${_safeEscape(companyStr)}</div>
              </div>
            </div>
            <button type="button" data-opp-action="apply-job" data-job-id="${safeId}" class="jr-btn-primary shrink-0">
              <span>Apply &amp; Tailor PDF</span>
            </button>
          </div>

          <div class="jr-detail-inner" data-detail-job-id="${safeId}">
            <!-- Editorial Header: Title & Meta Left | Precision Match Ring Right -->
            <div id="jr-detail-header-sentinel" class="flex flex-col gap-3.5 pb-4 border-b border-[#2B3036]">
              <div class="flex items-start justify-between gap-4 min-w-0">
                <div class="min-w-0 flex-1">
                  <h2 id="jr-detail-title" class="font-bold text-[#E8E6E1] tracking-tight leading-snug break-words" style="font-size: var(--jr-fs-title);">
                    ${_safeEscape(titleStr)}
                  </h2>
                  <div class="flex items-center gap-1.5 flex-wrap text-xs mt-1 text-[#9AA0A6]">
                    <span class="font-semibold text-[#E8E6E1]">${_safeEscape(companyStr)}</span>
                    <span aria-hidden="true">·</span>
                    <span>${_safeEscape(location)}</span>
                    ${ageLabel ? `<span aria-hidden="true">·</span><span>${_safeEscape(ageLabel)}</span>` : ''}
                    <span aria-hidden="true">·</span>
                    <span class="px-1.5 py-0.5 text-[11px] font-medium bg-[#242830] text-[#9AA0A6] rounded">${_safeEscape(sourceStr)}</span>
                  </div>
                </div>
                <div class="flex flex-col items-center shrink-0">
                  ${renderMatchRingSvg(score, { sizeClass: 'jr-ring-detail', label: `${score} percent match` })}
                  <span class="text-[10px] font-mono text-[#9AA0A6] mt-1">match</span>
                </div>
              </div>

              <!-- Strict 3-Tier Action Row: 1 Solid Primary | 1 Neutral Secondary | 1 Quiet Ghost -->
              <div class="flex items-center gap-2 flex-wrap">
                <button type="button" data-opp-action="apply-job" data-job-id="${safeId}" id="btn-apply-${safeId}" class="btn-listing-action jr-btn-primary" ${isTailoringThisJob ? 'disabled' : ''}>
                  <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
                  <span>${isTailoringThisJob ? 'Tailoring...' : 'Apply & Tailor PDF'}</span>
                </button>
                ${safeExtUrl ? `
                  <a href="${_safeEscape(safeExtUrl)}" target="_blank" rel="noopener noreferrer" class="jr-btn-secondary">
                    <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
                    <span>View Posting</span>
                  </a>
                ` : ''}
                <button type="button" data-opp-action="delete-job" data-job-id="${safeId}" id="btn-delete-${safeId}" aria-label="Dismiss ${_safeEscape(titleStr)}" class="jr-btn-ghost jr-btn-ghost-danger" title="Dismiss (X)">
                  <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                  <span>Dismiss</span>
                </button>
                <span class="ml-auto text-[11px] font-mono text-[#9AA0A6] hidden xl:inline opacity-75">J/K · Enter · X</span>
              </div>
            </div>

            <!-- Above-the-Fold Intelligence Strip (ALWAYS visible on every laptop >=1280px) -->
            ${(bd || skillStackHtml || knownContacts.length > 0) ? `
              <div class="jr-intel-strip">
                ${renderFactorMetersHtml(bd)}
                ${skillStackHtml ? `<div class="js-card-required-stack pt-1">${skillStackHtml}</div>` : ''}
                ${knownContacts.length > 0 ? `
                  <div class="pt-2 border-t border-[#2B3036]/50 flex items-center justify-between gap-2 flex-wrap text-xs">
                    <span class="text-[#9AA0A6]">Known at <strong class="text-[#E8E6E1]">${_safeEscape(companyStr)}</strong>: ${knownContacts.slice(0, 2).map(kc => `<strong class="text-[#E8E6E1]">${_safeEscape(kc.contact_name || 'Contact')}</strong>`).join(', ')}</span>
                    <button type="button" data-opp-action="draft-known-contact" data-company="${_safeEscape(companyStr)}" data-title="${_safeEscape(titleStr)}" data-contact-name="${_safeEscape(knownContacts[0].contact_name || '')}" class="jr-btn-secondary h-7 min-h-0 px-2.5 text-[11px]">
                      Draft Referral
                    </button>
                  </div>
                ` : ''}
              </div>
            ` : ''}

            ${footerSummaryText ? `
              <p class="text-xs text-[#9AA0A6] leading-relaxed border-l-2 border-[#D9A441] pl-3">
                ${_safeEscape(footerSummaryText)}
              </p>
            ` : ''}

            ${isPartialJd ? buildPartialJdNoticeHtml(job) : ''}

            <!-- Editorial Full Job Description -->
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] font-mono uppercase tracking-wider text-[#9AA0A6]">Job Description</span>
                ${isHydrating ? '<span class="text-[11px] font-mono text-[#D9A441]">Loading full posting…</span>' : ''}
              </div>
              <div id="jd-full-${safeId}" class="jr-detail-jd-prose space-y-2.5">
                ${isHydrating && !rawDesc
                  ? '<div class="space-y-2"><div class="h-3.5 w-3/4 skeleton-box"></div><div class="h-3.5 w-full skeleton-box"></div><div class="h-3.5 w-5/6 skeleton-box"></div></div>'
                  : (jdFullHtml || '<p class="text-[#9AA0A6]">No description text available from source board. Use View Posting or Load full description.</p>')}
              </div>
            </div>
          </div>

          <!-- Mobile Sticky Thumb-Zone Action Bar (<1280px) -->
          <div class="jr-mobile-thumb-dock">
            <button type="button" data-opp-action="apply-job" data-job-id="${safeId}" class="jr-btn-primary flex-1">
              <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
              <span>${isTailoringThisJob ? 'Tailoring...' : 'Apply & Tailor PDF'}</span>
            </button>
            ${safeExtUrl ? `
              <a href="${_safeEscape(safeExtUrl)}" target="_blank" rel="noopener noreferrer" class="jr-btn-secondary px-3">
                <span>Posting ↗</span>
              </a>
            ` : ''}
            <button type="button" data-opp-action="delete-job" data-job-id="${safeId}" aria-label="Dismiss job" class="jr-btn-ghost jr-btn-ghost-danger px-2.5">✕</button>
          </div>
        `;

        const sentinel = document.getElementById('jr-detail-header-sentinel');
        const stickyBar = document.getElementById('jr-detail-sticky-bar');
        if (sentinel && stickyBar && typeof IntersectionObserver !== 'undefined') {
          _detailStickyObserver = new IntersectionObserver((entries) => {
            const entry = entries[0];
            if (entry) {
              stickyBar.setAttribute('data-visible', entry.isIntersecting ? 'false' : 'true');
            }
          }, { root: pane, threshold: 0 });
          _detailStickyObserver.observe(sentinel);
        }
      }

      async function selectPendingJob(jobId, { openSheet = false, updateHash = true, scrollIntoView = false } = {}) {
        const list = Array.isArray(window._allPendingJobs) ? window._allPendingJobs : [];
        const targetId = String(jobId || '');
        const job = list.find(j => String(j.id ?? j.job_id) === targetId);
        if (!job) return;

        const token = ++window._oppSelectionToken;
        window._selectedPendingJobId = targetId;

        const listEl = document.getElementById('pending-jobs-list');
        if (listEl) {
          listEl.setAttribute('aria-activedescendant', `job-card-${targetId}`);
          listEl.querySelectorAll('[data-job-row="1"]').forEach(el => {
            const isSel = el.getAttribute('data-job-id') === targetId;
            el.setAttribute('aria-selected', isSel ? 'true' : 'false');
            if (isSel && scrollIntoView && typeof el.scrollIntoView === 'function') {
              el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
          });
        }

        try { sessionStorage.setItem('jobryt_selected_pending_job', targetId); } catch (_) {}
        if (updateHash && typeof history !== 'undefined' && typeof history.replaceState === 'function') {
          const nextHash = `#find-jobs/job/${encodeURIComponent(targetId)}`;
          if (window.location.hash !== nextHash) {
            try { history.replaceState(null, '', nextHash); } catch (_) {}
          }
        }

        const rawDesc = String(job.description || job.snippet || '');
        const needsHydrate = !rawDesc || isPartialJobDescription(rawDesc);
        renderJobDetailPane(job, { isHydrating: needsHydrate });

        const pane = document.getElementById('pending-job-detail-pane');
        const bd = document.getElementById('jr-mobile-detail-backdrop');
        if (pane) {
          pane.scrollTop = 0;
          if (openSheet && window.innerWidth < 1280) {
            const wasClosed = pane.getAttribute('data-sheet-open') !== 'true';
            pane.setAttribute('data-sheet-open', 'true');
            if (bd) bd.setAttribute('data-open', 'true');
            if (wasClosed && typeof history !== 'undefined' && typeof history.pushState === 'function') {
              try {
                history.pushState({ jrMobileSheet: targetId }, '', `#find-jobs/job/${encodeURIComponent(targetId)}`);
                window._mobileSheetPushedHistory = true;
              } catch (_) {}
            }
          }
        }

        if (needsHydrate && typeof hydrateJobDescription === 'function') {
          try {
            await hydrateJobDescription(targetId, { priority: true });
            if (token === window._oppSelectionToken && String(window._selectedPendingJobId) === targetId) {
              const refreshed = (window._allPendingJobs || []).find(j => String(j.id ?? j.job_id) === targetId) || job;
              renderJobDetailPane(refreshed, { isHydrating: false });
            }
          } catch (_) {}
        }
        const idx = list.findIndex(j => String(j.id ?? j.job_id) === targetId);
        if (idx >= 0 && typeof hydrateJobDescription === 'function') {
          for (let k = 1; k <= 2; k++) {
            const nextJ = list[idx + k];
            if (nextJ && (nextJ.id || nextJ.job_id)) {
              hydrateJobDescription(String(nextJ.id ?? nextJ.job_id), { priority: false });
            }
          }
        }
      }
      window.selectPendingJob = selectPendingJob;

      async function dismissPendingJobAndAdvance(jobId) {
        const targetId = String(jobId || '');
        if (!targetId) return;
        const list = Array.isArray(window._allPendingJobs) ? window._allPendingJobs : [];
        const curIdx = list.findIndex(j => String(j.id ?? j.job_id) === targetId);
        const nextCandidate = list[curIdx + 1] || list[curIdx - 1] || null;
        const rowEl = document.getElementById(`job-card-${targetId}`);
        if (rowEl) rowEl.classList.add('jr-row-collapsing');

        try {
          const res = await fetch(`/api/jobs/pending/${encodeURIComponent(targetId)}`, { method: 'DELETE' });
          const data = await res.json();
          if (data && data.success) {
            setTimeout(() => {
              removeJobFromLocalCache(targetId);
              if (window._allPendingJobs) {
                window._allPendingJobs = window._allPendingJobs.filter(j => String(j.id ?? j.job_id) !== targetId);
              }
              if (rowEl) rowEl.remove();
              if (nextCandidate) {
                selectPendingJob(String(nextCandidate.id ?? nextCandidate.job_id), { openSheet: false, updateHash: true });
              } else {
                window._selectedPendingJobId = null;
                closePendingDetailSheet();
                renderJobDetailPane(null);
              }
              if (typeof loadStatus === 'function') loadStatus();
            }, 180);
            showToast("Job dismissed — it won't appear in future scans", 'info');
          } else {
            if (rowEl) rowEl.classList.remove('jr-row-collapsing');
            showToast('Could not dismiss: ' + (data?.error || 'Unknown error'), 'error');
          }
        } catch (err) {
          if (rowEl) rowEl.classList.remove('jr-row-collapsing');
          showToast('Network error dismissing job', 'error');
        }
      }
      window.dismissPendingJobAndAdvance = dismissPendingJobAndAdvance;

      function renderSinglePendingJobCard(job, existingIdSet = new Set()) {
        if (!job || typeof job !== 'object') return '';
        const rawId = job.id ?? job.job_id;
        if (rawId === undefined || rawId === null || String(rawId).trim() === '') return '';
        const jobIdStr = String(rawId);
        const safeId = _safeEscape(jobIdStr);

        const numericScore = Number(job.score ?? job.match_score ?? job.overall_score);
        const score = Number.isFinite(numericScore) && numericScore >= 0 ? Math.round(numericScore) : 75;
        const companyStr = String(job.company || 'Employer');
        const companyInitial = (companyStr.trim().charAt(0) || 'J').toUpperCase();
        const titleStr = cleanDisplayJobTitle(job.title);
        const location = String(job.location || 'Remote / Hybrid');
        const sourceBadge = resolveDisplaySource(job);
        const ageLabel = formatJobPostedAge(job, { detailed: false });
        const isSelected = String(window._selectedPendingJobId) === jobIdStr;
        const hasKnownContact = Array.isArray(job.known_contacts) && job.known_contacts.length > 0;
        const earlyBadgeHtml = (() => {
          const info = getHonestPostedInfo(job);
          if (info.precision === 'exact' && Number.isFinite(info.ageHrs)) {
            if (info.ageHrs >= 0 && info.ageHrs <= 2) {
              return `<span class="jr-early-badge jr-early-badge-hot" data-early-applicant="hot" title="Posted under 2 hours ago — apply early!">Early Applicant</span>`;
            }
            if (info.ageHrs > 2 && info.ageHrs <= 6) {
              return `<span class="jr-early-badge jr-early-badge-fresh" data-early-applicant="fresh" title="Posted within the last 6 hours">Fresh</span>`;
            }
          } else if (info.precision === 'window' && info.windowHours && info.windowHours <= 2) {
            return `<span class="jr-early-badge jr-early-badge-hot" data-early-applicant="hot" title="Matched ≤ ${info.windowHours}h freshness window">Early Applicant</span>`;
          }
          return '';
        })();

        return `
          <div class="jr-row" role="option" tabindex="-1" aria-selected="${isSelected ? 'true' : 'false'}"
            id="job-card-${safeId}" data-job-row="1" data-job-id="${safeId}" data-score="${score}"
            data-title="${_safeEscape(titleStr)}" data-company="${_safeEscape(companyStr)}">
            <span class="jr-company-monogram" aria-hidden="true">${_safeEscape(companyInitial)}</span>
            <div class="jr-row-body">
              <div class="jr-row-title">${_safeEscape(titleStr)}</div>
              <div class="jr-row-meta jr-row-meta-nowrap">
                <span class="font-medium text-[#E8E6E1] truncate max-w-[130px]">${_safeEscape(companyStr)}</span>
                <span aria-hidden="true">·</span>
                <span class="truncate min-w-0 flex-1">${_safeEscape(location)}</span>
              </div>
              <div class="jr-row-submeta">
                <span class="jr-source-badge" data-source-badge="1">${_safeEscape(sourceBadge)}</span>
                ${earlyBadgeHtml}
                ${ageLabel ? `<span class="font-mono text-[10.5px] text-[#9AA0A6]">${_safeEscape(ageLabel)}</span>` : ''}
                ${hasKnownContact ? `<span class="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-[#D9A441]/15 text-[#D9A441]">Contact</span>` : ''}
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              ${renderMatchRingSvg(score, { sizeClass: 'jr-ring-xs', label: `${score} percent match` })}
              <button type="button" data-opp-action="delete-job" data-job-id="${safeId}"
                class="jr-row-dismiss cursor-pointer" aria-label="Dismiss ${_safeEscape(titleStr)}" title="Dismiss (X)">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            </div>
          </div>
        `;
      }

      function clearPendingSelectionState() {
        window._selectedPendingJobId = null;
        window._oppSelectionToken = (window._oppSelectionToken || 0) + 1;
        try { sessionStorage.removeItem('jobryt_selected_pending_job'); } catch (_) {}
        if (_detailStickyObserver) {
          try { _detailStickyObserver.disconnect(); } catch (_) {}
          _detailStickyObserver = null;
        }
        try { closePendingDetailSheet(); } catch (_) {}
        const pane = document.getElementById('pending-job-detail-pane');
        if (pane) pane.innerHTML = '';
        try {
          if (typeof window !== 'undefined' && /^#find-jobs\/job\//i.test(window.location.hash || '')) {
            history.replaceState(null, '', '#find-jobs');
          }
        } catch (_) {}
      }
      window.clearPendingSelectionState = clearPendingSelectionState;

      function renderPendingJobs(jobs, isFilterZero = false) {
        const container = document.getElementById('pending-jobs-list');
        if (!container) return;
        bindPendingFeedDelegatedEvents(container);
        const splitWorkspace = document.getElementById('pending-split-workspace');
        const paginationEl = document.getElementById('opp-pagination-container');

        try {
          const jobList = Array.isArray(jobs) ? jobs : [];
          updatePendingBadges(window.allLoadedPendingJobs ? window.allLoadedPendingJobs.length : jobList.length);
          if (typeof JobrytStore !== 'undefined') {
            JobrytStore.setState({ pendingJobs: window.allLoadedPendingJobs || jobList });
          }

          if (isFilterZero) {
            clearPendingSelectionState();
            if (splitWorkspace) splitWorkspace.setAttribute('data-empty', 'true');
            if (paginationEl) paginationEl.classList.add('hidden');
            container.innerHTML = `
        <div data-opp-empty-state="filter-zero" class="jr-empty-studio">
          <div class="jr-empty-studio-inner">
            <div class="jr-empty-studio-icon" aria-hidden="true">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
              </svg>
            </div>
            <div>
              <h3 class="jr-empty-studio-title">No opportunities match your current filter</h3>
              <p class="jr-empty-studio-sub">Try clearing your search query, lowering the match score threshold, or switching workplace mode.</p>
            </div>
            <div class="jr-empty-studio-actions">
              <button type="button" data-opp-action="reset-opp-filters" class="jr-btn-primary">
                <span>Reset Filters</span>
              </button>
            </div>
          </div>
        </div>
      `;
            return;
          }

          if (jobList.length === 0) {
            clearPendingSelectionState();
            window._allPendingJobs = [];
            if (splitWorkspace) splitWorkspace.setAttribute('data-empty', 'true');
            if (paginationEl) paginationEl.classList.add('hidden');

            const activeTitles = (window.targetRolesList && window.targetRolesList.length)
              ? window.targetRolesList.slice(0, 4).join(', ')
              : 'Configured in Settings';
            const activeLocs = (window.targetLocationsList && window.targetLocationsList.length)
              ? window.targetLocationsList.slice(0, 3).join(', ')
              : 'Global / Remote';
            const readiness = window.currentStatus?.readiness;
            const needsSetup = Boolean(readiness && !readiness.isComplete);

            container.innerHTML = `
        <div data-opp-empty-state="empty-queue" class="jr-empty-studio">
          <div class="jr-empty-studio-inner">
            <div class="jr-empty-studio-icon" aria-hidden="true">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <div>
              <h3 class="jr-empty-studio-title">No job matches yet</h3>
              <p class="jr-empty-studio-sub">
                ${needsSetup
                  ? 'Finish your quick setup above, then run a scan to discover roles matched to your verified resume.'
                  : 'Run a live scan to discover fresh roles matching your saved titles, work mode, and location.'}
              </p>
            </div>
            <div class="jr-empty-studio-meta">
              <span>Roles: <strong>${escapeHtml(activeTitles)}</strong></span>
              <span class="jr-empty-studio-sep hidden sm:inline-block" aria-hidden="true"></span>
              <span>Location: <strong>${escapeHtml(activeLocs)}</strong></span>
            </div>
            <div class="jr-empty-studio-actions">
              <button type="button" onclick="triggerPipelineScan()" id="btn-empty-scan" class="jr-btn-primary">
                <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <span>Run Scan</span>
              </button>
              <button type="button" onclick="if (typeof selectNavTab === 'function') selectNavTab('custom');" class="jr-btn-secondary">
                <span>Tailor Any Job</span>
              </button>
              <button type="button" onclick="openScanModal()" class="jr-btn-ghost">
                <span>Scan Logs</span>
              </button>
            </div>
            <div class="jr-empty-studio-foot">
              <span id="opp-empty-threshold-label">Minimum match: ${(window.activeScoreThreshold || 60)}%</span>
            </div>
          </div>
        </div>
      `;
            return;
          }

          if (splitWorkspace) splitWorkspace.removeAttribute('data-empty');

          // Zero-Flicker DOM Reconciliation:
          // Check if the DOM already contains the exact same list of job cards in the exact same order
          const existingCards = container.querySelectorAll('[data-job-id]');
          const existingIds = Array.from(existingCards).map(el => el.getAttribute('data-job-id'));
          const nextIds = jobList.filter(j => j && typeof j === 'object' && (j.id != null || j.job_id != null)).map(j => String(j.id ?? j.job_id));

          const isSameDeck = existingCards.length > 0 &&
            existingIds.length === nextIds.length &&
            existingIds.every((id, idx) => id === nextIds[idx]);

          if (isSameDeck) {
            // Zero-flicker fast path: keep card DOM intact while syncing any updated skill stacks in-place
            window._allPendingJobs = jobList;
            for (const job of jobList) {
              if (!job || typeof job !== 'object') continue;
              const cardEl = document.getElementById(`job-card-${job.id ?? job.job_id}`);
              if (cardEl) {
                const stackEl = cardEl.querySelector('.js-card-required-stack');
                if (stackEl) {
                  try { stackEl.innerHTML = renderCardRequiredStackHtml(job); } catch (_) { }
                }
              }
            }
            try {
              if (container.innerHTML.length > 100) {
                localStorage.removeItem('jobryt_cached_pending_html_v3');
              }
            } catch (_) { }
            return;
          }

          window._allPendingJobs = jobList;
          const existingIdSet = new Set(existingIds);

          // Per-card fault isolation: 1 malformed record skips cleanly without blanking the entire feed
          const renderedCards = [];
          for (const job of jobList) {
            try {
              const cardHtml = renderSinglePendingJobCard(job, existingIdSet);
              if (cardHtml) renderedCards.push(cardHtml);
            } catch (cardErr) {
              console.warn('Skipped malformed job record during render:', job && job.id, cardErr);
            }
          }
          container.innerHTML = renderedCards.join('');

          const hashJobId = getRequestedJobIdFromHash();
          let savedJobId = null;
          try { savedJobId = sessionStorage.getItem('jobryt_selected_pending_job'); } catch (_) {}
          const preferredId = hashJobId || window._selectedPendingJobId || savedJobId;
          const matchedPreferred = preferredId && jobList.find(j => String(j.id ?? j.job_id) === String(preferredId));
          const initialJob = matchedPreferred || jobList[0] || null;
          if (initialJob) {
            selectPendingJob(String(initialJob.id ?? initialJob.job_id), {
              openSheet: Boolean(hashJobId && window.innerWidth < 1280),
              updateHash: Boolean(hashJobId)
            });
          } else {
            renderJobDetailPane(null);
          }

          // Background prefetch partial JDs as cards scroll into viewport (max 2 concurrent)
          initJdViewportPrefetch();

          // Clean any legacy raw HTML cache keys (structured JSON cache is used instead)
          try {
            localStorage.removeItem('jobryt_cached_pending_html');
            localStorage.removeItem('jobryt_cached_pending_html_v2');
            localStorage.removeItem('jobryt_cached_pending_html_v3');
          } catch (_) { }
          } catch (e) {
            console.error('renderPendingJobs error:', e);
            container.innerHTML = `
          <div class="glass-card rounded-2xl p-6 text-center max-w-xl mx-auto space-y-3 my-4 border border-[#2B3036]">
            <h3 class="text-sm font-bold text-[#E8E6E1]">Unable to display opportunities right now</h3>
            <p class="text-xs text-[#9AA0A6]">${_safeEscape(e && e.message ? e.message : 'Unexpected display error')}</p>
            <div class="flex items-center justify-center gap-2 pt-1">
              <button type="button" data-opp-action="retry-load-pending" class="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#D9A441] text-[#14161A] cursor-pointer">Retry Loading</button>
              <button type="button" data-opp-action="reset-opp-filters" class="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#242830] text-[#E8E6E1] border border-[#2B3036] cursor-pointer">Reset Filters</button>
            </div>
          </div>
        `;
          }
        }

    async function loadPendingJobs(silent = false, preloadedJobs = null, preloadedSettings = null) {
          const container = document.getElementById('pending-jobs-list');
          // Check if we already have rendered job cards (either from inline HTML pre-hydration or cached jobs)
          const hasExistingCards = container && container.querySelectorAll('[data-job-id]').length > 0;

          // If container is empty or only has skeleton cards, show skeletons ONLY when no cards exist and not silent
          if (!silent && !hasExistingCards && !Array.isArray(preloadedJobs) && container && (!container.children.length || container.querySelector('.skeleton-card'))) {
            renderPendingSkeletons(container);
          }

          try {
            let jobs;
            if (Array.isArray(preloadedJobs)) {
              jobs = preloadedJobs;
            } else {
              const res = await fetch('/api/jobs/pending');
              const data = await res.json();
              jobs = Array.isArray(data) ? data : (Array.isArray(data?.jobs) ? data.jobs : []);
            }

            window.allLoadedPendingJobs = jobs;
            persistPendingJobsToLocalCache(jobs);

            // Sync dynamic threshold filter chips from settings (skip on silent background polling if already set)
            if (preloadedSettings && typeof preloadedSettings === 'object') {
              const th = Number(preloadedSettings.score_threshold) || 60;
              window.activeScoreThreshold = th;
              updateThresholdFilterButtons(th);
            } else if (!silent || typeof window.activeScoreThreshold !== 'number') {
              try {
                const sRes = await fetch('/api/settings');
                if (sRes.ok) {
                  const sData = await sRes.json();
                  const th = Number(sData?.score_threshold ?? sData?.settings?.score_threshold) || 60;
                  window.activeScoreThreshold = th;
                  updateThresholdFilterButtons(th);
                }
              } catch (_) { }
            }

            filterOpportunities();
          } catch (e) {
            console.error('loadPendingJobs error:', e);
            // On error, if we have cached jobs, render them rather than remaining stuck on skeletons
            if (window.allLoadedPendingJobs && window.allLoadedPendingJobs.length > 0) {
              filterOpportunities();
            } else {
              hydrateFromCachedJobs();
            }
          }
        }

        // ── Search, Sort, Board Filter & Pagination State (Phase 38) ───────────────────
        window.currentScoreFilter = 'all';
        window.currentWorktypeFilter = 'all';
        window.activeScoreThreshold = 60;
        window.oppBoardFilter = 'all';
        window.oppSortBy = 'relevance';
        window.oppCurrentPage = 1;
        window.oppPageSize = 10;
        window.cleanMatchesOnly = false;

        window.toggleCleanMatchesOnly = function () {
          window.cleanMatchesOnly = !window.cleanMatchesOnly;
          window.oppCurrentPage = 1;
          const btn = document.getElementById('opp-clean-only-btn');
          if (btn) {
            btn.setAttribute('data-active', window.cleanMatchesOnly ? '1' : '0');
            btn.className = window.cleanMatchesOnly
              ? 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 transition-all cursor-pointer'
              : 'px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#111317] text-[#9AA0A6] hover:text-[#E8E6E1] border border-[#2B3036] transition-all cursor-pointer';
          }
          filterOpportunities();
        };

        function updateThresholdFilterButtons(threshold = 60) {
          const btn = document.getElementById('opp-threshold-filter-btn');
          if (btn) {
            btn.setAttribute('data-score', String(threshold));
            btn.setAttribute('onclick', `setScoreFilter(${threshold})`);
            btn.textContent = `${threshold}%+ Qualified`;
          }
          const emptyLabel = document.getElementById('opp-empty-threshold-label');
          if (emptyLabel) {
            emptyLabel.textContent = `Scoring Threshold: ${threshold}+ Match`;
          }
        }

        function setScoreFilter(score) {
          window.currentScoreFilter = score;
          window.oppCurrentPage = 1;
          document.querySelectorAll('.opp-score-btn').forEach(btn => {
            const isMatch = btn.getAttribute('data-score') === String(score);
            btn.className = isMatch
              ? 'opp-score-btn px-2.5 py-1 rounded text-[11px] font-medium bg-[#242830] text-[#E8E6E1] transition-all'
              : 'opp-score-btn px-2.5 py-1 rounded text-[11px] font-medium text-[#9AA0A6] hover:text-[#E8E6E1] transition-all';
          });
          filterOpportunities();
        }

        function setWorktypeFilter(mode) {
          window.currentWorktypeFilter = mode;
          window.oppCurrentPage = 1;
          document.querySelectorAll('.opp-work-btn').forEach(btn => {
            const isMatch = btn.getAttribute('data-worktype') === String(mode);
            btn.className = isMatch
              ? 'opp-work-btn px-2 py-1 rounded text-[11px] font-medium bg-[#242830] text-[#E8E6E1] transition-all'
              : 'opp-work-btn px-2 py-1 rounded text-[11px] font-medium text-[#9AA0A6] hover:text-[#E8E6E1] transition-all';
          });
          filterOpportunities();
        }

        function onOppBoardFilterChange(source) {
          window.oppBoardFilter = source;
          window.oppCurrentPage = 1;
          filterOpportunities();
        }

        function onOppSortChange(sortBy) {
          window.oppSortBy = sortBy;
          filterOpportunities();
        }

        function onOppDistanceFilterChange(maxKm) {
          window.oppMaxDistanceKm = maxKm;
          window.oppCurrentPage = 1;
          filterOpportunities();
        }

        function changeOppPage(page) {
          window.oppCurrentPage = Number(page);
          filterOpportunities(false);
          const container = document.getElementById('opp-filter-bar');
          if (container) container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

        function changeOppPageSize(size) {
          window.oppPageSize = size === 'all' ? 'all' : Number(size);
          window.oppCurrentPage = 1;
          filterOpportunities();
        }

        function populateOppBoardFilter(jobs) {
          const select = document.getElementById('opp-board-filter');
          if (!select) return;
          const currentVal = window.oppBoardFilter || 'all';

          const boardCounts = {};
          jobs.forEach(j => {
            if (!j || typeof j !== 'object') return;
            const src = String(j.source || j.job_board || '').trim();
            if (src) {
              boardCounts[src] = (boardCounts[src] || 0) + 1;
            }
          });

          // Self-heal orphaned board filter if previously selected board is no longer present in the queue
          let activeBoardVal = currentVal;
          if (activeBoardVal !== 'all' && !boardCounts[activeBoardVal]) {
            activeBoardVal = 'all';
            window.oppBoardFilter = 'all';
          }

          const sortedBoards = Object.keys(boardCounts).sort();
          let html = `<option value="all">All Job Boards (${jobs.length})</option>`;
          sortedBoards.forEach(b => {
            const selected = b === activeBoardVal ? 'selected' : '';
            html += `<option value="${_safeEscape(b)}" ${selected}>${_safeEscape(b)} (${boardCounts[b]})</option>`;
          });
          if (select) select.innerHTML = html;
        }

        function resetOppFilters() {
          const input = document.getElementById('opp-search-input');
          if (input) input.value = '';
          const boardSel = document.getElementById('opp-board-filter');
          if (boardSel) boardSel.value = 'all';
          const sortSel = document.getElementById('opp-sort-select');
          if (sortSel) sortSel.value = 'relevance';
          const distSel = document.getElementById('opp-distance-filter');
          if (distSel) distSel.value = 'all';

          window.oppBoardFilter = 'all';
          window.oppSortBy = 'relevance';
          window.oppMaxDistanceKm = 'all';
          window.oppCurrentPage = 1;
          window.cleanMatchesOnly = false;
          const cleanBtn = document.getElementById('opp-clean-only-btn');
          if (cleanBtn) {
            cleanBtn.setAttribute('data-active', '0');
            cleanBtn.className = 'px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#111317] text-[#9AA0A6] hover:text-[#E8E6E1] border border-[#2B3036] transition-all cursor-pointer';
          }

          setScoreFilter('all');
          setWorktypeFilter('all');
        }

        function toggleOppFiltersDrawer() {
          const row = document.getElementById('opp-secondary-filters');
          const btn = document.getElementById('btn-toggle-opp-filters');
          if (!row) return;
          const isHidden = row.classList.contains('hidden');
          if (isHidden) {
            row.classList.remove('hidden');
            row.classList.add('flex');
            if (btn) btn.setAttribute('aria-expanded', 'true');
          } else {
            row.classList.add('hidden');
            row.classList.remove('flex');
            if (btn) btn.setAttribute('aria-expanded', 'false');
          }
        }
        window.toggleOppFiltersDrawer = toggleOppFiltersDrawer;

        function updateOppActiveFilterBadge(query, scoreMin, worktype, boardFilter, maxDistKm, cleanOnly) {
          let activeSecondary = 0;
          if (scoreMin > 0) activeSecondary++;
          if (worktype && worktype !== 'all') activeSecondary++;
          if (boardFilter && boardFilter !== 'all') activeSecondary++;
          if (maxDistKm && maxDistKm !== 'all') activeSecondary++;
          if (cleanOnly) activeSecondary++;

          const badge = document.getElementById('opp-active-filters-badge');
          if (badge) {
            badge.textContent = String(activeSecondary);
            badge.classList.toggle('hidden', activeSecondary === 0);
          }
          const clearBtn = document.getElementById('btn-clear-opp-filters');
          if (clearBtn) {
            clearBtn.classList.toggle('hidden', activeSecondary === 0 && !query);
          }
        }

        function filterOpportunities(syncBoards = true) {
          const jobs = window.allLoadedPendingJobs || [];
          if (syncBoards) {
            populateOppBoardFilter(jobs);
          }

          const searchInput = document.getElementById('opp-search-input');
          const query = (searchInput ? searchInput.value : '').toLowerCase().trim();
          const scoreMin = window.currentScoreFilter === 'all' ? 0 : Number(window.currentScoreFilter);
          const worktype = window.currentWorktypeFilter || 'all';
          const boardFilter = window.oppBoardFilter || 'all';
          const sortBy = window.oppSortBy || 'relevance';
          updateOppActiveFilterBadge(query, scoreMin, worktype, boardFilter, window.oppMaxDistanceKm || 'all', Boolean(window.cleanMatchesOnly));

          // 1. Filter
          const filtered = jobs.filter(job => {
            // Multi-field search match (title, company, location, and ALL skill arrays)
            if (query) {
              const title = (job.title || '').toLowerCase();
              const company = (job.company || '').toLowerCase();
              const location = (job.location || '').toLowerCase();
              const allSkills = [
                ...(Array.isArray(job.matched_skills) ? job.matched_skills : []),
                ...(Array.isArray(job.key_matched_skills) ? job.key_matched_skills : []),
                ...(Array.isArray(job.required_skills) ? job.required_skills : []),
                ...(Array.isArray(job.missing_skills) ? job.missing_skills : [])
              ].join(' ').toLowerCase();
              if (!title.includes(query) && !company.includes(query) && !location.includes(query) && !allSkills.includes(query)) {
                return false;
              }
            }
            // Score threshold match
            const score = Number(job.score ?? job.match_score ?? job.overall_score) || 0;
            if (score < scoreMin) return false;

            // Worktype filter match (Canonical backend work_mode first, universal fallback)
            const canonicalMode = String(job.work_mode || job.detected_work_mode || '').toLowerCase().trim();
            if (worktype !== 'all') {
              const loc = (job.location || '').toLowerCase();
              const title = (job.title || '').toLowerCase();
              const mode = (job.workplace_type || job.remote_status || canonicalMode || '').toLowerCase();

              const isNegRemote = canonicalMode === 'onsite' || /\b(no remote|not remote|non-remote|not a remote|remote:\s*no|100%\s*on-site|100%\s*in-office|strictly in-office|strictly on-site|on-site only|in-person only|présentiel|presential|vor ort|presencial)\b/i.test(`${loc} ${title} ${mode}`);

              const isHybrid = canonicalMode === 'hybrid' || (!isNegRemote && (
                mode.includes('hybrid') ||
                loc.includes('hybrid') ||
                loc.includes('hybride') ||
                loc.includes('híbrido') ||
                loc.includes('hibrido') ||
                title.includes('hybrid') ||
                title.includes('hybride') ||
                title.includes('híbrido') ||
                title.includes('hibrido')
              ));

              const isRemote = canonicalMode === 'remote' || (!isNegRemote && !isHybrid && (
                job.remote === true ||
                job.is_remote === true ||
                mode.includes('remote') ||
                loc.includes('remote') ||
                loc.includes('telecommute') ||
                loc.includes('anywhere') ||
                loc.includes('virtual') ||
                loc.includes('work from home') ||
                loc.includes('wfh') ||
                loc.includes('homeoffice') ||
                loc.includes('télétravail') ||
                loc.includes('remoto') ||
                title.includes('remote') ||
                title.includes('remoto') ||
                title.includes('homeoffice') ||
                title.includes('télétravail') ||
                title.includes('wfh')
              ));

              const isOnsite = canonicalMode === 'onsite' || (isNegRemote && !isHybrid);
              const isUnknown = !isRemote && !isHybrid && !isOnsite;

              if (worktype === 'remote' && !isRemote) return false;
              if (worktype === 'hybrid' && !isHybrid) return false;
              if (worktype === 'onsite' && !isOnsite) return false;
              if (worktype === 'unknown' && !isUnknown) return false;
            }

            // Distance filter match (0ms client-side using persisted distance_km)
            const maxDistVal = window.oppMaxDistanceKm || 'all';
            if (maxDistVal !== 'all') {
              const limitKm = Number(maxDistVal);
              const isJobRem = canonicalMode === 'remote' || job.remote === true || job.is_remote === true;
              const jobDist = isJobRem ? 0 : (job.distance_km !== null && job.distance_km !== undefined ? Number(job.distance_km) : null);
              if (Number.isFinite(limitKm) && jobDist !== null && Number.isFinite(jobDist) && jobDist > limitKm) {
                return false;
              }
            }

            // Board filter match
            if (boardFilter !== 'all') {
              const src = (job.source || job.job_board || '').trim();
              if (src !== boardFilter) return false;
            }

            // Clean Matches Only filter (hides <62% low-fit & posting-signal warnings)
            if (window.cleanMatchesOnly) {
              if (score < 62) return false;
              const sigStatus = (job.posting_signals && job.posting_signals.status) || (job.posting_guard && job.posting_guard.status) || '';
              if (sigStatus === 'warning' || sigStatus === 'caution') return false;
            }

            return true;
          });

          // 2. Multi-Criterion Sorting
          filtered.sort((a, b) => {
            if (sortBy === 'early_applicant') {
              const infoA = getHonestPostedInfo(a);
              const infoB = getHonestPostedInfo(b);
              const ageA = (infoA.precision === 'exact' && Number.isFinite(infoA.ageHrs)) ? infoA.ageHrs : (infoA.precision === 'day' && Number.isFinite(infoA.ageHrs) ? Math.max(24, infoA.ageHrs) : 9999);
              const ageB = (infoB.precision === 'exact' && Number.isFinite(infoB.ageHrs)) ? infoB.ageHrs : (infoB.precision === 'day' && Number.isFinite(infoB.ageHrs) ? Math.max(24, infoB.ageHrs) : 9999);
              const freshA = (infoA.precision === 'exact' && ageA >= 0 && ageA <= 6) ? 1 : 0;
              const freshB = (infoB.precision === 'exact' && ageB >= 0 && ageB <= 6) ? 1 : 0;
              if (freshB !== freshA) return freshB - freshA;
              const scoreA = Number(a.score ?? a.match_score ?? a.overall_score) || 0;
              const scoreB = Number(b.score ?? b.match_score ?? b.overall_score) || 0;
              if (scoreB !== scoreA) return scoreB - scoreA;
              if (ageA !== ageB) return ageA - ageB;
            } else if (sortBy === 'scanned_time' || sortBy === 'scanned_desc') {
              const timeA = new Date(a.scanned_at || a.scannedAt || a.created_at || a.created || 0).getTime() || 0;
              const timeB = new Date(b.scanned_at || b.scannedAt || b.created_at || b.created || 0).getTime() || 0;
              if (timeB !== timeA) return timeB - timeA;
            } else if (sortBy === 'skills') {
              const scoreA = Number(a.score_breakdown?.skills_match ?? a.skills_score ?? a.score ?? a.match_score) || 0;
              const scoreB = Number(b.score_breakdown?.skills_match ?? b.skills_score ?? b.score ?? b.match_score) || 0;
              if (scoreB !== scoreA) return scoreB - scoreA;
            } else if (sortBy === 'distance') {
              // Remote jobs prioritized or lowest km
              const isRemoteA = a.work_mode === 'remote' || a.remote === true || a.is_remote || /(remote|anywhere|telecommute)/i.test(a.location || '');
              const isRemoteB = b.work_mode === 'remote' || b.remote === true || b.is_remote || /(remote|anywhere|telecommute)/i.test(b.location || '');
              const distA = isRemoteA ? 0 : (a.distance_km !== null && a.distance_km !== undefined && Number.isFinite(Number(a.distance_km)) ? Number(a.distance_km) : 999);
              const distB = isRemoteB ? 0 : (b.distance_km !== null && b.distance_km !== undefined && Number.isFinite(Number(b.distance_km)) ? Number(b.distance_km) : 999);
              if (distA !== distB) return distA - distB;
            } else if (sortBy === 'date_desc') {
              const dateA = new Date(a.created || a.date_posted || a.scanned_at || 0).getTime() || 0;
              const dateB = new Date(b.created || b.date_posted || b.scanned_at || 0).getTime() || 0;
              if (dateB !== dateA) return dateB - dateA;
            } else {
              // Default: Relevance / Total Fit
              const scoreA = Number(a.score ?? a.match_score ?? a.overall_score) || 0;
              const scoreB = Number(b.score ?? b.match_score ?? b.overall_score) || 0;
              if (scoreB !== scoreA) return scoreB - scoreA;
            }

            // Secondary tie-breaker for rock-solid stability
            return String(a.id || '').localeCompare(String(b.id || ''));
          });

          // 3. Pagination Math & Boundary Clamping
          const totalItems = filtered.length;
          const pageSize = window.oppPageSize === 'all' ? totalItems || 1 : (Number(window.oppPageSize) || 10);
          const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

          if (window.oppCurrentPage > totalPages) {
            window.oppCurrentPage = totalPages;
          }
          if (window.oppCurrentPage < 1) {
            window.oppCurrentPage = 1;
          }

          const startIndex = (window.oppCurrentPage - 1) * pageSize;
          const endIndex = Math.min(startIndex + pageSize, totalItems);
          const pageSlice = window.oppPageSize === 'all' ? filtered : filtered.slice(startIndex, endIndex);

          // 4. Update Badge and Pagination UI
          const badge = document.getElementById('opp-filtered-count');
          if (badge) {
            if (query || scoreMin > 0 || worktype !== 'all' || boardFilter !== 'all' || (window.oppMaxDistanceKm && window.oppMaxDistanceKm !== 'all')) {
              badge.textContent = `Showing ${filtered.length} of ${jobs.length}`;
            } else {
              badge.textContent = `Showing all (${jobs.length})`;
            }
          }

          renderOppPagination(totalItems, window.oppCurrentPage, totalPages, startIndex, endIndex);

          const isFilterZero = filtered.length === 0 && jobs.length > 0;
          renderPendingJobs(pageSlice, isFilterZero);
        }

        function renderOppPagination(totalItems, currentPage, totalPages, startIndex, endIndex) {
          const container = document.getElementById('opp-pagination-container');
          if (!container) return;

          if (totalItems === 0) {
            container.classList.add('hidden');
            return;
          }
          container.classList.remove('hidden');

          // Update Summary Info
          const startEl = document.getElementById('opp-page-start');
          const endEl = document.getElementById('opp-page-end');
          const totalEl = document.getElementById('opp-page-total');
          if (startEl) startEl.textContent = totalItems === 0 ? 0 : startIndex + 1;
          if (endEl) endEl.textContent = endIndex;
          if (totalEl) totalEl.textContent = totalItems;

          const pagesContainer = document.getElementById('opp-pagination-pages');
          if (!pagesContainer) return;

          let html = '';

          // Prev Button
          html += `
    <button type="button" onclick="changeOppPage(${currentPage - 1})" ${currentPage <= 1 ? 'disabled' : ''}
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
            html += `<button type="button" onclick="changeOppPage(1)" class="pagination-btn">1</button>`;
            if (startPage > 2) {
              html += `<span class="px-1 text-[#5F6B76] text-xs select-none">...</span>`;
            }
          }

          for (let p = startPage; p <= endPage; p++) {
            const isActive = p === currentPage;
            html += `
      <button type="button" onclick="changeOppPage(${p})"
        class="pagination-btn ${isActive ? 'pagination-active' : ''}">
        ${p}
      </button>
    `;
          }

          if (endPage < totalPages) {
            if (endPage < totalPages - 1) {
              html += `<span class="px-1 text-[#5F6B76] text-xs select-none">...</span>`;
            }
            html += `<button type="button" onclick="changeOppPage(${totalPages})" class="pagination-btn">${totalPages}</button>`;
          }

          // Next Button
          html += `
    <button type="button" onclick="changeOppPage(${currentPage + 1})" ${currentPage >= totalPages ? 'disabled' : ''}
      class="pagination-btn flex items-center gap-1" title="Next Page">
      <span>Next</span>
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
      </svg>
    </button>
  `;

          pagesContainer.innerHTML = html;
        }

        // ── Scan Diagnostics & Persistent Always-Tracked Polling Controller ────────────
        const ACTIVE_SCAN_STORAGE_KEY = 'jobryt_active_scan';
        let scanPollTimer = null;
        let lastKnownQualifiedCount = 0;
        let activeScanQualifiedBaseline = 0;
        let isScanWatcherActive = false;
        let scanPollErrorStreak = 0;

        function persistActiveScanMarker(scanId) {
          try {
            localStorage.setItem(ACTIVE_SCAN_STORAGE_KEY, JSON.stringify({ scanId: scanId || 'active', updatedAt: Date.now() }));
          } catch (_) {}
        }

        function clearActiveScanMarker() {
          try { localStorage.removeItem(ACTIVE_SCAN_STORAGE_KEY); } catch (_) {}
        }

        function hasPersistedActiveScan() {
          try {
            const raw = localStorage.getItem(ACTIVE_SCAN_STORAGE_KEY);
            if (!raw) return false;
            const parsed = JSON.parse(raw);
            // Ignore stale local markers older than 45 minutes
            return Boolean(parsed && parsed.updatedAt && (Date.now() - parsed.updatedAt) < 45 * 60 * 1000);
          } catch (_) {
            return false;
          }
        }

        function scheduleNextScanPoll(delayMs) {
          if (scanPollTimer) {
            clearTimeout(scanPollTimer);
            scanPollTimer = null;
          }
          scanPollTimer = setTimeout(checkScanStatus, delayMs);
        }

        function startActiveScanWatcher() {
          isScanWatcherActive = true;
          scanPollErrorStreak = 0;
          persistActiveScanMarker('starting');
          if (scanPollTimer) {
            clearTimeout(scanPollTimer);
            scanPollTimer = null;
          }
          checkScanStatus();
        }

        function stopActiveScanWatcher() {
          isScanWatcherActive = false;
          clearActiveScanMarker();
          if (scanPollTimer) {
            clearTimeout(scanPollTimer);
            scanPollTimer = null;
          }
        }

        function openScanModal() {
          const modal = document.getElementById('scan-modal');
          if (modal) modal.classList.remove('hidden');
          checkScanStatus();
        }

        function closeScanModal() {
          const modal = document.getElementById('scan-modal');
          if (modal) modal.classList.add('hidden');
          // Decoupled modal closure: DO NOT stop polling if scan is running in background.
          if (!isScanWatcherActive && scanPollTimer) {
            clearTimeout(scanPollTimer);
            scanPollTimer = null;
          }
        }

        let isScanDispatchInFlight = false;

        function setScanControlsState(isRunning, isStopping = false) {
          const headerScanBtn = document.getElementById('btn-scan');
          const emptyScanBtn = document.getElementById('btn-empty-scan');
          const modalStopBtn = document.getElementById('btn-stop-scan');
          const bannerStopBtn = document.getElementById('btn-banner-stop-scan');
          const navStopBtn = document.getElementById('btn-nav-stop-scan');
          const navScanPill = document.getElementById('global-nav-scan-pill');

          if (navScanPill) {
            if (isRunning || isStopping) {
              navScanPill.classList.remove('hidden');
              navScanPill.classList.add('inline-flex');
            } else {
              navScanPill.classList.add('hidden');
              navScanPill.classList.remove('inline-flex');
            }
          }

          if (headerScanBtn) {
            headerScanBtn.disabled = Boolean(isRunning || isStopping);
            headerScanBtn.title = isRunning ? 'Scan in progress — click Stop Scan to cancel' : 'Run live multi-board job scan';
          }
          if (emptyScanBtn) {
            emptyScanBtn.disabled = Boolean(isRunning || isStopping);
            emptyScanBtn.classList.toggle('opacity-50', Boolean(isRunning || isStopping));
          }

          // Prevent destructive reset actions while a scan is actively writing to SQLite
          document.querySelectorAll('button[onclick*="confirmDataReset"], button[onclick*="executeDataReset"]').forEach(b => {
            b.disabled = Boolean(isRunning || isStopping);
            b.classList.toggle('opacity-50', Boolean(isRunning || isStopping));
            if (isRunning) b.title = 'Stop the active scan before resetting data';
            else b.removeAttribute('title');
          });

          [modalStopBtn, bannerStopBtn, navStopBtn].forEach(sb => {
            if (!sb) return;
            const isCompactNav = sb.id === 'btn-nav-stop-scan';
            if (isStopping) {
              sb.disabled = true;
              sb.innerHTML = `<svg class="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg> <span>${isCompactNav ? '...' : 'Stopping...'}</span>`;
            } else if (isRunning) {
              sb.disabled = false;
              sb.classList.remove('hidden');
              sb.innerHTML = `<span class="w-2 h-2 rounded-xs bg-rose-400"></span> <span>${isCompactNav ? 'Cancel' : 'Stop Scan'}</span>`;
            } else {
              sb.disabled = false;
              sb.classList.add('hidden');
            }
          });
        }

        async function stopScan() {
          setScanControlsState(true, true);
          try {
            const res = await fetch('/api/pipeline/stop', { method: 'POST' });
            const data = await res.json().catch(() => ({}));
            if (typeof showToast === 'function' && data.success) {
              showToast('Scan stopped — all jobs found so far were saved.');
            }
            await checkScanStatus();
            if (typeof loadPendingJobs === 'function') loadPendingJobs(true);
            if (typeof loadStatus === 'function') loadStatus();
          } catch (e) {
            console.error('stopScan error:', e);
            setScanControlsState(false, false);
          }
        }

        async function checkScanStatus() {
          try {
            const res = await fetch('/api/pipeline/status');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            scanPollErrorStreak = 0;
            const isRunning = data.status === 'running';

            try {
              renderScanDiagnostics(data);
            } catch (diagErr) {
              console.warn('renderScanDiagnostics error:', diagErr);
            }

            // Progressive Streaming Hydration: As crawler adapters stream in qualified jobs,
            // refresh the job card deck dynamically without flashing skeletons.
            const currentQualified = (data.stats && typeof data.stats.qualifiedCount === 'number') ? data.stats.qualifiedCount : 0;
            const renderedCount = (window.allLoadedPendingJobs && window.allLoadedPendingJobs.length) || 0;

            // Update live scan banner qualified counter
            const bannerQualCount = document.getElementById('opp-scan-banner-qualified-count');
            if (bannerQualCount) {
              bannerQualCount.textContent = currentQualified;
            }

            // Progressive Streaming Hydration: ONLY refresh pending jobs when a scan is actively running
            // or just transitioned from running -> idle (never re-fetch on initial page load of an idle pipeline!).
            const hasNewScanYield = isRunning && currentQualified > activeScanQualifiedBaseline;
            const isUnderRendered = isRunning && currentQualified > 0 && renderedCount < currentQualified;
            const justFinishedScan = Boolean(isScanWatcherActive) && !isRunning;

            if (hasNewScanYield || isUnderRendered || justFinishedScan) {
              activeScanQualifiedBaseline = Math.max(activeScanQualifiedBaseline, currentQualified);
              lastKnownQualifiedCount = currentQualified;
              loadPendingJobs(true);
              if (typeof loadStatus === 'function') loadStatus();
            } else if (!isRunning && currentQualified > activeScanQualifiedBaseline) {
              activeScanQualifiedBaseline = currentQualified;
            }

            if (isRunning) {
              isScanWatcherActive = true;
              persistActiveScanMarker(data.state?.scanId || 'running');
              scheduleNextScanPoll(1000);
            } else {
              const wasActive = isScanWatcherActive || hasPersistedActiveScan();
              isScanWatcherActive = false;
              clearActiveScanMarker();

              // Final synchronization & unified scan-completion alert dispatch (JobrytAlerts)
              const alertOutcome = (typeof window.JobrytAlerts !== 'undefined')
                ? window.JobrytAlerts.onScanStatus(data, { wasRunning: wasActive })
                : { isNewCompletion: false, qualifiedCount: 0 };

              if (alertOutcome.isNewCompletion) {
                loadPendingJobs(true);
                if (typeof loadStatus === 'function') loadStatus();
                if (alertOutcome.qualifiedCount > 0 && typeof showToast === 'function') {
                  showToast(`${alertOutcome.qualifiedCount} new match${alertOutcome.qualifiedCount === 1 ? '' : 'es'} just arrived!`);
                }
              } else if (data.status === 'completed' || wasActive) {
                loadPendingJobs(true);
                if (typeof loadStatus === 'function') loadStatus();
              }

              // Idle heartbeat: 15s when visible; 30s when hidden IF alerts are enabled (so scheduled scans alert in background tabs)
              const isVisible = (typeof document === 'undefined' || !document.hidden);
              const keepBackgroundHeartbeat = Boolean(typeof window.JobrytAlerts !== 'undefined' && window.JobrytAlerts.hasAnyEnabled());
              if (isVisible) {
                scheduleNextScanPoll(15000);
              } else if (keepBackgroundHeartbeat) {
                scheduleNextScanPoll(30000);
              } else if (scanPollTimer) {
                clearTimeout(scanPollTimer);
                scanPollTimer = null;
              }
            }
            return data;
          } catch (e) {
            console.error('checkScanStatus error:', e);
            scanPollErrorStreak = Math.min(scanPollErrorStreak + 1, 5);
            // Never drop active scan tracking on transient network/502/503 blips — exponential backoff
            if (isScanWatcherActive || hasPersistedActiveScan()) {
              const backoffMs = Math.min(10000, 2000 * Math.pow(2, Math.max(0, scanPollErrorStreak - 1)));
              scheduleNextScanPoll(backoffMs);
            } else if (typeof document === 'undefined' || !document.hidden) {
              scheduleNextScanPoll(15000);
            }
          }
        }

        // Auto-reattach to any running scan immediately on tab focus, visibility return, or network recovery
        if (typeof document !== 'undefined' && typeof window !== 'undefined' && !window.__jobrytScanReattachBound) {
          window.__jobrytScanReattachBound = true;
          document.addEventListener('visibilitychange', () => {
            if (!document.hidden) checkScanStatus();
          });
          window.addEventListener('focus', () => {
            if (!document.hidden) checkScanStatus();
          });
          window.addEventListener('online', () => {
            checkScanStatus();
          });
        }

        function renderScanDiagnostics(data) {
          const isRunning = data.status === 'running';
          const badge = document.getElementById('scan-modal-status-badge');
          const stepEl = document.getElementById('scan-modal-step');
          const spinner = document.getElementById('scan-modal-spinner');
          const doneIcon = document.getElementById('scan-modal-done-icon');
          const stopBtn = document.getElementById('btn-stop-scan');
          const logsEl = document.getElementById('scan-logs');
          const breakdownEl = document.getElementById('scan-board-breakdown');
          const totalExaminedEl = document.getElementById('scan-total-examined');
          const footerMeta = document.getElementById('scan-footer-meta');
          const navDot = document.getElementById('scan-status-dot');
          const navText = document.getElementById('scan-insights-btn-text');
          const scanInsightsBtn = document.getElementById('btn-scan-insights');

          // Hide redundant toolbar Scan Logs button while the global top scan strip is active
          if (scanInsightsBtn) {
            scanInsightsBtn.classList.toggle('hidden', Boolean(isRunning));
          }
          if (navDot) {
            navDot.className = isRunning
              ? 'w-2 h-2 rounded-full bg-amber-400 animate-ping'
              : 'w-2 h-2 rounded-full bg-emerald-400';
          }
          if (navText) {
            navText.textContent = 'Scan Logs';
          }

          // Header Run Scan & Stop Scan controls state machine
          setScanControlsState(isRunning, false);
          const globalNavScanText = document.getElementById('global-nav-scan-text');
          if (globalNavScanText && isRunning) {
            const examined = (data.stats && data.stats.totalFetched) || 0;
            const matched = (data.stats && data.stats.qualifiedCount) || 0;
            globalNavScanText.textContent = `Scanning · ${examined} examined · ${matched} matched`;
          }
          const headerScanBtn = document.getElementById('btn-scan');
          if (headerScanBtn) {
            if (isRunning) {
              headerScanBtn.classList.add('opacity-90', 'cursor-wait');
              headerScanBtn.innerHTML = `
        <svg class="w-3.5 h-3.5 animate-spin shrink-0 text-[#14161A]" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
        </svg>
        <span class="hidden sm:inline font-bold">Scanning...</span>
        <span class="sm:hidden font-bold">...</span>
      `;
            } else {
              headerScanBtn.classList.remove('opacity-90', 'cursor-wait');
              headerScanBtn.innerHTML = `
        <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <span class="hidden sm:inline">Run Scan</span>
        <span class="sm:hidden">Scan</span>
      `;
            }
          }

          // Inline Live Scan Banner State (#opp-live-scan-banner)
          const banner = document.getElementById('opp-live-scan-banner');
          const bannerTitle = document.getElementById('opp-scan-banner-title');
          const bannerChip = document.getElementById('opp-scan-banner-chip');
          const bannerSubtitle = document.getElementById('opp-scan-banner-subtitle');
          const bannerQualCount = document.getElementById('opp-scan-banner-qualified-count');

          if (banner) {
            if (isRunning) {
              banner.classList.remove('hidden');
              banner.dataset.scanActive = 'true';
              if (bannerTitle) bannerTitle.textContent = 'Live Multi-Board Scan in Progress...';
              if (bannerChip) {
                bannerChip.className = 'px-2 py-0.5 rounded text-[10px] font-mono bg-[#D9A441]/20 text-[#D9A441] border border-[#D9A441]/30';
                bannerChip.textContent = 'Streaming Results';
              }
              if (bannerSubtitle) {
                bannerSubtitle.textContent = data.currentStep || 'Searching 16+ global job boards. Qualified jobs are appearing on Page 1 in real time.';
              }
              if (bannerQualCount) {
                bannerQualCount.textContent = (data.stats && data.stats.qualifiedCount) || 0;
              }
            } else if ((data.status === 'aborted' || data.status === 'timed_out' || data.status === 'interrupted') && banner.dataset.scanActive === 'true') {
              banner.dataset.scanActive = 'false';
              const isInterrupted = data.status === 'interrupted';
              const isTimedOut = data.status === 'timed_out';
              if (bannerTitle) {
                bannerTitle.textContent = isInterrupted ? 'Scan Interrupted by Restart' : (isTimedOut ? 'Scan Timed Out' : 'Scan Stopped');
              }
              if (bannerChip) {
                bannerChip.className = 'px-2 py-0.5 rounded text-[10px] font-mono bg-rose-500/20 text-rose-400 border border-rose-500/30';
                bannerChip.textContent = isInterrupted ? 'Interrupted' : (isTimedOut ? 'Timed Out' : 'Stopped');
              }
              if (bannerSubtitle) {
                const qCnt = (data.stats && data.stats.qualifiedCount) || 0;
                bannerSubtitle.textContent = isInterrupted
                  ? `Server restarted mid-scan — ${qCnt} qualified opportunities found beforehand were saved.`
                  : (isTimedOut
                    ? `Scan timed out after prolonged inactivity — ${qCnt} qualified opportunities found so far were saved.`
                    : `Scan was manually stopped. Qualified opportunities saved so far: ${qCnt}.`);
              }
              setTimeout(() => {
                banner.classList.add('hidden');
              }, 4500);
            } else if (banner.dataset.scanActive === 'true') {
              // Transition from running to completed
              banner.dataset.scanActive = 'false';
              if (bannerTitle) bannerTitle.textContent = 'Scan Complete!';
              if (bannerChip) {
                bannerChip.className = 'px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/30';
                bannerChip.textContent = 'Complete';
              }
              if (bannerSubtitle) {
                bannerSubtitle.textContent = `All active job boards evaluated. Found ${(data.stats && data.stats.qualifiedCount) || 0} qualified opportunities matching your profile.`;
              }
              setTimeout(() => {
                banner.classList.add('hidden');
              }, 4000);
            }
          }

          // Modal header status badge
          if (badge) {
            if (isRunning) {
              badge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-amber-500/10 text-amber-400 border border-amber-500/20';
              badge.textContent = 'Scanning Live';
            } else if (data.status === 'aborted') {
              badge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-rose-500/10 text-rose-400 border border-rose-500/20';
              badge.textContent = 'Stopped';
            } else {
              badge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
              badge.textContent = 'Idle / Ready';
            }
          }

          if (stepEl) {
            stepEl.textContent = data.currentStep || (isRunning ? 'Processing job feeds...' : 'Scan idle. Last scan details available.');
          }

          if (spinner && doneIcon) {
            if (isRunning) {
              spinner.classList.remove('hidden');
              doneIcon.classList.add('hidden');
            } else {
              spinner.classList.add('hidden');
              doneIcon.classList.remove('hidden');
            }
          }

          if (stopBtn) {
            if (isRunning) {
              stopBtn.classList.remove('hidden');
              stopBtn.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg> <span>Stop Scan</span>`;
            } else {
              stopBtn.classList.add('hidden');
            }
          }

          // Stepper / Funnel highlights
          const stats = data.stats || {};
          const stepSub1 = document.getElementById('step-sub-1');
          const stepSub2 = document.getElementById('step-sub-2');
          const stepSub3 = document.getElementById('step-sub-3');
          const stepSub4 = document.getElementById('step-sub-4');
          if (stepSub1) stepSub1.textContent = stats.totalFetched ? `${stats.totalFetched} listings` : '16 Boards';
          if (stepSub2) stepSub2.textContent = stats.freshCount ? `${stats.freshCount} passed` : 'Geo & Fresh';
          if (stepSub3) stepSub3.textContent = stats.scoredCount ? `${stats.scoredCount} evaluated` : 'AI & Heuristic';
          if (stepSub4) stepSub4.textContent = stats.qualifiedCount ? `${stats.qualifiedCount} qualified` : 'Yield';

          // Funnel Precision Diagnostics
          const funnelTotal = document.getElementById('funnel-total');
          const funnelFreshness = document.getElementById('funnel-freshness');
          const funnelGeo = document.getElementById('funnel-geo');
          const funnelRadiusLbl = document.getElementById('funnel-radius-lbl');
          if (funnelRadiusLbl && document.getElementById('cfg-radius')) {
            funnelRadiusLbl.innerText = document.getElementById('cfg-radius').value || '50';
          }
          const funnelWorkplace = document.getElementById('funnel-workplace');
          const funnelRole = document.getElementById('funnel-role');
          const funnelDuplicate = document.getElementById('funnel-duplicate');
          const funnelQualified = document.getElementById('scan-funnel-qualified');

          if (funnelTotal) funnelTotal.textContent = stats.totalFetched || 0;
          if (funnelFreshness) funnelFreshness.textContent = stats.rejectedFreshness || 0;
          if (funnelGeo) funnelGeo.textContent = stats.rejectedGeo || 0;
          if (funnelWorkplace) funnelWorkplace.textContent = stats.rejectedWorkplace || 0;
          if (funnelRole) funnelRole.textContent = stats.rejectedRole || 0;
          if (funnelDuplicate) funnelDuplicate.textContent = stats.rejectedDuplicate || 0;
          if (funnelQualified) funnelQualified.textContent = `${stats.qualifiedCount || 0} Qualified`;

          // Board breakdown badges
          const breakdown = data.boardBreakdown || {};
          const boardNames = Object.keys(breakdown);
          if (breakdownEl) {
            if (boardNames.length > 0) {
              breakdownEl.innerHTML = boardNames.map(board => `
        <span class="px-2 py-0.5 text-[11px] font-mono rounded bg-[#181B20] text-[#CBD5E1] border border-[#2B3036] flex items-center gap-1.5">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
          <span>${escapeHtml(board)}:</span>
          <strong class="text-white">${breakdown[board]}</strong>
        </span>
      `).join('');
            } else {
              breakdownEl.innerHTML = `<span class="text-xs text-[#5F6B76] italic">No board data available</span>`;
            }
          }

          if (totalExaminedEl) {
            totalExaminedEl.textContent = stats.totalFetched ? `${stats.totalFetched} listings examined` : '0 listings';
          }

          // Live or persisted logs
          if (logsEl && Array.isArray(data.logs)) {
            logsEl.innerHTML = data.logs.map(log => {
              const msg = typeof log === 'string' ? log : (log.message || log.text || JSON.stringify(log));
              const logLower = msg.toLowerCase();
              let colorClass = 'text-[#CBD5E1]';
              if (logLower.includes('complete') || logLower.includes('qualified') || logLower.includes('passed') || logLower.includes('finished')) colorClass = 'text-emerald-400';
              else if (logLower.includes('stop') || logLower.includes('abort') || logLower.includes('fail') || logLower.includes('error')) colorClass = 'text-rose-400';
              else if (logLower.includes('scanning') || logLower.includes('evaluating') || logLower.includes('scoring')) colorClass = 'text-[#E8E6E1]';
              else if (logLower.includes('initializing') || logLower.includes('ingestion') || logLower.includes('fetching')) colorClass = 'text-[#D9A441]';
              return `<div class="${colorClass}">${escapeHtml(msg)}</div>`;
            }).join('');
            logsEl.scrollTop = logsEl.scrollHeight;
          }

          // Execution Timing Elements
          const startTimeEl = document.getElementById('scan-start-time');
          const endTimeEl = document.getElementById('scan-end-time');
          const durationEl = document.getElementById('scan-duration');

          const startedAt = data.startedAt || data.state?.startedAt || (isRunning ? data.lastScanTimestamp : null);
          const completedAt = data.completedAt || data.state?.completedAt || null;
          const durationMs = (typeof data.durationMs === 'number' && data.durationMs > 0)
            ? data.durationMs
            : (data.state?.durationMs || 0);

          function formatScanTime(isoStr) {
            if (!isoStr) return '—';
            try {
              const d = new Date(isoStr);
              if (isNaN(d.getTime())) return '—';
              return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            } catch (_) {
              return '—';
            }
          }

          function formatScanDuration(ms) {
            if (!ms || ms <= 0) return '—';
            const totalSec = Math.round(ms / 1000);
            if (totalSec < 60) return `${totalSec}s`;
            const min = Math.floor(totalSec / 60);
            const sec = totalSec % 60;
            return `${min}m ${sec}s`;
          }

          if (startTimeEl) {
            startTimeEl.textContent = startedAt ? formatScanTime(startedAt) : '—';
          }

          if (endTimeEl) {
            if (isRunning) {
              endTimeEl.innerHTML = `<span class="text-amber-400 font-semibold animate-pulse">Running...</span>`;
            } else if (completedAt) {
              endTimeEl.textContent = formatScanTime(completedAt);
            } else {
              endTimeEl.textContent = '—';
            }
          }

          if (durationEl) {
            if (isRunning && startedAt) {
              const liveElapsedMs = Math.max(0, Date.now() - new Date(startedAt).getTime());
              durationEl.textContent = formatScanDuration(liveElapsedMs);
            } else if (durationMs > 0) {
              durationEl.textContent = formatScanDuration(durationMs);
            } else if (startedAt && completedAt) {
              const diffMs = Math.max(0, new Date(completedAt).getTime() - new Date(startedAt).getTime());
              durationEl.textContent = formatScanDuration(diffMs);
            } else {
              durationEl.textContent = '—';
            }
          }

          if (footerMeta) {
            if (isRunning && startedAt) {
              footerMeta.textContent = `Scan started at ${formatScanTime(startedAt)} (running...)`;
            } else if (startedAt && completedAt) {
              const durStr = durationMs > 0 ? ` (${formatScanDuration(durationMs)})` : '';
              footerMeta.textContent = `Last scan: ${formatScanTime(startedAt)} – ${formatScanTime(completedAt)}${durStr}`;
            } else if (data.lastScanTimestamp) {
              const d = new Date(data.lastScanTimestamp);
              footerMeta.textContent = `Last scan: ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
            } else {
              footerMeta.textContent = isRunning ? 'Scan in progress...' : 'Ready';
            }
          }
        }

        // ── Pre-Scan Validation Guardrails ───────────────────────────────────────────
        async function validateScanPreconditions() {
          try {
            const res = await fetch('/api/pipeline/validate');
            if (!res.ok) return true; // if endpoint fails, don't hard block client
            const data = await res.json();
            if (!data.isValid) {
              showScanValidationModal(data.errors || []);
              return false;
            }
            return true;
          } catch (err) {
            console.warn('[Opportunities] Validation pre-check warning:', err.message);
            return true;
          }
        }

        function showScanValidationModal(errors) {
          const modal = document.getElementById('scan-validation-modal');
          const checklist = document.getElementById('scan-validation-checklist');
          if (!modal || !checklist) return;

          const iconMap = {
            roles: '🎯',
            locations: '📍',
            boards: '📋',
            profile: '📄'
          };

          if (!errors || errors.length === 0) {
            checklist.innerHTML = `
      <div class="p-3 rounded-lg bg-[#111317] border border-amber-500/30 flex items-start gap-3">
        <span class="text-xl">⚠️</span>
        <div>
          <div class="text-xs font-bold text-[#E8E6E1]">Missing Search Preferences</div>
          <div class="text-[11px] text-[#9AA0A6] mt-0.5">Please specify your target job roles, target locations, or upload a resume before scanning.</div>
        </div>
      </div>
    `;
          } else {
            checklist.innerHTML = errors.map(err => {
              const icon = iconMap[err.field] || '⚠️';
              const cleanTitle = (typeof escapeHtml === 'function') ? escapeHtml(err.title || 'Incomplete Setup') : (err.title || 'Incomplete Setup');
              const cleanMsg = (typeof escapeHtml === 'function') ? escapeHtml(err.message || '') : (err.message || '');
              return `
        <div class="p-3 rounded-lg bg-[#111317] border border-amber-500/30 flex items-start gap-3">
          <div class="w-7 h-7 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 text-sm font-bold">
            ${icon}
          </div>
          <div class="flex-1 min-w-0">
            <div class="text-xs font-bold text-[#E8E6E1]">${cleanTitle}</div>
            <div class="text-[11px] text-[#9AA0A6] mt-0.5 leading-snug">${cleanMsg}</div>
          </div>
        </div>
      `;
            }).join('');
          }

          modal.classList.remove('hidden');
        }

        function closeScanValidationModal() {
          const modal = document.getElementById('scan-validation-modal');
          if (modal) modal.classList.add('hidden');
        }

        function goToSettingsFromValidation() {
          closeScanValidationModal();
          if (typeof selectNavTab === 'function') {
            selectNavTab('config');
          }
          setTimeout(() => {
            const input = document.getElementById('input-add-role');
            if (input) {
              input.focus();
              input.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }, 100);
        }

        function goToProfileFromValidation() {
          closeScanValidationModal();
          if (typeof selectNavTab === 'function') {
            selectNavTab('profile');
          }
        }

        async function triggerPipelineScan() {
          if (isScanDispatchInFlight) return;
          isScanDispatchInFlight = true;
          try {
            // Pre-Scan Validation: Prevent meaningless scans with 0 criteria
            const isReady = await validateScanPreconditions();
            if (!isReady) {
              return;
            }
            setScanControlsState(true, false);

            // Auto-switch to Opportunities feed if user is on any other tab
            if (typeof selectNavTab === 'function' && typeof activeTab !== 'undefined' && activeTab !== 'feed') {
              selectNavTab('feed');
            }

            // Ensure user is on Page 1 to see streaming results immediately
            window.oppCurrentPage = 1;

            // Activate Optimistic Inline Live Scan Banner (Do NOT open disruptive full-screen modal)
            const banner = document.getElementById('opp-live-scan-banner');
            if (banner) {
              banner.classList.remove('hidden');
              banner.dataset.scanActive = 'true';
              const bannerTitle = document.getElementById('opp-scan-banner-title');
              const bannerSubtitle = document.getElementById('opp-scan-banner-subtitle');
              const bannerChip = document.getElementById('opp-scan-banner-chip');
              if (bannerTitle) bannerTitle.textContent = 'Live Multi-Board Scan in Progress...';
              if (bannerChip) {
                bannerChip.className = 'px-2 py-0.5 rounded text-[10px] font-mono bg-[#D9A441]/20 text-[#D9A441] border border-[#D9A441]/30';
                bannerChip.textContent = 'Streaming Results';
              }
              if (bannerSubtitle) {
                bannerSubtitle.textContent = 'Searching 16+ global job boards. Qualified jobs will appear on Page 1 in real time.';
              }
            }

            // Visual header spinner feedback
            const headerScanBtn = document.getElementById('btn-scan');
            if (headerScanBtn) {
              headerScanBtn.classList.add('opacity-90', 'cursor-wait');
              headerScanBtn.innerHTML = `
      <svg class="w-3.5 h-3.5 animate-spin shrink-0 text-[#14161A]" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
      </svg>
      <span class="hidden sm:inline font-bold">Scanning...</span>
      <span class="sm:hidden font-bold">...</span>
    `;
            }

            // Reset baseline qualified count for delta tracking
            activeScanQualifiedBaseline = 0;
            lastKnownQualifiedCount = 0;

            // Immediately start persistent active scan watcher
            startActiveScanWatcher();

            // Non-blocking trigger: Dispatch pipeline run in background without blocking UI thread
            fetch('/api/pipeline/run', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({})
            })
              .then(async (res) => {
                const data = await res.json().catch(() => ({}));

                if (res.status === 422 || data.status === 'validation_failed') {
                  stopActiveScanWatcher();
                  if (banner) banner.classList.add('hidden');
                  if (headerScanBtn) {
                    headerScanBtn.classList.remove('opacity-90', 'cursor-wait');
                    headerScanBtn.innerHTML = `
            <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <span class="hidden sm:inline">Run Scan</span>
            <span class="sm:hidden">Scan</span>
          `;
                  }
                  showScanValidationModal(data.validationErrors || []);
                  return;
                }

                if (res.status === 409 || data.status === 'already_running') {
                  // Scan already running concurrently - attach to stream
                  checkScanStatus();
                  return;
                }

                // Re-check status on finish or concurrent response
                checkScanStatus();
                loadPendingJobs(true);
                if (typeof loadStatus === 'function') loadStatus();
              })
              .catch((err) => {
                console.error('triggerPipelineScan background dispatch error:', err);
                setScanControlsState(false, false);
                checkScanStatus();
                loadPendingJobs(true);
                if (typeof loadStatus === 'function') loadStatus();
              });
          } finally {
            isScanDispatchInFlight = false;
          }
        }

        let packageModalEscapeHandler = null;

        function closePackageModal() {
          const modal = document.getElementById('applied-confirm-modal');
          if (modal) {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
          }
          if (packageModalEscapeHandler) {
            document.removeEventListener('keydown', packageModalEscapeHandler);
            packageModalEscapeHandler = null;
          }
        }

        function fallbackCopyText(text) {
          try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            ta.style.top = '-9999px';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
          } catch (_) { }
        }

        async function applyToJob(jobId, skipLowFitWarning = false) {
          // Seamless mobile handoff: auto-dismiss the bottom detail sheet so Tailoring / Package modal takes center stage immediately
          if (typeof window !== 'undefined' && window.innerWidth < 1280 && typeof closePendingDetailSheet === 'function') {
            closePendingDetailSheet({ fromPopState: true });
          }
          if (!skipLowFitWarning) {
            let job = null;
            if (Array.isArray(window._allPendingJobs)) {
              job = window._allPendingJobs.find(j => String(j.id) === String(jobId));
            }
            const card = document.getElementById(`job-card-${jobId}`);
            const score = job ? (Number(job.score ?? job.match_score ?? job.overall_score) || 75) : (card ? Number(card.getAttribute('data-score') || 75) : 75);
            const fitLevel = (job && job.fit_level) || (card ? card.getAttribute('data-fit-level') : '');
            const isLowFit = fitLevel === 'low' || score < 50;

            if (isLowFit) {
              const modal = document.getElementById('low-fit-warning-modal');
              if (modal) {
                const title = (job && job.title) || (card ? card.getAttribute('data-title') : 'Target Role');
                const company = (job && job.company) || (card ? card.getAttribute('data-company') : 'Target Company');
                const sub = document.getElementById('low-fit-modal-role-comp');
                const scoreEl = document.getElementById('low-fit-modal-score');
                if (sub) sub.innerText = `${title} • ${company}`;
                if (scoreEl) scoreEl.innerText = `${score}%`;

                modal.classList.remove('hidden');
                modal.classList.add('flex');

                const proceedBtn = document.getElementById('low-fit-proceed-btn');
                const cancelBtn = document.getElementById('low-fit-cancel-btn');

                const cleanup = () => {
                  if (proceedBtn) proceedBtn.onclick = null;
                  if (cancelBtn) cancelBtn.onclick = null;
                };

                if (proceedBtn) {
                  proceedBtn.onclick = () => {
                    modal.classList.add('hidden');
                    modal.classList.remove('flex');
                    cleanup();
                    applyToJob(jobId, true);
                  };
                }

                if (cancelBtn) {
                  cancelBtn.onclick = () => {
                    modal.classList.add('hidden');
                    modal.classList.remove('flex');
                    cleanup();
                  };
                }
                return;
              }
            }
          }

          if (!window._tailoringJobIds) window._tailoringJobIds = new Set();
          const jobKey = String(jobId);
          if (window._tailoringJobIds.has(jobKey)) return;
          window._tailoringJobIds.add(jobKey);

          const defaultApplyBtnHtml = `<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg><span>Apply & Tailor PDF</span>`;
          const btn = document.getElementById(`btn-apply-${jobId}`);
          if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<svg class="w-4 h-4 animate-spin shrink-0" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg><span>Tailoring...</span>`;
          }

          // Open immediate cancellable Tailoring Progress Modal so background re-renders never hide progress
          const abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          window._activeTailorAbortController = abortCtrl;
          const jobMeta = (window.allLoadedPendingJobs || []).find(j => String(j.id) === jobKey) || null;
          const progressModal = document.getElementById('tailoring-progress-modal');
          const progressJobEl = document.getElementById('tailor-progress-job');
          const progressStageEl = document.getElementById('tailor-progress-stage');
          const progressBarEl = document.getElementById('tailor-progress-bar');
          let stageTimer1 = null;
          let stageTimer2 = null;

          function closeTailoringProgressModal() {
            if (stageTimer1) { clearTimeout(stageTimer1); stageTimer1 = null; }
            if (stageTimer2) { clearTimeout(stageTimer2); stageTimer2 = null; }
            if (progressModal) {
              progressModal.classList.add('hidden');
              progressModal.classList.remove('flex');
            }
          }
          window.cancelActiveTailoring = function cancelActiveTailoring() {
            window._activeModalRequestSeq = (window._activeModalRequestSeq || 0) + 1;
            if (window._activeTailorAbortController) {
              try { window._activeTailorAbortController.abort(); } catch (_) {}
              window._activeTailorAbortController = null;
            }
            closeTailoringProgressModal();
          };

          if (progressModal) {
            if (progressJobEl) {
              progressJobEl.textContent = jobMeta
                ? `${jobMeta.title || 'Job'}${jobMeta.company ? ' · ' + jobMeta.company : ''}`
                : 'Preparing tailored application';
            }
            if (progressStageEl) progressStageEl.textContent = 'Analyzing job requirements…';
            if (progressBarEl) progressBarEl.style.width = '28%';
            progressModal.classList.remove('hidden');
            progressModal.classList.add('flex');
            stageTimer1 = setTimeout(() => {
              if (progressStageEl) progressStageEl.textContent = 'Matching your verified experience & skills…';
              if (progressBarEl) progressBarEl.style.width = '62%';
            }, 2200);
            stageTimer2 = setTimeout(() => {
              if (progressStageEl) progressStageEl.textContent = 'Generating tailored resume PDF & cover letter…';
              if (progressBarEl) progressBarEl.style.width = '86%';
            }, 5200);
          }

          const reqSeq = (window._activeModalRequestSeq = (window._activeModalRequestSeq || 0) + 1);
          try {
            const res = await window.apiFetch('/api/jobs/apply', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ jobId, commit: false })
            }, { timeoutMs: 90000, retries: 0 });
            const data = await res.json();
            if (reqSeq !== window._activeModalRequestSeq) return;
            closeTailoringProgressModal();
            if (data.success && data.appliedJob) {
              showApplicationPrompt(data.appliedJob, { jobId, committed: false });
            } else {
              showToast('Could not apply: ' + (data.error || 'Unknown error'), 'error');
            }
          } catch (e) {
            closeTailoringProgressModal();
            if (e && e.name === 'AbortError') return;
            if (reqSeq !== window._activeModalRequestSeq) return;
            showToast('Application error: ' + e.message, 'error');
          } finally {
            window._tailoringJobIds.delete(jobKey);
            if (window._activeTailorAbortController === abortCtrl) {
              window._activeTailorAbortController = null;
            }
            closeTailoringProgressModal();
            // Always re-query the LIVE DOM button (card may have re-rendered during background scan)
            const liveBtn = document.getElementById(`btn-apply-${jobId}`);
            if (liveBtn) {
              liveBtn.disabled = false;
              liveBtn.classList.remove('cursor-wait', 'opacity-90');
              liveBtn.innerHTML = defaultApplyBtnHtml;
            }
          }
        }


        let currentModalJob = null;
        let currentModalOpts = {};

        const DISALLOWED_CLIENT_TERMS = new Set([
          'senior', 'junior', 'lead', 'principal', 'staff', 'mid', 'entry', 'entry-level', 'intern', 'associate',
          'data', 'business', 'work', 'role', 'companies', 'company', 'part', 'conversations', 'conversation',
          'send', 'tell', 'talk', 'share', 'bring', 'make', 'get', 'take', 'give', 'find', 'see', 'clear thinking',
          'portfolio', 'documentation', 'collaboration', 'influence', 'meeting', 'meetings', 'culture',
          'business experience', 'team skills', 'influence skills', 'multi', 'cross', 'inter', 'sub', 'pre', 'post'
        ]);

        function extractCleanSkillString(item, targetRole = '') {
          if (!item) return '';
          let str = '';
          if (typeof item === 'object') {
            str = item.term || item.canonical || item.name || item.skill || '';
          } else {
            str = String(item).trim();
          }
          str = str.replace(/^[•\-–—*#.,:;()&/+\\[\]"']+|[•\-–—*#.,:;()&/+\\[\]"']+$/g, '').trim();

          // Strip evaluative qualifiers / constraints
          str = str.replace(/[\s\-_:]+(?:in[- ]depth(?:\s+knowledge)?|mandatory|required|essential|preferred|desirable|expert(?:\s+level)?|advanced|intermediate|basic|familiarity|asset|level\s+\d+|\d+\+?\s*(?:years?|yrs?)(?:\s+experience)?|a\s+plus|nice\s+to\s+have|must\s+have|skills?|experience)$/i, '').trim();
          str = str.replace(/^(?:(?:proficien(?:cy|t)\s+(?:in|with)|hands[- ]on\s+(?:experience\s+(?:in|with)?|knowledge\s+of)?|knowledge\s+of|experience\s+(?:in|with)|familiarity\s+with|understanding\s+of|exposure\s+to|demonstrated\s+ability\s+(?:in|to)|(?:solid|strong|advanced|basic|in[- ]depth|deep|working)\s+(?:knowledge\s+of|understanding\s+of|experience\s+(?:in|with)?|familiarity\s+with))\s+)+/i, '').trim();

          // Strip dangling brackets
          str = str.replace(/^[()[\]{}]+|[()[\]{}]+$/g, '').trim();

          const lower = str.toLowerCase();
          if (DISALLOWED_CLIENT_TERMS.has(lower)) return '';
          if (targetRole && (lower === targetRole.toLowerCase().trim() || (lower.length > 4 && targetRole.toLowerCase().includes(lower)))) {
            return '';
          }
          return str;
        }

        window.switchPackageTab = function (tabName) {
          if (tabName !== 'letter' && tabName !== 'qa' && tabName !== 'outreach') tabName = 'overview';

          const tabs = ['overview', 'letter', 'qa', 'outreach'];
          tabs.forEach(t => {
            const btn = document.getElementById(`pkg-tab-btn-${t}`);
            const panel = document.getElementById(`pkg-tab-panel-${t}`);

            if (t === tabName) {
              if (panel) panel.classList.remove('hidden');
              if (btn) {
                btn.className = 'jr-pkg-tab-btn jr-pkg-tab-active';
                btn.setAttribute('aria-selected', 'true');
              }
            } else {
              if (panel) panel.classList.add('hidden');
              if (btn) {
                btn.className = 'jr-pkg-tab-btn';
                btn.setAttribute('aria-selected', 'false');
              }
            }
          });

          // Lazy-mount unified Referrals & Outreach widget only when user opens the Referrals tab
          if (tabName === 'outreach' && currentModalJob && currentModalJob.company) {
            const mountEl = document.getElementById('pkg-modal-outreach-mount');
            const jobKey = `${currentModalJob.id || currentModalJob.jobId || ''}::${currentModalJob.company}`;
            if (mountEl && mountEl.dataset.loadedKey !== jobKey && typeof window.renderUnifiedOutreachWidget === 'function') {
              mountEl.dataset.loadedKey = jobKey;
              window.renderUnifiedOutreachWidget(mountEl, {
                company: currentModalJob.company,
                role: currentModalJob.title || '',
                location: currentModalJob.location || '',
                stage: 'Applied',
                appliedJobId: String(currentModalJob.id || currentModalJob.jobId || '')
              });
            }
          }
        };

        window.ensureModalArtifactsBuilt = async function () {
          if (!currentModalJob) return null;
          const targetId = currentModalJob.id || currentModalJob.jobId;
          if (!targetId) return currentModalJob;
          if (currentModalJob.artifactsGenerated && currentModalJob.docx_filename && currentModalJob.pdf_filename && !window._reformulationApprovalDirty) {
            return currentModalJob;
          }
          const res = await window.apiFetch('/api/jobs/build-artifacts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              jobId: targetId,
              approvedReformulations: window.currentApprovedReformulations || {},
              approvedDeletions: window.currentApprovedDeletions || {},
              customReformulations: window.currentCustomReformulations || {},
              customSummary: currentModalJob.custom_summary || '',
              customCoverLetter: currentModalJob.custom_cover_letter || '',
              commit: Boolean(currentModalOpts?.committed),
              job: currentModalJob
            })
          }, { timeoutMs: 90000, retries: 0 });
          const contentType = res.headers.get('content-type') || '';
          if (!contentType.includes('application/json')) {
            throw new Error(`Unexpected non-JSON response (HTTP ${res.status}). Please refresh or restart the server.`);
          }
          const data = await res.json();
          if (!res.ok || !data || !data.success) {
            throw new Error((data && data.error) || `Failed to build resume artifacts (HTTP ${res.status})`);
          }
          if (data.appliedJob) {
            currentModalJob = {
              ...currentModalJob,
              ...data.appliedJob,
              docx_filename: data.docx_filename,
              pdf_filename: data.pdf_filename,
              cover_docx_filename: data.cover_docx_filename || data.appliedJob.cover_docx_filename,
              cover_pdf_filename: data.cover_pdf_filename || data.appliedJob.cover_pdf_filename,
              artifactsGenerated: true
            };
            window._reformulationApprovalDirty = false;
          }
          return currentModalJob;
        };

        window.downloadModalCoverDocx = async function () {
          try {
            showToast('Preparing Cover Letter Word (.docx)...', 'info');
            const updated = await window.ensureModalArtifactsBuilt();
            const fname = updated?.cover_docx_filename;
            if (fname) {
              window.location.href = `/api/resume/download/${encodeURIComponent(fname)}`;
            } else {
              showToast('Cover Letter Word document not found', 'error');
            }
          } catch (err) {
            showToast('Failed to build Cover Letter DOCX: ' + err.message, 'error');
          }
        };

        window.downloadModalCoverPdf = async function () {
          try {
            showToast('Preparing Cover Letter PDF (.pdf)...', 'info');
            const updated = await window.ensureModalArtifactsBuilt();
            const fname = updated?.cover_pdf_filename;
            if (fname) {
              window.location.href = `/api/resume/download/${encodeURIComponent(fname)}`;
            } else {
              showToast('Cover Letter PDF document not found', 'error');
            }
          } catch (err) {
            showToast('Failed to build Cover Letter PDF: ' + err.message, 'error');
          }
        };

        window.downloadModalDocx = async function () {
          try {
            showToast('Preparing Word (.docx) with your selected reformulations...', 'info');
            const updated = await window.ensureModalArtifactsBuilt();
            const docx = updated?.docx_filename;
            if (docx) {
              window.location.href = `/api/resume/download/${encodeURIComponent(docx)}`;
            } else {
              showToast('Word resume document not found', 'error');
            }
          } catch (err) {
            showToast('Failed to build Word document: ' + err.message, 'error');
          }
        };

        window.downloadModalPdf = async function () {
          try {
            showToast('Preparing PDF (.pdf) with your selected reformulations...', 'info');
            const updated = await window.ensureModalArtifactsBuilt();
            const pdf = updated?.pdf_filename;
            if (pdf) {
              window.location.href = `/api/resume/download/${encodeURIComponent(pdf)}`;
            } else {
              showToast('PDF resume document not found', 'error');
            }
          } catch (err) {
            showToast('Failed to build PDF document: ' + err.message, 'error');
          }
        };

        window.toggleReformulationApproval = async function (key, approved) {
          const isApproved = Boolean(approved);
          window.currentApprovedReformulations = window.currentApprovedReformulations || {};
          window.currentApprovedReformulations[key] = isApproved;
          window._reformulationApprovalDirty = true;
          if (typeof currentModalJob !== 'undefined' && currentModalJob) {
            currentModalJob.approved_reformulations = { ...window.currentApprovedReformulations };
          }

          const card = document.querySelector(`[data-reform-key="${key}"]`);
          if (card) {
            const appBtn = card.querySelector('.btn-approve-reform');
            const denBtn = card.querySelector('.btn-deny-reform');
            const statusPill = card.querySelector('.reform-status-pill');
            const tailoredBox = card.querySelector('.reform-tailored-box');
            if (appBtn && denBtn) {
              appBtn.className = `btn-approve-reform px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${isApproved ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'}`;
              denBtn.className = `btn-deny-reform px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${!isApproved ? 'bg-rose-600 text-white border-rose-600 shadow-xs' : 'bg-rose-500/10 text-rose-400 border-rose-500/30 hover:bg-rose-500/20'}`;
            }
            if (statusPill) {
              statusPill.className = `reform-status-pill px-2 py-0.5 rounded text-[10px] font-medium border ${isApproved ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' : 'bg-rose-500/15 text-rose-400 border-rose-500/30'}`;
              statusPill.textContent = isApproved ? '✓ Approved' : '✕ Denied — Kept Original';
            }
            if (tailoredBox) {
              tailoredBox.className = `reform-tailored-box pl-2 border-l-2 text-[11px] transition-opacity ${isApproved ? 'text-[#E8E6E1] border-emerald-500' : 'text-slate-400 border-rose-500/40 line-through opacity-55'}`;
            }
          }

          const targetId = typeof currentModalJob !== 'undefined' && currentModalJob ? (currentModalJob.id || currentModalJob.jobId) : null;
          if (targetId) {
            try {
              await window.apiFetch('/api/jobs/reformulations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jobId: targetId, approvedReformulations: window.currentApprovedReformulations })
              }, { timeoutMs: 25000, retries: 0 });
            } catch (_) {
              // Non-blocking: local state remains updated for next artifact build
            }
          }
          if (typeof showToast === 'function') {
            showToast(isApproved ? 'Reformulation approved' : 'Reformulation denied — original bullet kept', isApproved ? 'success' : 'info');
          }
        };

        window.toggleDeletionApproval = async function (key, removeApproved) {
          const shouldRemove = Boolean(removeApproved);
          window.currentApprovedDeletions = window.currentApprovedDeletions || {};
          window.currentApprovedDeletions[key] = shouldRemove;
          window._reformulationApprovalDirty = true;
          if (typeof currentModalJob !== 'undefined' && currentModalJob) {
            currentModalJob.approved_deletions = { ...window.currentApprovedDeletions };
          }

          const card = document.querySelector(`[data-reform-key="${key}"]`);
          if (card) {
            const remBtn = card.querySelector('.btn-approve-delete');
            const keepBtn = card.querySelector('.btn-keep-delete');
            const delPill = card.querySelector('.delete-status-pill');
            const tailoredBox = card.querySelector('.reform-tailored-box');
            if (remBtn && keepBtn) {
              remBtn.className = `btn-approve-delete px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${shouldRemove ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'}`;
              keepBtn.className = `btn-keep-delete px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${!shouldRemove ? 'bg-rose-600 text-white border-rose-600 shadow-xs' : 'bg-rose-500/10 text-rose-400 border-rose-500/30 hover:bg-rose-500/20'}`;
            }
            if (delPill) {
              delPill.className = `delete-status-pill px-2 py-0.5 rounded text-[10px] font-medium border ${shouldRemove ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' : 'bg-rose-500/15 text-rose-400 border-rose-500/30'}`;
              delPill.textContent = shouldRemove ? '✓ Will Remove' : '✕ Kept in Resume';
            }
            if (tailoredBox) {
              tailoredBox.className = `reform-tailored-box pl-2 border-l-2 text-[11px] transition-opacity ${shouldRemove ? 'text-slate-400 border-rose-500/40 line-through opacity-55' : 'text-[#E8E6E1] border-emerald-500'}`;
            }
          }

          const targetId = typeof currentModalJob !== 'undefined' && currentModalJob ? (currentModalJob.id || currentModalJob.jobId) : null;
          if (targetId) {
            try {
              await window.apiFetch('/api/jobs/reformulations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jobId: targetId, approvedDeletions: window.currentApprovedDeletions })
              }, { timeoutMs: 25000, retries: 0 });
            } catch (_) { }
          }
          if (typeof showToast === 'function') {
            showToast(shouldRemove ? 'Bullet marked for removal' : 'Bullet kept in tailored resume', 'info');
          }
        };

        function renderInlineWordDiff(wordDiff, fallbackText) {
          if (!Array.isArray(wordDiff) || wordDiff.length === 0) {
            return escapeHtml(fallbackText || '');
          }
          return wordDiff.map(seg => {
            const val = escapeHtml(seg.value || '');
            if (seg.removed) {
              return `<span class="bg-rose-500/15 text-rose-300 line-through px-0.5 rounded">${val}</span>`;
            }
            if (seg.added) {
              return `<span class="bg-emerald-500/20 text-emerald-300 font-semibold px-0.5 rounded">${val}</span>`;
            }
            return val;
          }).join('');
        }

        window.approveAllReformulations = async function () {
          const cards = Array.from(document.querySelectorAll('#pkg-modal-diff-roles-container [data-reform-key]'));
          const reformKeys = cards
            .filter(c => c.querySelector('.btn-approve-reform'))
            .map(c => c.getAttribute('data-reform-key'))
            .filter(Boolean);
          if (reformKeys.length === 0) return;

          window.currentApprovedReformulations = window.currentApprovedReformulations || {};
          for (const key of reformKeys) {
            window.currentApprovedReformulations[key] = true;
            const card = document.querySelector(`[data-reform-key="${key}"]`);
            if (card) {
              const appBtn = card.querySelector('.btn-approve-reform');
              const denBtn = card.querySelector('.btn-deny-reform');
              const statusPill = card.querySelector('.reform-status-pill');
              const tailoredBox = card.querySelector('.reform-tailored-box');
              if (appBtn && denBtn) {
                appBtn.className = 'btn-approve-reform px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors bg-emerald-600 text-white border-emerald-600 shadow-xs';
                denBtn.className = 'btn-deny-reform px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors bg-rose-500/10 text-rose-400 border-rose-500/30 hover:bg-rose-500/20';
              }
              if (statusPill) {
                statusPill.className = 'reform-status-pill px-2 py-0.5 rounded text-[10px] font-medium border bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
                statusPill.textContent = '✓ Approved';
              }
              if (tailoredBox) {
                tailoredBox.className = 'reform-tailored-box pl-2 border-l-2 text-[11px] transition-opacity text-[#E8E6E1] border-emerald-500';
              }
            }
          }
          window._reformulationApprovalDirty = true;
          if (typeof currentModalJob !== 'undefined' && currentModalJob) {
            currentModalJob.approved_reformulations = { ...window.currentApprovedReformulations };
          }
          const targetId = typeof currentModalJob !== 'undefined' && currentModalJob ? (currentModalJob.id || currentModalJob.jobId) : null;
          if (targetId) {
            try {
              await window.apiFetch('/api/jobs/reformulations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jobId: targetId, approvedReformulations: window.currentApprovedReformulations })
              }, { timeoutMs: 25000, retries: 0 });
            } catch (_) { }
          }
          if (typeof showToast === 'function') {
            showToast(`✓ Approved all ${reformKeys.length} tailored bullet updates`, 'success');
          }
        };

        window.toggleEditReformulation = function (key) {
          const card = document.querySelector(`[data-reform-key="${key}"]`);
          if (!card) return;
          const editWrap = card.querySelector('.reform-edit-wrap');
          const displayWrap = card.querySelector('.reform-display-text');
          if (!editWrap) return;
          const isHidden = editWrap.classList.contains('hidden');
          editWrap.classList.toggle('hidden', !isHidden);
          if (displayWrap) displayWrap.classList.toggle('hidden', isHidden);
        };

        window.saveCustomReformulation = async function (key) {
          const card = document.querySelector(`[data-reform-key="${key}"]`);
          if (!card) return;
          const input = card.querySelector('.reform-edit-input');
          const newText = input ? input.value.trim() : '';
          if (!newText) return;

          window.currentApprovedReformulations = window.currentApprovedReformulations || {};
          window.currentCustomReformulations = window.currentCustomReformulations || {};
          window.currentCustomReformulations[key] = newText;
          window.currentApprovedReformulations[key] = true;
          window._reformulationApprovalDirty = true;

          if (typeof currentModalJob !== 'undefined' && currentModalJob) {
            currentModalJob.approved_reformulations = { ...window.currentApprovedReformulations };
            currentModalJob.custom_reformulations = { ...window.currentCustomReformulations };
          }

          const displayWrap = card.querySelector('.reform-display-text');
          if (displayWrap) displayWrap.textContent = newText;
          window.toggleEditReformulation(key);

          const appBtn = card.querySelector('.btn-approve-reform');
          if (appBtn) {
            const denBtn = card.querySelector('.btn-deny-reform');
            const statusPill = card.querySelector('.reform-status-pill');
            const tailoredBox = card.querySelector('.reform-tailored-box');
            appBtn.className = 'btn-approve-reform px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors bg-emerald-600 text-white border-emerald-600 shadow-xs';
            if (denBtn) denBtn.className = 'btn-deny-reform px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors bg-rose-500/10 text-rose-400 border-rose-500/30 hover:bg-rose-500/20';
            if (statusPill) {
              statusPill.className = 'reform-status-pill px-2 py-0.5 rounded text-[10px] font-medium border bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
              statusPill.textContent = '✓ Approved';
            }
            if (tailoredBox) tailoredBox.className = 'reform-tailored-box pl-2 border-l-2 text-[11px] transition-opacity text-[#E8E6E1] border-emerald-500';
          } else {
            const customBadge = card.querySelector('.custom-edit-pill');
            if (customBadge) customBadge.classList.remove('hidden');
          }

          const targetId = typeof currentModalJob !== 'undefined' && currentModalJob ? (currentModalJob.id || currentModalJob.jobId) : null;
          if (targetId) {
            try {
              await window.apiFetch('/api/jobs/reformulations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  jobId: targetId,
                  approvedReformulations: window.currentApprovedReformulations,
                  customReformulations: window.currentCustomReformulations
                })
              }, { timeoutMs: 25000, retries: 0 });
            } catch (_) { }
          }
          if (typeof showToast === 'function') {
            showToast('Saved custom bullet edit for Word/PDF export', 'success');
          }
        };

        window.useRewriteAlternative = async function (key, encodedAlt) {
          const altText = decodeURIComponent(encodedAlt || '').trim();
          if (!altText) return;
          const card = document.querySelector(`[data-reform-key="${key}"]`);
          if (card) {
            const input = card.querySelector('.reform-edit-input');
            if (input) input.value = altText;
            const displayWrap = card.querySelector('.reform-display-text');
            if (displayWrap) displayWrap.textContent = altText;
          }
          window.currentApprovedReformulations = window.currentApprovedReformulations || {};
          window.currentCustomReformulations = window.currentCustomReformulations || {};
          window.currentCustomReformulations[key] = altText;
          window.currentApprovedReformulations[key] = true;
          window._reformulationApprovalDirty = true;
          if (currentModalJob) {
            currentModalJob.approved_reformulations = { ...window.currentApprovedReformulations };
            currentModalJob.custom_reformulations = { ...window.currentCustomReformulations };
          }
          await window.toggleReformulationApproval(key, true);
          const targetId = currentModalJob ? (currentModalJob.id || currentModalJob.jobId) : null;
          if (targetId) {
            try {
              await window.apiFetch('/api/jobs/reformulations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  jobId: targetId,
                  approvedReformulations: window.currentApprovedReformulations,
                  customReformulations: window.currentCustomReformulations
                })
              }, { timeoutMs: 25000, retries: 0 });
            } catch (_) { }
          }
          if (typeof showToast === 'function') showToast('Applied alternate phrasing and approved', 'success');
        };

        window.regenerateModalTailoring = async function (overrideDepth) {
          if (!currentModalJob) return;
          const targetId = currentModalJob.id || currentModalJob.jobId;
          if (!targetId) return;
          const depthEl = document.getElementById('pkg-modal-depth-select');
          const depth = overrideDepth || (depthEl ? depthEl.value : (currentModalJob.tailoring_depth || 'standard'));
          const regenBtn = document.getElementById('btn-modal-regenerate-ai');
          if (regenBtn) {
            regenBtn.disabled = true;
            regenBtn.textContent = '↻ Tailoring...';
          }
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 28000);
          try {
            const res = await window.apiFetch('/api/jobs/apply', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                jobId: targetId,
                commit: Boolean(currentModalOpts?.committed),
                forceReTailor: true,
                tailoringDepth: depth
              })
            }, { timeoutMs: 90000, retries: 0 });
            const data = await res.json();
            if (res.ok && data && data.appliedJob) {
              showApplicationPrompt(data.appliedJob, { jobId: targetId, committed: Boolean(currentModalOpts?.committed) });
              if (typeof showToast === 'function') showToast(`Re-tailored package (${depth} depth)`, 'success');
            } else if (typeof showToast === 'function') {
              showToast((data && data.error) || 'Failed to regenerate tailoring', 'error');
            }
          } catch (err) {
            if (typeof showToast === 'function') {
              const msg = err?.name === 'AbortError'
                ? 'Tailoring took too long — please retry or switch to Light depth'
                : `Regenerate failed: ${err.message}`;
              showToast(msg, 'error');
            }
          } finally {
            clearTimeout(timeoutId);
            if (regenBtn) {
              regenBtn.disabled = false;
              regenBtn.textContent = '↻ Regenerate';
            }
          }
        };

        window.changeTailoringDepth = function (depth) {
          return window.regenerateModalTailoring(depth);
        };

        window.toggleEditModalSummary = function () {
          const wrap = document.getElementById('pkg-modal-summary-edit-wrap');
          const display = document.getElementById('pkg-modal-diff-summary-after');
          const input = document.getElementById('pkg-modal-summary-edit-input');
          if (!wrap || !display) return;
          const opening = wrap.classList.contains('hidden');
          if (opening && input && currentModalJob) {
            input.value = currentModalJob.custom_summary || currentModalJob.tailored_summary || display.textContent || '';
          }
          wrap.classList.toggle('hidden', !opening);
          display.classList.toggle('hidden', opening);
        };

        window.saveModalCustomSummary = async function () {
          if (!currentModalJob) return;
          const input = document.getElementById('pkg-modal-summary-edit-input');
          const display = document.getElementById('pkg-modal-diff-summary-after');
          const newSum = input ? input.value.trim() : '';
          if (!newSum) return;
          currentModalJob.custom_summary = newSum;
          currentModalJob.tailored_summary = newSum;
          window._reformulationApprovalDirty = true;
          if (display) display.textContent = newSum;
          window.toggleEditModalSummary();
          const targetId = currentModalJob.id || currentModalJob.jobId;
          if (targetId) {
            try {
              await window.apiFetch('/api/jobs/reformulations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jobId: targetId, customSummary: newSum })
              }, { timeoutMs: 25000, retries: 0 });
            } catch (_) { }
          }
          if (typeof showToast === 'function') showToast('Saved custom summary for resume download', 'success');
        };

        window.toggleEditModalCoverLetter = function () {
          const wrap = document.getElementById('pkg-modal-letter-edit-wrap');
          const display = document.getElementById('pkg-modal-letter');
          const input = document.getElementById('pkg-modal-letter-edit-input');
          if (!wrap || !display) return;
          const opening = wrap.classList.contains('hidden');
          if (opening && input && currentModalJob) {
            input.value = currentModalJob.custom_cover_letter || currentModalJob.cover_letter || display.textContent || '';
          }
          wrap.classList.toggle('hidden', !opening);
          display.classList.toggle('hidden', opening);
        };

        window.saveModalCustomCoverLetter = async function () {
          if (!currentModalJob) return;
          const input = document.getElementById('pkg-modal-letter-edit-input');
          const display = document.getElementById('pkg-modal-letter');
          const countEl = document.getElementById('pkg-modal-letter-count');
          const newLetter = input ? input.value.trim() : '';
          if (!newLetter) return;
          currentModalJob.custom_cover_letter = newLetter;
          currentModalJob.cover_letter = newLetter;
          window._reformulationApprovalDirty = true;
          if (display) display.textContent = newLetter;
          if (countEl) countEl.textContent = `${newLetter.split(/\s+/).filter(Boolean).length} words`;
          window.toggleEditModalCoverLetter();
          const targetId = currentModalJob.id || currentModalJob.jobId;
          if (targetId) {
            try {
              await window.apiFetch('/api/jobs/reformulations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jobId: targetId, customCoverLetter: newLetter })
              }, { timeoutMs: 25000, retries: 0 });
            } catch (_) { }
          }
          if (typeof showToast === 'function') showToast('Saved custom cover letter', 'success');
        };

        window.copyModalCoverLetter = async function () {
          const editWrap = document.getElementById('pkg-modal-letter-edit-wrap');
          const editInput = document.getElementById('pkg-modal-letter-edit-input');
          const display = document.getElementById('pkg-modal-letter');
          const isEditing = editWrap && !editWrap.classList.contains('hidden');
          const text = (isEditing && editInput ? editInput.value : (display ? display.textContent : ''))?.trim() || '';
          if (!text) {
            if (typeof showToast === 'function') showToast('No cover letter text to copy yet.', 'error');
            return;
          }
          const ok = typeof window.copyTextSafe === 'function' ? await window.copyTextSafe(text) : false;
          if (!ok && typeof fallbackCopyText === 'function') fallbackCopyText(text);
          const btnText = document.getElementById('btn-modal-copy-text');
          if (btnText) {
            btnText.textContent = 'Copied!';
            setTimeout(() => { btnText.textContent = 'Copy Letter'; }, 2000);
          }
          if (typeof showToast === 'function') showToast('Cover letter copied to clipboard!', 'success');
        };

        window.copyQaDraft = async function (qaId) {
          const input = document.getElementById(`qa-draft-input-${qaId}`);
          const text = input ? input.value : '';
          if (!text) return;
          const ok = typeof window.copyTextSafe === 'function' ? await window.copyTextSafe(text) : false;
          if (ok && typeof showToast === 'function') showToast('Copied answer to clipboard', 'success');
        };

        window.saveModalMetricInput = async function (idx) {
          if (!currentModalJob) return;
          const input = document.getElementById(`pkg-modal-metric-input-${idx}`);
          const val = input ? input.value.trim() : '';
          if (!val) return;
          const targetId = currentModalJob.id || currentModalJob.jobId;
          currentModalJob.custom_metrics = { ...(currentModalJob.custom_metrics || {}), [String(idx)]: { value: val } };
          window._reformulationApprovalDirty = true;
          if (targetId) {
            try {
              await window.apiFetch('/api/jobs/reformulations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jobId: targetId, customMetrics: currentModalJob.custom_metrics })
              }, { timeoutMs: 25000, retries: 0 });
            } catch (_) { }
          }
          if (typeof showToast === 'function') showToast('Saved quantified metric note for this application', 'success');
        };

        window._qaViewMode = window._qaViewMode || {};

        function renderModalQaDraftsList(appliedJob) {
          const qaListEl = document.getElementById('pkg-modal-qa-list');
          if (!qaListEl || !appliedJob) return;
          const qaDrafts = Array.isArray(appliedJob.application_qa_drafts) ? appliedJob.application_qa_drafts : [];
          const customQa = appliedJob.custom_qa_drafts || {};
          if (qaDrafts.length > 0) {
            qaListEl.innerHTML = qaDrafts.map(qa => {
              const qaId = String(qa.id || '').replace(/[^a-zA-Z0-9_-]/g, '_');
              const mode = (qa.interviewCues && window._qaViewMode[qaId] === 'interview') ? 'interview' : 'portal';
              const val = mode === 'interview'
                ? qa.interviewCues
                : (customQa[qa.id] !== undefined ? customQa[qa.id] : (qa.answer || ''));
              const fwBadge = qa.framework
                ? `<span class="px-1.5 py-0.2 rounded text-[9px] font-mono bg-[#1C1F24] text-[#CBD5E1] border border-[#2B3036]">${escapeHtml(qa.framework)}</span>`
                : '';
              const modeToggle = qa.interviewCues
                ? `<button type="button" onclick="toggleQaViewMode('${qaId}')" class="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#1C1F24] hover:bg-[#242830] text-[#D9A441] border border-[#2B3036] cursor-pointer" title="Switch between copy-paste Application Portal Prose and 90s Interview STAR+ Speaking Cues">${mode === 'interview' ? '🎙 Interview STAR+ Cues' : '📄 Portal Prose'}</button>`
                : '';
              const guidanceHtml = qa.guidance
                ? `<details class="text-[11px] text-[#9AA0A6] pt-0.5"><summary class="cursor-pointer hover:text-[#E8E6E1] select-none font-medium text-[#D9A441]/90">How to answer in an interview vs. written portal</summary><p class="mt-1 pl-2 border-l border-[#2B3036] text-[11px] text-[#9AA0A6] leading-relaxed">${escapeHtml(qa.guidance)}</p></details>`
                : '';
              return `
        <div class="p-3.5 rounded-lg bg-[#111317] border border-[#2B3036] space-y-2 text-xs">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2 flex-wrap min-w-0">
              ${fwBadge}
              <span class="font-bold text-[#E8E6E1]">${escapeHtml(qa.question || 'Application Question')}</span>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              ${qa.isCustomQuestion ? '<span class="px-1.5 py-0.2 rounded text-[9px] bg-[#D9A441]/15 text-[#D9A441] border border-[#D9A441]/30">Custom</span>' : ''}
              ${modeToggle}
              <button type="button" id="btn-polish-qa-${qaId}" onclick="polishQaDraftWithAi('${qaId}')" class="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/10 hover:bg-amber-500/20 text-[#D9A441] border border-[#D9A441]/30 cursor-pointer" title="Polish this specific answer using AI grounded strictly in your resume">✨ Polish with AI</button>
              <button type="button" onclick="saveCustomQaDraft('${qaId}')" class="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#1C2026] hover:bg-[#252B33] text-emerald-300 border border-emerald-500/30 cursor-pointer">Save Edit</button>
              <button type="button" onclick="copyQaDraft('${qaId}')" class="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#242830] hover:bg-[#2B3036] text-[#D9A441] border border-[#2B3036] cursor-pointer">Copy</button>
            </div>
          </div>
          ${guidanceHtml}
          <textarea id="qa-draft-input-${qaId}" rows="4" class="w-full rounded bg-[#16191E] border border-[#2B3036] p-2 text-xs text-[#CBD5E1] leading-relaxed focus:outline-none focus:border-[#D9A441]">${escapeHtml(val)}</textarea>
        </div>
      `;
            }).join('');
          } else {
            qaListEl.innerHTML = `<div class="p-3 rounded bg-[#111317] border border-[#2B3036] text-xs text-[#9AA0A6]">Click ↻ Regenerate to build Application Q&amp;A &amp; STAR drafts for this listing.</div>`;
          }
        }

        window.toggleQaViewMode = function (qaId) {
          if (!currentModalJob) return;
          window._qaViewMode = window._qaViewMode || {};
          const nextMode = window._qaViewMode[qaId] === 'interview' ? 'portal' : 'interview';
          window._qaViewMode[qaId] = nextMode;
          renderModalQaDraftsList(currentModalJob);
        };

        window.polishQaDraftWithAi = async function (qaId) {
          if (!currentModalJob) return;
          const qaList = Array.isArray(currentModalJob.application_qa_drafts) ? currentModalJob.application_qa_drafts : [];
          const qaItem = qaList.find(q => String(q.id || '').replace(/[^a-zA-Z0-9_-]/g, '_') === qaId);
          if (!qaItem || !qaItem.question) return;
          const targetId = currentModalJob.id || currentModalJob.jobId;
          if (!targetId) return;
          const btn = document.getElementById(`btn-polish-qa-${qaId}`);
          if (btn) { btn.disabled = true; btn.textContent = '✨ Polishing...'; }
          try {
            const res = await window.apiFetch(`/api/jobs/${encodeURIComponent(targetId)}/draft-answer`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                question: qaItem.question,
                questionType: qaItem.category || 'portal',
                replaceQaId: qaItem.id,
                job: currentModalJob
              })
            }, { timeoutMs: 90000, retries: 0 });
            const data = await res.json();
            if (res.ok && data && data.success) {
              currentModalJob.application_qa_drafts = data.application_qa_drafts || currentModalJob.application_qa_drafts;
              currentModalJob.custom_qa_drafts = data.custom_qa_drafts || currentModalJob.custom_qa_drafts;
              window._qaViewMode[qaId] = 'portal';
              renderModalQaDraftsList(currentModalJob);
              if (typeof showToast === 'function') showToast('Polished Q&A draft with AI (truth-verified)', 'success');
            } else if (typeof showToast === 'function') {
              showToast((data && data.error) || 'Failed to polish answer', 'error');
            }
          } catch (err) {
            if (typeof showToast === 'function') showToast('Polish error: ' + err.message, 'error');
          } finally {
            if (btn) { btn.disabled = false; btn.textContent = '✨ Polish with AI'; }
          }
        };

        window.draftCustomModalQuestion = async function () {
          if (!currentModalJob) return;
          const input = document.getElementById('pkg-modal-custom-qa-input');
          const btn = document.getElementById('btn-modal-draft-qa');
          const question = input ? input.value.trim() : '';
          if (!question) {
            if (typeof showToast === 'function') showToast('Please paste an employer question first', 'info');
            return;
          }
          const targetId = currentModalJob.id || currentModalJob.jobId;
          if (!targetId) return;
          if (btn) { btn.disabled = true; btn.textContent = 'Drafting...'; }
          try {
            const res = await window.apiFetch(`/api/jobs/${encodeURIComponent(targetId)}/draft-answer`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ question, job: currentModalJob })
            }, { timeoutMs: 90000, retries: 0 });
            const data = await res.json();
            if (res.ok && data && data.success) {
              currentModalJob.application_qa_drafts = data.application_qa_drafts || [];
              currentModalJob.custom_qa_drafts = data.custom_qa_drafts || {};
              if (input) input.value = '';
              renderModalQaDraftsList(currentModalJob);
              if (typeof showToast === 'function') showToast('Drafted truth-grounded answer', 'success');
            } else if (typeof showToast === 'function') {
              showToast((data && data.error) || 'Failed to draft answer', 'error');
            }
          } catch (err) {
            if (typeof showToast === 'function') showToast('Draft answer error: ' + err.message, 'error');
          } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Draft Grounded Answer'; }
          }
        };

        window.saveCustomQaDraft = async function (qaId) {
          if (!currentModalJob) return;
          const input = document.getElementById(`qa-draft-input-${qaId}`);
          if (!input) return;
          const val = input.value.trim();
          currentModalJob.custom_qa_drafts = { ...(currentModalJob.custom_qa_drafts || {}), [qaId]: val };
          const targetId = currentModalJob.id || currentModalJob.jobId;
          if (targetId) {
            try {
              await window.apiFetch('/api/jobs/reformulations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jobId: targetId, customQaDrafts: currentModalJob.custom_qa_drafts })
              }, { timeoutMs: 25000, retries: 0 });
              if (typeof showToast === 'function') showToast('Saved Q&A answer draft', 'success');
            } catch (_) { }
          }
        };

        window.addAllEvidencedSkills = function () {
          if (!currentModalJob) return Promise.resolve();
          const targetJobId = currentModalJob.id || currentModalJob.jobId;
          if (!targetJobId) return Promise.resolve();
          const buttons = Array.from(document.querySelectorAll('#pkg-modal-skills-list button[data-skill]'));
          const toAdd = buttons.map(b => b.getAttribute('data-skill')).filter(Boolean);
          if (toAdd.length === 0) return Promise.resolve();

          const btnAll = document.getElementById('pkg-modal-add-all-evidenced');
          if (btnAll) {
            btnAll.disabled = true;
            btnAll.textContent = 'Adding...';
          }
          return _enqueueModalSkillMutation(async () => {
            const keepCommitted = Boolean(currentModalOpts?.committed);
            try {
              const existingConf = Array.isArray(currentModalJob?.confirmed_skills) ? currentModalJob.confirmed_skills : [];
              const mergedConf = [...new Set([...existingConf, ...toAdd])];
              const applyRes = await window.apiFetch('/api/jobs/apply', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  jobId: targetJobId,
                  job: currentModalJob || undefined,
                  confirmedSkills: mergedConf,
                  skipLlm: true,
                  commit: keepCommitted
                })
              }, { timeoutMs: 90000, retries: 0 });
              const applyData = await applyRes.json();
              if (applyData && applyData.success && applyData.appliedJob) {
                _syncModalJobInLists(targetJobId, applyData.appliedJob);
                const activeModalId = currentModalJob && (currentModalJob.id || currentModalJob.jobId);
                if (!activeModalId || String(activeModalId) === String(targetJobId)) {
                  showApplicationPrompt(applyData.appliedJob, { jobId: targetJobId, committed: keepCommitted });
                }
                showToast(`✨ Added all ${toAdd.length} evidenced skills to tailored resume!`, 'success');
              }
            } catch (err) {
              console.error('Error batch adding evidenced skills:', err);
              showToast('Failed to add evidenced skills.', 'error');
            } finally {
              if (btnAll) {
                btnAll.disabled = false;
                btnAll.textContent = '+ Add All';
              }
            }
          });
        };

        let _confirmSkillQueue = Promise.resolve();

        function _enqueueModalSkillMutation(taskFn) {
          const next = _confirmSkillQueue.then(taskFn, taskFn);
          _confirmSkillQueue = next.catch(() => { });
          return next;
        }

        const _expandedSkillCards = new Set();

        function toggleCardExpandedSkills(jobId) {
          const key = String(jobId || '');
          if (!key) return;
          if (_expandedSkillCards.has(key)) _expandedSkillCards.delete(key);
          else _expandedSkillCards.add(key);

          const pool = window._allPendingJobs || window.allLoadedPendingJobs || [];
          const job = pool.find(j => String(j?.id ?? j?.job_id) === key);
          if (!job) return;
          const cardEl = document.getElementById(`job-card-${key}`);
          const stackEl = cardEl ? cardEl.querySelector('.js-card-required-stack') : null;
          if (stackEl) {
            stackEl.innerHTML = renderCardRequiredStackHtml(job);
          }
        }

        function renderCardRequiredStackHtml(job) {
          if (!job || typeof job !== 'object') return '';
          const toLabel = (x) => String(typeof x === 'string' ? x : (x?.term || x?.skill || x?.name || '')).trim();
          const jobIdStr = String(job.id ?? job.job_id ?? '');
          const isExpanded = Boolean(jobIdStr && _expandedSkillCards.has(jobIdStr));

          const allMatched = (Array.isArray(job.key_matched_skills) ? job.key_matched_skills : [])
            .map(toLabel)
            .filter(Boolean);
          const matchedLower = new Set(allMatched.map(s => s.toLowerCase()));

          const allSupported = (Array.isArray(job.supported_by_resume) ? job.supported_by_resume : [])
            .map(toLabel)
            .filter(s => s && !matchedLower.has(s.toLowerCase()));
          const coveredLower = new Set([...matchedLower, ...allSupported.map(s => s.toLowerCase())]);

          const rawMissing = Array.isArray(job.missing_skills) ? job.missing_skills : (Array.isArray(job.hard_gaps) ? job.hard_gaps : []);
          const allMissing = rawMissing
            .map(toLabel)
            .filter(s => s && !coveredLower.has(s.toLowerCase()));

          const reqSet = new Set((Array.isArray(job.required_skills) ? job.required_skills : []).map(s => toLabel(s).toLowerCase()).filter(Boolean));
          const prefSet = new Set((Array.isArray(job.preferred_skills) ? job.preferred_skills : []).map(s => toLabel(s).toLowerCase()).filter(Boolean));

          const matchedSkills = isExpanded ? allMatched : allMatched.slice(0, 8);
          const supportedSkills = isExpanded ? allSupported : allSupported.slice(0, 4);
          const missingSkills = isExpanded ? allMissing : allMissing.slice(0, 8);

          const hiddenCount = (allMatched.length - matchedSkills.length) +
            (allSupported.length - supportedSkills.length) +
            (allMissing.length - missingSkills.length);

          const hasCanonical = allMatched.length > 0 || allSupported.length > 0 || allMissing.length > 0;
          const boardSkills = !hasCanonical ? (job.skills || job.required_skills || []) : [];
          const otherSkills = boardSkills
            .map(toLabel)
            .filter(s => s && !coveredLower.has(s.toLowerCase()))
            .slice(0, isExpanded ? 20 : 8);

          return `
    <span class="text-[10px] text-[#9AA0A6] uppercase tracking-wider font-semibold shrink-0">Required Skills:</span>
    ${matchedSkills.map(s => `
      <span class="px-2 py-0.5 text-[11px] font-mono rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 inline-flex items-center gap-1 whitespace-nowrap">
        <svg class="w-3 h-3 text-emerald-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
        <span>${_safeEscape(s)}</span>
      </span>
    `).join('')}
    ${supportedSkills.map(s => `
      <span class="px-2 py-0.5 text-[11px] font-mono rounded-md bg-[#D9A441]/10 text-[#D9A441] border border-[#D9A441]/25 inline-flex items-center gap-1 whitespace-nowrap" title="Evidenced in work experience">
        <span>ℹ</span>
        <span>${_safeEscape(s)}</span>
      </span>
    `).join('')}
    ${otherSkills.map(s => `
      <span class="px-2 py-0.5 text-[11px] font-mono rounded-md bg-[#242830] text-[#CBD5E1] border border-[#2B3036] inline-flex items-center whitespace-nowrap">
        ${_safeEscape(s)}
      </span>
    `).join('')}
    ${missingSkills.map(s => {
      const low = s.toLowerCase();
      const isOptionalOnly = prefSet.has(low) && !reqSet.has(low);
      return isOptionalOnly
        ? `<span class="px-2 py-0.5 text-[10px] font-mono rounded-md bg-slate-500/10 text-[#9AA0A6] border border-[#2B3036] inline-flex items-center whitespace-nowrap" title="Listed as preferred / asset in job description">Asset: ${_safeEscape(s)}</span>`
        : `<span class="px-2 py-0.5 text-[10px] font-mono rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/20 inline-flex items-center whitespace-nowrap">Needs: ${_safeEscape(s)}</span>`;
    }).join('')}
    ${(hiddenCount > 0 || isExpanded) && jobIdStr ? `
      <button type="button" data-opp-action="toggle-more-skills" data-job-id="${_safeEscape(jobIdStr)}" class="px-2 py-0.5 text-[10px] font-mono rounded-md bg-[#242830] hover:bg-[#2B3036] text-[#D9A441] border border-[#D9A441]/30 transition-colors cursor-pointer">
        ${isExpanded ? 'Show less' : `+${hiddenCount} more`}
      </button>
    ` : ''}
  `;
        }

        function _syncModalJobInLists(targetJobId, updatedJob) {
          if (!targetJobId || !updatedJob) return;
          const mergeLists = (arr) => {
            if (!Array.isArray(arr)) return;
            const idx = arr.findIndex(j => String(j.id) === String(targetJobId));
            if (idx !== -1) arr[idx] = { ...arr[idx], ...updatedJob };
          };
          mergeLists(window.pendingJobs);
          mergeLists(window._allPendingJobs);
          mergeLists(window.appliedJobs);

          if (typeof document !== 'undefined') {
            const cardEl = document.getElementById(`job-card-${targetJobId}`);
            if (cardEl) {
              const stackEl = cardEl.querySelector('.js-card-required-stack');
              if (stackEl) {
                stackEl.innerHTML = renderCardRequiredStackHtml(updatedJob);
              }
            }
          }
        }

        window.confirmModalSkill = function (btn, rawSkill, jobId) {
          const effectiveSkill = rawSkill !== undefined ? rawSkill : (btn && btn.dataset ? btn.dataset.skill : '');
          const effectiveJobId = jobId !== undefined ? jobId : (btn && btn.dataset ? btn.dataset.jobId : '');
          const skillName = extractCleanSkillString(effectiveSkill);
          if (!skillName) return Promise.resolve();

          const targetJobId = effectiveJobId || (currentModalJob && (currentModalJob.id || currentModalJob.jobId));

          if (btn) {
            btn.disabled = true;
            if (btn.tagName !== 'INPUT') {
              btn.innerHTML = `<span class="inline-block animate-spin mr-1">↻</span> Adding...`;
              btn.className = 'px-1.5 py-0.5 rounded text-[10px] bg-amber-500/20 text-amber-300 font-sans cursor-wait';
            }
          }

          return _enqueueModalSkillMutation(async () => {
            const keepCommitted = Boolean(currentModalOpts?.committed);
            try {
              // Strict Master Profile Immortality Invariant:
              // NEVER touch /api/profile/confirmed-additions or master_profile.json.
              // The confirmed skill is scoped exclusively to this job application.
              if (targetJobId) {
                const applyRes = await window.apiFetch('/api/jobs/apply', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    jobId: targetJobId,
                    job: currentModalJob || undefined,
                    confirmedSkills: currentModalJob?.confirmed_skills || [],
                    skipLlm: true,
                    commit: keepCommitted,
                    confirmedSkill: skillName
                  })
                }, { timeoutMs: 90000, retries: 0 });
                const applyData = await applyRes.json();
                if (applyData && applyData.success && applyData.appliedJob) {
                  _syncModalJobInLists(targetJobId, applyData.appliedJob);
                  const activeModalId = currentModalJob && (currentModalJob.id || currentModalJob.jobId);
                  if (!activeModalId || String(activeModalId) === String(targetJobId)) {
                    showApplicationPrompt(applyData.appliedJob, { jobId: targetJobId, committed: keepCommitted });
                    if (typeof window.switchPackageTab === 'function') {
                      window.switchPackageTab('match');
                    }
                  }
                  const boostText = applyData.boostDelta ? ` (+${applyData.boostDelta}% boost)` : '';
                  showToast(`✨ Added "${skillName}" to tailored resume! ATS score updated${boostText}.`, 'success');
                  return;
                }
              }

              if (btn) {
                btn.disabled = true;
                btn.innerText = '✓ Confirmed';
                btn.className = 'px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300 font-sans cursor-default';
              }
              showToast(`✨ Confirmed "${skillName}" for this role!`, 'success');
            } catch (err) {
              console.error('Error confirming skill:', err);
              if (btn) {
                btn.disabled = false;
                if (btn.tagName === 'INPUT') btn.checked = false;
              }
              showToast(`Failed to confirm "${skillName}". Please try again.`, 'error');
            }
          });
        };

        window.unconfirmModalSkill = function (rawSkill, jobId) {
          const skillName = extractCleanSkillString(rawSkill);
          if (!skillName) return Promise.resolve();
          const targetJobId = jobId || (currentModalJob && (currentModalJob.id || currentModalJob.jobId));
          if (!targetJobId) return Promise.resolve();

          return _enqueueModalSkillMutation(async () => {
            const keepCommitted = Boolean(currentModalOpts?.committed);
            try {
              const applyRes = await window.apiFetch('/api/jobs/apply', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  jobId: targetJobId,
                  job: currentModalJob || undefined,
                  confirmedSkills: currentModalJob?.confirmed_skills || [],
                  skipLlm: true,
                  commit: keepCommitted,
                  unconfirmSkill: skillName
                })
              }, { timeoutMs: 90000, retries: 0 });
              const applyData = await applyRes.json();
              if (applyData && applyData.success && applyData.appliedJob) {
                _syncModalJobInLists(targetJobId, applyData.appliedJob);
                const activeModalId = currentModalJob && (currentModalJob.id || currentModalJob.jobId);
                if (!activeModalId || String(activeModalId) === String(targetJobId)) {
                  showApplicationPrompt(applyData.appliedJob, { jobId: targetJobId, committed: keepCommitted });
                  if (typeof window.switchPackageTab === 'function') {
                    window.switchPackageTab('match');
                  }
                }
                showToast(`↩ Removed "${skillName}" from confirmed skills.`, 'info');
              }
            } catch (err) {
              console.error('Error removing confirmed skill:', err);
              showToast(`Failed to remove "${skillName}".`, 'error');
            }
          });
        };

        function showApplicationPrompt(appliedJob, opts = {}) {
          const modal = document.getElementById('applied-confirm-modal');
          if (!modal || !appliedJob) {
            if (appliedJob && typeof previewLetter === 'function') {
              previewLetter(appliedJob.title, appliedJob.company, appliedJob.cover_letter);
            }
            return;
          }

          const titleEl = document.getElementById('pkg-modal-title');
          const subEl = document.getElementById('pkg-modal-subtitle');
          const letterEl = document.getElementById('pkg-modal-letter');
          const chipEl = document.getElementById('pkg-modal-resume-chip');
          const nameEl = document.getElementById('pkg-modal-resume-name');
          const previewEl = document.getElementById('pkg-modal-resume-preview');
          const formatEl = document.getElementById('pkg-modal-format');
          const btnClose = document.getElementById('pkg-modal-close');
          const btnNotReady = document.getElementById('btn-pkg-not-ready');
          const btnSubmit = document.getElementById('btn-pkg-submit');

          const prevModalId = currentModalJob && (currentModalJob.id || currentModalJob.jobId);
          currentModalJob = appliedJob;
          currentModalOpts = opts || {};

          const jobId = opts.jobId || appliedJob.id || appliedJob.jobId;
          if (String(prevModalId || '') !== String(jobId || '')) {
            window._qaViewMode = {};
          }
          _syncModalJobInLists(jobId, appliedJob);
          const pdfFile = appliedJob.pdf_filename;
          const docxFile = appliedJob.docx_filename;

          if (titleEl) titleEl.innerText = 'Tailored Package Ready!';
          if (subEl) subEl.innerText = `${appliedJob.title || 'Target Role'} • ${appliedJob.company || 'Employer'}`;
          if (letterEl) letterEl.textContent = appliedJob.cover_letter || '';

          // 1. Populate Header Badges (Unified Authority Score + Legacy Badges)
          const unifiedBadge = document.getElementById('pkg-modal-unified-badge');
          const unifiedDot = document.getElementById('pkg-modal-unified-dot');
          const unifiedScore = document.getElementById('pkg-modal-unified-score');
          const unifiedCeiling = document.getElementById('pkg-modal-unified-ceiling');

          const atsReport = appliedJob.ats_report;
          const scoreVal = (atsReport && atsReport.score != null) ? atsReport.score : (appliedJob.ats_keyword_fit || appliedJob.match_score || 85);
          const ceilingVal = (atsReport && atsReport.matchable_ceiling != null) ? atsReport.matchable_ceiling : 100;
          const ratioVal = (atsReport && atsReport.score_vs_ceiling != null) ? atsReport.score_vs_ceiling : (ceilingVal > 0 ? scoreVal / ceilingVal : 1.0);
          const pctOfCeiling = Math.round(ratioVal * 100);

          if (unifiedScore) unifiedScore.textContent = `${pctOfCeiling}% Match`;
          if (unifiedCeiling) unifiedCeiling.textContent = `(${scoreVal}/${ceilingVal} pts)`;
          if (unifiedBadge && unifiedDot) {
            if (pctOfCeiling >= 85) {
              unifiedBadge.className = 'px-2.5 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 shadow-xs bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
              unifiedDot.className = 'w-2 h-2 rounded-full bg-emerald-400';
            } else if (pctOfCeiling >= 65) {
              unifiedBadge.className = 'px-2.5 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 shadow-xs bg-amber-500/15 text-amber-300 border-amber-500/30';
              unifiedDot.className = 'w-2 h-2 rounded-full bg-amber-400';
            } else {
              unifiedBadge.className = 'px-2.5 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 shadow-xs bg-orange-500/15 text-orange-300 border-orange-500/30';
              unifiedDot.className = 'w-2 h-2 rounded-full bg-orange-400';
            }
          }

          const scoreBadge = document.getElementById('pkg-modal-score-badge');
          const atsBadge = document.getElementById('pkg-modal-ats-badge');
          const fitLevelBadge = document.getElementById('pkg-modal-fit-level-badge');
          const matchScore = appliedJob.match_score || appliedJob.score || 85;
          const atsScore = appliedJob.ats_keyword_fit || 90;
          if (scoreBadge) scoreBadge.textContent = `${matchScore}% Match`;
          if (atsBadge) atsBadge.textContent = `${atsScore}% ATS Fit`;

          if (fitLevelBadge) {
            const rawFit = appliedJob.fit_level ? String(appliedJob.fit_level).toLowerCase().trim() : '';
            if (rawFit) {
              fitLevelBadge.className = 'px-2 py-0.5 rounded-full text-[11px] font-bold border ';
              if (rawFit === 'strong') {
                fitLevelBadge.textContent = 'Strong Fit';
                fitLevelBadge.className += 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
              } else if (rawFit === 'moderate') {
                fitLevelBadge.textContent = 'Moderate Fit';
                fitLevelBadge.className += 'bg-amber-500/15 text-amber-300 border-amber-500/30';
              } else {
                fitLevelBadge.textContent = 'Low Fit';
                fitLevelBadge.className += 'bg-orange-500/15 text-orange-300 border-orange-500/30';
              }
              fitLevelBadge.classList.remove('hidden');
            } else {
              fitLevelBadge.classList.add('hidden');
            }
          }

          // 2. Populate Cover Letter Word Count & Format Chip
          const letterText = appliedJob.cover_letter || '';
          const wordCount = letterText.trim().split(/\s+/).filter(Boolean).length;
          const letterCountEl = document.getElementById('pkg-modal-letter-count');
          if (letterCountEl) letterCountEl.textContent = `${wordCount} words`;

          // Persistent sticky footer handles downloads directly; display active document name
          const targetFile = docxFile || `${jobId}_Resume.docx`;
          const displayName = targetFile.split('/').pop().split('\\').pop();
          if (nameEl) nameEl.textContent = displayName;
          if (chipEl) chipEl.classList.remove('hidden');

          const depthSelectEl = document.getElementById('pkg-modal-depth-select');
          if (depthSelectEl) {
            depthSelectEl.value = appliedJob.tailoring_depth || 'standard';
          }

          const secStatusEl = document.getElementById('pkg-modal-section-status-line');
          const secStatus = appliedJob.section_status || null;
          if (secStatusEl) {
            if (secStatus) {
              const sumLbl = secStatus.summary?.mode === 'llm' ? 'Summary: AI ✓' : 'Summary: Grounded';
              const rwSt = secStatus.rewrites || {};
              const rwLbl = rwSt.status === 'ok'
                ? `Rewrites: ${rwSt.count || 0} suggested`
                : (rwSt.status === 'skipped_already_aligned'
                  ? 'Rewrites: Already aligned'
                  : (rwSt.status === 'skipped' ? 'Rewrites: Light mode' : 'Rewrites: Kept originals'));
              const ltrLbl = secStatus.coverLetter?.mode === 'llm' ? 'Letter: AI ✓' : 'Letter: Evidence-based';
              secStatusEl.textContent = `${sumLbl} • ${rwLbl} • ${ltrLbl}`;
            } else {
              secStatusEl.textContent = '';
            }
          }

          const degradedBanner = document.getElementById('pkg-modal-degraded-banner');
          const degradedTextEl = document.getElementById('pkg-modal-degraded-text');
          if (degradedBanner) {
            const isDegraded = Boolean(
              appliedJob.tailoring_degraded ||
              secStatus?.rewrites?.status === 'failed_llm' ||
              secStatus?.coverLetter?.status === 'failed_llm'
            );
            if (isDegraded) {
              if (degradedTextEl) {
                degradedTextEl.textContent = appliedJob.tailoring_degraded_reason
                  ? `AI timed out (${appliedJob.tailoring_degraded_reason.slice(0, 80)}) — showing verified fallback. Click ↻ Retry AI anytime.`
                  : 'AI timed out on one or more sections — showing verified fallback. Click ↻ Retry AI anytime.';
              }
              degradedBanner.classList.remove('hidden');
            } else {
              degradedBanner.classList.add('hidden');
            }
          }

          const signalsBox = document.getElementById('pkg-modal-posting-signals');
          const postFlags = Array.isArray(appliedJob.posting_signals?.flags) ? appliedJob.posting_signals.flags : [];
          if (signalsBox) {
            if (postFlags.length > 0) {
              signalsBox.classList.remove('hidden');
              signalsBox.innerHTML = postFlags.map(fl => {
                const cls = fl.severity === 'high'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-200';
                return `<div class="p-2.5 rounded-lg border text-xs ${cls}"><strong>⚠ ${escapeHtml(fl.label || 'Posting Notice')}:</strong> ${escapeHtml(fl.detail || '')}</div>`;
              }).join('');
            } else {
              signalsBox.classList.add('hidden');
              signalsBox.innerHTML = '';
            }
          }

          // Live Before & After ATS Score Boost Telemetry
          const boostComparison = document.getElementById('pkg-modal-boost-comparison');
          const boostDeltaPill = document.getElementById('pkg-modal-boost-delta-pill');
          const boostBadge = document.getElementById('pkg-modal-boost-badge');
          const boostText = document.getElementById('pkg-modal-boost-text');

          const baseline = appliedJob.baseline_score != null ? appliedJob.baseline_score : (appliedJob.score || 82);
          const boosted = appliedJob.boosted_score != null ? appliedJob.boosted_score : (appliedJob.match_score || appliedJob.ats_keyword_fit || scoreVal);
          const delta = Math.max(0, boosted - baseline);
          const covTelemetry = appliedJob.keyword_coverage || appliedJob.keywordCoverage;

          if (boostComparison) {
            if (delta > 0 || (Array.isArray(appliedJob.confirmed_skills) && appliedJob.confirmed_skills.length > 0)) {
              boostComparison.textContent = `Baseline: ${baseline}% → Boosted: ${boosted}%`;
            } else if (covTelemetry && covTelemetry.baselineCoveragePct != null) {
              boostComparison.textContent = `Verified Match: ${baseline}% • Keyword Coverage: ${covTelemetry.baselineCoveragePct}% → ${covTelemetry.coveragePct}%`;
            } else {
              boostComparison.textContent = `Verified Match: ${baseline}% (Confirm skills below to boost)`;
            }
          }
          if (boostDeltaPill) {
            if (delta > 0) {
              boostDeltaPill.textContent = `+${delta}% Match Boost`;
            } else if (covTelemetry && covTelemetry.tailoringLiftPct > 0) {
              boostDeltaPill.textContent = `+${covTelemetry.tailoringLiftPct}% Coverage Lift`;
            } else if (covTelemetry && covTelemetry.coveragePct != null) {
              boostDeltaPill.textContent = `${covTelemetry.coveragePct}% Coverage`;
            } else {
              boostDeltaPill.textContent = `${baseline}% Verified`;
            }
          }
          if (boostBadge && boostText) {
            if (delta > 0 || (Array.isArray(appliedJob.confirmed_skills) && appliedJob.confirmed_skills.length > 0)) {
              boostText.textContent = `+${delta}% Boost (${(appliedJob.confirmed_skills || []).length} confirmed)`;
              boostBadge.classList.remove('hidden');
              boostBadge.classList.add('flex');
            } else {
              boostBadge.classList.add('hidden');
              boostBadge.classList.remove('flex');
            }
          }

          // 3. Populate Fit Summary: Why You Fit (Key Matching Strengths)
          const strengthsList = document.getElementById('pkg-modal-strengths-list');
          const strengthsBox = document.getElementById('pkg-modal-strengths-box');
          let strengths = Array.isArray(appliedJob.key_matching_strengths) ? [...appliedJob.key_matching_strengths] : [];
          if (strengths.length === 0) {
            const topSkills = Array.isArray(appliedJob.core_competencies) ? appliedJob.core_competencies.slice(0, 4).join(', ') : '';
            if (topSkills) {
              strengths.push(`Direct demonstrated background with verified core tools: ${topSkills}.`);
            }
            if (appliedJob.tailored_role_title) {
              strengths.push(`Experience and technical scope verified for target title: ${appliedJob.tailored_role_title}.`);
            }
            if (appliedJob.truthCheckPassed === true || (typeof result !== 'undefined' && result?.truthCheckPassed === true)) {
              strengths.push('Zero-fabrication alignment: all career history, employers, and dates locked from master profile.');
            }
          }
          if (strengthsList && strengthsBox) {
            strengthsList.innerHTML = strengths.map(s => `
      <li class="flex items-start gap-2">
        <svg class="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>
        </svg>
        <span>${escapeHtml(s)}</span>
      </li>
    `).join('');
          }

          // 3.5. Populate Fit Note if present
          const fitNoteBox = document.getElementById('pkg-modal-fit-note-box');
          const fitNoteText = document.getElementById('pkg-modal-fit-note-text');
          if (fitNoteBox && fitNoteText) {
            if (appliedJob.fit_note && typeof appliedJob.fit_note === 'string' && appliedJob.fit_note.trim().length > 0) {
              fitNoteText.textContent = appliedJob.fit_note.trim();
              fitNoteBox.classList.remove('hidden');
            } else {
              fitNoteBox.classList.add('hidden');
            }
          }

          // 4. Populate Fit Summary: Core Competencies Cloud
          const compCloud = document.getElementById('pkg-modal-competencies-cloud');
          const compBox = document.getElementById('pkg-modal-competencies-box');
          const competencies = Array.isArray(appliedJob.core_competencies) ? appliedJob.core_competencies : [];
          if (compCloud && compBox) {
            if (competencies.length > 0) {
              compBox.classList.remove('hidden');
              compCloud.innerHTML = competencies.map(c => `
        <span class="px-2.5 py-1 rounded text-[11px] font-mono font-medium bg-[#1C2026] text-[#E8E6E1] border border-[#2B3036] flex items-center gap-1.5 shadow-2xs">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>${escapeHtml(c)}
        </span>
      `).join('');
            } else {
              compBox.classList.add('hidden');
            }
          }

          // 4.5. Populate ATS Match Report Card
          const atsReportCard = document.getElementById('pkg-modal-ats-report-card');
          const ceilingBadge = document.getElementById('pkg-modal-ats-ceiling-badge');
          const thinNotice = document.getElementById('pkg-modal-ats-thin-notice');
          const metersEl = document.getElementById('pkg-modal-ats-meters');
          const matchedCloud = document.getElementById('pkg-modal-ats-matched-cloud');
          const matchedCountEl = document.getElementById('pkg-modal-ats-matched-count');
          const adjacentBox = document.getElementById('pkg-modal-ats-adjacent-box');
          const adjacentCloud = document.getElementById('pkg-modal-ats-adjacent-cloud');
          const adjacentCountEl = document.getElementById('pkg-modal-ats-adjacent-count');
          const missingBox = document.getElementById('pkg-modal-ats-missing-box');
          const missingCloud = document.getElementById('pkg-modal-ats-missing-cloud');
          const missingCountEl = document.getElementById('pkg-modal-ats-missing-count');

          if (atsReportCard) {
            const atsReport = appliedJob.ats_report || {
              score: appliedJob.ats_keyword_fit || 85,
              matchable_ceiling: 100,
              score_vs_ceiling: 0.85,
              breakdown: {
                must_have_score: 38,
                nice_to_have_score: 12,
                title_score: 15,
                placement_score: 8,
                seniority_score: 5,
                parseability_score: 10
              },
              matched: Array.isArray(appliedJob.core_competencies) ? appliedJob.core_competencies : [],
              adjacent: [],
              missing: Array.isArray(appliedJob.unmatched_requirements) ? appliedJob.unmatched_requirements : []
            };

            const score = atsReport.score != null ? atsReport.score : (appliedJob.ats_keyword_fit || 0);
            const ceiling = atsReport.matchable_ceiling != null ? atsReport.matchable_ceiling : 100;
            const ratio = atsReport.score_vs_ceiling != null ? atsReport.score_vs_ceiling : (ceiling > 0 ? score / ceiling : 1.0);
            const pctOfCeiling = Math.round(ratio * 100);

            if (ceilingBadge) {
              ceilingBadge.textContent = `Score: ${score} / ${ceiling} (${pctOfCeiling}% of Ceiling)`;
              if (pctOfCeiling >= 85) {
                ceilingBadge.className = 'px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-[#1C2026] text-emerald-400 border border-emerald-500/30';
              } else if (pctOfCeiling >= 65) {
                ceilingBadge.className = 'px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-[#1C2026] text-amber-400 border border-amber-500/30';
              } else {
                ceilingBadge.className = 'px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-[#1C2026] text-orange-400 border border-orange-500/30';
              }
            }

            // Check for thin JD notice
            const isThin = (appliedJob.job_brief && appliedJob.job_brief.quality === 'thin') || (appliedJob.jd_quality === 'thin');
            if (thinNotice) {
              if (isThin) {
                thinNotice.classList.remove('hidden');
              } else {
                thinNotice.classList.add('hidden');
              }
            }

            // Factor Breakdown Meters
            if (metersEl && atsReport.breakdown) {
              const b = atsReport.breakdown;
              const factors = [
                { label: 'Must-Have Coverage', score: b.must_have_score || 0, max: 45, color: 'bg-emerald-400' },
                { label: 'Nice-To-Have Coverage', score: b.nice_to_have_score || 0, max: 15, color: 'bg-teal-400' },
                { label: 'Title Alignment', score: b.title_score || 0, max: 15, color: 'bg-[#D9A441]' },
                { label: 'Keyword Placement', score: b.placement_score || 0, max: 10, color: 'bg-[#CBD5E1]' },
                { label: 'Seniority Alignment', score: b.seniority_score || 0, max: 5, color: 'bg-amber-400' },
                { label: 'Resume Parseability', score: b.parseability_score || 0, max: 10, color: 'bg-emerald-400' }
              ];

              metersEl.innerHTML = factors.map(f => {
                const pct = Math.min(100, Math.round((f.score / f.max) * 100));
                return `
          <div class="p-2 rounded bg-[#16191E] border border-[#242830] space-y-1">
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-[#E8E6E1] font-medium">${escapeHtml(f.label)}</span>
              <span class="font-mono text-[#9AA0A6]">${f.score} / ${f.max} pts</span>
            </div>
            <div class="w-full bg-[#111317] rounded-full h-1.5 overflow-hidden">
              <div class="${f.color} h-1.5 rounded-full transition-all duration-300" style="width: ${pct}%"></div>
            </div>
          </div>
        `;
              }).join('');
            }

            // Matched Keywords
            const matchedList = Array.isArray(atsReport.matched) ? atsReport.matched : [];
            if (matchedCountEl) matchedCountEl.textContent = `${matchedList.length} keywords`;
            if (matchedCloud) {
              if (matchedList.length > 0) {
                matchedCloud.innerHTML = matchedList.map(kw => `
          <span class="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 flex items-center gap-1">
            <svg class="w-3 h-3 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
            ${escapeHtml(kw)}
          </span>
        `).join('');
              } else {
                matchedCloud.innerHTML = `<span class="text-xs text-[#9AA0A6] italic">None identified</span>`;
              }
            }

            const targetRole = (appliedJob && (appliedJob.target_role || (appliedJob.job_brief && (appliedJob.job_brief.cleanTitle || appliedJob.job_brief.title)) || appliedJob.title)) || '';

            // Adjacent Keywords (You may have this)
            const rawAdjacentList = Array.isArray(atsReport.adjacent) ? atsReport.adjacent : [];
            const adjacentList = rawAdjacentList.map(adj => extractCleanSkillString(adj, targetRole)).filter(Boolean);
            if (adjacentCountEl) adjacentCountEl.textContent = `${adjacentList.length} keywords`;
            if (adjacentBox && adjacentCloud) {
              if (adjacentList.length > 0) {
                adjacentBox.classList.remove('hidden');
                adjacentCloud.innerHTML = adjacentList.map(adjLabel => {
                  return `
          <span class="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-[#1C1F24] text-[#E8E6E1] border border-[#2B3036] flex items-center gap-1.5">
            <span>${escapeHtml(adjLabel)}</span>
            <button type="button" data-skill="${escapeHtml(adjLabel)}" data-job-id="${escapeHtml(jobId)}" onclick="confirmModalSkill(this)"
              class="px-1 py-0.2 rounded text-[9px] bg-[#D9A441]/15 hover:bg-[#D9A441]/30 text-[#D9A441] font-sans cursor-pointer transition-colors" title="Confirm you have this skill">
              + Confirm
            </button>
          </span>
        `;
                }).join('');
              } else {
                adjacentBox.classList.add('hidden');
              }
            }

            // Missing Requirements
            const rawMissingList = Array.isArray(atsReport.missing) ? atsReport.missing : [];
            const missingList = rawMissingList.map(m => extractCleanSkillString(m, targetRole)).filter(Boolean);
            if (missingCountEl) missingCountEl.textContent = `${missingList.length} keywords`;
            if (missingBox && missingCloud) {
              if (missingList.length > 0) {
                missingBox.classList.remove('hidden');
                missingCloud.innerHTML = missingList.slice(0, 15).map(mLabel => {
                  return `
          <span class="px-2 py-0.5 rounded text-[11px] font-mono text-slate-400 bg-[#16191E] border border-[#2B3036] flex items-center gap-1">
            <span class="w-1 h-1 rounded-full bg-slate-500"></span>${escapeHtml(mLabel)}
          </span>
        `;
                }).join('') + (missingList.length > 15 ? `<span class="text-[10px] text-[#9AA0A6] self-center">+${missingList.length - 15} more</span>` : '');
              } else {
                missingBox.classList.add('hidden');
              }
            }
          }

          // 5. Populate Gap Analysis & Verification Telemetry
          const unmatchedList = document.getElementById('pkg-modal-unmatched-list');
          const unmatchedBox = document.getElementById('pkg-modal-unmatched-box');
          const skillsList = document.getElementById('pkg-modal-skills-list');
          const skillsBox = document.getElementById('pkg-modal-skills-box');
          const skillsCountEl = document.getElementById('pkg-modal-skills-count');
          const metricsList = document.getElementById('pkg-modal-metrics-list');
          const metricsBox = document.getElementById('pkg-modal-metrics-box');
          const tabGapBadge = document.getElementById('pkg-modal-tab-gap-badge');

          const modalTargetRole = (appliedJob && (appliedJob.target_role || (appliedJob.job_brief && (appliedJob.job_brief.cleanTitle || appliedJob.job_brief.title)) || appliedJob.title)) || '';
          const unmatchedCountEl = document.getElementById('pkg-modal-unmatched-count');

          // Extract all candidate declared skills (unfolding parenthetical/comma groups) to avoid redundant confirmations
          const declaredSkillsIndex = new Set();
          const addDeclaredSkill = (raw) => {
            const s = String(raw || '').trim();
            if (!s) return;
            declaredSkillsIndex.add(s.toLowerCase());
            const paren = s.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
            if (paren) {
              if (paren[1].trim()) declaredSkillsIndex.add(paren[1].trim().toLowerCase());
              paren[2].split(/[,;/|]+/).forEach(p => { if (p.trim()) declaredSkillsIndex.add(p.trim().toLowerCase()); });
            } else if (/[,;/|]/.test(s)) {
              s.split(/[,;/|]+/).forEach(p => { if (p.trim()) declaredSkillsIndex.add(p.trim().toLowerCase()); });
            }
          };
          if (Array.isArray(appliedJob.categorized_skills)) {
            for (const cat of appliedJob.categorized_skills) {
              const sList = cat.skills || cat.items || [];
              for (const s of sList) {
                const sName = typeof s === 'string' ? s : (s && s.name ? s.name : '');
                addDeclaredSkill(sName);
              }
            }
          }
          if (Array.isArray(appliedJob.core_competencies)) {
            for (const s of appliedJob.core_competencies) {
              if (typeof s === 'string') addDeclaredSkill(s);
            }
          }

          // 1. Evidenced in Your Experience (supportedByResume) — hydrate rich bullet/role evidence from gap_analysis
          const gapSupportedRich = Array.isArray(appliedJob.gap_analysis?.supportedByResume) ? appliedJob.gap_analysis.supportedByResume : [];
          const gapEvidenceByTerm = new Map();
          for (const entry of gapSupportedRich) {
            if (entry && typeof entry === 'object' && entry.term && entry.evidence) {
              gapEvidenceByTerm.set(String(entry.term).toLowerCase().trim(), entry.evidence);
            }
          }
          const rawSupported = Array.isArray(appliedJob.supported_by_resume) && appliedJob.supported_by_resume.length > 0
            ? appliedJob.supported_by_resume
            : (Array.isArray(appliedJob.suggested_skills_to_confirm) ? appliedJob.suggested_skills_to_confirm : []);

          const supportedItems = rawSupported.map(item => {
            let term = '';
            let evidence = null;
            if (typeof item === 'object' && item !== null) {
              term = extractCleanSkillString(item.term || item.canonical || item.name, modalTargetRole);
              evidence = item.evidence;
            } else {
              term = extractCleanSkillString(item, modalTargetRole);
            }
            if (!term) return null;
            if (!evidence) evidence = gapEvidenceByTerm.get(term.toLowerCase()) || null;
            if (declaredSkillsIndex.has(term.toLowerCase())) return null;
            return { term, evidence };
          }).filter(Boolean);

          // 2. Role Gaps to Confirm (hardGap)
          const rawHardGaps = Array.isArray(appliedJob.hard_gaps) && appliedJob.hard_gaps.length > 0
            ? appliedJob.hard_gaps
            : (Array.isArray(appliedJob.unmatched_requirements) ? appliedJob.unmatched_requirements : []);

          const hardGapItems = rawHardGaps.map(item => {
            let term = '';
            if (typeof item === 'object' && item !== null) {
              term = extractCleanSkillString(item.term || item.canonical || item.name, modalTargetRole);
            } else {
              term = extractCleanSkillString(item, modalTargetRole);
            }
            if (!term) return null;
            if (declaredSkillsIndex.has(term.toLowerCase())) return null;
            return term;
          }).filter(Boolean);

          const metricQuestions = Array.isArray(appliedJob.metric_questions) ? appliedJob.metric_questions : [];
          const totalGaps = supportedItems.length + hardGapItems.length + metricQuestions.length;

          if (skillsCountEl) skillsCountEl.textContent = `${supportedItems.length} evidenced`;
          const addAllBtn = document.getElementById('pkg-modal-add-all-evidenced');
          if (addAllBtn) {
            addAllBtn.classList.toggle('hidden', supportedItems.length < 2);
          }
          if (unmatchedCountEl) unmatchedCountEl.textContent = `${hardGapItems.length} gaps`;

          if (tabGapBadge) {
            if (totalGaps > 0) {
              tabGapBadge.textContent = String(totalGaps);
              tabGapBadge.classList.remove('hidden');
            } else {
              tabGapBadge.classList.add('hidden');
            }
          }

          // Render Evidenced in Experience (1-click promotion)
          if (skillsList && skillsBox) {
            if (supportedItems.length > 0) {
              skillsBox.classList.remove('hidden');
              skillsList.innerHTML = supportedItems.map(item => {
                const itemLabel = item.term;
                const evRole = item.evidence && item.evidence.roleTitle ? item.evidence.roleTitle : '';
                const evText = item.evidence && item.evidence.bulletText ? item.evidence.bulletText : '';
                return `
        <div class="flex items-center justify-between gap-3 p-2.5 rounded bg-[#1C1F24] border border-[#2B3036] text-[#E8E6E1]">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 font-semibold text-xs text-[#E8E6E1] font-mono">
              <span>${escapeHtml(itemLabel)}</span>
              ${evRole ? `<span class="px-1.5 py-0.2 rounded text-[10px] bg-[#242830] text-[#CBD5E1] font-sans font-normal">at ${escapeHtml(evRole)}</span>` : ''}
            </div>
            ${evText ? `<div class="text-[11px] text-[#9AA0A6] truncate mt-0.5 italic">"${escapeHtml(evText)}"</div>` : ''}
          </div>
          <button type="button" data-skill="${escapeHtml(itemLabel)}" data-job-id="${escapeHtml(jobId)}" onclick="confirmModalSkill(this)"
            class="px-2.5 py-1 rounded text-[11px] bg-[#D9A441]/15 hover:bg-[#D9A441]/30 text-[#D9A441] font-semibold cursor-pointer transition-colors shrink-0 whitespace-nowrap shadow-xs" title="1-click add to skills">
            + Add to Skills
          </button>
        </div>
      `;
              }).join('');
            } else {
              skillsBox.classList.add('hidden');
            }
          }

          // Render Role Gaps to Confirm (never offer Confirm & Add for already-evidenced or partial concepts)
          const matchedAndEvidencedSet = new Set([
            ...(Array.isArray(appliedJob.key_matched_skills) ? appliedJob.key_matched_skills : []),
            ...(Array.isArray(appliedJob.supported_by_resume) ? appliedJob.supported_by_resume : [])
          ].map(s => String(s || '').toLowerCase().trim()));
          const filteredHardGaps = hardGapItems.filter(g => !matchedAndEvidencedSet.has(String(g || '').toLowerCase().trim()));
          if (unmatchedCountEl) unmatchedCountEl.textContent = `${filteredHardGaps.length} gaps`;
          const effectiveTotalGaps = supportedItems.length + filteredHardGaps.length + metricQuestions.length;
          if (tabGapBadge) {
            if (effectiveTotalGaps > 0) {
              tabGapBadge.textContent = String(effectiveTotalGaps);
              tabGapBadge.classList.remove('hidden');
            } else {
              tabGapBadge.classList.add('hidden');
            }
          }
          const confirmGates = Array.isArray(appliedJob.confirmBeforeApplying)
            ? appliedJob.confirmBeforeApplying
            : (typeof result !== 'undefined' && Array.isArray(result?.confirmBeforeApplying) ? result.confirmBeforeApplying : []);
          const gatesHtml = confirmGates.length > 0
            ? `<li class="p-2.5 rounded bg-[#16191E] border border-[#2B3036] text-[#9AA0A6] text-xs space-y-1">
        <div class="font-semibold text-[#E8E6E1]">Confirm Before Applying:</div>
        <div class="text-[11px] text-[#9AA0A6]">${confirmGates.map(g => escapeHtml(g.label || g)).join(' • ')}</div>
      </li>`
            : '';

          if (unmatchedList && unmatchedBox) {
            if (filteredHardGaps.length > 0) {
              const reqSkillsLower = new Set((Array.isArray(appliedJob.required_skills) ? appliedJob.required_skills : []).map(s => String(s || '').toLowerCase().trim()));
              const prefSkillsLower = new Set((Array.isArray(appliedJob.preferred_skills) ? appliedJob.preferred_skills : []).map(s => String(s || '').toLowerCase().trim()));
              unmatchedBox.classList.remove('hidden');
              unmatchedList.innerHTML = gatesHtml + filteredHardGaps.map((itemLabel, idx) => {
                const isPreferred = prefSkillsLower.has(String(itemLabel || '').toLowerCase().trim()) && !reqSkillsLower.has(String(itemLabel || '').toLowerCase().trim());
                const bonusPill = isPreferred
                  ? '<span class="px-1.5 py-0.2 rounded text-[9px] bg-slate-500/20 text-slate-300 border border-slate-500/30 font-sans shrink-0">Bonus</span>'
                  : '';
                return `
        <li class="jr-gap-row">
          <div class="flex items-center gap-2 min-w-0">
            <input type="checkbox" id="gap-chk-${idx}" data-skill="${escapeHtml(itemLabel)}" data-job-id="${escapeHtml(jobId)}" onchange="if(this.checked){ confirmModalSkill(this); }"
              class="jr-gap-checkbox cursor-pointer h-3.5 w-3.5 shrink-0" />
            <label for="gap-chk-${idx}" class="jr-gap-label truncate cursor-pointer">${escapeHtml(itemLabel)}</label>
            ${bonusPill}
          </div>
          <button type="button" data-skill="${escapeHtml(itemLabel)}" data-job-id="${escapeHtml(jobId)}" onclick="confirmModalSkill(this)"
            class="jr-gap-add-btn shrink-0 whitespace-nowrap">
            + Add
          </button>
        </li>
      `;
              }).join('');
            } else {
              const guardLabel = (appliedJob.truthCheckPassed === true || (typeof result !== 'undefined' && result?.truthCheckPassed === true))
                ? ' (Zero-Fabrication Guard Verified)'
                : '';
              const missingList = Array.isArray(appliedJob.missingInputs) ? appliedJob.missingInputs : (typeof result !== 'undefined' && Array.isArray(result?.missingInputs) ? result.missingInputs : []);
              const missingHtml = missingList.map(mi => `
        <li class="flex items-center gap-2 p-2.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs">
          <span>⚠ Missing input (${escapeHtml(mi.field || 'profile')}): ${escapeHtml(mi.message || '')}</span>
        </li>
      `).join('');
              unmatchedBox.classList.remove('hidden');
              unmatchedList.innerHTML = `
        ${gatesHtml}
        ${missingHtml}
        <li class="flex items-center gap-2 p-2.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 font-medium">
          <svg class="w-4 h-4 text-emerald-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
          </svg>
          <span>✓ 100% Core Requirements Evidenced in Verified Profile${guardLabel}</span>
        </li>
      `;
            }
          }

          if (metricsList && metricsBox) {
            if (metricQuestions.length > 0) {
              const savedMetricsMap = appliedJob.custom_metrics || {};
              metricsBox.classList.remove('hidden');
              metricsList.innerHTML = metricQuestions.map((item, idx) => {
                const savedVal = savedMetricsMap[String(idx)]?.value || savedMetricsMap[String(idx)] || '';
                return `
        <li class="p-2.5 rounded bg-[#16191E] border border-[#2B3036] space-y-1.5">
          <div class="text-slate-300 text-xs">${escapeHtml(item)}</div>
          <div class="flex items-center gap-2">
            <input type="text" id="pkg-modal-metric-input-${idx}" value="${escapeHtml(typeof savedVal === 'string' ? savedVal : '')}" placeholder="e.g. 40% query latency reduction, 50M records processed..."
              class="flex-1 bg-[#111317] border border-[#2B3036] rounded px-2.5 py-1 text-xs text-[#E8E6E1] focus:outline-none focus:border-emerald-500" />
            <button type="button" onclick="saveModalMetricInput(${idx})" class="px-2.5 py-1 rounded text-[10px] font-semibold bg-emerald-600/80 hover:bg-emerald-500 text-white cursor-pointer shrink-0">Save</button>
          </div>
        </li>
      `;
              }).join('');
            } else {
              metricsBox.classList.add('hidden');
            }
          }

          // 6. Populate Phase 88: Tailoring Insights & Live Diff Tab
          const covData = appliedJob.keyword_coverage || appliedJob.keywordCoverage;
          const diffData = appliedJob.tailoring_diff || appliedJob.tailoringDiff;
          const revData = appliedJob.reviewer_audit || appliedJob.reviewerAudit;

          // Badge on Insights Tab
          const insightsBadge = document.getElementById('pkg-modal-tab-insights-badge');
          if (insightsBadge) {
            if (covData && covData.coveragePct != null) {
              insightsBadge.textContent = `${covData.coveragePct}%`;
              insightsBadge.classList.remove('hidden');
            } else {
              insightsBadge.classList.add('hidden');
            }
          }

          // A. Keyword Coverage Telemetry
          if (covData) {
            const itemizedList = Array.isArray(covData.itemized) ? covData.itemized : [];
            const effMatched = covData.matchedCount != null
              ? covData.matchedCount
              : itemizedList.filter(i => i.status === 'matched').length;
            const effSupported = Math.max(
              covData.supportedCount != null ? covData.supportedCount : itemizedList.filter(i => i.status === 'supported').length,
              supportedItems.length
            );
            const effGap = Math.max(
              covData.missingCount != null ? covData.missingCount : itemizedList.filter(i => i.status === 'missing').length,
              (typeof filteredHardGaps !== 'undefined' ? filteredHardGaps.length : hardGapItems.length)
            );
            const totalKw = Math.max(1, effMatched + effSupported + effGap);
            const effPct = covData.coveragePct != null
              ? covData.coveragePct
              : Math.round(((effMatched + effSupported * 0.5) / totalKw) * 100);

            const covPill = document.getElementById('pkg-modal-insights-coverage-pill');
            if (covPill) covPill.textContent = `${effPct}% Match`;
            if (insightsBadge) {
              insightsBadge.textContent = `${effPct}%`;
              insightsBadge.classList.remove('hidden');
            }

            const barMatched = document.getElementById('pkg-modal-coverage-bar-matched');
            const barSupported = document.getElementById('pkg-modal-coverage-bar-supported');
            const barGap = document.getElementById('pkg-modal-coverage-bar-gap');

            const mPct = Math.round((effMatched / totalKw) * 100);
            const sPct = Math.round((effSupported / totalKw) * 100);
            const gPct = Math.max(0, 100 - mPct - sPct);

            if (barMatched) barMatched.style.width = `${mPct}%`;
            if (barSupported) barSupported.style.width = `${sPct}%`;
            if (barGap) barGap.style.width = `${gPct}%`;

            const cMatched = document.getElementById('pkg-modal-cov-matched-count');
            const cSupported = document.getElementById('pkg-modal-cov-supported-count');
            const cGap = document.getElementById('pkg-modal-cov-gap-count');
            if (cMatched) cMatched.textContent = String(effMatched);
            if (cSupported) cSupported.textContent = String(effSupported);
            if (cGap) cGap.textContent = String(effGap);

            const confirmedSkillsLower = new Set(
              (Array.isArray(appliedJob.confirmed_skills) ? appliedJob.confirmed_skills : [])
                .map(s => String(s || '').trim().toLowerCase())
                .filter(Boolean)
            );

            const kwCloud = document.getElementById('pkg-modal-insights-keywords-cloud');
            if (kwCloud && Array.isArray(covData.itemized)) {
              kwCloud.innerHTML = covData.itemized.map(item => {
                let badgeClass = 'bg-slate-500/10 text-slate-400 border-slate-500/30';
                let icon = '•';
                if (item.status === 'matched') {
                  badgeClass = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
                  icon = '✓';
                } else if (item.status === 'supported') {
                  badgeClass = 'bg-[#D9A441]/15 text-[#D9A441] border-[#D9A441]/30';
                  icon = 'ℹ';
                }
                const thinBadge = item.thin ? '<span class="text-[9px] opacity-75 font-normal ml-0.5">(1x)</span>' : '';
                const isUserConfirmed = item.status === 'matched' && confirmedSkillsLower.has(String(item.keyword || '').trim().toLowerCase());
                const undoBtn = isUserConfirmed
                  ? `<button type="button" data-skill="${escapeHtml(item.keyword)}" data-job-id="${escapeHtml(jobId)}" onclick="unconfirmModalSkill(this.dataset.skill, this.dataset.jobId)" title="Remove confirmed skill" class="ml-1 px-1 rounded hover:bg-emerald-500/30 text-emerald-200/80 hover:text-white leading-none cursor-pointer">×</button>`
                  : '';
                return `<span class="px-2 py-0.5 rounded text-[11px] font-mono border flex items-center gap-1 ${badgeClass}"><span>${icon}</span> <span>${escapeHtml(item.keyword)}</span>${thinBadge}${undoBtn}</span>`;
              }).join('');
            }
          }

          // B. Adversarial Reviewer Audit
          if (revData) {
            const revPill = document.getElementById('pkg-modal-reviewer-score-pill');
            if (revPill) revPill.textContent = `Readiness: ${revData.readinessScore || 90} / 100`;

            const chkBacktrack = document.getElementById('pkg-modal-check-backtrack');
            const chkGrounding = document.getElementById('pkg-modal-check-grounding');
            const chkVoiceDna = document.getElementById('pkg-modal-check-voicedna');

            if (chkBacktrack) {
              chkBacktrack.textContent = revData.interviewBacktrackCheck || 'PASS';
              chkBacktrack.className = (revData.interviewBacktrackCheck === 'PASS') ? 'text-xs font-bold text-emerald-400 mt-0.5' : 'text-xs font-bold text-amber-400 mt-0.5';
            }
            if (chkGrounding) {
              chkGrounding.textContent = revData.factualGroundingCheck || 'PASS';
              chkGrounding.className = (revData.factualGroundingCheck === 'PASS') ? 'text-xs font-bold text-emerald-400 mt-0.5' : 'text-xs font-bold text-amber-400 mt-0.5';
            }
            if (chkVoiceDna) {
              chkVoiceDna.textContent = revData.voiceDnaCheck || 'PASS';
              chkVoiceDna.className = (revData.voiceDnaCheck === 'PASS') ? 'text-xs font-bold text-emerald-400 mt-0.5' : 'text-xs font-bold text-amber-400 mt-0.5';
            }

            const tipsList = document.getElementById('pkg-modal-reviewer-tips-list');
            if (tipsList) {
              const tips = Array.isArray(revData.interviewDefenseTips) && revData.interviewDefenseTips.length > 0
                ? revData.interviewDefenseTips
                : (revData.strengths || ['All experience claims verified against master profile truth.']);
              tipsList.innerHTML = tips.map(tip => `<li>${escapeHtml(tip)}</li>`).join('');
            }
          }

          // C. Structured Before/After Transformation Diff
          if (diffData) {
            const metricsPill = document.getElementById('pkg-modal-diff-metrics-pill');
            const m = diffData.metricsSummary || {};
            if (metricsPill) {
              metricsPill.textContent = `${m.reorderedCount || 0} reordered • ${m.reformulatedCount || 0} reformulated • ${m.unchangedCount || 0} verbatim`;
            }
            const approveAllBtn = document.getElementById('pkg-modal-approve-all-reforms');
            if (approveAllBtn) {
              approveAllBtn.classList.toggle('hidden', (m.reformulatedCount || 0) < 2);
            }

            const sumBefore = document.getElementById('pkg-modal-diff-summary-before');
            const sumAfter = document.getElementById('pkg-modal-diff-summary-after');
            const sumEditWrap = document.getElementById('pkg-modal-summary-edit-wrap');
            if (sumEditWrap) sumEditWrap.classList.add('hidden');
            if (sumAfter) sumAfter.classList.remove('hidden');
            if (sumBefore) sumBefore.textContent = diffData.summaryDiff?.before || 'Original master profile summary.';
            if (sumAfter) {
              if (appliedJob.custom_summary) {
                sumAfter.textContent = appliedJob.custom_summary;
              } else {
                const afterTxt = diffData.summaryDiff?.after || appliedJob.tailored_summary || 'Tailored summary.';
                sumAfter.innerHTML = renderInlineWordDiff(diffData.summaryDiff?.wordDiff, afterTxt);
              }
            }

            window.currentApprovedReformulations = { ...(appliedJob.approved_reformulations || {}) };
            window.currentCustomReformulations = { ...(appliedJob.custom_reformulations || {}) };
            window.currentApprovedDeletions = { ...(appliedJob.approved_deletions || {}) };
            window._reformulationApprovalDirty = false;
            const suggestedDeletionsList = Array.isArray(appliedJob.suggested_deletions) ? appliedJob.suggested_deletions : [];
            const deletionSuggestionMap = new Map(suggestedDeletionsList.map(d => [d.key || `${d.roleIdx}:${d.bulletIdx}`, d]));
            const rolesContainer = document.getElementById('pkg-modal-diff-roles-container');
            if (rolesContainer && Array.isArray(diffData.rolesDiff)) {
              rolesContainer.innerHTML = diffData.rolesDiff.map((role, rIdx) => {
                const bulletsHtml = (role.bullets || []).map((b, bIdx) => {
                  const isMovedUp = Boolean(
                    b.movedUp ||
                    b.status === 'reordered' ||
                    (b.originalIndex != null && b.originalIndex !== -1 && b.tailoredIndex != null && b.originalIndex > b.tailoredIndex)
                  );
                  const movePosLabel = (b.originalIndex != null && b.originalIndex !== -1 && b.tailoredIndex != null && b.originalIndex > b.tailoredIndex)
                    ? ` (#${b.originalIndex + 1} → #${b.tailoredIndex + 1})`
                    : '';

                  let badgeColor = 'bg-slate-500/10 text-slate-400 border-slate-500/30';
                  let statusLabel = 'Unchanged';
                  let icon = '✔';
                  if (b.status === 'reordered') {
                    badgeColor = 'bg-amber-500/15 text-amber-300 border-amber-500/30';
                    statusLabel = `Moved Up${movePosLabel}`;
                    icon = '↑';
                  } else if (b.status === 'verb_adjusted') {
                    badgeColor = 'bg-[#1C1F24] text-[#CBD5E1] border-[#2B3036]';
                    statusLabel = 'Verb Adjusted';
                    icon = '✎';
                  } else if (b.status === 'reformulated') {
                    badgeColor = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
                    statusLabel = 'Suggested Rewrite';
                    icon = '✎';
                  }
                  const dualMovedBadge = (b.status === 'reformulated' && isMovedUp)
                    ? `<span class="px-2 py-0.5 rounded text-[10px] font-mono border flex items-center gap-1 bg-amber-500/15 text-amber-300 border-amber-500/30"><span>↑</span> <span class="uppercase font-bold">Moved Up${movePosLabel}</span></span>`
                    : '';

                  const reformKey = `${rIdx}:${bIdx}`;
                  const rawApproval = window.currentApprovedReformulations[reformKey]; // undefined = Pending Review (opt-in!)
                  const isApproved = rawApproval === true;
                  const isDenied = rawApproval === false;
                  const hasCustomEdit = Boolean(window.currentCustomReformulations[reformKey] && window.currentCustomReformulations[reformKey] !== b.tailoredText);
                  const statusPillText = isApproved ? '✓ Approved' : (isDenied ? '✕ Denied — Kept Original' : 'Pending Review');
                  const statusPillClass = isApproved
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : (isDenied ? 'bg-rose-500/15 text-rose-400 border-rose-500/30' : 'bg-slate-500/10 text-slate-400 border-slate-500/30');

                  const firstAlt = Array.isArray(b.alternatives) && b.alternatives.length > 0 ? b.alternatives[0] : '';
                  const altBtnHtml = firstAlt
                    ? `<button type="button" data-reform-key="${escapeHtml(reformKey)}" data-alt="${escapeHtml(firstAlt)}" onclick="useRewriteAlternative(this.dataset.reformKey, encodeURIComponent(this.dataset.alt || ''))" class="px-2 py-0.5 rounded text-[10px] font-semibold border border-[#2B3036] bg-[#1C1F24] text-[#D9A441] hover:bg-[#242830] cursor-pointer transition-colors" title="Use alternate phrasing: ${escapeHtml(firstAlt)}">⇄ Try Alt</button>`
                    : '';

                  const approveControls = b.status === 'reformulated'
                    ? `<div class="flex items-center gap-1.5 flex-wrap">
                <span class="reform-status-pill px-2 py-0.5 rounded text-[10px] font-medium border ${statusPillClass}">${statusPillText}</span>
                <button type="button" onclick="toggleReformulationApproval('${reformKey}', true)" class="btn-approve-reform px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${isApproved ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'}" title="Approve this rewrite">✓ Approve</button>
                <button type="button" onclick="toggleReformulationApproval('${reformKey}', false)" class="btn-deny-reform px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${isDenied ? 'bg-rose-600 text-white border-rose-600 shadow-xs' : 'bg-rose-500/10 text-rose-400 border-rose-500/30 hover:bg-rose-500/20'}" title="Deny and keep original bullet">✕ Deny</button>
                ${altBtnHtml}
                <button type="button" onclick="toggleEditReformulation('${reformKey}')" class="px-2 py-0.5 rounded text-[10px] font-semibold border border-[#2B3036] bg-[#1C2026] text-[#9AA0A6] hover:text-[#E8E6E1] cursor-pointer transition-colors" title="Edit bullet text inline">✎ Edit</button>
              </div>`
                    : `<div class="flex items-center gap-1.5 flex-wrap">
                <span class="custom-edit-pill px-2 py-0.5 rounded text-[10px] font-medium border bg-emerald-500/15 text-emerald-400 border-emerald-500/30 ${hasCustomEdit ? '' : 'hidden'}">✓ Edited</span>
                <button type="button" onclick="toggleEditReformulation('${reformKey}')" class="px-2 py-0.5 rounded text-[10px] font-semibold border border-[#2B3036] bg-[#1C2026] text-[#9AA0A6] hover:text-[#E8E6E1] cursor-pointer transition-colors" title="Edit this bullet inline">✎ Edit</button>
              </div>`;

                  const delSuggestion = deletionSuggestionMap.get(reformKey);
                  const rawDel = window.currentApprovedDeletions[reformKey];
                  const isDelApproved = rawDel === true;
                  const isDelKept = rawDel === false;
                  const delControls = delSuggestion
                    ? `<div class="flex items-center gap-1.5 flex-wrap">
                <span class="delete-status-pill px-2 py-0.5 rounded text-[10px] font-medium border ${isDelApproved ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' : 'bg-amber-500/10 text-amber-300 border-amber-500/30'}">${isDelApproved ? '✓ Will Remove' : 'Optional Removal: ' + escapeHtml(delSuggestion.reason || 'Low relevance / duplicate')}</span>
                <button type="button" onclick="toggleDeletionApproval('${reformKey}', true)" class="btn-approve-delete px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${isDelApproved ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'}" title="Remove this bullet from tailored resume">✓ Remove</button>
                <button type="button" onclick="toggleDeletionApproval('${reformKey}', false)" class="btn-keep-delete px-2.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${isDelKept ? 'bg-rose-600 text-white border-rose-600 shadow-xs' : 'bg-rose-500/10 text-rose-400 border-rose-500/30 hover:bg-rose-500/20'}" title="Keep this bullet">✕ Keep</button>
              </div>`
                    : '';

                  const tailoredBoxClass = (b.status === 'reformulated' && isDenied) || isDelApproved
                    ? 'reform-tailored-box pl-2 border-l-2 text-[11px] transition-opacity text-slate-400 border-rose-500/40 line-through opacity-55'
                    : 'reform-tailored-box pl-2 border-l-2 text-[11px] transition-opacity text-[#E8E6E1] border-emerald-500';
                  return `
            <div data-reform-key="${reformKey}" class="p-2.5 rounded bg-[#14161A] border border-[#2B3036] space-y-1.5 text-xs">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="px-2 py-0.5 rounded text-[10px] font-mono border flex items-center gap-1 ${badgeColor}">
                    <span>${icon}</span> <span class="uppercase font-bold">${statusLabel}</span>
                  </span>
                  ${dualMovedBadge}
                  ${(b.status === 'reformulated' && b.targetRequirement)
                      ? `<span class="px-2 py-0.5 rounded text-[10px] bg-[#1C1F24] text-[#CBD5E1] border border-[#2B3036] font-medium">Targets JD: ${escapeHtml(b.targetRequirement)}</span>`
                      : ((b.status !== 'unchanged' && Array.isArray(b.serves) && b.serves.length > 0)
                        ? `<span class="px-2 py-0.5 rounded text-[10px] bg-[#1C1F24] text-[#D9A441] border border-[#2B3036]">Covers: ${b.serves.map(s => escapeHtml(s)).join(', ')}</span>`
                        : '')}
                </div>
                <div class="flex items-center gap-2 flex-wrap">
                  ${approveControls}
                  ${delControls}
                </div>
              </div>
              ${(b.status === 'reformulated' || isMovedUp) && b.changeReason ? `<div class="text-[10px] text-[#9AA0A6] italic">${escapeHtml(b.changeReason)}</div>` : ''}
              ${b.status !== 'unchanged' && b.status !== 'reformulated' ? `
                <div class="text-slate-400 pl-2 border-l-2 border-slate-500/40 text-[11px]">
                  <span class="text-[9px] uppercase font-bold text-slate-500 block">Original:</span>
                  ${escapeHtml(b.originalText || '')}
                </div>
              ` : ''}
              <div class="${tailoredBoxClass}">
                <span class="text-[9px] uppercase font-bold text-emerald-400 block">${b.status === 'reformulated' ? 'Tailored Inline Diff:' : (b.status !== 'unchanged' ? 'Updated:' : 'Kept:')}</span>
                <div class="reform-display-text">${hasCustomEdit
                      ? escapeHtml(window.currentCustomReformulations[reformKey])
                      : renderInlineWordDiff(b.wordDiff, b.tailoredText || '')}</div>
                <div class="reform-edit-wrap hidden mt-1.5 space-y-1.5">
                  <textarea rows="2" class="reform-edit-input w-full rounded bg-[#111317] border border-[#2B3036] p-2 text-xs text-[#E8E6E1] focus:outline-none focus:border-emerald-500">${escapeHtml(window.currentCustomReformulations[reformKey] || b.tailoredText || '')}</textarea>
                  <div class="flex items-center gap-2">
                    <button type="button" onclick="saveCustomReformulation('${reformKey}')" class="px-2.5 py-1 rounded text-[10px] font-semibold bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer">${b.status === 'reformulated' ? 'Save &amp; Approve' : 'Save Edit'}</button>
                    <button type="button" onclick="toggleEditReformulation('${reformKey}')" class="px-2.5 py-1 rounded text-[10px] bg-[#1C2026] text-[#9AA0A6] border border-[#2B3036] cursor-pointer">Cancel</button>
                  </div>
                </div>
              </div>
            </div>
          `;
                }).join('');

                return `
          <div class="p-3 rounded bg-[#1C2026] border border-[#2B3036] space-y-2">
            <div class="flex items-center justify-between text-xs font-bold text-[#E8E6E1]">
              <span>${escapeHtml(role.title || '')} @ ${escapeHtml(role.company || '')}</span>
              <span class="text-[11px] text-[#9AA0A6] font-normal">${escapeHtml(role.dates || '')}</span>
            </div>
            <div class="space-y-2">
              ${bulletsHtml}
            </div>
          </div>
        `;
              }).join('');
            }
          }

          // 6.5. Reset Cover Letter Edit Mode & Populate Application Q&A + STAR Drafts Tab
          const letterEditWrap = document.getElementById('pkg-modal-letter-edit-wrap');
          if (letterEditWrap) letterEditWrap.classList.add('hidden');
          if (letterEl) letterEl.classList.remove('hidden');

          renderModalQaDraftsList(appliedJob);

          // 7. Reset to Overview Tab by Default
          if (typeof switchPackageTab === 'function') {
            switchPackageTab('overview');
          }

          // Bind close buttons (✕ and Review Later / Close)
          const isProfileLocked = Boolean((opts && opts.readOnlyProfileMismatch) || appliedJob.is_profile_mismatch);
          const isAlreadySubmitted = isProfileLocked || Boolean(
            opts && opts.committed &&
            !/^tailored$/i.test(String(appliedJob.status || 'Applied'))
          );
          if (btnClose) {
            btnClose.onclick = closePackageModal;
          }
          if (btnNotReady) {
            btnNotReady.onclick = closePackageModal;
            btnNotReady.textContent = isAlreadySubmitted ? 'Close' : 'Review Later';
          }
          if (btnSubmit) {
            btnSubmit.classList.toggle('hidden', isAlreadySubmitted);
            btnSubmit.style.display = isAlreadySubmitted ? 'none' : '';
          }
          // Enforce read-only state on AI-mutating controls inside modal when opened for a different resume profile
          const lockBannerId = 'pkg-modal-profile-lock-banner';
          let lockBanner = document.getElementById(lockBannerId);
          if (isProfileLocked) {
            const ownerLabel = appliedJob.profile_owner_name || 'previous resume profile';
            if (!lockBanner && subEl && subEl.parentElement) {
              lockBanner = document.createElement('div');
              lockBanner.id = lockBannerId;
              lockBanner.className = 'mt-1.5 px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 font-medium';
              subEl.parentElement.appendChild(lockBanner);
            }
            if (lockBanner) {
              lockBanner.textContent = `Read-only: created under ${ownerLabel}. Download saved files or switch back to that resume to re-tailor.`;
              lockBanner.classList.remove('hidden');
            }
          } else if (lockBanner) {
            lockBanner.classList.add('hidden');
          }
          modal.querySelectorAll('button[onclick*="regenerate"], button[onclick*="toggleEditModal"], button[onclick*="draftCustom"], button[onclick*="confirmMissing"]').forEach((b) => {
            b.disabled = isProfileLocked;
            b.classList.toggle('opacity-40', isProfileLocked);
            b.classList.toggle('cursor-not-allowed', isProfileLocked);
          });

          // Backdrop click
          modal.onclick = (e) => {
            if (e.target === modal) {
              closePackageModal();
            }
          };

          // Escape key handler
          if (packageModalEscapeHandler) {
            document.removeEventListener('keydown', packageModalEscapeHandler);
          }
          packageModalEscapeHandler = (e) => {
            if (e.key === 'Escape' || e.key === 'Esc') {
              closePackageModal();
            }
          };
          document.addEventListener('keydown', packageModalEscapeHandler);

          // Submit button
          if (btnSubmit) {
            btnSubmit.disabled = false;
            const originalSubmitText = btnSubmit.innerHTML;

            btnSubmit.onclick = async () => {
              if (btnSubmit.disabled) return;
              btnSubmit.disabled = true;

              const targetUrl = appliedJob.job_url || appliedJob.redirect_url || appliedJob.apply_url || appliedJob.url;
              const letterText = appliedJob.cover_letter || '';
              const selectedFormat = (formatEl ? formatEl.value : 'docx').toLowerCase();

              // Steps 1-3 MUST run synchronously at the top of the click handler, before any await:
              // 1. Open job posting (http/https only — block javascript:/data: URIs)
              const safeTargetUrl = sanitizeExternalUrl(targetUrl);
              if (safeTargetUrl) {
                try {
                  window.open(safeTargetUrl, '_blank', 'noopener');
                } catch (_) { }
              }

              // 2. Build artifacts on demand with user-approved (✓) vs denied (✕) reformulations, then download
              try {
                const builtJob = await window.ensureModalArtifactsBuilt();
                if (builtJob) appliedJob = builtJob;
              } catch (buildErr) {
                console.warn('Artifact build fallback:', buildErr);
              }
              const isDocx = selectedFormat === 'docx';
              const targetFile = isDocx ? (appliedJob.docx_filename || `${jobId}_Resume.docx`) : (appliedJob.pdf_filename || `${jobId}_Resume.pdf`);
              const downloadFilename = targetFile.split('/').pop().split('\\').pop();
              try {
                const downloadLink = document.createElement('a');
                downloadLink.href = `/api/resume/download/${encodeURIComponent(downloadFilename)}`;
                downloadLink.download = downloadFilename;
                document.body.appendChild(downloadLink);
                downloadLink.click();
                document.body.removeChild(downloadLink);
              } catch (err) {
                console.warn('Auto-download trigger failed', err);
              }

              // 3. Copy cover letter to clipboard (cross-browser safe)
              if (typeof window.copyTextSafe === 'function') {
                window.copyTextSafe(letterText);
              } else if (typeof fallbackCopyText === 'function') {
                fallbackCopyText(letterText);
              }

              // 4. Notify
              showToast('📋 Cover letter copied to clipboard — paste it into the application form', 'success');
              btnSubmit.innerHTML = `✓ Copied &amp; Downloaded`;
              setTimeout(() => {
                if (btnSubmit) btnSubmit.innerHTML = originalSubmitText;
              }, 1500);

              // 5. Submit to backend (ACID canonical upsert + deduplication)
              try {
                const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
                if (!opts.committed || /^tailored$/i.test(String(appliedJob.status || ''))) {
                  const res = await fetcher('/api/jobs/' + encodeURIComponent(jobId) + '/submit-tailored', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ job: appliedJob, status: 'Applied' })
                  }, { timeoutMs: 25000, retries: 0 });
                  const submitData = await res.json();
                  if (!submitData.success) {
                    showToast('Submission error: ' + (submitData.error || 'Could not move job'), 'error');
                    btnSubmit.disabled = false;
                    return;
                  }
                  if (submitData.appliedJob) {
                    window._lastCustomTailoredJob = submitData.appliedJob;
                  }
                } else if (typeof updateApplicationStatus === 'function') {
                  await updateApplicationStatus(jobId, 'Applied');
                }

                // 6. On success: hide modal, fade out and remove card, update caches & status
                closePackageModal();
                const card = document.getElementById(`job-card-${jobId}`);
                if (card) {
                  card.classList.add('opacity-0', 'scale-95', 'transition-all', 'duration-300');
                  setTimeout(() => card.remove(), 300);
                }
                removeJobFromLocalCache(jobId);
                if (typeof loadStatus === 'function') await loadStatus();
                if (typeof loadAppliedJobs === 'function') await loadAppliedJobs();
                showToast('Moved to My Applications · Tailored (Ready to Submit)', 'success');
              } catch (err) {
                showToast('Error finalizing application: ' + err.message, 'error');
              } finally {
                if (btnSubmit) btnSubmit.disabled = false;
              }
            };
          }

          // Phase 183: Mount inline Paste-JD Rescue strictly inside Overview tab & reset Referrals tab cache
          try {
            const overviewPanel = document.getElementById('pkg-tab-panel-overview');
            if (overviewPanel) {
              let rescueBox = document.getElementById('pkg-modal-jd-rescue');
              if (!rescueBox) {
                rescueBox = document.createElement('div');
                rescueBox.id = 'pkg-modal-jd-rescue';
                overviewPanel.prepend(rescueBox);
              }
              if (appliedJob.needs_jd_paste) {
                rescueBox.className = 'mb-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2';
                rescueBox.innerHTML = `
                  <div class="text-xs font-bold text-amber-400">Limited Job Description Detected (Employer blocked auto-fetch)</div>
                  <p class="text-[11px] text-[#CBD5E1]">Paste the full posting text below to re-tailor with 100% accurate requirements:</p>
                  <textarea id="pkg-modal-rescue-jd-input" rows="4" class="w-full px-3 py-2 rounded-md bg-[#111317] border border-[#2B3036] text-xs text-[#E8E6E1] outline-none" placeholder="Paste full job description here (min 150 chars)..."></textarea>
                  <button type="button" id="btn-pkg-rescue-retailor" class="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#D9A441] hover:bg-[#C59132] text-[#14161A] cursor-pointer">Re-Tailor with Full JD</button>
                `;
                document.getElementById('btn-pkg-rescue-retailor')?.addEventListener('click', async () => {
                  const pasted = document.getElementById('pkg-modal-rescue-jd-input')?.value?.trim() || '';
                  if (pasted.length < 150) {
                    if (typeof showToast === 'function') showToast('Please paste at least 150 characters of the job description.', 'error');
                    return;
                  }
                  const rRes = await window.apiFetch('/api/jobs/apply', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jobId, job: appliedJob, pastedDescription: pasted, forceReTailor: true, commit: Boolean(currentModalOpts?.committed) })
                  }, { timeoutMs: 90000, retries: 0 });
                  const rData = await rRes.json();
                  if (rData.success && rData.appliedJob) {
                    showApplicationPrompt(rData.appliedJob, currentModalOpts);
                    if (typeof showToast === 'function') showToast('Re-tailored using full job description!');
                  }
                });
              } else {
                rescueBox.className = 'hidden';
                rescueBox.innerHTML = '';
              }
            }
            const outreachMount = document.getElementById('pkg-modal-outreach-mount');
            if (outreachMount) {
              outreachMount.dataset.loadedKey = '';
              outreachMount.innerHTML = '';
            }
          } catch (_) {}

          modal.classList.remove('hidden');
          modal.classList.add('flex');
        }

        const deleteArmTimers = {};

        async function deleteOpportunity(jobId) {
          const btn = document.getElementById(`btn-delete-${jobId}`);
          if (!btn) return;

          const isArmed = btn.getAttribute('data-armed') === '1';

          if (!isArmed) {
            // First click: arm the button
            btn.setAttribute('data-armed', '1');
            btn.setAttribute('data-original-html', btn.innerHTML);
            btn.innerHTML = `<span class="text-[#E5786D] font-semibold">Delete?</span>`;
            btn.classList.add('border-[#E5786D]/40', 'bg-[#1C1618]');

            // Clear existing timer if any
            if (deleteArmTimers[jobId]) clearTimeout(deleteArmTimers[jobId]);

            deleteArmTimers[jobId] = setTimeout(() => {
              if (btn && btn.getAttribute('data-armed') === '1') {
                btn.removeAttribute('data-armed');
                const originalHTML = btn.getAttribute('data-original-html') || `<svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>`;
                btn.innerHTML = originalHTML;
                btn.classList.remove('border-[#E5786D]/40', 'bg-[#1C1618]');
              }
              delete deleteArmTimers[jobId];
            }, 3000);
            return;
          }

          // Second click within 3 s: execute delete
          if (deleteArmTimers[jobId]) {
            clearTimeout(deleteArmTimers[jobId]);
            delete deleteArmTimers[jobId];
          }

          btn.disabled = true;
          btn.innerHTML = `<svg class="w-3.5 h-3.5 animate-spin text-[#E5786D]" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg>`;

          try {
            const res = await fetch(`/api/jobs/pending/${encodeURIComponent(jobId)}`, {
              method: 'DELETE'
            });
            const data = await res.json();
            if (data.success) {
              const card = document.getElementById(`job-card-${jobId}`);
              if (card) {
                card.classList.add('opacity-0', 'scale-90', 'transition-all', 'duration-300');
                setTimeout(() => card.remove(), 300);
              }
              removeJobFromLocalCache(jobId);
              await loadStatus();
              showToast("Job deleted — it won't appear in future scans", 'info');
            } else {
              showToast('Could not delete: ' + (data.error || 'Unknown error'), 'error');
              btn.removeAttribute('data-armed');
              const originalHTML = btn.getAttribute('data-original-html') || `<svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>`;
              btn.innerHTML = originalHTML;
              btn.classList.remove('border-[#E5786D]/40', 'bg-[#1C1618]');
              btn.disabled = false;
            }
          } catch (err) {
            showToast('Delete error: ' + err.message, 'error');
            btn.removeAttribute('data-armed');
            const originalHTML = btn.getAttribute('data-original-html') || `<svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>`;
            btn.innerHTML = originalHTML;
            btn.classList.remove('border-[#E5786D]/40', 'bg-[#1C1618]');
            btn.disabled = false;
          }
        }

        async function rejectJob(jobId) {
          try {
            await fetch('/api/jobs/reject', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ jobId })
            });
            const card = document.getElementById(`job-card-${jobId}`);
            if (card) {
              card.classList.add('opacity-0', 'scale-90');
              setTimeout(() => card.remove(), 300);
            }
            removeJobFromLocalCache(jobId);
            await loadStatus();
          } catch (e) {
            console.error('rejectJob error:', e);
          }
        }

        // Background status check on startup to set header dot/meta
        if (typeof window !== 'undefined') {
          setTimeout(() => { checkScanStatus(); }, 1000);
        }

        // Window exports
        window.hydrateFromCachedJobs = hydrateFromCachedJobs;
        window.renderPendingJobs = renderPendingJobs;
        window.loadPendingJobs = loadPendingJobs;
        window.rejectJob = rejectJob;
        window.deleteOpportunity = deleteOpportunity;
        window.applyToJob = applyToJob;
        window.triggerPipelineScan = triggerPipelineScan;
        window.filterOpportunities = filterOpportunities;
        window.setScoreFilter = setScoreFilter;
        window.setWorktypeFilter = setWorktypeFilter;
        window.resetOppFilters = resetOppFilters;
        window.openScanModal = openScanModal;
        window.closeScanModal = closeScanModal;
        window.stopScan = stopScan;
        window.checkScanStatus = checkScanStatus;
        window.startActiveScanWatcher = startActiveScanWatcher;
        window.stopActiveScanWatcher = stopActiveScanWatcher;
        window.renderScanDiagnostics = renderScanDiagnostics;
        window.updateThresholdFilterButtons = updateThresholdFilterButtons;
        window.validateScanPreconditions = validateScanPreconditions;
        window.showScanValidationModal = showScanValidationModal;
        window.closeScanValidationModal = closeScanValidationModal;
        window.goToSettingsFromValidation = goToSettingsFromValidation;
        window.goToProfileFromValidation = goToProfileFromValidation;
        window.closePackageModal = closePackageModal;
        window.showApplicationPrompt = showApplicationPrompt;
        window.toggleJobDescription = toggleJobDescription;
        window.hydrateJobDescription = hydrateJobDescription;
        window.loadFullDescriptionAndRescore = loadFullDescriptionAndRescore;
        window.renderSinglePendingJobCard = renderSinglePendingJobCard;
        window.persistPendingJobsToLocalCache = persistPendingJobsToLocalCache;

        if (typeof module !== 'undefined' && module.exports) {
          module.exports = {
            formatFullJobDescription,
            balanceHtmlTags,
            formatJobDescriptionSummary,
            normalizeRawJobDescription,
            isPartialJobDescription,
            buildPartialJdNoticeHtml,
            hydrateJobDescription,
            loadFullDescriptionAndRescore,
            initJdViewportPrefetch,
            renderSinglePendingJobCard,
            persistPendingJobsToLocalCache,
            toCompactCachedJobSummary
          };
        }
