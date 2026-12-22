/**
 * Jobryt AI — On-Demand Info Popovers (ⓘ) & 4-Step Interactive Spotlight Walkthrough
 * Zero-dependency, XSS-safe (textContent-only), Dark & Light theme aware.
 */

(function () {
  const TOUR_STORAGE_KEY = 'jobryt_tour_done';

  // ── 1. Reusable On-Demand Info Popover (ⓘ) ──────────────────────────────────
  let activePopoverEl = null;
  let activePopoverTrigger = null;

  function closeInfoPopover() {
    if (activePopoverEl) {
      try { activePopoverEl.remove(); } catch (_) {}
      activePopoverEl = null;
    }
    if (activePopoverTrigger) {
      activePopoverTrigger.setAttribute('aria-expanded', 'false');
      activePopoverTrigger = null;
    }
  }

  function openInfoPopover(triggerEl) {
    const text = triggerEl && triggerEl.getAttribute('data-info-tip');
    if (!text) return;
    if (activePopoverTrigger === triggerEl) {
      closeInfoPopover();
      return;
    }
    closeInfoPopover();

    const pop = document.createElement('div');
    pop.id = 'app-info-popover';
    pop.setAttribute('role', 'tooltip');
    pop.textContent = text;
    document.body.appendChild(pop);

    const rect = triggerEl.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const pad = 10;
    let top = rect.bottom + 8;
    if (top + popRect.height > window.innerHeight - pad) {
      top = Math.max(pad, rect.top - popRect.height - 8);
    }
    let left = rect.left + (rect.width / 2) - (popRect.width / 2);
    left = Math.max(pad, Math.min(left, window.innerWidth - popRect.width - pad));

    pop.style.top = `${Math.round(top)}px`;
    pop.style.left = `${Math.round(left)}px`;

    triggerEl.setAttribute('aria-expanded', 'true');
    activePopoverEl = pop;
    activePopoverTrigger = triggerEl;
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-info-tip]') : null;
      if (btn) {
        e.preventDefault();
        e.stopPropagation();
        openInfoPopover(btn);
        return;
      }
      if (activePopoverEl && !activePopoverEl.contains(e.target)) {
        closeInfoPopover();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeInfoPopover();
        closeAppTour(true);
      }
    });

    window.addEventListener('scroll', closeInfoPopover, { passive: true });
    window.addEventListener('resize', closeInfoPopover, { passive: true });
  }

  // ── 2. 4-Step Interactive Spotlight Walkthrough ──────────────────────────────
  const TOUR_STEPS = [
    {
      selector: '#btn-scan',
      title: 'Find & Scan Jobs',
      body: 'Click Run Scan anytime to fetch fresh job matches tailored to your profile and preferences.'
    },
    {
      selector: '#tab-profile',
      fallbackSelector: '#mobile-drawer-toggle',
      title: 'My Resume & Profile',
      body: 'Upload your resume once so match scores and tailored resumes stay accurate to your real experience.'
    },
    {
      selector: '#group-btn-applications',
      fallbackSelector: '#mobile-drawer-toggle',
      title: 'My Applications',
      body: 'Track every role you apply to, update interview stages, and download your tailored PDFs.'
    },
    {
      selector: '#group-btn-settings',
      fallbackSelector: '#mobile-drawer-toggle',
      title: 'Settings & AI Connection',
      body: 'Set your target roles, country, cities, and connect your Gemini AI key in one organized place.'
    }
  ];

  let tourIndex = 0;
  let tourActive = false;

  function isAnyBlockingModalOpen() {
    const modalIds = [
      'onboarding-wizard-modal',
      'edit-gemini-key-modal',
      'scan-modal',
      'manual-apply-modal'
    ];
    return modalIds.some((id) => {
      const el = document.getElementById(id);
      return el && !el.classList.contains('hidden');
    });
  }

  function removeTourNodes() {
    ['app-tour-overlay', 'app-tour-spotlight', 'app-tour-card'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        try { el.remove(); } catch (_) {}
      }
    });
  }

  function closeAppTour(markCompleted = true) {
    if (!tourActive) return;
    tourActive = false;
    removeTourNodes();
    if (markCompleted) {
      try { localStorage.setItem(TOUR_STORAGE_KEY, '1'); } catch (_) {}
    }
  }

  function findVisibleTarget(step) {
    const primary = document.querySelector(step.selector);
    if (primary) {
      const r = primary.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return primary;
    }
    if (step.fallbackSelector) {
      const fb = document.querySelector(step.fallbackSelector);
      if (fb) {
        const r = fb.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return fb;
      }
    }
    return null;
  }

  function renderTourStep() {
    if (!tourActive) return;
    removeTourNodes();
    const step = TOUR_STEPS[tourIndex];
    if (!step) {
      closeAppTour(true);
      return;
    }

    const overlay = document.createElement('div');
    overlay.id = 'app-tour-overlay';
    overlay.addEventListener('click', () => closeAppTour(true));
    document.body.appendChild(overlay);

    const target = findVisibleTarget(step);
    const pad = 6;
    let targetRect = null;

    if (target) {
      targetRect = target.getBoundingClientRect();
      const spot = document.createElement('div');
      spot.id = 'app-tour-spotlight';
      spot.style.top = `${Math.max(4, Math.round(targetRect.top - pad))}px`;
      spot.style.left = `${Math.max(4, Math.round(targetRect.left - pad))}px`;
      spot.style.width = `${Math.round(targetRect.width + pad * 2)}px`;
      spot.style.height = `${Math.round(targetRect.height + pad * 2)}px`;
      document.body.appendChild(spot);
    }

    const card = document.createElement('div');
    card.id = 'app-tour-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', step.title);

    const metaRow = document.createElement('div');
    metaRow.className = 'flex items-center justify-between mb-1.5';
    const stepPill = document.createElement('span');
    stepPill.className = 'text-[10px] font-mono uppercase tracking-wider text-[#D9A441] font-semibold';
    stepPill.textContent = `Quick Tour · ${tourIndex + 1} of ${TOUR_STEPS.length}`;
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'text-[11px] text-[#9AA0A6] hover:text-[#E8E6E1] cursor-pointer';
    skipBtn.textContent = 'Skip';
    skipBtn.addEventListener('click', () => closeAppTour(true));
    metaRow.appendChild(stepPill);
    metaRow.appendChild(skipBtn);

    const titleEl = document.createElement('h4');
    titleEl.className = 'text-sm font-bold mb-1';
    titleEl.textContent = step.title;

    const bodyEl = document.createElement('p');
    bodyEl.className = 'text-xs opacity-80 leading-relaxed mb-3.5';
    bodyEl.textContent = step.body;

    const footer = document.createElement('div');
    footer.className = 'flex items-center justify-between gap-2';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'px-2.5 py-1.5 rounded-md text-xs font-medium border border-[#3D444D] opacity-80 hover:opacity-100 cursor-pointer';
    backBtn.textContent = 'Back';
    backBtn.disabled = tourIndex === 0;
    if (tourIndex === 0) backBtn.style.visibility = 'hidden';
    backBtn.addEventListener('click', () => {
      if (tourIndex > 0) {
        tourIndex -= 1;
        renderTourStep();
      }
    });

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#D9A441] hover:bg-[#C59132] text-[#14161A] cursor-pointer';
    nextBtn.textContent = tourIndex === TOUR_STEPS.length - 1 ? 'Done' : 'Next';
    nextBtn.addEventListener('click', () => {
      if (tourIndex < TOUR_STEPS.length - 1) {
        tourIndex += 1;
        renderTourStep();
      } else {
        closeAppTour(true);
      }
    });

    footer.appendChild(backBtn);
    footer.appendChild(nextBtn);

    card.appendChild(metaRow);
    card.appendChild(titleEl);
    card.appendChild(bodyEl);
    card.appendChild(footer);
    document.body.appendChild(card);

    const cardRect = card.getBoundingClientRect();
    const margin = 12;
    let top = Math.max(margin, (window.innerHeight - cardRect.height) / 2);
    let left = Math.max(margin, (window.innerWidth - cardRect.width) / 2);

    if (targetRect) {
      top = targetRect.bottom + 14;
      if (top + cardRect.height > window.innerHeight - margin) {
        top = Math.max(margin, targetRect.top - cardRect.height - 14);
      }
      left = targetRect.left + (targetRect.width / 2) - (cardRect.width / 2);
      left = Math.max(margin, Math.min(left, window.innerWidth - cardRect.width - margin));
    }

    card.style.top = `${Math.round(top)}px`;
    card.style.left = `${Math.round(left)}px`;
  }

  function startAppTour(force = false) {
    if (typeof document === 'undefined') return;
    closeInfoPopover();
    if (!force && isAnyBlockingModalOpen()) return;
    tourIndex = 0;
    tourActive = true;
    renderTourStep();
  }

  function maybeStartFirstVisitTour() {
    if (typeof localStorage === 'undefined') return;
    try {
      if (localStorage.getItem(TOUR_STORAGE_KEY) === '1') return;
    } catch (_) {
      return;
    }
    setTimeout(() => {
      if (!isAnyBlockingModalOpen()) {
        startAppTour(false);
      }
    }, 550);
  }

  if (typeof window !== 'undefined') {
    window.startAppTour = startAppTour;
    window.closeAppTour = closeAppTour;
    window.maybeStartFirstVisitTour = maybeStartFirstVisitTour;
    window.openInfoPopover = openInfoPopover;
    window.closeInfoPopover = closeInfoPopover;
  }
})();
