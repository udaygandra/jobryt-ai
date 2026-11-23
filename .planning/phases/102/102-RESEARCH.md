# Phase 102 Research: Universal Role-Identity Truth Engine, Evidence-Traced Multi-Pillar Summary Synthesis & Multi-Industry In-Place Bullet Vocabulary Translation

**Phase:** 102
**Date:** 2026-11-21
**Discovery Level:** Level 2 — Universal Multi-Industry & Multi-Board Tailoring Architecture
**Core Invariant (`GEMINI.md`):**
JobRyt AI serves job seekers worldwide across **20+ countries**, **all job boards** (LinkedIn, Indeed, Workday, Greenhouse, Lever, Ashby, Adzuna, Canada Job Bank, USAJOBS, Reed, StepStone, Seek, Naukri, Jobicy, Remotive, Himalayas, ArbeitNow), and **all industries/professions** (Healthcare & Clinical Medicine, Finance/Accounting & Audit, Civil/Mechanical/Electrical Engineering, Supply Chain/Manufacturing & Logistics, Legal/Compliance & Education, Marketing/Sales & Product, Hospitality/Retail & Service Operations, and Software/Cloud/Data/BI). Every algorithm, prompt, and test must be 100% domain-agnostic with **zero single-user or single-occupation hardcoding**.

---

## 1. Universal Edge Cases & Failure Modes Across Global Job Seekers

When candidates apply to jobs across global job boards, five universal tailoring failure modes degrade credibility and cause hiring managers to reject an otherwise qualified candidate:

### Edge Case 1: Adjacent-Role Title Inflation in the Summary Lead ("The False Identity Claim")
- **Universal Scenario Across Industries:**
  Job seekers frequently apply to adjacent roles where their skills transfer 90%+, even though their historical job title had a different occupational head noun:
  - *Healthcare (UK/US/AU):* A `Registered Nurse (PICU)` applies to `Clinical Quality & Patient Safety Specialist` or `Clinical Documentation Improvement (CDI) Specialist`.
  - *Finance & Audit (US/CA/CH):* A `Senior Financial Accountant` applies to `Internal Audit & SOX Controls Manager` or `FP&A Business Partner`.
  - *Engineering (DE/JP/US):* A `Mechanical Design Engineer` applies to `Manufacturing Quality & DFM Lead` or `BIM Infrastructure Coordinator`.
  - *Operations & Supply Chain (SG/NL/AE):* A `Warehouse Operations Supervisor` applies to `Regional Procurement & Inventory Planner`.
  - *Legal & Governance (AU/IE/GB):* A `Contract Specialist` applies to `Regulatory Compliance & Risk Governance Analyst`.
  - *Analytics & Business Systems (CA/US/IN):* A `Data Analyst` applies to `Business Analyst – Data Warehouse & BI Reporting` or `Analytics Engineer`.
- **The Failure Mode:**
  If the summary generator blindly substitutes `job.title` as the subject of Sentence 1 (`"<Job Title> with <X> years of experience..."`), the resume falsely claims the candidate has 5–8 years of experience in a job title that never appears anywhere in their work history below!
- **Universal Algorithmic Solution — Occupational Head-Noun Verification (`resolveVerifiedCandidateIdentity`):**
  1. Parse both the candidate's primary profile title and the target JD title into `{ seniorityPrefix, coreOccupation, specialtyFocus }`.
  2. Compare the JD's `coreOccupation` against all historical titles in `profile.experience` and `profile.title`.
  3. **Strict Summary Lead Invariant:** Sentence 1 of the Executive Summary MUST always open with the candidate's **verified primary title** (`verifiedTitle`), bridging immediately to the JD's top 3 evidenced functional pillars and the candidate's authentic multi-sector portfolio.
  4. **Honest Adjacent-Role Headline:** When the candidate has held the JD's `coreOccupation` (e.g., `Registered Nurse` applying to `Senior Registered Nurse - Critical Care`), the resume headline uses the cleaned JD title. When the JD's `coreOccupation` is adjacent (e.g., `Clinical Quality Specialist`, `Internal Audit Manager`, `BIM Coordinator`, `Business Analyst`), the headline bridges honestly as `<Verified Title> — <JD Specialty Focus or Core Functional Pillars>` (never falsifying the candidate's core occupation).

---

### Edge Case 2: Robotic Taxonomy Dumps & Duplicate Tool Lists in Summary Sentence 2
- **Universal Scenario Across Industries:**
  Job descriptions on all job boards organize requirements into **2 to 4 functional themes** (e.g., *Clinical Triage / EHR Documentation / Medication Audit*; or *GAAP Close / Internal Controls / Financial Modeling*; or *FEA Stress Validation / 3D BIM Coordination / ISO Quality Inspection*; or *Source Validation & Quality / Mappings & Business Rules / Data Modeling & BI Delivery*).
- **The Failure Mode:**
  Dumping internal taxonomy category names (`"spreadsheet & quantitative modeling (Power BI, DAX, Power Query), BI dashboards & data visualization (Power BI, DAX, Power Query)"`) or repeating the same parenthetical tool list twice makes the summary read like machine-generated keyword soup rather than human prose traced to real experience.
- **Universal Algorithmic Solution — Evidence-Traced 3-Pillar Semicolon Summary Synthesis (`synthesizeEvidenceTracedSummaryPillars`):**
  1. Decompose the JD's responsibilities into up to **3 distinct functional pillars** and trace each pillar to concrete actions, artifacts, and systems proven in the candidate's own experience bullets.
  2. Format Sentence 2 as **3 semicolon-separated, evidence-traced functional capability clauses** (`Experienced in <Evidence-Traced Pillar 1>; <Evidence-Traced Pillar 2>; and <Evidence-Traced Pillar 3>.`) where every noun and tool traces 100% to the candidate's resume while mirroring the JD's structure.
  3. Enforce a strict `usedSummaryTools = new Set()` deduplication guard across the entire summary so no tool or parenthetical group is ever emitted twice.

---

### Edge Case 3: Cross-Industry Counterpart Leakage & Missing Delivery-Framework Alignment in Sentence 3
- **Universal Scenario Across Career Switchers & Multi-Industry Consultants:**
  Many professionals have worked across multiple sectors (e.g., an Accountant who worked at a Hospital and now applies to an Asset Manager; an Engineer who worked in Automotive and now applies to Civil Transit; an Operations Manager who worked in Retail and now applies to Aviation Logistics; an Analyst who worked in Healthcare, Energy, and Banking and now applies to Wealth Management).
- **The Failure Mode:**
  1. Scanning all past experience bullets for collaborator nouns without filtering against the target JD's sector leaks unrelated past counterparts (such as `"clinical teams"` on a Wealth Management JD, or `"trading desks"` on a Hospital JD) into the closing pitch sentence.
  2. When the JD emphasizes a specific team delivery methodology and toolset (`Agile / Scrum teams (Jira, Confluence)`, `Lean Six Sigma / Kaizen workflows (SAP ERP)`, `ISO 9001 quality management systems`, `SOX 404 governance frameworks`, `multidisciplinary clinical care teams (Epic EHR)`) that the candidate actually has in their verified skills, failing to pair the counterparts with that verified delivery framework misses a critical recruiter signal.
  3. Ending every summary with `"to support <Company>'s <Long Job Title> priorities"` feels mechanical.
- **Universal Algorithmic Solution — JD-Filtered Counterpart & Delivery-Framework Synthesizer (`buildJdAlignedCollaborationSentence`):**
  1. Intersect counterparts evidenced in the candidate's profile with counterparts relevant to (or explicitly named in) the target JD, excluding sector-bound counterparts from unrelated past industries.
  2. Detect any shared delivery methodology / workflow tools between the JD and the candidate's verified skills (`Agile teams (Jira, Confluence)`, `Lean Six Sigma workflows (SAP ERP)`, `ISO 9001 quality systems`, `SOX 404 audit frameworks`, `multidisciplinary clinical teams (Epic EHR)`).
  3. Construct a natural, domain-aligned closing sentence connecting the counterparts and delivery framework to the JD's core deliverable outcomes (e.g., *"Works closely with <JD-Aligned Counterparts> in <Verified Framework/Tools> to turn <JD Input Needs> into <JD Deliverable Outcomes>."*).

---

### Edge Case 4: Superficial Suffix Tacking vs. Deep In-Place Bullet Vocabulary Translation
- **Universal Scenario Across All Professions:**
  Appending a generic phrase to the end of 1–2 bullets (`", supporting X and Y objectives"`) leaves the body of the experience bullets unchanged. When a recruiter reads the experience section for an adjacent or specialized role, they look for the JD's functional vocabulary **inside the action and object clauses of the bullets themselves**—but **only** where the candidate genuinely performed that work.
- **Universal Algorithmic Solution — Multi-Industry Evidence-Gated In-Place Vocabulary Translator (`translateBulletVocabularyInPlace`):**
  Instead of tacking on generic suffixes or limiting changes to 2 bullets per role, apply **Evidence-Gated In-Place Phrase Translation** across **all matching bullets in each role (up to 5 bullets per role)**. Every translation rule is gated by a strict two-sided truth condition:
  $$\text{Trigger} \iff \text{Candidate Bullet Contains Concrete Proof Pattern } E \;\land\; \text{Target JD Requests Functional Vocabulary } V$$
  When both conditions hold, the internal phrase $E$ is translated in-place to weave $V$ while preserving 100% of original metrics, proper nouns, parenthetical proofs, and uppercase domain acronyms across all 8 global career families:
  1. **Healthcare & Clinical Medicine:**
     - *Vitals / Care Plan Charting* + JD *Clinical Documentation / Interdisciplinary Care Governance* $\rightarrow$ weaves `multidisciplinary care plan documentation and clinical charting`.
     - *Bedside Triage / Resuscitation* + JD *Acute Triage Protocols / Patient Safety Escalation* $\rightarrow$ weaves `acute clinical triage protocols and emergency resuscitation escalation`.
     - *Medication Administration* + JD *Clinical Audit / Medication Safety Compliance* $\rightarrow$ weaves `medication safety compliance and clinical quality auditing`.
  2. **Finance, Accounting, Banking & Audit:**
     - *Close / General Ledger Reconciliation* + JD *Financial Close / Account Reconciliation / GAAP-IFRS Controls* $\rightarrow$ weaves `GAAP/IFRS general ledger close and account reconciliation controls`.
     - *10-K / 10-Q / Audit Schedules* + JD *Internal Control Testing / Audit Readiness / SOX Compliance* $\rightarrow$ weaves `SOX internal control verification, regulatory reporting schedules, and external audit readiness`.
     - *DCF / Forecasts / Budgets* + JD *Financial Modeling / Variance Analysis / FP&A* $\rightarrow$ weaves `multi-scenario FP&A financial modeling and variance analysis`.
  3. **Civil, Mechanical, Electrical & Industrial Engineering:**
     - *FEA / Stress / Thermal Simulation* + JD *Structural Design Verification / Safety Margins / Code Compliance* $\rightarrow$ weaves `FEA structural design verification and safety-margin compliance`.
     - *BIM / CAD Models & Drawings* + JD *3D BIM Coordination / Technical Specifications / Design Deliverables* $\rightarrow$ weaves `3D BIM coordination and engineering specification deliverables`.
     - *ISO 9001 / Contractor Inspections* + JD *Quality Assurance / Subcontractor Governance / First-Pass Yield* $\rightarrow$ weaves `ISO 9001 quality assurance auditing and contractor specification compliance`.
  4. **Supply Chain, Procurement, Manufacturing & Logistics:**
     - *Procurement / Inventory Planning* + JD *Demand Planning / Sourcing / Inventory Optimization* $\rightarrow$ weaves `ERP demand planning, strategic procurement, and inventory optimization`.
     - *Lean Six Sigma / Warehouse Logistics* + JD *Continuous Improvement / Fulfillment Efficiency / Supply Chain Operations* $\rightarrow$ weaves `Lean Six Sigma process improvement and order-fulfillment optimization`.
  5. **Legal, Regulatory Compliance & Governance:**
     - *Contract Management / CLM / Vendor Agreements* + JD *Contract Lifecycle Governance / Regulatory Compliance / Risk Audits* $\rightarrow$ weaves `enterprise contract lifecycle (CLM) governance and regulatory compliance audits`.
  6. **Marketing, Growth, Sales & Product Management:**
     - *Campaigns / CRM Workflows* + JD *Lifecycle Marketing / Conversion Optimization / Pipeline Growth* $\rightarrow$ weaves `multi-touch CRM lifecycle automation and conversion rate optimization`.
  7. **Hospitality, Retail & Multi-Site Service Operations:**
     - *Guest Relations / SLA / Scheduling* + JD *Service Delivery / Multi-Site Operations / Workforce Optimization* $\rightarrow$ weaves `multi-site service delivery, workforce scheduling optimization, and SLA governance`.
  8. **Software, Cloud, Data, BI & Business Analysis:**
     - *Mappings / Data Dictionaries / Threshold Logic* + JD *Source-to-Target Mappings / Data Definitions / Transformation Logic / Business Rules* $\rightarrow$ weaves `documented source-to-target mappings, data definitions, transformation business rules, and data dictionaries`.
     - *Joining Records Back to Source Tables/Topics* + JD *Data Lineage / Metadata / Data Flows* $\rightarrow$ weaves `traced end-to-end data lineage and source-to-target data flows by joining...`.
     - *Defined & Tracked KPIs* + JD *Metric Calculations / Aggregation Rules / BI Reporting Specifications* $\rightarrow$ weaves `defined metric calculations, aggregation rules, and BI reporting specifications for...`.
     - *Reconciled SQL Outputs vs. BI Reports* + JD *QA / UAT / Report Validation / Functional Testing* $\rightarrow$ weaves `supported QA/UAT report validation by reconciling SQL outputs against BI report deliverables`.
     - *Data Profiling, Cleaning & Data-Quality Checks* + JD *Source Data Validation / Data Profiling / Data Quality Assessment* $\rightarrow$ weaves `executed source data validation, data profiling, and automated data-quality assessments`.
     - *Row-Level Security* + JD *Role-Based Access / Security & Compliance Requirements* $\rightarrow$ weaves `enforcing role-based access controls (row-level security)`.
     - *Star Schema Fact/Dimension Design* + JD *Data Marts / Data Models Aligned to Business Rules & Reporting Needs* $\rightarrow$ weaves `designed a star-schema data mart model separating fact data from dimension tables aligned to reporting needs`.
     - *Kubernetes / Terraform / CI-CD* + JD *Infrastructure as Code / Production Reliability / Observability* $\rightarrow$ weaves `automated Infrastructure-as-Code (IaC) deployments and high-availability production reliability`.
