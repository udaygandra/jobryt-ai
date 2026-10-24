---
phase: 76
plan: 1
wave: 1
---

# Phase 76 Plan: Universal Multi-Country, Cross-Domain Semantic Competency Extraction & Section Boundary Gating

## Objective
Establish a universal, zero-hardcoding semantic competency extraction architecture that works reliably across 20+ countries, diverse industries (tech, healthcare, aviation, finance, trades, logistics, retail, education, legal, marketing), and varying experience levels (entry to executive). The engine must:
1. Prevent marketing narrative, promotional boilerplate, company history, and employer perk clauses from polluting skill pools across all international formats.
2. Leverage AI extraction when an LLM key is configured to return strictly authentic technical skills, domain tools, credentials, and professional methodologies.
3. In fallback mode, enforce universal syntactic and linguistic guards (participle rejection, verb phrase elimination, brand filtering) so sentence fragments never surface as confirmable competencies.
4. Invalidate stale cached records so live job postings immediately reflect clean, relevant competency gap analysis.

## Scope & Universal Multi-Country Guarantees
- **Geography**: Validated across postings from Canada, United States, United Kingdom, Australia, Germany, India, Singapore, UAE, etc.
- **Industries**: Aviation/Operations (Air Canada), High-Tech/AI (Syntrace), Healthcare/Clinical (Mayo Clinic / NHS), Accounting/Finance (Deloitte), Heavy Engineering (Lockheed), Trades (Rosendin Electric), B2B Sales (Salesforce), Education, and Logistics.
- **Zero Hardcoding**: All header patterns, grammar filters, and extraction logic must be structural, semantic, and universal—never hardcoding specific company names, single job titles, or localized idioms.

---

## Tasks

### Plan 76.1: Universal Header & Section Boundary Classification
- [ ] **Universal Header Categorization (`scripts/engine/jd-analyzer.js`):**
  - **Boilerplate / Overview**: Add international patterns for company overviews, promotional intros, team backgrounds, culture blurbs (`About (the job|us|our company)`, `Who we are`, `What we do`, `Company overview`, `Life at...`, `Our story`, `Why join us`).
  - **Perks & Offerings**: Add patterns for employer offerings, benefits, and rewards (`What you (get|will get)`, `What we offer`, `Perks & benefits`, `Total rewards`, `Compensation & perks`).
  - **Application Logistics**: Add patterns for application steps, contact info, and legal notes (`To apply`, `How to apply`, `Apply now`, `Submissions`, `Equal employment`, `EEO`, `Conditions of employment`, `Linguistic requirements`, `Immigration/Visas`).
  - Guarantee that text segmented into `boilerplate` is 100% excluded from skill extraction across all jobs.
- [ ] **Fenced Extraction Priority:**
  - If a job description contains structured requirement sections (`required` or `preferred`), restrict skill extraction strictly to those sections plus explicit responsibility items.
  - Exclude unclassified narrative (`other`) from keyphrase generation whenever explicit requirement headers exist.

### Plan 76.2: Universal Grammar & AI-Assisted Semantic Skill Extractor
- [ ] **AI-Assisted Competency Extraction (`scripts/engine/jd-analyzer.js` & `scripts/engine/llm-provider.js`):**
  - When an LLM provider key is available, prompt the LLM to extract clean, standardized competencies (tools, languages, frameworks, methodologies, domain licenses/certifications) with a structured JSON schema.
  - Strictly prohibit the LLM from returning conversational fragments, verbs, adjectives, or company names.
- [ ] **Universal Deterministic Fallback Guard (`scripts/engine/jd-analyzer.js` & `scripts/engine/term-matcher.js`):**
  - Reject phrases beginning or ending with verbs, participles, or action predicates (e.g. `become`, `scaled`, `trust`, `builds`, `delivers`, `bring`, `send`, `ranked`, `answering`, `measuring`, `using`).
  - Reject phrases containing conversational pronouns or determiners (`our`, `your`, `their`, `every`, `someone`, `anyone`, `we`, `you`).
  - Discard employer brand tokens dynamically derived from the posting metadata (`company` name, domain name, email domains like `@syntrace.com`, `@aircanada.ca`).
  - Ensure authentic technical tools, domain abbreviations, and credentials (e.g. `SQL`, `Python`, `Power BI`, `Snowflake`, `Fabric`, `Lean Six Sigma`, `PL-300`, `ACLS`, `CAD`, `GAAP`) are fully preserved.

### Plan 76.3: Stale Tailored Cache Migration & Pure UI Gap Presentation
- [ ] **Tailored Cache Invalidation (`scripts/engine/tailor-engine.js`):**
  - Increment cache schema version (e.g. `schema_version: 3`) or invalidate cached records that contain known sentence fragments in `adjacent` or `missing`.
  - Ensure re-opening the tailoring modal for Air Canada, Syntrace, or any previously tailored job immediately executes the clean extraction engine.
- [ ] **Client-Side Defense-in-Depth (`public/js/opportunities.js`):**
  - Verify that both "Boost Your Match" and "ATS Breakdown" tabs display identical, clean lists.

### Plan 76.4: Full Multi-Domain Verification & Automated Security Audit
- [ ] **Comprehensive Multi-Domain Test Suite (`tests/test-universal-competency-cleanliness.test.js`):**
  - **Aviation & Process Excellence** (Air Canada real posting): Zero fragments (`become part`, `iconic Canadian symbol`, `varied stakeholders`), all tools verified (`SQL`, `Power BI`, `Snowflake`, `Python`, `DAX`, `Fabric`, `Lean Six Sigma`).
  - **Fintech & AI Analytics** (Syntrace real posting): Zero perks/fragments (`scaled companies`, `every part`, `users trust`, `security part`, `real ownership`, `exposure`), all tools verified (`SQL`, `Python`, `Data Analysis`).
  - **Healthcare & Nursing** (Global clinical posting): Zero shift/hospital noise; authentic medical competencies preserved (`ACLS`, `IV Therapy`, `Patient Triage`).
  - **Heavy Engineering** (Aerospace/Defense posting): Zero corporate mission text; authentic engineering skills preserved (`FEA`, `GD&T`, `SolidWorks`, `MATLAB`).
  - **Finance & Accounting** (Global Big 4 posting): Zero team/culture noise; authentic financial standards preserved (`IFRS`, `US GAAP`, `Financial Modeling`, `SOX`).
  - **Trade & Technical** (Commercial Electrical / Construction): Zero jobsite narrative; authentic technical skills preserved (`NEC`, `Conduit Bending`, `Single-Line Diagrams`).
- [ ] **Automated Security & Vulnerability Remediation (Ponytail Safe Mode):**
  - Run npm audit & dependency vulnerability remediation (verified 0 vulnerabilities in dependency tree).
  - Run `npm run audit:security` to audit git history, `.gitignore`, local network port bindings, and zero-secret exposure.
- [ ] **Full Regression Runs:**
  - Run `node --test tests/test-universal-competency-cleanliness.test.js`.
  - Run `tests/test-tailor-matrix.test.js` (10 cross-domain personas).
  - Run `npm run test:tailor`.
  - Run `npm test`.

---

## Success Criteria
- [ ] 0 promotional/marketing fragments across any posting in any country.
- [ ] 0 employer perks or offering clauses surfaced as required skills.
- [ ] 0 conversational fragments (`become part`, `users trust`, `decisions analyzing`) surfaced as skills.
- [ ] 100% of authentic technical skills, domain tools, certifications, and industry standards preserved and surfaced.
- [ ] 100% pass rate across the 10 cross-domain personas and all regression test suites.
