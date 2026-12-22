---
phase: 164
plan: 1
wave: 1
---

# Plan 164: App-Wide Light/Dark Theme Parity Guard & Single Canonical Skill Ledger v5 (100% Feed ↔ Tailor Modal Parity)

## Objective
1. Eliminate every dark-component leak in Light Mode across the entire application (starting with `bg-[#1A1D23]` `Partial Description` callout and `bg-[#1C1618]` warning boxes, plus all opacity/border/text discrepancies) and add an automated build-time Light Mode parity check to `verify-frontend.js` so dark leaks can never regress.
2. Unify Feed (`Find Jobs`) and `Apply & Tailor PDF` modal onto ONE single authoritative skill extraction & matching contract (**Single Canonical Skill Ledger v5**) with OR-alternative group satisfaction, strict Required vs Preferred separation, zero generic/prose noise, and bidirectional SQLite sync so users see the **exact same high-precision skill matches everywhere**.

## Context
- `public/css/theme.css`, `public/js/opportunities.js`, `scripts/admin/verify-frontend.js`
- `prompts/job-scoring.txt`
- `scripts/engine/tailor-gap-classifier.js`
- `scripts/engine/canonical-skill-registry.js`
- `scripts/engine/node-logic.js`
- `src/routes/jobs.js`
- `tests/test-phase164-theme-and-skill-parity.test.js`

## Tasks

<task type="auto">
  <name>Wave 1: Fix All Light Mode Dark-Component Leaks Across App & Add Automated Theme Parity Gate to verify-frontend.js</name>
  <files>public/css/theme.css, scripts/admin/verify-frontend.js</files>
  <action>
    1. Audit every dark background hex (`bg-[#...]`), opacity variant (`bg-[#...]/XX`), dark border, and light-only text class (`text-[#CBD5E1]`, `text-[#E8E6E1]`, `text-[#9AA0A6]`) across `public/index.html` and all `public/js/*.js`.
    2. Add complete `[data-theme="light"]` overrides in `public/css/theme.css` for:
       - `bg-[#1A1D23]` (Partial Description box & callouts → warm `#FFFBEB` / `#F8FAFC` light surface with crisp `#1E232B` / `#475569` text & `#D97706`/30 border).
       - `bg-[#1C1618]` (Warning/alert containers → soft `#FEF2F2` / `#FFF7ED` light tint with readable dark slate/red text).
       - Any remaining unmapped dark hexes, opacity variants (`bg-[#16191E]/...`, `bg-[#111317]/...`, `bg-[#242830]/...`), and muted/light text tokens (`text-[#CBD5E1]`, `text-[#D1D5DB]`) inside light surfaces.
    3. Add an automated **Light Mode Theme Parity Check** inside `scripts/admin/verify-frontend.js` that scans all `public/index.html` and `public/js/*.js` for dark `bg-[#xxxxxx]` classes (RGB < 0x55) and FAILS the build if any dark background class lacks a `[data-theme="light"]` override in `public/css/theme.css`!
  </action>
  <verify>node scripts/admin/verify-frontend.js</verify>
  <done>Zero unmapped dark background classes across the entire app, Partial Description & all callouts render cleanly in Light Mode, and build-time verify-frontend enforces theme parity permanently.</done>
</task>

<task type="auto">
  <name>Wave 2: Build Single Canonical Skill Ledger v5 (OR-Alternative Satisfaction, Required vs Preferred Split & Noise Purity)</name>
  <files>prompts/job-scoring.txt, scripts/engine/canonical-skill-registry.js, scripts/engine/tailor-gap-classifier.js</files>
  <action>
    1. In `prompts/job-scoring.txt`:
       - Add strict **OR-Alternative Group** instruction (`alternative_skill_groups: [["Tool A", "Tool B", "Tool C"]]`) for JD clauses like `"such as Tableau, Looker, Sigma, or Mode"` or `"AWS, Azure, or GCP"` or `"Epic, Cerner, or Meditech"` across all professions.
       - Tighten exclusions against standalone business models (`B2B`, `B2C`), bare 2-letter generic buzzwords (`AI`), and prose review phrases (`Domain-specific Documentation Review`), and require clean Title/Canonical casing.
    2. In `scripts/engine/canonical-skill-registry.js`:
       - Reject standalone non-skill business models (`B2B`, `B2C`, `D2C`), bare `AI` (keep specific `Generative AI`, `AI Agents`, `Machine Learning`), and generic `"Domain-specific ..."` prose clauses universally.
       - Normalize casing cleanly (`forecasting` → `Forecasting`, preserving acronyms like `SQL`, `FP&A`, `ICU`, `GAAP`).
    3. In `scripts/engine/tailor-gap-classifier.js`:
       - Implement unified **`buildCanonicalSkillLedger(job, profile, options)`** (`SKILL_LEDGER_VERSION = 5`):
         - Evaluates `required_skills` and `preferred_skills` separately so nice-to-have `preferred_skills` NEVER inflate mandatory `missing_skills`!
         - Applies **OR-Alternative Group Satisfaction**: if a candidate matches ANY member (or semantic peer) in an `alternative_skill_groups` cluster, the remaining siblings in that OR-group are suppressed from `missing_skills` (zero fake 4× missing-tool penalties!).
         - Guarantees exact 1-to-1 conservation math: `key_matched_skills` + `missing_skills` = exact `required_skills` (with `preferred_skills` tracked separately as `preferred_matched` / `preferred_missing`).
  </action>
  <verify>node --test tests/test-phase164-theme-and-skill-parity.test.js</verify>
  <done>Single Canonical Skill Ledger v5 enforces exact Required vs Preferred separation, OR-alternative satisfaction, and zero business-model/prose noise across all professions.</done>
</task>

<task type="auto">
  <name>Wave 3: Wire 100% Feed ↔ Tailor Modal Parity (Single Source of Truth in node-logic.js, jobs.js & opportunities.js)</name>
  <files>scripts/engine/node-logic.js, src/routes/jobs.js, public/js/opportunities.js, tests/test-phase164-theme-and-skill-parity.test.js, package.json</files>
  <action>
    1. In `scripts/engine/node-logic.js` (`runParseScore`):
       - Call `buildCanonicalSkillLedger()` directly so every newly scored job enters `pending_jobs` with `_skill_ledger_version: 5`, exact `required_skills`, `preferred_skills`, `key_matched_skills`, `missing_skills`, and `alternative_skill_groups`.
    2. In `src/routes/jobs.js`:
       - Bump `SKILL_LEDGER_VERSION = 5`.
       - In `GET /api/jobs/pending` (lazy self-healing) and `POST /api/jobs/apply` (Tailor Modal): use the **exact same `buildCanonicalSkillLedger()`**.
       - When `POST /api/jobs/apply` runs on a `full` JD that already has `_skill_ledger_version === 5`, reuse its exact persisted canonical ledger (zero re-invention, 100% Feed ↔ Modal parity!).
       - When `POST /api/jobs/apply` hydrates a `preview` JD into a `full` JD, persist the newly computed v5 ledger straight back into `pending_jobs` AND return it in the response so the Feed card updates in sync!
    3. In `public/js/opportunities.js`:
       - On `jd_completeness === 'preview'` with `< 2` concrete skills, render a clean `"Preview only — load full description for complete skill match"` note instead of noisy 1-chip placeholders.
       - When the Tailor Modal returns an updated v5 skill ledger, sync `window.allLoadedPendingJobs` and refresh that card immediately so Feed and Modal never disagree.
    4. Create `tests/test-phase164-theme-and-skill-parity.test.js` testing Light Mode CSS coverage, OR-alternative group satisfaction across Tech/Healthcare/Finance, Required vs Preferred conservation math, noise rejection (`B2B`, `AI`, `Domain-specific Documentation Review`), and 100% Feed ↔ Modal parity.
    5. Wire into `package.json`, run `npm test`, `npm run verify:boot`, `npm run audit:security` (`7/7`), and rebuild healthy Docker `web`.
  </action>
  <verify>npm run verify:boot && npm run audit:security && npm test</verify>
  <done>100% Feed ↔ Tailor Modal skill parity verified, Light Mode has 0 dark-component leaks, all QA suites + 7/7 security audit + Docker rebuild pass.</done>
</task>

## Success Criteria
- [ ] Zero unmapped dark `bg-[#xxxxxx]` classes across all `public/` HTML/JS files in Light Mode, enforced permanently by `verify-frontend.js`.
- [ ] Single Canonical Skill Ledger v5 (`buildCanonicalSkillLedger`) powers BOTH Find Jobs and Apply & Tailor PDF with 100% identical matched/missing skills.
- [ ] OR-alternative tool groups (e.g. `Tableau / Looker / Sigma / Mode`, `AWS / Azure / GCP`, `Epic / Cerner`) never inflate missing gaps when candidate matches a peer.
- [ ] `npm test`, `verify-frontend`, `verify:boot`, `audit:security` (`7/7`), and healthy Docker rebuild pass.
