# Phase 92: CareerOps & AI-Job-Search Reverse-Engineered Tailoring Engine, Deep Hash Routing, Settings Emojis & Streamlined 3-Tab Modal

## 1. Executive Summary & Problem Statement

### Core Mandates & User Directives
1. **CareerOps & AI-Job-Search Reverse-Engineered Logic**:
   - Extract and port the best-in-class resume tailoring architecture from `tools/career-ops` and `tools/ai-job-search`:
     - **3-Bucket Zero-LLM Gap Classification (`jd-skill-gap.mjs` pattern)**: Categorize JD requirements into `existing` (profile skills), `supportedByResume` (in experience prose/certifications), and `gap` (unseen).
     - **Recruiter-Side 6-Second Clarity Gate & Formula Bullets (`recruiter-side.md`)**: Top third makes target fit unmistakable; bullets follow `Action + system/scope + tool/approach + outcome + proof`; passive weak starts ("responsible for", "helped", "assisted", "worked on") are strictly banned.
     - **Anti-AI-Slop & Exit-Narrative Summary (`_writing.md`)**: Professional summaries link verified background to target employer initiatives with clean tone.
     - **Strict Anti-Fabrication Fact Gate (`verify-cv-facts.mjs`)**: Prevents past job title drift, prevents ungrounded metric hallucinations, and verifies skills.
2. **Master Profile Immortality**:
   - **CRITICAL INVARIANT**: Under NO circumstances will `masterProfile` (`master_profile.json`) ever be mutated or modified during tailoring or skill confirmations.
   - Confirmed skills belong exclusively to the application-scoped tailored resume (`data/tailored/{jobId}/resume.json` and `job.confirmed_skills` in `jobsDb`).
3. **Application-Scoped Interactive Skill Confirmation & Category Routing**:
   - When user clicks "+ Confirm & Add" on a gap skill or background-supported skill:
     - The skill is classified into its proper semantic category (e.g., `Languages & Core`, `Frameworks & Libraries`, `Cloud & DevOps`, `Databases`, `Analytics & Tools`, `Domain Competencies`).
     - The skill is appended to `resume.json.categorized_skills` and `job.confirmed_skills`.
     - The ATS match score is recalculated dynamically to display Before & After telemetry (e.g. `Baseline: 82% → Boosted: 94% (+12% ATS Match Boost)`).
     - The tailored Word (.docx) and PDF (.pdf) documents are updated in place immediately.
4. **Immediate First-Version Generation & Persistent Downloads**:
   - As soon as the modal opens or `/api/jobs/apply` is called, the first version of the tailored resume is drafted, verified, and rendered to `.docx` and `.pdf`.
   - User can download immediately from the persistent sticky footer `[ Word (.docx) ]` and `[ PDF (.pdf) ]` buttons.
   - Redundant top download dropdown in `#pkg-modal-resume-chip` is removed to eliminate visual clutter.
5. **Modal Size Expansion & 3-Tab Consolidation**:
   - Modal expanded from cramped `max-w-3xl` to spacious `max-w-5xl`.
   - Consolidate overlapping tabs into a clean 3-tab cockpit:
     1. `Overview & Resume` (`#pkg-tab-btn-overview`): Formatted resume preview and categorized skills.
     2. `Match & ATS Telemetry` (`#pkg-tab-btn-match`): Before/After ATS score boost meter, keyword coverage bar, interactive skill confirmation list (+ Confirm & Add), Before/After diff, and reviewer check.
     3. `Cover Letter` (`#pkg-tab-btn-letter`): Forward-looking cover letter with copy & download.
6. **URL Hash Routing & Settings Emojis**:
   - Deep URL hash routing supporting `#settings/ai_connection`, `#settings/job-location`, etc.
   - Restored emojis on settings dropdown and subtabs (`🎯`, `🌐`, `⏰`, `🧠`, `⚙️`).
7. **Complete Replacement of Tailoring Logic & Test Cases**:
   - Completely rewrite `tailor-drafter.js`, `tailor-gap-classifier.js`, `tailor-fact-verifier.js`, `tailor-diff.js`, and `tailor-reviewer.js`.
   - Delete old tests (`test-phase86-next-gen-tailoring.test.js`, `test-phase88-tailoring-transparency.test.js`) and replace with unified suite `test-phase92-careerops-tailoring-engine.test.js`.

---

## 2. Plan Breakdown

### Plan 92.1: Deep URL Hash Routing & Settings Emoji Restoration (Completed)
- **Target Files**: `public/js/navigation.js`, `public/js/settings.js`, `public/index.html`
- **Accomplishments**:
  - Implemented `handleRouteFromHash()` handling `#settings/*`, `#find-jobs`, `#applications`, `#profile`, `#guide`.
  - Normalized underscores and hyphens in settings subtab hashes (`ai_connection` <-> `ai-connection`).
  - Added `hashchange` listener and synchronized `switchTab` and `switchSubtab` with `window.location.hash`.
  - Restored familiar emojis across settings dropdown and subtab buttons (`🎯`, `🌐`, `⏰`, `🧠`, `⚙️`).

### Plan 92.2: Modal Size Expansion, Tab Consolidation & Download UX Cleanup
- **Target Files**: `public/index.html`, `public/js/opportunities.js`
- **Tasks**:
  1. In `public/index.html`:
     - Change `#applied-confirm-modal .app-card` from `max-w-3xl` to `max-w-5xl`.
     - Replace 5 modal tab buttons with clean 3-tab navigation:
       - `#pkg-tab-btn-overview`: `Overview & Resume`
       - `#pkg-tab-btn-match`: `Match & ATS Telemetry`
       - `#pkg-tab-btn-letter`: `Cover Letter`
     - Remove duplicate `<select id="pkg-modal-format">` and `<a id="pkg-modal-resume-preview">Download</a>` from `#pkg-modal-resume-chip`.
     - Preserve persistent sticky footer `#btn-modal-dl-docx` and `#btn-modal-dl-pdf`.
     - Merge panels into `#pkg-tab-panel-match`:
       - Before & After ATS Score Boost header (`Baseline: 82% → Boosted: 94%`).
       - Keyword coverage progress bar.
       - Interactive skill confirmation cards (`+ Confirm & Add to Application`).
       - Tailoring diff & Recruiter review readiness.
  2. In `public/js/opportunities.js`:
     - Update `switchPackageTab()` to toggle between `overview`, `match`, and `letter`.

### Plan 92.3: Rewrite Tailoring Engine with CareerOps & AI-Job-Search Algorithms
- **Target Files**:
  - `scripts/engine/tailor-gap-classifier.js`
  - `scripts/engine/tailor-drafter.js`
  - `scripts/engine/tailor-fact-verifier.js`
  - `scripts/engine/tailor-diff.js`
  - `scripts/engine/tailor-reviewer.js`
- **Tasks**:
  1. **`tailor-gap-classifier.js`**:
     - Strict 3-bucket zero-LLM classification matching `career-ops/jd-skill-gap.mjs`:
       - `existing`: Already in candidate's skills list.
       - `supportedByResume`: Unevidenced in skills list, but demonstrably present in experience bullets or project descriptions.
       - `gap`: Demanded by JD, absent from resume.
     - Token normalization, multi-word compound subsumption, bidirectional inclusion.
  2. **`tailor-drafter.js`**:
     - Recruiter 6-second clarity gate & exit-narrative summary.
     - Business-value bullet formula: `Action + system/scope + tool/approach + outcome + proof`.
     - Active verb transformation: convert passive openers ("helped", "assisted", "responsible for") into decisive active statements.
     - Categorized skills builder supporting multi-category taxonomy:
       - `Languages & Core`, `Frameworks & Libraries`, `Cloud & DevOps`, `Databases`, `Analytics & Tools`, `Clinical & Healthcare`, `Domain Competencies`.
     - Forward-looking task-solving cover letter generator.
     - Deterministic offline engine + LLM waterfall fallback.
  3. **`tailor-fact-verifier.js`**:
     - Historical employment title-drift lock (matching canonical titles from master profile).
     - Quantified metric grounding: strip or flag ungrounded percentages, currencies, multipliers, and scale figures.
     - Factual grounding check: accept `masterProfile.skills` PLUS `job.confirmed_skills` or `drafted.confirmed_skills`, dropping unconfirmed hallucinations.
  4. **`tailor-diff.js` & `tailor-reviewer.js`**:
     - Before/After diff generation with keyword addition highlights.
     - Recruiter risk map and 6-second review audit.

### Plan 92.4: Application-Scoped Skill Confirmation, Category Routing & In-Place Document Regeneration
- **Target Files**: `src/routes/jobs.js`, `public/js/opportunities.js`
- **Tasks**:
  1. In `src/routes/jobs.js`:
     - In `POST /api/jobs/apply`:
       - Load `masterProfile` as strictly READ-ONLY.
       - Accept `confirmedSkill`, `confirmedSkills`, `targetCategory`, `forceReTailor`.
       - When skills are confirmed:
         - Keep `master_profile.json` completely untouched.
         - Update `job.confirmed_skills`.
         - Route confirmed skill into appropriate category in `resume.json.categorized_skills`.
         - Compute `baselineScore` (without confirmations) and `boostedScore` (with confirmations) and calculate `boostDelta`.
         - Re-render `docx` and `pdf` in place into `data/tailored/{jobId}/`.
         - Update `job` in `jobsDb` with new filenames and boosted score.
         - Return `{ success: true, appliedJob: job, baselineScore, boostedScore, boostDelta, gapAnalysis, ... }`.
  2. In `public/js/opportunities.js`:
     - In `confirmModalSkill(jobId, skillName)`:
       - Call `POST /api/jobs/apply` with `{ jobId, confirmedSkill: skillName, forceReTailor: true }`.
       - Update modal UI in place: show updated ATS score boost badge, update categorized skills cloud, refresh resume preview, and preserve footer download links.

### Plan 92.5: Replace Test Cases & Empirical Verification Suite
- **Target Files**:
  - Delete `tests/test-phase86-next-gen-tailoring.test.js`
  - Delete `tests/test-phase88-tailoring-transparency.test.js`
  - Create `tests/test-phase92-careerops-tailoring-engine.test.js`
  - Update `package.json`
- **Tasks**:
  1. Replace old tests with a unified 8-suite test matrix in `tests/test-phase92-careerops-tailoring-engine.test.js`:
     - Suite 1: 3-Bucket Zero-LLM Competency Gap Classification (`existing`, `supportedByResume`, `gap`).
     - Suite 2: Recruiter-Side 6-Second Clarity Gate & Business-Value Bullet Rewriting.
     - Suite 3: Historical Title Lock & Metric Grounding (Anti-Fabrication Gate).
     - Suite 4: Master Profile Immortality (Master profile remains strictly unchanged during skill confirmations).
     - Suite 5: Application-Scoped Skill Confirmation & Category Placement.
     - Suite 6: Dynamic Before & After ATS Score Boost Calculation.
     - Suite 7: In-Place Word (.docx) and PDF (.pdf) Document Rendering.
     - Suite 8: Deep URL Hash Routing Parser & Normalization.
  2. Update `package.json` `"test"` script.
  3. Run `npm test` and verify all tests pass with 100% success rate.

---

## 3. Definition of Done
1. Master profile (`master_profile.json`) is never modified or mutated by any tailoring operation or skill confirmation.
2. Tailoring logic reflects CareerOps & AI-Job-Search algorithms: 3-bucket zero-LLM classification, 6-second clarity gate, business-value bullets, and metric grounding.
3. Users can confirm skills from the JD in the modal; confirmed skills are routed to their proper categories in `resume.json` and boost the ATS score dynamically.
4. Word (.docx) and PDF (.pdf) are downloadable immediately upon opening the modal, and regenerate in place upon skill confirmation.
5. Tailoring modal is spacious (`max-w-5xl`), structured into 3 non-redundant tabs, with duplicate top download controls removed and sticky footer buttons preserved.
6. Old tailoring logic and tests are cleanly removed and replaced with the new engine and unified test suite.
7. Full `npm test` passes with zero failures.
