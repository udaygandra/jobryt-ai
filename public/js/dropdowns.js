/**
 * Jobryt AI — Universal Theme-Matched Custom Dropdown Popover (Phase 211)
 * Replaces ugly OS-native <select> popups (sharp corners + bright OS blue highlight)
 * with a sleek, accessible, viewport-aware popover matching the exact Light & Dark
 * theme of the closed trigger — while keeping the underlying <select> 100% synced.
 */
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  let activeMenuEl = null;
  let activeTriggerEl = null;
  let activeSelectEl = null;
  let focusedIdx = -1;

  function stageDotColor(val) {
    const s = String(val || '').toLowerCase();
    if (s.startsWith('offer')) return '#10B981';
    if (s.startsWith('interview')) return 'var(--jr-positive)';
    if (s === 'applied') return 'var(--jr-brand)';
    if (s.startsWith('ghost') || s.startsWith('reject') || s.startsWith('archiv')) return '#E5786D';
    return 'var(--jr-ink-muted)';
  }

  function closeActiveMenu(restoreFocus = false) {
    if (activeMenuEl && activeMenuEl.parentNode) {
      activeMenuEl.parentNode.removeChild(activeMenuEl);
    }
    if (activeTriggerEl) {
      activeTriggerEl.setAttribute('aria-expanded', 'false');
      if (restoreFocus) {
        try { activeTriggerEl.focus(); } catch (_) {}
      }
    }
    activeMenuEl = null;
    activeTriggerEl = null;
    activeSelectEl = null;
    focusedIdx = -1;
  }

  function syncTriggerLabel(selectEl, triggerEl) {
    if (!selectEl || !triggerEl) return;
    const selectedOpt = selectEl.options[selectEl.selectedIndex] || selectEl.options[0];
    const text = selectedOpt ? selectedOpt.textContent.trim() : '';
    const labelSpan = triggerEl.querySelector('.jr-select-trigger-label');
    if (labelSpan) labelSpan.textContent = text;
    triggerEl.disabled = Boolean(selectEl.disabled);
    triggerEl.setAttribute('aria-disabled', selectEl.disabled ? 'true' : 'false');
  }

  function openMenuFor(selectEl, triggerEl) {
    if (!selectEl || !triggerEl || selectEl.disabled) return;
    if (activeSelectEl === selectEl) {
      closeActiveMenu(false);
      return;
    }
    closeActiveMenu(false);

    const isStageSelect = selectEl.getAttribute('data-row-stage-select') === '1';
    const menu = document.createElement('div');
    menu.className = 'jr-select-menu';
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('data-for-select', selectEl.id || (isStageSelect ? 'stage' : 'select'));

    const options = Array.from(selectEl.options || []);
    const currentVal = selectEl.value;
    focusedIdx = Math.max(0, options.findIndex(o => o.value === currentVal));

    options.forEach((opt, idx) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'jr-select-option';
      item.setAttribute('role', 'option');
      const isSelected = opt.value === currentVal;
      item.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      item.dataset.optIndex = String(idx);
      item.dataset.optValue = opt.value;
      if (opt.disabled) item.disabled = true;

      const left = document.createElement('span');
      left.className = 'jr-select-option-left';
      if (isStageSelect) {
        const dot = document.createElement('span');
        dot.className = 'jr-stage-dot';
        dot.style.background = stageDotColor(opt.value);
        left.appendChild(dot);
      }
      const txt = document.createElement('span');
      txt.className = 'truncate';
      txt.textContent = opt.textContent.trim();
      left.appendChild(txt);
      item.appendChild(left);

      if (isSelected) {
        const check = document.createElement('span');
        check.className = 'jr-select-check';
        check.setAttribute('aria-hidden', 'true');
        check.textContent = '✓';
        item.appendChild(check);
      }

      item.addEventListener('click', (e) => {
        e.stopPropagation();
        selectOptionValue(selectEl, triggerEl, opt.value);
      });
      item.addEventListener('mouseenter', () => {
        focusedIdx = idx;
        highlightOption(menu, idx);
      });

      menu.appendChild(item);
    });

    document.body.appendChild(menu);

    // Position menu cleanly matching trigger width, smart-flipping upward if near bottom
    const rect = triggerEl.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const minW = Math.max(rect.width, isStageSelect ? 152 : 140);
    menu.style.minWidth = `${Math.round(minW)}px`;

    let leftPx = rect.left;
    const finalWidth = Math.max(minW, menu.getBoundingClientRect().width);
    if (leftPx + finalWidth > window.innerWidth - 10) {
      leftPx = Math.max(10, rect.right - finalWidth);
    }

    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const menuH = Math.min(280, menuRect.height || 220);
    let topPx = rect.bottom + 5;
    if (spaceBelow < menuH && rect.top > menuH + 10) {
      topPx = Math.max(10, rect.top - menuH - 5);
      menu.setAttribute('data-placement', 'top');
    } else {
      menu.setAttribute('data-placement', 'bottom');
    }

    menu.style.left = `${Math.round(leftPx)}px`;
    menu.style.top = `${Math.round(topPx)}px`;

    triggerEl.setAttribute('aria-expanded', 'true');
    activeMenuEl = menu;
    activeTriggerEl = triggerEl;
    activeSelectEl = selectEl;
    highlightOption(menu, focusedIdx);
  }

  function highlightOption(menu, idx) {
    if (!menu) return;
    menu.querySelectorAll('.jr-select-option').forEach((el, i) => {
      el.setAttribute('data-active', i === idx ? 'true' : 'false');
    });
  }

  function selectOptionValue(selectEl, triggerEl, val) {
    const changed = selectEl.value !== val;
    selectEl.value = val;
    syncTriggerLabel(selectEl, triggerEl);
    closeActiveMenu(true);
    if (changed) {
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function enhanceSelect(selectEl) {
    if (!selectEl || selectEl.tagName !== 'SELECT') return;
    if (selectEl.dataset.jrEnhanced === '1') {
      if (selectEl._jrTrigger) syncTriggerLabel(selectEl, selectEl._jrTrigger);
      return;
    }
    if (selectEl.multiple || selectEl.size > 1) return;
    if (selectEl.classList.contains('hidden') || selectEl.classList.contains('sr-only')) return;
    if (selectEl.dataset.jrSelectNative === '1') return;

    const isStageSelect = selectEl.getAttribute('data-row-stage-select') === '1';
    selectEl.dataset.jrEnhanced = '1';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = isStageSelect ? 'jr-select-trigger jr-select-trigger-stage' : 'jr-select-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    if (selectEl.getAttribute('aria-label')) {
      trigger.setAttribute('aria-label', selectEl.getAttribute('aria-label'));
    }
    if (selectEl.id) {
      trigger.setAttribute('data-trigger-for', selectEl.id);
    }

    // Preserve sizing/width utility classes when not inside a stage pill wrapper
    if (!isStageSelect) {
      if (selectEl.classList.contains('w-full')) trigger.classList.add('w-full');
      if (selectEl.classList.contains('flex-1')) trigger.classList.add('flex-1');
    }

    const labelSpan = document.createElement('span');
    labelSpan.className = 'jr-select-trigger-label truncate';
    trigger.appendChild(labelSpan);

    if (!isStageSelect) {
      const chev = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      chev.setAttribute('class', 'jr-select-chevron');
      chev.setAttribute('fill', 'none');
      chev.setAttribute('stroke', 'currentColor');
      chev.setAttribute('viewBox', '0 0 24 24');
      chev.setAttribute('aria-hidden', 'true');
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
      p.setAttribute('stroke-width', '2.2');
      p.setAttribute('d', 'M19 9l-7 7-7-7');
      chev.appendChild(p);
      trigger.appendChild(chev);
    }

    // Keep native <select> in DOM (sr-only accessible & compatible with Playwright selectOption)
    selectEl.classList.add('jr-native-select-hidden');
    selectEl.tabIndex = -1;
    selectEl.parentNode.insertBefore(trigger, selectEl.nextSibling);
    selectEl._jrTrigger = trigger;

    syncTriggerLabel(selectEl, trigger);

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      openMenuFor(selectEl, trigger);
    });

    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        openMenuFor(selectEl, trigger);
      }
    });

    selectEl.addEventListener('change', () => {
      syncTriggerLabel(selectEl, trigger);
    });
  }

  function enhanceAllSelects(root = document) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    root.querySelectorAll('select').forEach(enhanceSelect);
  }
  window.enhanceAllSelects = enhanceAllSelects;

  // Global keyboard & click-outside dismissal
  document.addEventListener('click', (e) => {
    if (!activeMenuEl) return;
    if (activeMenuEl.contains(e.target) || (activeTriggerEl && activeTriggerEl.contains(e.target))) return;
    closeActiveMenu(false);
  });

  document.addEventListener('keydown', (e) => {
    if (!activeMenuEl || !activeSelectEl) return;
    const opts = Array.from(activeMenuEl.querySelectorAll('.jr-select-option:not(:disabled)'));
    if (e.key === 'Escape') {
      e.preventDefault();
      closeActiveMenu(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusedIdx = (focusedIdx + 1) % Math.max(1, opts.length);
      highlightOption(activeMenuEl, focusedIdx);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusedIdx = (focusedIdx - 1 + opts.length) % Math.max(1, opts.length);
      highlightOption(activeMenuEl, focusedIdx);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = opts[focusedIdx];
      if (target) selectOptionValue(activeSelectEl, activeTriggerEl, target.dataset.optValue);
    }
  });

  window.addEventListener('scroll', () => {
    if (activeMenuEl) closeActiveMenu(false);
  }, true);

  window.addEventListener('resize', () => {
    if (activeMenuEl) closeActiveMenu(false);
  });

  // Auto-enhance initial & dynamically rendered selects (e.g. Applications rows, dynamic boards)
  let _enhanceTimer = null;
  function scheduleEnhance() {
    if (_enhanceTimer) return;
    _enhanceTimer = requestAnimationFrame(() => {
      _enhanceTimer = null;
      enhanceAllSelects(document);
    });
  }

  function initDropdowns() {
    enhanceAllSelects(document);
    if (typeof MutationObserver !== 'undefined') {
      const obs = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.type === 'childList') {
            if (m.target && m.target.tagName === 'SELECT' && m.target._jrTrigger) {
              syncTriggerLabel(m.target, m.target._jrTrigger);
            } else if (m.addedNodes && m.addedNodes.length > 0) {
              scheduleEnhance();
            }
          }
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDropdowns);
  } else {
    initDropdowns();
  }
})();
