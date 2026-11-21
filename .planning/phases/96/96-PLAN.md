# Phase 96: Universal Canonical Experience Metadata Lock, Full Skill Preservation & Cross-Domain JD Tailoring

## 1. Objective & Architectural Mandate

Ensure JobRyt AI's resume parsing and tailoring pipeline works **universally across all roles, industries, countries (20+), and work types** (`Remote`, `Hybrid`, `On-site`, `Contract`, `Full-time`, `Part-time`) with **strict zero-hardcoding**:

1. **Zero Invented Experience Locations & Zero Title/Subtitle Drift (All Professions, All Countries):**
   - Root Cause Found: `scripts/engine/resume-to-profile.js:619` backfills `exp.location = (exp.location || c.location || 'Remote / Hybrid').trim()`, copying the candidate's header city onto every historical role even when the original resume had no location per role. Additionally, `scripts/engine/title-guard.js:58-64` locks `title`, `company`, and `dates`, but does not lock `location` back to `matchedMaster.location || ''`.
   - Fix: Never invent or inherit `exp.location` from header contact info. Preserve `title` (including domain/specialty subtitles such as `— Power Trading & Market Analytics`, `— Pediatric ICU`, `— EMEA Audit`, `— Structural Systems`), `company`, `dates`, and `location` (empty if omitted) verbatim from the candidate's original Master Profile.
2. **100% Verified Skill Preservation & JD-First Ordering (All Career Tracks):**
   - Root Cause Found: Parenthetical, hyphenated, or domain-specific skills from the candidate's original resume (e.g., `Data Modeling (Star Schema)`, `VBA (basic)`, `XLOOKUP`, `INDEX-MATCH`, `CTEs`, `Views`, `Confluence`, or non-tech equivalents like `ISO 9001`, `GAAP/SOX`, `ACLS/BLS`, `CLM`) can be dropped or stripped during parsing/tailoring.
   - Fix: Preserve 100% of verified skills and original category groupings from `profile.skills` / `profile.skills_categorized`, while algorithmically sorting JD-matched skills (`existing`, `supportedByResume`, `confirmedSkills`) to the front of each category.
3. **Universal JD-Driven Bullet Scoring & Summary Bridging (No Role/Industry Bias):**
   - Upgrade `scoreBulletRelevance()` in `scripts/engine/tailor-drafter.js` to score bullets against **both** extracted JD requirements/keywords **and** runtime-extracted JD theme tokens (noun/domain token overlap against the JD text—zero hardcoded industry lists), so documentation, governance, clinical triage, financial audit, engineering design, or supply-chain bullets are promoted whenever the target JD emphasizes them.
   - Upgrade `buildDeterministicResume()` summary synthesis with proper English possessive formatting (`formatPossessive(company)` -> `Inizio Partners'` vs `Acme Corp's`), dynamic JD-matched competency bridging, and work-type awareness (`Remote`/`Hybrid`/`On-site`/`Contract`).

---

## 2. Plan Decomposition & Work Packages

### **Plan 96.1: Universal Canonical Role Metadata Lock (Zero Invented Locations, Exact Titles & Dates)**
- **Files:** `scripts/engine/resume-to-profile.js`, `scripts/engine/title-guard.js`, `scripts/engine/render-resume-docx.js`, `scripts/engine/render-resume-pdf.js`
- **Implementation:**
  - In `resume-to-profile.js:619`, change `let location = (exp.location || c.location || 'Remote / Hybrid').trim();` to `let location = (exp.location || '').trim();`. Only populate `exp.location` if explicitly present on that role or matched in `compLocMatch`.
  - In `title-guard.js` (`lockHistoricalTitles`), lock `title`, `company`, `dates`, and `location: matchedMaster.location !== undefined ? matchedMaster.location : ''` to `matchedMaster` so neither LLM nor deterministic fallback can invent a location or truncate a role subtitle.
  - Verify `render-resume-docx.js` and `render-resume-pdf.js` omit `(${location})` cleanly when `exp.location` is empty.

### **Plan 96.2: 100% Verified Skill Preservation & JD-First Ordering**
- **Files:** `scripts/engine/tailor-drafter.js`, `scripts/engine/tailor-fact-verifier.js`
- **Implementation:**
  - In `tailor-drafter.js`, ensure `buildCategorizedSkills()` preserves every skill from `profile.skills_categorized` and `profile.skills` (never dropping parentheticals or non-JD verified skills), while sorting JD-matched skills (`existing`, `supportedByResume`, `confirmedSkills`) first within each category.
  - Ensure `tailor-fact-verifier.js` retains all skills grounded in `masterProfile.skills`, `masterProfile.skills_categorized`, `confirmedSkills`, and `supportedByResume` prose.

### **Plan 96.3: Universal JD-Theme Bullet Scoring, Possessive Grammar & Work-Type Framing**
- **Files:** `scripts/engine/tailor-drafter.js`, `prompts/tailor-resume.txt`
- **Implementation:**
  - Add `extractJdThemeTokens(jdText)` (pure algorithmic stopword-filtered content-token extraction from the JD—zero hardcoded domain keywords) and combine with `jdKeywords` in `scoreBulletRelevance()` so any profession's bullets are accurately ranked for the specific JD.
  - Add `formatPossessive(name)` (`name.endsWith('s') || name.endsWith('S') ? `${name}'` : `${name}'s``) for clean employer naming in summaries.
  - Update `prompts/tailor-resume.txt` to explicitly mandate: preserve exact role titles (including subtitles), exact dates, and omit `location` unless present in the original role; preserve all verified skills while prioritizing JD matches; adapt framing to any career track, country, and work type.

### **Plan 96.4: Global Multi-Role, Multi-Country, Multi-Work-Type Empirical Verification**
- **Files:** `tests/test-phase96-metadata-lock-and-jd-tailoring.test.js`
- **Verification Matrix (6 Global Personas + Regression):**
  1. **Data Analyst** (Toronto, Canada — Hybrid, no role locations in original resume, subtitles preserved, all Excel/SQL/BI skills preserved, `Inizio Partners'` possessive).
  2. **Registered Nurse — PICU** (London, UK — On-site, `A4`, clinical credentials preserved, zero invented locations).
  3. **Senior Accountant / CPA** (New York, US — Hybrid, `LETTER`, GAAP/SOX/IFRS preserved).
  4. **Mechanical Design Engineer** (Munich, Germany — On-site, `A4`, SolidWorks/FEA/ISO 9001 preserved, explicit role location kept when present in original).
  5. **Supply Chain & Operations Manager** (Singapore — Full-time, `A4`, Lean Six Sigma/SAP ERP preserved).
  6. **Digital Marketing & Growth Lead** (Sydney, Australia — Remote, `A4`, SEO/CRM/A-B testing preserved).
