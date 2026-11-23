# Phase 110 Plan: Tailored Package Modal Simplification, Green/Red Reformulation Approval & Light/Dark Contrast Fix

**Phase:** 110
**Status:** 📋 Planned
**Research:** [110-RESEARCH.md](.planning/phases/110/110-RESEARCH.md)

---

## Plan 110.1: Merge Overview & Telemetry into One Minimal Tab (`Resume & Match`)
**Goal:** Eliminate the confusing 3-tab split and internal telemetry jargon by merging `Overview & Resume` and `Match & ATS Telemetry` into a single, minimal, user-friendly `Resume & Match` tab alongside `Cover Letter` (2 tabs total).

### Tasks
1. **`public/index.html` (Tailored Package Modal `#applied-confirm-modal`)**:
   - Update the segmented tab bar to 2 visible tabs:
     - `Resume & Match` (`id="pkg-tab-btn-overview"`, `onclick="switchPackageTab('overview')"`) with optional gap count badge `#pkg-modal-tab-gap-badge`.
     - `Cover Letter` (`id="pkg-tab-btn-letter"`, `onclick="switchPackageTab('letter')"`).
   - Keep hidden compatibility shims (`pkg-tab-btn-match`, `pkg-tab-btn-boost`, `pkg-tab-btn-ats`, `pkg-tab-btn-insights`, `pkg-tab-panel-match`, `pkg-tab-panel-ats`, `pkg-tab-panel-boost`, `pkg-tab-panel-insights`) so any legacy callers continue to work.
   - Inside `#pkg-tab-panel-overview`, present a clean, minimal flow:
     1. **Ready Resume & Match Banner**: File name (`#pkg-modal-resume-name`) + concise match boost (`#pkg-modal-boost-comparison`, `#pkg-modal-boost-delta-pill`) with plain-English wording.
     2. **Skill Match & Gaps**: Clean progress bar, `Matched` / `In Background` / `Missing` counts, keyword pills (`#pkg-modal-insights-keywords-cloud`), `Skills Found in Your Experience` (`#pkg-modal-skills-box`), and `Missing Skills to Confirm` (`#pkg-modal-unmatched-box`).
     3. **Resume Updates (Approve or Deny)**: Plain-English `Summary Update` (`Original` vs `Updated`) and `Experience Bullet Updates` (`#pkg-modal-diff-roles-container`), removing confusing internal audit jargon (`ATS SCORE TELEMETRY`, `KEYWORD MATCH COVERAGE TELEMETRY`, `Adversarial Hiring Manager Reviewer Audit`, `Voice DNA & Clichés`, `Zero-Fabrication Guard Active`, `Single-Column OpenXML ATS Architecture`).
2. **`public/js/opportunities.js` (`switchPackageTab`)**:
   - Route `'overview'`, `'fit'`, `'match'`, `'boost'`, `'ats'`, and `'insights'` to the unified `'overview'` tab, and `'letter'` to `'letter'`.

---

## Plan 110.2: Fix Per-Reformulation Approve (Green) & Deny (Red) + State Persistence
**Goal:** Make `✓ Approve` (explicit green) and `✕ Deny` (explicit red) visibly clear, immediately responsive in the card preview, and persisted across modal close/reopen and DOCX/PDF generation.

### Tasks
1. **`src/routes/jobs.js`**:
   - Add `POST /api/jobs/:id/reformulations` accepting `{ approvedReformulations }` and persisting `job.approved_reformulations` on the matching `appliedJobs` entry in `resume.json` (returning `{ success: true, approved_reformulations }`).
2. **`public/js/opportunities.js`**:
   - Update `rolesContainer` card rendering so each reformulated bullet renders:
     - Clear green `✓ Approve` button (`bg-emerald-600 text-white border-emerald-600` when approved; subtle green outline when denied).
     - Clear red `✕ Deny` button (`bg-rose-600 text-white border-rose-600` when denied; subtle red outline when approved).
     - Plain-English status badge (`✓ Approved` in green vs `✕ Denied — Kept Original` in red) and visual dimming/strikethrough on the rejected rewrite when denied.
   - Update `window.toggleReformulationApproval(key, approved)` to:
     - Update `window.currentApprovedReformulations[key]` and `currentModalJob.approved_reformulations`.
     - Immediately update button styles, card status badge, and bullet preview styling.
     - Set `window._reformulationApprovalDirty = true` so Word/PDF downloads rebuild with the user's exact selections.
     - Persist the choice asynchronously to `POST /api/jobs/:id/reformulations` with toast feedback.

---

## Plan 110.3: Universal Light Mode & Dark Mode Contrast Fix
**Goal:** Eliminate the solid dark gap pill in Light Mode (Screenshot 3) and ensure every badge, card, button, and diff block inside the Tailored Package modal has crisp WCAG-compliant contrast in both Light and Dark themes.

### Tasks
1. **`public/js/opportunities.js`**:
   - Replace `bg-slate-800 text-slate-300 border-slate-700` (line 2442 honest-gap pill) and `bg-slate-800/70 border-slate-700` (line 2335 hardGap item) and `bg-slate-700/50 border-slate-600` (line 2507) with theme-aware soft neutral classes (`bg-slate-500/10 text-slate-400 border-slate-500/30` / `bg-[#16191E] border-[#2B3036]`).
   - Replace `bg-[#1C2026]` on buttons/cards where needed or ensure full Light Mode override in `theme.css`.
2. **`public/css/theme.css`**:
   - Add `[data-theme="light"]` overrides for `.bg-\[\#1C2026\]`, `.hover\:bg-\[\#252B33\]:hover`, `.bg-slate-800`, `.bg-slate-800\/70`, `.bg-slate-700\/50`, `.border-slate-700`, `.border-slate-600`, `.bg-emerald-500\/30`, `.bg-rose-500\/30`, `.text-emerald-200`, `.text-rose-200`, `.text-sky-200`, `.text-amber-200`, `.text-red-200`, and protect `.bg-emerald-600.text-white` / `.bg-rose-600.text-white` so solid green/red Approve/Deny buttons keep crisp white text in Light Mode.

---

## Plan 110.4: Phase 110 Verification (`tests/test-phase110.js`)
**Goal:** Verify all Phase 110 fixes with automated DOM/API/CSS assertions and zero regressions on prior Phase 106–109 suites.

### Verification Criteria
1. `public/index.html` exposes exactly 2 visible tabs (`Resume & Match` and `Cover Letter`) and removes internal telemetry headers (`ATS SCORE TELEMETRY`, `KEYWORD MATCH COVERAGE TELEMETRY`, `Adversarial Hiring Manager Reviewer Audit`).
2. `switchPackageTab` handles `'overview'`, `'match'`, `'letter'`, and legacy aliases cleanly.
3. `toggleReformulationApproval` applies explicit green (`emerald-600`) for Approve and red (`rose-600`) for Deny, updates card preview state, sets `_reformulationApprovalDirty = true`, and calls `POST /api/jobs/:id/reformulations`.
4. `POST /api/jobs/:id/reformulations` persists `approved_reformulations` in `resume.json`.
5. Zero un-overridden `bg-slate-800` dark pills remain in `opportunities.js`, and `public/css/theme.css` covers `#1C2026` and all modal light-mode surfaces.
