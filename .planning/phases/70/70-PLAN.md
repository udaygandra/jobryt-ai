# Phase 70 Plan: Universal Truth-Locked Tailoring Pipeline

**Milestone:** v1.2-Polish-and-Optimization  
**Status:** ✅ Complete  
**Dependencies:** Phase 69 Complete  
**Approach:** In-place updates to original files (no migration files, no parallel `v2` directories).  
**Architectural Directive:** Universal multi-user, multi-career design. Zero hardcoding of job titles, industries, tools, or locations. All logic is programmatic and dynamic.

---

## 1. Objectives & Overview
Upgrade the existing resume and cover letter tailoring pipeline so that every generated package is truth-locked to the candidate's master profile, validated after parsing, and cached correctly across **any career, role, industry, or user preference**:
1. **Zero Fabrication**: Output must never contain a skill, metric, title, employer, or date that cannot be traced to the active candidate profile or explicit candidate confirmations.
2. **Profile Immutability**: The candidate profile is never modified by the tailoring engine.
3. **Multi-Factor Cache Key**: `buildCacheKey` derives from all runtime generation inputs (profile hash, prompt hash, provider, model, job title, company, normalized JD, confirmed additions), preventing stale cache hits.
4. **Deterministic Post-Parse Validation**: Immediate evaluation with stable error codes, a 1-shot repair retry on error, and `needs_review` flagging without document export if errors persist.
5. **Universal Document Generation**: Clean single-column DOCX and Unicode PDF engines formatting verified headlines, role descriptors, and verbatim qualified skills for any profession.

---

## 2. Waves & Work Breakdown

```mermaid
graph TD
  Wave1[Wave 1: Profile Hygiene & Multi-Factor Cache<br>Plan 70.1: R5, R7] --> Wave2[Wave 2: Universal Prompt, Schema & Deterministic Guards<br>Plan 70.2: R1, R2, R4]
  Wave2 --> Wave3[Wave 3: Post-Parse Validator & Repair Retry<br>Plan 70.3: R3]
  Wave3 --> Wave4[Wave 4: Universal Document Generators DOCX & PDF<br>Plan 70.4: R9]
  Wave4 --> Wave5[Wave 5: Candidate Confirmation & Fit Gate<br>Plan 70.5: R6, R8]
  Wave5 --> Wave6[Wave 6: Comprehensive Multi-Domain Test Suite<br>Plan 70.6: R10]
```

---

### Plan 70.1 (Wave 1): Universal Profile Ingestion Normalizer & Multi-Factor Cache Key
- **Status:** ✅ Complete
- **Requirements Satisfied:** R5 (Universal text hygiene & stable position IDs), R7 (Multi-factor cache key)
- **Target Files (Originals Modified Directly):**
  - `scripts/engine/local-resume-extractor.js`: Universal text normalizer function `normalizeIngestedText(text)`:
    - Punctuation spacing: `text.replace(/\s+([),.?!;:])/g, '$1')`
    - Stray parentheses commas: `text.replace(/\(\s*,\s*/g, '(').replace(/\s*,\s*\)/g, ')')`
    - Split-sentence bullet merger: detects unpunctuated bullets followed by a bullet starting with lowercase or a coordinating conjunction (`and`, `or`, `but`, `with`, `to`) and merges them into one sentence.
    - Deterministic algorithmic ID assigner for experience positions:
      `pos_${crypto.createHash('md5').update((e.role||'') + (e.company||'') + (e.dates||'')).digest('hex').slice(0, 8)}`
  - `data/profiles/master-profile.json`: Clean in place using the universal normalizer, assign stable algorithmic IDs to positions, map `project` to `role_descriptor`, preserve verbatim skill qualifiers, and ensure `updated_at` timestamp.
  - `scripts/engine/tailor-engine.js`:
    - Implement `buildCacheKey({ profile, promptHash, provider, model, jobTitle, company, normalizedJd, confirmedAdditions })` using SHA-256.
    - Invalidate legacy v1 cache (require matching `cache_key`).
- **Verification Command:**
  ```bash
  node -e "const p = require('./data/profiles/master-profile.json'); console.log('Universal IDs:', p.experience.map(e => e.id));"
  node --test tests/test-cache-invalidation.test.js
  ```

---

### Plan 70.2 (Wave 2): Universal Prompt Specification, Schema & Deterministic Guards
- **Status:** ✅ Complete
- **Requirements Satisfied:** R1 (Universal prompt template), R2 (Schema & local TF-IDF ATS fit), R4 (Deterministic guards)
- **Target Files (Originals Modified Directly):**
  - `prompts/resume-tailoring.txt`: Ensure template maintains universal multi-career structure with generic placeholders (`{{role}}`, `{{specialty}}`, `{{seniority}}`, `{{country}}`) and engine variable injections (`{{GUARDED_TITLE}}`, `{{YEARS_EXPERIENCE}}`, `{{JOB_TITLE}}`, `{{COMPANY}}`, `{{JOB_DESCRIPTION}}`, `{{PROFILE_JSON}}`, `{{CONFIRMED_ADDITIONS_JSON}}`).
  - `scripts/engine/tailor-engine.js`:
    - Implement local domain-agnostic TF-IDF matcher `computeTfIdfAtsScore(jobDescription, resumeText)`. Remove `ats_keyword_fit` from LLM schema so ATS scoring is 100% deterministic and authentic.
    - Update `resolveGuardedRoleTitle` with regex word boundaries `\b(senior|lead|principal|staff|director|vp|head)\b` to eliminate substring collisions (e.g. "ahead" or "Lead Generation").
    - Ensure candidate headline strictly locks to a verified title from `profile.verified_titles` or verified role history, with posting keywords optionally following after a pipe (`{{Verified Title}} | {{keyword}}, {{keyword}}`).
    - Enforce skill reconciliation: any verified skill with qualifiers (e.g. `Skill (Qualifier)`) omitted or modified by the LLM is restored verbatim.
    - Target employer name scrubber: ensure `job.company` is stripped from headline, summary, skills, and bullets (permitted only in cover letter).
- **Verification Command:**
  ```bash
  node --test tests/test-deterministic-guards.test.js
  ```

---

### Plan 70.3 (Wave 3): Post-Parse Validator & One Repair Retry
- **Status:** ✅ Complete
- **Requirements Satisfied:** R3 (Post-parse validator with stable error codes & retry)
- **Target Files (Originals Modified Directly):**
  - `scripts/engine/validate-tailored.js`: Zero-dependency validator enforcing truth-locking across any candidate profile:
    - `UNVERIFIED_SKILL`: Candidate output skill not present in profile or confirmed additions.
    - `QUALIFIER_ALTERED`: Candidate skill qualifier stripped or changed.
    - `SENIORITY_INFLATION`: Headline or summary exceeds verified candidate history.
    - `EMPLOYER_NAME_LEAK`: Target employer name in resume body.
    - `DUPLICATE_BULLET`: Repeated bullet text across positions.
    - `UNVERIFIED_METRIC`: Metric in bullet not supported by source reference(s).
    - `TEMPLATE_PLACEHOLDER_LEAK`: Unresolved prompt placeholder tokens.
  - `scripts/engine/tailor-engine.js`:
    - Run `validateTailored` immediately upon JSON extraction.
    - On failure, invoke 1 repair retry prompt passing the exact error codes and descriptions.
    - If retry still fails: persist package with `needs_review: true` and diagnostics, suppress PDF/DOCX generation, and return review status. Warnings never block.
- **Verification Command:**
  ```bash
  node --test tests/test-tailor-repair-retry.test.js
  ```

---

### Plan 70.4 (Wave 4): Universal Document Generators (DOCX & PDF)
- **Status:** ✅ Complete
- **Requirements Satisfied:** R9 (Universal document generators)
- **Target Files (Originals Modified Directly):**
  - `scripts/engine/generate-resume-docx.js`:
    - Headline rendered as `Title | keyword, keyword & keyword`.
    - Role line rendered as `role — role_descriptor`.
    - Bullets rendered from `bullets[].text`.
    - Skills rendered verbatim with qualifiers intact across categories.
    - `core_competencies` rendered as "Key Focus" line.
    - Education rendered strictly from profile.
    - Single-column, native bullets, Letter and A4 handling.
  - `scripts/engine/generate-resume-pdf.js`:
    - Identical universal layout structure.
    - Unicode-safe glyph and font rendering.
    - 2-page ceiling enforcement for standard profiles.
- **Verification Command:**
  ```bash
  node --test tests/test-document-generators.test.js
  ```

---

### Plan 70.5 (Wave 5): Candidate Confirmation Flow & Fit Gate
- **Status:** ✅ Complete
- **Requirements Satisfied:** R6 (Fit gate), R8 (Universal candidate confirmation store)
- **Target Files (Originals Modified Directly):**
  - `data/profiles/confirmed-additions.json`: Universal store for confirmed skills/metrics + declined item tracker.
  - `src/routes/profile.js`: Agnostic endpoints to query, confirm, or decline suggested items.
  - `public/js/opportunities.js` & `public/index.html`: Non-blocking warning modal when `fit_level === 'low'`, listing unmet hard requirements with an explicit confirmation button to continue. Never answer screening questions automatically.
- **Verification Command:**
  ```bash
  node --test tests/test-confirmed-additions.test.js
  ```

---

### Plan 70.6 (Wave 6): Comprehensive Multi-Domain Test Suite & Acceptance
- **Status:** ✅ Complete
- **Requirements Satisfied:** R10 (Tests)
- **Target Files:**
  - `tests/validate-tailored.test.js`: All truth-lock validator test cases.
  - `tests/test-cache-invalidation.test.js`: Tests multi-factor cache invalidation across all dimensions.
  - `tests/test-deterministic-guards.test.js`: Tests seniority capping, qualifier restoration, employer scrubbing, and TF-IDF scoring.
  - `tests/test-tailor-repair-retry.test.js`: Tests post-parse validation and repair retry flow.
  - `tests/test-document-generators.test.js`: Tests DOCX and PDF generation with 2-page ceiling.
  - `tests/test-confirmed-additions.test.js`: Tests confirmed additions store immutability and API.
  - `package.json`: Updated `npm test` and `test:tailor`.
- **Verification Command:**
  ```bash
  npm run test:tailor
  ```

---

## 3. Acceptance Verification Checklist
- [x] `npm run test:tailor` passes cleanly with all truth-lock validator tests and regression suites.
- [x] Direct in-place updates to existing files; zero migration files or parallel `v2` directories.
- [x] All code is 100% universal and domain-agnostic: zero hardcoded roles, companies, or tools.
- [x] Post-parse validation rejects corrupted LLM responses, triggers 1 repair retry, and marks persisting failures as `needs_review` with no documents exported.
- [x] Editing candidate profile, prompt template, model, or job description results in an immediate cache miss.
- [x] DOCX and PDF render within 2 pages with verbatim skill qualifiers, clean role descriptors, and verified headlines.
