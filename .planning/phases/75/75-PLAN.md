---
phase: 75
plan: 1
wave: 1
---

# Phase 75 Plan: High-Precision Competency Extraction, Role-Relevant Gap Validation & Non-Skill Elimination

## Objective
Eliminate nonsensical and non-skill items from the tailoring modal's "Relevant Competencies to Add" and "Unmatched Requirements (Posting Gaps)" confirmation lists. Ensure that every item surfaced to the candidate is an authentic, appropriate, and role-relevant competency, technical tool, domain methodology, or credential—never the target job title, a seniority modifier (`senior`, `junior`), common everyday conversational nouns/verbs (`companies`, `part`, `conversations`, `send`), isolated generic umbrella nouns (`data`), or soft behavioral buzzwords (`clear thinking`).

## Context
- `scripts/engine/jd-analyzer.js` — Keyphrase extraction, n-gram generation, title injection, stopword and filler filtering.
- `scripts/engine/term-matcher.js` — Keyphrase classification (verified, adjacent, missing), role title detection, composite skill verification.
- `scripts/engine/tailor-engine.js` — Single source of truth assembly for `suggested_skills_to_confirm` and `unmatched_requirements`.
- `public/js/opportunities.js` — Client-side rendering of modal tabs, gap analysis, and interactive skill confirmation.
- `public/index.html` — Modal markup for Boost Your Match and ATS Breakdown tabs.

---

## Tasks

### Plan 75.1: Non-Skill & Everyday Noise Elimination in JD Analyzer
- [x] **Stop Extracting Job Titles as Competencies (`scripts/engine/jd-analyzer.js`):**
  - Do NOT push `meta.cleanTitle` or `jobTitle` into `candidatePool` as keyphrases. The job title represents the target occupation, not an individual skill to confirm.
- [x] **Filter Everyday English Words & Seniority Modifiers (`scripts/engine/jd-analyzer.js`):**
  - Seniority modifiers in isolation: `senior`, `junior`, `lead`, `principal`, `staff`, `mid`, `entry`, `entry-level`, `intern`, `internship`, `associate`, `director`, `vp`, `head`, `chief`, `executive`.
  - Everyday conversational nouns: `companies`, `company`, `part`, `conversations`, `conversation`, `people`, `world`, `team`, `teams`, `member`, `members`, `join`, `things`, `touch`, `way`, `day`, `opportunity`, `opportunities`, `hands`, `office`, `workplace`, `candidate`, `candidates`, `others`, `growth`, `passion`, `interest`, `journey`, `future`, `value`, `values`, `culture`.
  - Everyday conversational verbs: `send`, `sending`, `tell`, `telling`, `talk`, `talking`, `share`, `sharing`, `bring`, `bringing`, `make`, `making`, `get`, `getting`, `take`, `taking`, `give`, `giving`, `find`, `finding`, `see`, `seeing`, `know`, `knowing`, `ask`, `asking`.
  - Isolated broad category nouns (1-grams): `data`, `business`, `work`, `role`, `environment`, `industry`, `field`, `domain`, `market`, `strategy`, `operation`, `operations`, `function`, `functions` (preserve multi-word compound competencies like `data analysis`, `data modeling`, `business intelligence`).
  - Soft behavioral buzzwords & conversational filler: `clear thinking`, `fast paced`, `detail oriented`, `good communication`, `strong communication`, `problem solving`, `critical thinking`, `high energy`, `self starter`, `team player`, `growth mindset`, `can do attitude`.

### Plan 75.2: Role-Relevant Competency Validator & Strict Matcher Guard
- [x] **Semantic Competency Classifier (`scripts/engine/term-matcher.js`):**
  - Implement `isLegitimateCompetency(term, options, profile)` in `scripts/engine/term-matcher.js`.
  - Check against role titles, seniority modifiers, everyday vocabulary, and single generic nouns.
  - Reject non-competency terms from being surfaced in `adjacent` or `missing`.
- [x] **Role Title & Context Filter (`scripts/engine/term-matcher.js` & `scripts/engine/tailor-engine.js`):**
  - Ensure `isRoleTitle` robustly matches the target role (e.g. `Data Analyst` matches target role `Data Analyst`).
  - Pass `targetRole: targetRole || brief.cleanTitle || brief.title` everywhere `matchKeyphrases` is called (in `assembleDeterministicPackage` and `tailorJobApplication`).
  - Synchronize `atsReport.adjacent` and `atsReport.missing` with vetted competencies.

### Plan 75.3: UI Presentation & Interactive Confirmation Polish
- [x] **Modal Presentation Sanitization (`public/js/opportunities.js` & `public/index.html`):**
  - In `public/js/opportunities.js`, sanitize rendered items in `pkg-modal-unmatched-list` and `pkg-modal-skills-list` so any residual non-competency tokens are blocked before DOM injection.
  - Keep count badges (`#pkg-modal-skills-count` and tab badges) synchronized with vetted counts.
  - Ensure clicking `+ Confirm & Add` on legitimate skills (e.g. `Python`) triggers smooth real-time score boosting and document regeneration.
  - In `public/index.html`, polish help text: "The employer lists these specific competencies in their posting. Confirm any you have practical experience with to immediately boost your match score."

### Plan 75.4: Comprehensive Market-Wide Regression & Verification
- [x] **Comprehensive Test Suite (`tests/test-competency-relevance-guard.test.js`):**
  - Fixture 1: Syntrace `Data Analyst` job description — asserts that `senior`, `Data`, `Data Analyst`, `companies`, `part`, `conversations`, `send`, `Clear thinking` are 100% eliminated, while `Python` (and other authentic analytical tools) are preserved as legitimate gaps.
  - Fixture 2: Healthcare / Nursing role (`Registered Nurse`) — asserts that `Registered Nurse`, `hospital`, `shift`, `people` are eliminated, while `ACLS`, `IV therapy`, `Triage` are preserved.
  - Fixture 3: Software Engineering role (`Staff Software Engineer`) — asserts that `Staff Software Engineer`, `team`, `deliver`, `code` are eliminated, while `Kubernetes`, `Go`, `Distributed Systems` are preserved.
- [x] **Full Regression Runs:**
  - Run `node --test tests/test-competency-relevance-guard.test.js tests/test-universal-keyphrase-boundaries.test.js tests/test-unified-skill-lists.test.js tests/test-light-mode-modal.test.js`.
  - Run `npm run test:tailor`.
  - Run `npm test`.

---

## Success Criteria
- [x] No job title / role title (e.g. `Data Analyst`) ever appears in "Relevant Competencies to Add" or "Unmatched Requirements (Posting Gaps)".
- [x] No seniority modifiers (e.g. `senior`, `junior`) ever appear as confirmable skills.
- [x] No everyday conversational words or verbs (e.g. `companies`, `part`, `conversations`, `send`, `people`, `world`) appear as skill gaps.
- [x] No isolated broad category nouns (e.g. `Data` in isolation) appear as skill gaps, while legitimate compound skills (`Data Analysis`, `Data Modeling`) are preserved.
- [x] No soft behavioral buzzwords (e.g. `Clear thinking`, `fast paced`) appear as technical/domain skill gaps.
- [x] Real skills (e.g. `Python`, `SQL`, `Tableau`, `Power BI`) are cleanly extracted and presented for confirmation.
- [x] 100% full test suite pass rate across the entire repository.
