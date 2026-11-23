# Phase 104: Truthful, Job-Agnostic & Locale-Driven Tailoring Rewrite + Stale Code Purge

**Status:** 📋 Planned
**Milestone:** v1.2-Polish-and-Optimization
**Goal:** Make resume tailoring truthful, readable, and JD-specific for **any** job type in **any** country and language with zero hardcoded industry terms, job titles, tools, or country rules in code, while deleting stale and unused code.

---

## Plan 104.1: Locale Config Data Layer & Structured Master Profile Schema (Requirements B, F, G)
**Wave:** 1
**Files:**
- `data/config/locales.json` (new)
- `scripts/core/locale-config.js` (new)
- `scripts/engine/resume-to-profile.js`
- `scripts/engine/local-resume-extractor.js`
- `scripts/engine/render-resume-docx.js`
- `scripts/engine/render-resume-pdf.js`
- `src/routes/profile.js`

**Tasks:**
1. Create `data/config/locales.json` defining declarative per-locale rules (`US`, `CA`, `GB`, `DE`, `FR`, `AU`, `SG`, `IN`, `DEFAULT`):
   - `documentType` (`Resume` vs `CV`), `pageSize` (`LETTER` vs `A4`), `maxPages`, `maxBulletsPerRole`.
   - `personalDetails`: `{ photo: false, dateOfBirth: false, maritalStatus: false, nationality: false, allowOptIn: [...] }` (all OFF by default).
   - `formats`: date, phone, address, number, currency, salary period conventions.
   - `sectionNames` & `sectionOrder` (including localized labels for `en`, `fr`, `de`, etc., and `Personal Statement` / `Key Skills` / `Referees` where customary).
   - `workAuthorization` (`includeByDefault`, phrasing template from user facts) and `educationEquivalencyNote`.
2. Create `scripts/core/locale-config.js` (`resolveLocaleConfig(job, profile, options)`) with zero hardcoded country sets in renderer code; remove `LETTER_COUNTRIES` from `render-resume-pdf.js`.
3. Upgrade Master Profile schema & extractors (`resume-to-profile.js`, `local-resume-extractor.js`, `src/routes/profile.js`):
   - Support structured bullet evidence tags (`{ text, tools, metrics, skills, outcomes }`, backward-compatible with plain string bullets).
   - Support `approved_extra_claims` (`[{ claim, evidence_note, approved: true }]`) — only explicitly approved claims may be added to tailored output.
   - Support `personal_details_opt_in` and structured `education` (`degree`, `discipline`, `institution`, `dates`).
   - Add `detectMissingProfileInputs(profile, localeConfig, jdMetadata)` returning visible prompts (e.g., missing `education[].discipline`, missing `work_authorization` when customary or JD-requested).
4. Update `render-resume-docx.js` and `render-resume-pdf.js` to consume `localeConfig` for paper size, localized section headers/order, work-authorization visibility, personal-details gating, degree + discipline rendering, and education equivalency notes.

---

## Plan 104.2: Job-Agnostic JD Ingestion, Confidence Segmentation & Multilingual Provenance (Requirement A)
**Wave:** 1
**Files:**
- `scripts/engine/jd-analyzer.js`
- `scripts/engine/requirement-extractor.js`

**Tasks:**
1. Implement confidence-scored JD block segmentation (`segmentJdBlocks(rawText)`):
   - Classify each block as `tasks`, `requirements`, `nice_to_have`, `qualifications`, `compensation`, `legal_eeo`, `company_blurb`, `similar_jobs`, `ui_chrome`, or `unstructured` with a `confidence` score (`0.0–1.0`).
   - Handle unstructured postings (no headings) via sentence-level intent scoring; when confidence is below threshold (`< 0.55`) or block is boilerplate (`compensation`, `legal_eeo`, `company_blurb`, `similar_jobs`, `ui_chrome`), extract **zero** terms from it.
2. Implement language detection (`detectJdLanguage(text)`) supporting English and non-English JDs (e.g., French, German, Spanish), preserving multi-word phrases intact in the JD's language and honoring user-selected output language (default: JD's language).
3. Output a provenance-backed JD vocabulary list (`extractJdVocabularyWithProvenance(segmented)`):
   - Each entry: `{ term, normalized, section, sentenceIndex, sentenceText, confidence, isHardRequirement }`.
   - Enforce that nothing outside this list may be injected or matched as a JD term.
4. Normalize JD metadata (`title`, `company`, `location`, `salary: { min, max, currency, period, basis }`, `work_model`, `experience_years`, `education_req`, `authorization_req`) with `null` for missing fields.

---

## Plan 104.3: Job-Pulling Adapters, Cross-Source Dedupe & Replay Storage (Requirement J)
**Wave:** 2
**Files:**
- `scripts/engine/fetch-all-boards.js`
- `scripts/engine/board-requests.js`
- `scripts/core/jobs-db.js`

**Tasks:**
1. Refactor source adapters (LinkedIn, Indeed, Job Bank, Adzuna, USAJOBS, RSS/Company sites) to emit a single normalized schema where missing fields remain `null` (never guessed).
2. Implement cross-source deduplication (`normalize(title) + normalize(company) + normalize(location) + dateBucket`) and expired/reposted listing detection (`isExpiredOrReposted`).
3. Extend `jobs.db` schema (`jobs` / `applied_jobs`) to store `raw_jd_text`, `segmented_sections_json`, and `jd_vocabulary_json` so any tailoring run can be deterministically replayed.

---

## Plan 104.4: Clean-Slate Truth-First Rewriting, Summary, Ordering, Skills & Blocking Lint Gate (Requirements C, D, E, F, I + Stale Code Purge)
**Wave:** 2
**Files:**
- `scripts/engine/tailor-drafter.js`
- `scripts/engine/voice-dna.js`
- `scripts/engine/tailor-fact-verifier.js`
- Stale cleanup in `scripts/engine/` and `data/`

**Tasks:**
1. **Stale & Hardcoded Code Purge:**
   - Delete `PILLAR_RULES`, hardcoded `Family 1–8` regex tables in `translateBulletVocabularyInPlace()`, `cloudDbTools`/`biTools` regexes, `weaveJdClauseIntoBullet()` suffix-bolt code, `CATEGORY_PEER_MAP` / hardcoded `inferSkillCategory()` industry tables, and unused legacy wrappers.
   - Remove orphaned test-generated artifacts in `data/` (`MARCUS_VANCE_*`, `Sarah_Jennings_*`, `test_dynamic_title_*`).
2. **Truth-Checked Bullet Rewriter (`C`):**
   - Default to verbatim. Allow only: clause reordering, evidenced synonym swap (using a synonym the JD uses for the same concept the bullet already demonstrates), or shortening.
   - Implement `verifyBulletRewriteTruth(sourceBullet, rewrittenBullet, approvedExtraClaims)`: every tool, metric, entity, and outcome/verb-claim must trace to the source bullet or approved extra claims; reject outcome claims (efficiency, savings, improvement) without a source metric; on failure, fall back to verbatim.
3. **Fact-Only Summary (`D`):**
   - Generate 3–4 sentences strictly from master-profile facts (`heldTitle` or `heldTitle, jdFocusArea` headline, years, verified achievements, and stakeholder/domain terms present in master profile or JD). Never emit employer names, JD title as "priorities", or leftover slot labels.
4. **Semantic Bullet Ordering & Role Compression (`E`):**
   - Rank bullets by semantic relevance to the JD's `tasks` and `requirements` provenance list, keeping a role's context-setting bullet first if promotion would strip context.
   - Compress unrelated roles (fewer bullets) instead of reshuffling, respecting `localeConfig.maxPages`.
5. **Category-Preserving Skills (`F`):**
   - Preserve the master profile's `skills_categorized` structure, reorder categories and skills by JD relevance, and never merge categories or rename them with JD slot labels.
6. **Blocking Lint Gate (`I`):**
   - Upgrade `lintTailoredOutput(output, context)` into a blocking gate rejecting: repeated adjacent words, unbalanced brackets, lowercase sentence starts, employer or JD title in body text, configurable banned-carryover terms, low-overlap bullets that did not pass check `C`, and locale-inappropriate personal fields (`photo`, `dob`, `maritalStatus`, `nationality` when OFF).

---

## Plan 104.5: Single-Source-of-Truth Gaps, Hard-Gate Licensure & Reconciled Telemetry (Requirement H)
**Wave:** 3
**Files:**
- `scripts/engine/tailor-gap-classifier.js`
- `scripts/engine/keyword-coverage.js`
- `src/routes/jobs.js`
- `public/js/opportunities.js`

**Tasks:**
1. Compute matched/gap counts **once** per run (`computeUnifiedTelemetry`) and pass the identical object to `gap_analysis`, `ats_report`, job cards, and tailoring modal.
2. Classify gaps into `hard` (tools, licenses, certifications, legal/authorization) vs `soft` (communication, teamwork, leadership). Soft skills are evidenced from bullets and never counted as gaps.
3. Flag licenses/certifications (e.g., RN license, forklift ticket, CPA) prominently as **Hard Gates** and never imply them on the resume.
4. Generate optional cover-letter gap-bridging lines (`gapBridgingLines`) for hard gaps instead of altering resume bullets.
5. Hide the `"Zero-Fabrication Guard"` badge unless truth check `C` ran and passed; display real `before -> after` score or hide the boost display when delta is `0`.
6. Surface `missingInputs` prompts visibly in the UI when required master-profile fields (e.g., `education[].discipline`) are missing.

---

## Plan 104.6: Multi-Domain, Multi-Locale Acceptance Suite & Full Verification
**Wave:** 3
**Files:**
- `tests/test-phase104-truthful-universal-tailoring.test.js` (new)
- Update/retire any obsolete Phase 100–103 assertions that tested deleted hardcoded industry phrases

**Tasks:**
1. Build `tests/test-phase104-truthful-universal-tailoring.test.js` testing all Acceptance Criteria:
   - Fixtures: Fidelity BA, IT Minds, BMO + skilled trade (Millwright / Forklift), nursing/clinical (RN ICU), retail/hospitality (Store Manager), non-English JD (French/German), UK/EU CV-style posting, and an unstructured posting with no headings.
   - Verify: zero lint failures, zero defect-list strings, zero keywords extracted from salary/EEO/similar-jobs blocks, truth-check fallback to verbatim on unsupported term injection, locale switching (`photo`/`dob` OFF, section names & A4/Letter driven purely by `locales.json`), identical telemetry across panels, and visible `missingInputs` prompt when `discipline` is absent.
2. Rebuild `.planning/graphs/graph.json` and run the full test suite to confirm `0` failures.
