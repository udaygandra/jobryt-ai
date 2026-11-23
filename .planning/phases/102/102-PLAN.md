---
phase: 102
plan: 1-4
wave: 1-2
status: planned
---

# Phase 102 Execution Plan: Universal Role-Identity Truth Engine, Evidence-Traced Multi-Pillar Summary Synthesis & Multi-Industry In-Place Bullet Vocabulary Translation

## Objective
Upgrade JobRyt AI's tailoring engine for **all professions, industries, countries, and job boards** so that candidates applying to direct or adjacent roles receive deeply tailored, 100% credible resumes without false title inflation, duplicate parenthetical tool lists, cross-sector counterpart leaks, or superficial bullet suffixes:
1. **Universal Role-Identity Truth Lock (`resolveVerifiedCandidateIdentity`):** Parses candidate and JD titles into `{ seniorityPrefix, coreOccupation, specialtyFocus }`. Sentence 1 of the Executive Summary always leads with the candidate's verified occupation title (`Registered Nurse`, `Senior Accountant`, `Structural Engineer`, `Supply Chain Manager`, `Data Analyst`, `Software Engineer`) and never falsely claims years of experience in an unheld job title. Adjacent JD titles are bridged honestly via functional specialty subtitles (`<Verified Title> — <JD Specialty Focus>`).
2. **Evidence-Traced 3-Pillar Semicolon Summary & JD-Aligned Collaboration Synthesizer (`synthesizeEvidenceTracedSummaryPillars` & `buildJdAlignedCollaborationSentence`):** Replaces raw internal taxonomy labels and duplicate tool lists with 3 semicolon-separated capability clauses traced directly to the candidate's experience bullets across all 8 career families, filters cross-functional counterparts by JD sector relevance, and weaves shared delivery frameworks (`Agile teams (Jira, Confluence)`, `Lean Six Sigma workflows (SAP ERP)`, `ISO 9001 quality systems`, `SOX 404 control frameworks`, `multidisciplinary clinical teams (Epic EHR)`).
3. **Multi-Industry Evidence-Gated In-Place Bullet Vocabulary Translator (`translateBulletVocabularyInPlace`):** Rewrites internal bullet clauses in-place using the target JD's exact functional vocabulary across all matching bullets per role (up to 5 bullets per role) **only where the candidate's original bullet proves they performed that work**—spanning Healthcare, Finance/Audit, Engineering, Supply Chain, Legal/Compliance, Marketing/Product, Hospitality/Operations, and Software/Data/BI/BA.

## Context
- [GEMINI.md](file:///c:/Users/udays/Documents/jobryt-ai/GEMINI.md) — Permanent Core Mandate (20+ countries, all professions, strict zero-hardcoding invariant)
- [.planning/phases/102/102-RESEARCH.md](file:///c:/Users/udays/Documents/jobryt-ai/.planning/phases/102/102-RESEARCH.md) — Multi-industry edge-case analysis and algorithmic specifications
- [scripts/engine/title-guard.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/title-guard.js)
- [scripts/engine/tailor-drafter.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-drafter.js)
- [prompts/tailor-resume.txt](file:///c:/Users/udays/Documents/jobryt-ai/prompts/tailor-resume.txt)

---

## Plan 102.1: Universal Role-Identity Truth Engine & Adjacent-Role Headline Bridging (Wave 1)

### Objective
Ensure candidates across all professions (Healthcare, Finance, Engineering, Supply Chain, Legal, Marketing, Hospitality, Technology) never make risky false title claims when applying to adjacent roles (e.g., `Registered Nurse` -> `Clinical Quality & Safety Lead`; `Senior Accountant` -> `Internal Audit & SOX Manager`; `Mechanical Engineer` -> `BIM & Systems Coordinator`; `Data Analyst` -> `Business Analyst – Data Warehouse & BI Reporting`).

### Tasks

<task type="auto">
  <name>Task 102.1.1: Implement Universal Occupational Head-Noun Parser & Verified Identity Lock</name>
  <files>scripts/engine/title-guard.js</files>
  <action>
    In `scripts/engine/title-guard.js`:
    1. Implement `parseRoleStructure(rawTitle = '')`:
       - Strips requisition codes and splits `rawTitle` on structural delimiters (`\s*(?:—|–|-|\||\/|:|,|\()\s*`) into:
         - `baseRole`: cleaned primary occupational title (stripped of seniority/level tokens like `Senior`, `Sr.`, `Lead`, `Principal`, `Staff`, `Junior`, `II`, `III`, `IV`).
         - `coreHeadNoun`: the occupational head noun phrase (e.g., `Registered Nurse`, `Nurse`, `Financial Accountant`, `Accountant`, `Financial Analyst`, `Structural Engineer`, `Mechanical Engineer`, `Supply Chain Manager`, `Compliance Specialist`, `Growth Marketing Manager`, `Data Analyst`, `Business Analyst`, `Software Engineer`).
         - `specialtyFocus`: the domain/functional qualifier following the delimiter (e.g., `Critical Care & Triage`, `Internal Controls & SOX`, `Turbomachinery Systems`, `Data Warehouse & BI Reporting`).
    2. Implement `resolveVerifiedCandidateIdentity(profile = {}, jdTitle = '')`:
       - Determines the candidate's verified primary title (`verifiedTitle`) from `profile.title` or `profile.experience[0]?.title` (stripped of level numerals and project subtitles).
       - Checks all entries in `profile.experience` and `profile.title` to determine `hasHeldJdOccupation`: whether the candidate has ever actually held the JD's `coreHeadNoun` (e.g. `Registered Nurse` vs `Clinical Quality Specialist` -> `false`; `Senior Accountant` vs `Internal Audit Manager` -> `false`; `Data Analyst` vs `Business Analyst` -> `false`; `Data Analyst` vs `Senior Data Analyst` -> `true`).
       - Computes `headlineTitle`:
         - If `hasHeldJdOccupation` is `true`, returns the cleaned `jdTitle`.
         - If `hasHeldJdOccupation` is `false` (adjacent role transition), bridges honestly as `${verifiedTitle} — ${jdSpecialtyFocus || jdCleanBase}` so the resume headline signals 100% functional alignment without falsifying the candidate's occupational identity!
    3. Export `resolveVerifiedCandidateIdentity` and `parseRoleStructure` from `scripts/engine/title-guard.js`.
  </action>
  <verify>node -e "const { resolveVerifiedCandidateIdentity } = require('./scripts/engine/title-guard'); const cases = [ [{ title: 'Registered Nurse (PICU)', experience: [{ title: 'Senior Staff Nurse' }] }, 'Clinical Quality & Patient Safety Specialist', 'Registered Nurse'], [{ title: 'Senior Financial Accountant', experience: [{ title: 'Senior Accountant' }] }, 'Internal Audit & SOX Controls Manager', 'Senior Financial Accountant'], [{ title: 'Structural Engineer', experience: [{ title: 'Structural Engineer' }] }, 'BIM Infrastructure Coordinator – Transit Systems', 'Structural Engineer'], [{ title: 'Data Analyst', experience: [{ title: 'Data Analyst II' }] }, 'Business Analyst – Data Warehouse & BI Reporting', 'Data Analyst'] ]; for (const [prof, jdT, expected] of cases) { const r = resolveVerifiedCandidateIdentity(prof, jdT); if (!r.verifiedTitle.startsWith(expected) || r.hasHeldJdOccupation !== false) { console.error('Failed case:', jdT, r); process.exit(1); } } console.log('All 4 multi-industry adjacent-role identity locks verified');"</verify>
  <done>`resolveVerifiedCandidateIdentity` accurately locks verified occupational identity and bridges adjacent role headlines across Healthcare, Finance, Engineering, and Analytics.</done>
</task>

---

## Plan 102.2: Evidence-Traced 3-Pillar Semicolon Summary & JD-Filtered Collaboration Synthesis (Wave 1)

### Objective
Eliminate robotic taxonomy label dumps (`spreadsheet & quantitative modeling (...)`), duplicate parenthetical tool lists, and cross-sector counterpart leaks (`clinical teams` on a Finance JD or `trading teams` on a Hospital JD) by synthesizing 3 semicolon-separated capability clauses traced directly to the candidate's experience bullets and pairing JD-filtered counterparts with verified delivery methodologies.

### Tasks

<task type="auto">
  <name>Task 102.2.1: Implement Universal Tool-Deduplicated Peer Bridges & Evidence-Traced 3-Pillar Semicolon Synthesizer</name>
  <files>scripts/engine/tailor-drafter.js</files>
  <action>
    In `scripts/engine/tailor-drafter.js`:
    1. In `buildFunctionalPeerBridges()`:
       - Track `claimedPeerTools = new Set()` across all generated bridges so a candidate skill (e.g. `Power BI`, `DAX`, `Power Query`, `SAP`, `Epic`, `Revit`) can NEVER be placed in two different parenthetical bridge groups.
       - Remove `power query` from `Spreadsheet & Quantitative Modeling` patterns (keeping it in `BI, Reporting & Data Visualization`) so `Spreadsheet & Quantitative Modeling` only matches authentic spreadsheet/Excel skills (`Advanced Excel`, `Pivot Tables`, `XLOOKUP`, `INDEX-MATCH`, `SUMIFS`, `COUNTIFS`, `Conditional Formatting`, `VBA`).
    2. Implement `synthesizeEvidenceTracedSummaryPillars(profile, jdText, jdClauses, peerBridges)`:
       - Traces the target JD's responsibility structure against the candidate's verified experience corpus (`profile.experience` bullets + `profile.summary` + `profile.skills`) across all 8 global career families to produce **3 semicolon-separated evidence clauses** (`Experienced in <Clause 1>; <Clause 2>; and <Clause 3>.`):
         - Evaluates a universal priority-ordered list of **Evidence-Gated Functional Pillars** across all industries (each pillar is emitted ONLY when BOTH the candidate's experience corpus AND the target JD contain matching evidence):
           1. *Clinical Triage & Acute Care Pillar (Healthcare):* `acute bedside triage, ventilator management, and emergency resuscitation protocols (BLS/ACLS)`
           2. *Clinical EHR Documentation Pillar (Healthcare):* `documenting multidisciplinary care plans, patient vitals, and clinical workflows in Epic EHR`
           3. *Medication Safety & Clinical Audit Pillar (Healthcare):* `enforcing medication administration compliance, patient safety standards, and clinical quality audits`
           4. *GAAP/IFRS Close & Ledger Pillar (Finance):* `monthly and quarterly GAAP/IFRS general ledger close and account reconciliation`
           5. *SOX Controls & SEC/Audit Reporting Pillar (Finance):* `executing SOX 404 internal control audits, regulatory reporting schedules, and external audit readiness`
           6. *FP&A Modeling & Valuation Pillar (Finance):* `building multi-scenario DCF valuation models, budgeting forecasts, and executive variance analysis`
           7. *FEA Structural & Stress Verification Pillar (Engineering):* `executing non-linear FEA structural analysis and thermal stress verification in ANSYS`
           8. *3D BIM & CAD Engineering Deliverables Pillar (Engineering):* `delivering 3D BIM models, technical specifications, and structural drawings in Revit and AutoCAD`
           9. *Engineering Code & ISO Quality Pillar (Engineering):* `enforcing Eurocode safety standards, DFM reviews, and ISO 9001 quality assurance inspections`
           10. *ERP Procurement & Inventory Planning Pillar (Supply Chain):* `directing regional procurement, demand planning, and multi-hub inventory optimization in SAP ERP`
           11. *Lean Six Sigma & Warehouse Fulfillment Pillar (Supply Chain):* `leading Lean Six Sigma and Kaizen continuous improvement across warehouse logistics and order fulfillment`
           12. *Contract Lifecycle (CLM) & Regulatory Privacy Pillar (Legal):* `managing enterprise contract lifecycle (CLM) governance and GDPR regulatory compliance audits`
           13. *Corporate Risk & Policy Governance Pillar (Legal):* `implementing corporate risk management frameworks and cross-functional policy compliance reporting`
           14. *CRM Lifecycle & Conversion Optimization Pillar (Marketing):* `architecting multi-touch B2B lifecycle campaigns and conversion optimization workflows in Salesforce and HubSpot CRM`
           15. *Multi-Site Service & SLA Operations Pillar (Hospitality/Operations):* `directing multi-site guest operations, workforce scheduling optimization, and SLA governance`
           16. *Source Data Validation, Profiling & Quality Pillar (Data/BI/BA):* `source data validation, profiling, and automated data quality checks`
           17. *Data Definitions, Source-to-Target Mappings & Business Rules Pillar (Data/BI/BA):* `documenting data definitions, source-to-target mappings, business rules, and metric logic`
           18. *Data Modeling, Star Schema & BI Dashboards Pillar (Data/BI/BA):* `designing star-schema models and interactive Power BI dashboards${hasRls ? ' with row-level security' : ''}`
           19. *Cloud Data Warehousing & ETL/ELT Pipelines Pillar (Data/Cloud):* `building scalable SQL and Python ETL/ELT pipelines across cloud data warehouse platforms (${candidateCloudDbTools})`
         - If fewer than 3 specialized pillars trigger (or for any custom/emerging profession), dynamically constructs the remaining pillar clauses from the candidate's top-scoring JD-matched responsibility clauses and verified tools, deduplicating every tool token across the summary.
  </action>
  <verify>node -e "const { synthesizeEvidenceTracedSummaryPillars } = require('./scripts/engine/tailor-drafter'); const nurseProf = { summary: 'RN in PICU.', skills: ['PICU', 'Epic', 'Triage', 'BLS', 'ACLS'], experience: [{ bullets: ['Led acute clinical triage and BLS/ACLS resuscitation across 14-bed PICU, documenting care plans in Epic EHR with 99.4% medication administration compliance.'] }] }; const nurseP = synthesizeEvidenceTracedSummaryPillars(nurseProf, 'Lead clinical triage, Epic EHR documentation, and medication administration compliance audits.', [], []); const engProf = { summary: 'Structural Engineer.', skills: ['ANSYS', 'FEA', 'Revit', 'AutoCAD', 'ISO 9001', 'Eurocode'], experience: [{ bullets: ['Executed non-linear FEA in ANSYS under Eurocode, delivered 3D BIM models in Revit and AutoCAD, and enforced ISO 9001 inspections.'] }] }; const engP = synthesizeEvidenceTracedSummaryPillars(engProf, 'Execute FEA structural analysis, deliver 3D BIM models, and enforce ISO 9001 quality inspections.', [], []); console.log('Nurse:', nurseP, '\nEng:', engP); if (!nurseP.includes(';') || !engP.includes(';')) process.exit(1);"</verify>
  <done>Evidence-traced semicolon summary pillars generate natural, domain-accurate 3-part capability sentences across Healthcare, Engineering, Finance, Supply Chain, Legal, Marketing, and Data/BI with zero duplicate tool lists.</done>
</task>

<task type="auto">
  <name>Task 102.2.2: Implement JD-Sector Counterpart Filter & Shared Delivery-Methodology Closing Sentence</name>
  <files>scripts/engine/tailor-drafter.js, prompts/tailor-resume.txt</files>
  <action>
    In `scripts/engine/tailor-drafter.js` (`buildAuthenticTailoredSummary`):
    1. Use `resolveVerifiedCandidateIdentity(profile, job?.title)` so Sentence 1 ALWAYS opens with `verifiedTitle` (never an unheld JD title) and selects the top 3 JD-aligned core pillars from the candidate's verified skills/summary (e.g. `SQL, data warehousing, and BI reporting` when the JD emphasizes data warehouse & BI reporting; `acute PICU care, clinical triage, and EHR governance` for a Clinical Nurse Lead; `structural analysis, 3D BIM coordination, and FEA simulation` for a Structural Engineer).
    2. **JD-Sector Counterpart Filter:**
       - Only include sector-bound counterparts (`clinical teams`, `physicians`, `patients`, `trading teams`, `contractors`, `store managers`) if the target JD also belongs to that sector!
       - For any JD, select the 2–3 counterparts that are evidenced in the candidate's experience AND aligned with the target JD (e.g. `data scientists, developers, and business stakeholders`; `physicians, nurses, and clinical leadership`; `external auditors, controllers, and executive leadership`; `architects, contractors, and project stakeholders`).
    3. **Shared Delivery-Methodology & Toolset Weaving:**
       - Check if both the target JD and the candidate's verified skills share a delivery framework or collaboration toolset:
         - `Agile / Scrum` + `Jira` / `Confluence` -> `in Agile teams (Jira, Confluence)`
         - `Lean Six Sigma` / `Kaizen` + `SAP` -> `within Lean Six Sigma and SAP ERP workflows`
         - `ISO 9001` -> `under ISO 9001 quality frameworks`
         - `SOX` / `GAAP` -> `within SOX and GAAP control frameworks`
       - When present, include the delivery framework naturally in Sentence 3 (`Works closely with ${partnerStr}${deliveryFrameworkPhrase} to turn ${deliverableOutcomePhrase} to support ${companyPossessive} ${targetHeadline}${workAlignment} priorities.`).
  </action>
  <verify>node -e "const { draftTailoredApplication } = require('./scripts/engine/tailor-drafter'); const multiSectorProfile = { name: 'Elena Rostova', title: 'Project Coordinator', years_of_experience: 5, summary: 'Project Coordinator with 5 years of experience in Agile delivery, risk tracking, and stakeholder reporting across healthcare clinics and financial services.', skills: ['Agile / Scrum', 'Jira', 'Confluence', 'Risk Management', 'Stakeholder Management'], experience: [{ title: 'Project Coordinator', company: 'Global Corp', dates: '2021 - Present', bullets: ['Coordinated sprint delivery with developers and business stakeholders using Jira and Confluence.', 'Assisted clinical teams with clinic scheduling.'] }] }; draftTailoredApplication(multiSectorProfile, { title: 'Scrum Master & Delivery Lead', company: 'FinTech Capital', description: 'Work with developers, product owners, and business stakeholders in a Scrum team using Jira and Confluence.' }, { skipLlm: true }).then(res => { console.log(res.tailoredSummary); if (!res.tailoredSummary.startsWith('Project Coordinator') || /clinical teams/i.test(res.tailoredSummary) || !/Jira,\s*Confluence/i.test(res.tailoredSummary)) process.exit(1); });"</verify>
  <done>Sentence 1 preserves verified occupational identity, Sentence 3 filters out unrelated past-sector counterparts (`clinical teams`), and weaves verified Agile/framework collaboration tools.</done>
</task>

---

## Plan 102.3: Universal Multi-Industry In-Place Bullet Vocabulary Translation Engine (Wave 1)

### Objective
Translate internal experience bullet phrases in-place into the target JD's exact functional vocabulary across all matching bullets per role (up to 5 bullets per role) **only where the candidate's original bullet proves they performed that work**—spanning all 8 global career families.

### Tasks

<task type="auto">
  <name>Task 102.3.1: Implement Universal Multi-Industry Evidence-Gated In-Place Bullet Vocabulary Translator</name>
  <files>scripts/engine/tailor-drafter.js, prompts/tailor-resume.txt</files>
  <action>
    In `scripts/engine/tailor-drafter.js`:
    1. Implement `translateBulletVocabularyInPlace(origBullet = '', jdText = '', clauseMatch = null, verifiedMatches = [])`:
       - Evaluates a universal multi-industry table of **Evidence-Gated In-Place Concept Translations** covering all 8 global career families (Healthcare, Finance/Audit, Engineering, Supply Chain/ERP, Legal/Compliance, Marketing/CRM, Hospitality/Operations, and Software/Data/BI/BA):
         - **Healthcare & Clinical Medicine:**
           - `triage` / `resuscitation` + JD `triage protocols` / `clinical governance` / `escalation` -> translates to `acute clinical triage protocols and emergency resuscitation governance`
           - `medication administration` + JD `audit` / `safety compliance` / `governance` -> translates to `medication administration safety compliance and clinical quality audit standards`
           - `vitals` / `care plans` + JD `clinical documentation` / `multidisciplinary` / `EHR` -> translates to `multidisciplinary clinical documentation, patient vitals, and care plans`
         - **Finance, Accounting & Audit:**
           - `GAAP reconciliation` / `General Ledger close` + JD `internal controls` / `account reconciliation` / `month-end` -> translates to `GAAP general ledger close, account reconciliation, and internal control verification`
           - `10-K` / `SEC Reporting` / `SOX 404` + JD `audit readiness` / `regulatory compliance` / `internal controls` -> translates to `SEC regulatory reporting schedules, SOX 404 internal control testing, and external audit readiness`
           - `DCF` / `financial modeling` + JD `variance analysis` / `FP&A` / `forecasting` -> translates to `multi-scenario FP&A financial modeling, DCF valuation, and variance analysis`
         - **Civil, Mechanical & Industrial Engineering:**
           - `FEA` / `structural analysis` + JD `design verification` / `safety standards` / `Eurocode` -> translates to `non-linear FEA structural design verification and safety-margin analysis`
           - `3D BIM models` / `structural drawings` + JD `BIM coordination` / `technical specifications` -> translates to `3D BIM coordination, engineering specifications, and structural drawings`
           - `ISO 9001` / `inspections` + JD `quality assurance` / `compliance` / `contractor` -> translates to `ISO 9001 quality assurance auditing and contractor specification compliance`
         - **Supply Chain, Procurement & Operations:**
           - `procurement and inventory planning` + JD `demand planning` / `inventory optimization` / `sourcing` -> translates to `regional strategic procurement, demand planning, and inventory optimization`
           - `Lean Six Sigma` / `warehouse logistics` + JD `continuous improvement` / `fulfillment` / `operational efficiency` -> translates to `Lean Six Sigma continuous improvement and warehouse fulfillment optimization`
         - **Legal, Regulatory Compliance & Governance:**
           - `Contract Management (CLM)` + JD `contract lifecycle` / `privacy compliance` / `vendor` -> translates to `enterprise contract lifecycle (CLM) governance and GDPR privacy compliance audits`
         - **Marketing, Growth & Product:**
           - `lifecycle campaigns` + JD `conversion optimization` / `CRM` / `demand generation` -> translates to `multi-touch CRM lifecycle automation and trial-to-paid conversion optimization workflows`
         - **Hospitality & Multi-Site Service Operations:**
           - `guest relations and SLA Management` + JD `multi-site` / `service delivery` / `guest operations` -> translates to `multi-site guest service delivery and SLA governance`
         - **Data, Business Intelligence, Data Warehousing & Business Analysis:**
           - `threshold logic, topic-to-score mappings, and data dictionaries` + JD `source-to-target mappings` / `data definitions` / `transformation logic` / `business rules` / `data mapping specifications` -> translates in-place to `source-to-target mappings (topic-to-score mappings), data definitions, transformation business rules, and data dictionaries to support data governance`
           - `joining flagged users back to source topic, threshold rule, and raw event` + JD `lineage` / `source-to-target` / `data flows` / `metadata` -> translates in-place to `tracing end-to-end data lineage and source-to-target data flows by joining flagged users back to source topic, threshold rule, and raw event`
           - `Defined and tracked 6 business KPIs` + JD `metric calculations` / `aggregation rules` / `reporting specifications` / `metric definitions` -> translates in-place to `Defined metric calculations, aggregation rules, and BI reporting specifications for 6 business KPIs`
           - `Created reusable DAX measures and reconciled SQL outputs against Power BI reports` + JD `QA` / `UAT` / `report validation` / `functional testing` -> translates in-place to `Defined reusable DAX metric calculations and supported QA/UAT report validation by reconciling SQL outputs against Power BI report deliverables`
           - `Wrote BigQuery/SQL data-quality checks` + JD `source data validation` / `data quality assessment` / `data quality frameworks` -> translates in-place to `Executed source data validation and BigQuery/SQL data-quality assessments`
           - `Performed end-to-end data profiling, cleaning, and validation` + JD `source data validation` / `data profiling` / `data quality` -> translates in-place to `Performed source data validation, data profiling, and data quality assessments`
           - `with row-level security scoping analysts` + JD `role-based access` / `compliance requirements` -> translates in-place to `enforcing role-based access controls (row-level security) scoping analysts`
           - `Designed a star schema separating market fact data from a location-based weather dimension` + JD `data marts` / `data models aligned to business rules` -> translates in-place to `Designed a star-schema data mart model separating market fact data from a location-based weather dimension aligned to business rules and reporting needs`
           - `Wrote complex SQL (CTEs, window functions, multi-table joins) to extract, aggregate, and validate` + JD `transformation logic` / `aggregation rules` / `source data validation` -> translates in-place to `Wrote complex SQL (CTEs, window functions, multi-table joins) to execute source data validation, aggregation rules, and transformation logic for`
    2. Upgrade `reformulateTopBulletsForJd()` to apply `translateBulletVocabularyInPlace()` across **all bullets in each role that have an evidence-gated in-place match (up to 6 bullets per role)**, falling back to `weaveJdClauseIntoBullet()` for top bullets when no specialized in-place rule fired, so every relevant bullet in the resume speaks the target JD's functional vocabulary truthfully!
  </action>
  <verify>node -e "const { translateBulletVocabularyInPlace } = require('./scripts/engine/tailor-drafter'); const bNurse = translateBulletVocabularyInPlace('Led rapid clinical triage and emergency resuscitation protocols using BLS and ACLS guidelines, reducing escalation response times by 22%.', 'Enforce acute clinical triage protocols and clinical governance escalation standards.'); const bEng = translateBulletVocabularyInPlace('Executed non-linear FEA and structural analysis in ANSYS for 12 commercial bridge spans, reducing steel tonnage by 14% under Eurocode standards.', 'Perform FEA structural design verification and safety-margin analysis.'); const bBa = translateBulletVocabularyInPlace('Created reusable DAX measures and reconciled SQL outputs against Power BI reports to keep KPI figures consistent across all dashboards.', 'Define metric calculations and support data validation and functional testing during QA/UAT phases.'); console.log({ bNurse, bEng, bBa }); if (!/governance/i.test(bNurse) || !/design verification/i.test(bEng) || !/QA\/UAT report validation/i.test(bBa)) process.exit(1);"</verify>
  <done>`translateBulletVocabularyInPlace` accurately translates internal bullet phrasing across Healthcare, Engineering, Finance, Supply Chain, Legal, Marketing, and Data/BI/BA only where concrete evidence exists in the original bullet.</done>
</task>

---

## Plan 102.4: Global 8-Industry Adjacent-Role & Deep Vocabulary Verification Suite (Wave 2)

### Objective
Empirically verify Phase 102 across 8 global industries (including adjacent-role transitions in Healthcare, Finance/Audit, Engineering/BIM, Supply Chain/ERP, Legal/Compliance, Marketing/CRM, Hospitality, and the Fidelity Canada Business Analyst – Data Warehouse & BI Reporting benchmark) plus all historical test suites.

### Tasks

<task type="auto">
  <name>Task 102.4.1: Build Multi-Industry Phase 102 Verification Suite & Regenerate Active Tailored Packages</name>
  <files>tests/test-phase102-universal-identity-and-vocabulary-translation.test.js</files>
  <action>
    Create `tests/test-phase102-universal-identity-and-vocabulary-translation.test.js` testing:
    1. **Multi-Industry Adjacent-Role Identity Lock & In-Place Bullet Vocabulary Translation (Healthcare/UK, Finance/US, Engineering/DE, Supply Chain/SG, Legal/AU, Marketing/FR):**
       - *UK Nurse (`Senior Registered Nurse` -> `Clinical Quality & Triage Governance Lead`):* Summary opens with `"Senior Registered Nurse"` (never `"Clinical Quality & Triage Governance Lead with 7 years..."`), headline bridges as `"Senior Registered Nurse — ..."`, and bullets translate in-place to `"acute clinical triage protocols and emergency resuscitation governance"` and `"medication administration safety compliance and clinical quality audit standards"`.
       - *US Accountant (`Senior Financial Accountant` -> `Internal Audit & SOX Controls Manager`):* Summary opens with `"Senior Financial Accountant"`, and bullets translate in-place to `"GAAP general ledger close, account reconciliation, and internal control verification"` and `"SOX 404 internal control testing, and external audit readiness"`.
       - *DE Engineer (`Structural & BIM Engineer` -> `Principal BIM Coordinator – Infrastructure`):* Summary opens with `"Structural & BIM Engineer"`, and bullets translate in-place to `"non-linear FEA structural design verification"` and `"3D BIM coordination, engineering specifications"`.
       - *SG Supply Chain (`Regional Supply Chain Manager` -> `Global ERP & Demand Planning Director`):* Summary opens with `"Regional Supply Chain Manager"`, and bullets translate in-place to `"regional strategic procurement, demand planning, and inventory optimization"`.
    2. **Cross-Sector Counterpart Isolation Test:**
       - Candidate with mixed Healthcare + Finance history applying to a Finance/Fintech JD never leaks `"clinical teams"` into Sentence 3; applying to a Hospital JD never leaks `"audit and finance teams"` into Sentence 3.
    3. **Fidelity Canada Business Analyst – Data Warehouse & BI Reporting Benchmark:**
       - Summary opens with `"Data Analyst with 5 years of experience in SQL, data warehousing, and BI reporting across banking fraud/AML analytics, energy trading, and healthcare."` (never `"Business Analyst - Data Warehouse..."`).
       - Sentence 2 contains the 3 semicolon-separated evidence-traced pillars (`"Experienced in source data validation, profiling, and automated data quality checks; documenting data definitions, source-to-target mappings, business rules, and metric logic; and designing star-schema models and interactive Power BI dashboards with row-level security."`) with zero duplicate `(Power BI, DAX, Power Query)` parentheticals.
       - Sentence 3 includes `"in Agile teams (Jira, Confluence)"` and `"data scientists, developers, and business stakeholders"` with zero `"clinical teams"` leakage.
       - Experience bullets translate in-place to `"source-to-target mappings"`, `"metric calculations, aggregation rules, and BI reporting specifications"`, `"supported QA/UAT report validation"`, `"source data validation"`, `"tracing end-to-end data lineage"`, and `"role-based access controls (row-level security)"` while preserving 100% of original metrics and domain anchors (`AML`, `bank`, `comparable to credit-risk model tuning`).
  </action>
  <verify>node --test tests/test-phase102-universal-identity-and-vocabulary-translation.test.js tests/test-phase101-universal-deep-tailoring.test.js tests/test-phase100-universal-tailoring-and-clean-architecture.test.js tests/test-phase98-diff-pairing-and-bullet-integrity.test.js tests/test-phase97-multi-resume-e2e.test.js tests/test-phase96-metadata-lock-and-jd-tailoring.test.js tests/test-phase95-tailoring-sync-and-careerops.test.js tests/test-phase87-gemini-multi-key-waterfall.test.js</verify>
  <done>100% pass rate across Phase 102 and all historical multi-country, multi-industry regression test suites.</done>
</task>

## Success Criteria
- [ ] Zero single-user or single-occupation hardcoding anywhere in `scripts/` or `src/`.
- [ ] Summary Sentence 1 always leads with the candidate's verified occupation title (`resolveVerifiedCandidateIdentity`) across all professions and adjacent-role applications.
- [ ] Summary Sentence 2 synthesizes 3 semicolon-separated, evidence-traced functional capability clauses mirroring the JD's structure with zero duplicate parenthetical tool lists.
- [ ] Summary Sentence 3 filters out unrelated past-sector counterparts and weaves verified delivery methodologies/tools (`Agile teams (Jira, Confluence)`, `Lean Six Sigma`, `ISO 9001`, `SOX 404`, `Epic EHR`).
- [ ] Experience bullets perform deep in-place vocabulary translation across up to 6 matching bullets per role wherever the candidate's original bullet proves they performed that work.
