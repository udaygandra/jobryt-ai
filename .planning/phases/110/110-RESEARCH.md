# Phase 110 Research: Tailored Package Modal UX Simplification, Green/Red Reformulation Approval & Light/Dark Theme Audit

## 1. Root Cause Analysis (From User Screenshots & Source Inspection)

### Issue 1: Confusing 3-Tab Split & Internal Telemetry Jargon
- `public/index.html` (lines 3174–3437) currently splits the Tailored Package modal into `Overview & Resume` (`pkg-tab-panel-overview`), `Match & ATS Telemetry` (`pkg-tab-panel-match`), and `Cover Letter` (`pkg-tab-panel-letter`).
- Tab 1 (`Overview & Resume`) displays redundant/internal labels (`Single-Column OpenXML ATS Architecture`, `Zero-Fabrication Guard Active`, `Why You Fit This Role`).
- Tab 2 (`Match & ATS Telemetry`) exposes internal engineering terminology (`ATS SCORE TELEMETRY`, `KEYWORD MATCH COVERAGE TELEMETRY`, `STRUCTURED BEFORE / AFTER TRANSFORMATION DIFF`, `Adversarial Hiring Manager Reviewer Audit`, `Interview Backtrack`, `Factual Grounding`, `Voice DNA & Clichés`).
- Merging Tabs 1 and 2 into a single minimal, plain-English **Resume & Match** tab (leaving **2 tabs total**: `Resume & Match` and `Cover Letter`) removes cognitive load while keeping all actionable user controls (download, skill/gap confirmation, per-bullet approve/deny).

### Issue 2: Reformulation Approve (`✓`) / Deny (`✕`) State, Styling & Persistence
- In `public/js/opportunities.js` (lines 1786–1798 & 2516–2536):
  1. `window.currentApprovedReformulations[reformKey]` defaults to `true`, so `✓ Approve` is pre-highlighted on load, and clicking `✓ Approve` produces no visual change, no feedback, and **does not persist** `approved_reformulations` to `resume.json` unless the user downloads a file.
  2. `btn-approve-reform` / `btn-deny-reform` use `bg-[#1C2026]` (which has no `[data-theme="light"]` override in `public/css/theme.css`) and `/30` + `-200` colors that wash out in Light Mode.
  3. Clicking `Deny` does not visually indicate in the bullet card itself that the rewrite was rejected and the original bullet will be kept.
- **Fix:**
  - Add `POST /api/jobs/:id/reformulations` in `src/routes/jobs.js` to persist `approved_reformulations` on the saved `appliedJobs` entry immediately.
  - Make `✓ Approve` explicitly **green** (`bg-emerald-600 text-white border-emerald-600` when active, soft green outline when inactive) and `✕ Deny` explicitly **red** (`bg-rose-600 text-white border-rose-600` when active, soft red outline when inactive), update card status/visual state immediately, and save to backend.

### Issue 3: Light Mode Contrast Bugs (Dark Pill in `Matched Competencies & Tools`)
- Screenshot 3 (`media_1795373620963_4fb34739.jpg`) shows a solid dark rectangle pill inside `MATCHED COMPETENCIES & TOOLS:` in Light Mode.
- **Exact root cause in `public/js/opportunities.js` line 2442:**
  `let badgeClass = 'bg-slate-800 text-slate-300 border-slate-700';` (used for `honest gap` items in `pkg-modal-insights-keywords-cloud`).
- In `public/css/theme.css`, `[data-theme="light"] .text-slate-300` turns the text dark (`#1E232B`), while `.bg-slate-800` has **no** `[data-theme="light"]` override — creating dark text on a dark `#1e293b` background!
- Additional un-overridden dark classes in `opportunities.js` / `index.html`:
  - `bg-slate-800/70`, `border-slate-700`, `bg-slate-700/50`, `border-slate-600` (`opportunities.js` lines 2335, 2442, 2507)
  - `bg-[#1C2026]` (`index.html` lines 3289, 3295, 3371, 3400, 3406, 3410, 3414, 3466, 3474 and `opportunities.js` lines 1793–1794, 2108–2112, 2523–2524)
  - `text-emerald-200`, `text-rose-200`, `text-sky-200`, `text-amber-200`, `text-red-200`, `bg-emerald-500/30`, `bg-rose-500/30`

## 2. Files Targeted
1. `public/index.html` — Merge modal Tabs 1 & 2 into a clean 2-tab layout (`Resume & Match` + `Cover Letter`) with plain-English headings and hidden backward-compat shims.
2. `public/js/opportunities.js` — Update `switchPackageTab`, `toggleReformulationApproval` (green/red states + card feedback + backend persistence), and replace `bg-slate-800` / dark-only pill classes.
3. `src/routes/jobs.js` — Add `POST /api/jobs/:id/reformulations` endpoint to persist per-bullet `approved_reformulations` cleanly.
4. `public/css/theme.css` — Add comprehensive `[data-theme="light"]` overrides for `#1C2026`, `slate-800`/`700`, `-200` text shades, and `/30` badge fills, while preserving white text on solid `bg-emerald-600` / `bg-rose-600` buttons.
5. `tests/test-phase110.js` — Automated regression verification for 2-tab layout, Approve/Deny green/red & persistence, and Light/Dark contrast rules.
