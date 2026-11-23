# Phase 101 Research: Universal Multi-Industry Evidence-Grounded Tailoring, Bipartite Responsibility Alignment, Category-Peer Bridging & Profile Fidelity

**Phase:** 101
**Date:** 2026-11-21
**Discovery Level:** Level 2 — Universal Multi-Industry & Multi-Country Architectural Design
**Core Architectural Invariant (`GEMINI.md`):**
JobRyt AI serves job seekers worldwide across **20+ countries** and **all industries and professions** (Healthcare & Nursing, Finance & Accounting, Civil/Mechanical/Electrical Engineering, Supply Chain & Operations, Marketing/Sales & Product, Legal/Compliance & Education, Hospitality/Retail & Field Services, Software/Cloud & Analytics). Every algorithm, prompt, parser, and test must be 100% domain-agnostic with **zero hardcoding** and **zero single-occupation bias**.

---

## 1. Universal Problem Analysis Across All Professions & Markets

When a resume tailoring engine relies only on surface-level single-keyword matching and unconstrained LLM rewriting, it produces a "light keyword pass" (C+ quality) rather than an authentic, high-conviction tailored resume (A+ quality). Across every profession—whether a Pediatric ICU Nurse in the UK, a Structural Engineer in Germany, a CPA/Financial Auditor in the US, a Supply Chain Manager in Singapore, a Corporate Compliance Lead in Australia, or a Data/Technology Specialist in Canada—surface-level tailoring exhibits **7 universal failure modes**:

### Failure Mode 1: Loss of High-Value Domain Anchors & Comparative Proofs During LLM Rewriting
- **Universal Symptom:** When asked to "reformulate bullets", LLMs compress long experience bullets by dropping appositive clauses, regulatory/clinical/engineering acronyms, institution types, and parenthetical proofs (e.g., stripping `PICU / 14-bed acute ward`, `Eurocode / FEA thermal stress`, `GAAP / SOX 404`, `AML / real-time bank risk scoring / credit-risk calibration`, or `precision/recall/F1`), and sometimes bolt on generic filler (`"delivering end-to-end solutions"`, `"to improve operational processes"`).
- **Universal Algorithmic Solution — Structural Evidence-Anchor Lock (`preserveBulletEvidenceAnchors`):**
  Every original experience bullet contains verifiable **Structural Evidence Anchors** that can be detected purely via linguistics and typography without any domain word list:
  1. **Domain Acronyms & Initialisms:** `/\b[A-Z]{2,}(?:[-/][A-Z0-9]{2,})*\b/g` (captures clinical, regulatory, financial, engineering, and technical initialisms in any profession).
  2. **Quantitative Metrics, Rates & Scale Figures:** numbers, percentages, currencies, time intervals, and physical units.
  3. **Parenthetical & Appositive Clauses:** concrete exemplars inside `(...)` or comparative clauses (`comparable to ...`, `including ...`, `spanning ...`).
  4. **Information Density Ratio:** a reformulated bullet must retain `>= 78%` of the original bullet's character/token density and 100% of its acronyms and metrics.
  If an LLM rewrite strips any structural anchor or attaches generic filler phrases, the engine preserves the original bullet's factual body and weaves only the matched JD responsibility terminology.

### Failure Mode 2: Keyword-Only Bullet Scoring Misses the JD's Most Distinctive Functional Responsibilities
- **Universal Symptom:** Scoring experience bullets solely by isolated tool/skill nouns causes generic bullets that happen to name a common tool to outrank the bullet that proves the JD's most distinctive functional responsibility (e.g., *clinical governance & protocol documentation*, *subcontractor safety & quality auditing*, *data mapping specifications & business-rule governance*, *cross-functional engineering/clinical handoffs*, or *manual process elimination*).
- **Universal Algorithmic Solution — IDF-Weighted Bipartite Responsibility-to-Bullet Alignment (`alignBulletsWithJdResponsibilities`):**
  1. **Syntactic Responsibility Clause Extraction (`extractJdResponsibilityClauses`):** Segment the JD into discrete responsibility and requirement clauses (excluding company marketing, EEO, and benefits boilerplate).
  2. **Morphological Stem & Bigram Indexing:** Reduce content words in both JD clauses and candidate bullets to morphological stems (stripping `-ing`, `-ed`, `-tion`, `-sion`, `-ment`, `-ance`, `-ence`, `-ies`, `-es`, `-s`) and extract adjacent content bigrams.
  3. **Inverse Document Frequency (IDF) Weighting Within the JD:** Words that appear in only 1–2 responsibility clauses of the JD (high IDF: distinctive duties like *governance, mapping, triage, reconciliation, procurement, subcontract, curriculum, audit*) receive higher match weight than words repeated across the entire JD (low IDF).
  4. **Bipartite Clause Pairing:** Pair each JD responsibility clause with the candidate bullet that has the highest IDF-weighted stem + bigram overlap. Boost that bullet's rank so the candidate's strongest functional proofs sit in the top 2–3 bullets of each role, and pass the `[Matched JD Responsibility -> Candidate Bullet]` pair to the weaver so the bullet adopts the JD's exact functional phrasing truthfully.

### Failure Mode 3: Unbridged Functional Equivalents (Treating Peer Tools/Systems as Dead Gaps)
- **Universal Symptom:** Job descriptions across all industries frequently list example tools or vendor systems using exemplar syntax:
  - Healthcare: `"EHR system (e.g., Cerner, Meditech)"` when the nurse has `Epic EHR`.
  - Engineering: `"BIM / CAD software such as MicroStation, ArchiCAD"` when the engineer has `Revit, AutoCAD`.
  - Finance / Operations: `"ERP platform e.g., Oracle NetSuite, Workday"` when the candidate has `SAP ERP`.
  - Analytics / Cloud: `"Visualization e.g., Sigma, QuickSight; Database e.g., PostgreSQL, Snowflake; Cloud e.g., AWS, Azure"` when the candidate has `Power BI, BigQuery, GCP, SQL Server`.
  A naive engine treats the JD's example vendor names as unbridged gaps and omits them, leaving the recruiter to guess whether the candidate has the equivalent capability.
- **Universal Algorithmic Solution — Syntactic Exemplar & Category-Peer Bridging (`buildFunctionalPeerBridges`):**
  1. **JD Exemplar Pattern Parser:** Detect `<Functional Category Label> (?:e\.g\.|i\.e\.|such as|including|like|:)\s*<Exemplar List>` directly from the JD text, as well as mapping any gap skill to our 16 universal multi-industry `CATEGORY_RULES` and the candidate's own `skills_categorized` buckets.
  2. **Verified Peer Intersection:** Whenever a JD requests a tool/system in functional category `C` that the candidate does not possess, check if the candidate has verified skills in that **same functional category `C`**.
  3. **Honest Category-Peer Framing:** Emit a truthful bridge phrase pairing the JD's functional category label with the candidate's verified tools in parentheses—e.g. `<Functional Category> (<Candidate's Verified Peer Tools>)`—for use in the Executive Summary and Cover Letter. Zero unverified tools are ever claimed.

### Failure Mode 4: Summary Overclaiming, Loss of Multi-Domain Breadth & Lowercase Sentence Starts
- **Universal Symptom:**
  - When `cleanVoiceDna()` scrubs a banned phrase at the beginning of a sentence (e.g. `"Proven expertise in..."` -> `"expertise in..."`), it leaves a lowercase letter after a period (`". expertise in..."`).
  - LLM summaries sometimes overclaim that all of a candidate's years of experience were in the target employer's single sector while erasing the candidate's other verified domains and core systems.
- **Universal Algorithmic Solution:**
  1. **Sentence-Boundary Capitalization Guard in `cleanVoiceDna()`:** Automatically capitalize the start of the text and any lowercase letter following `[.!?]\s+` after pattern replacements.
  2. **Authentic Multi-Domain Summary Synthesizer (`buildAuthenticTailoredSummary`):** Preserve the candidate's verified years of experience, primary domain/tool stack, and true multi-sector history (ordering the sector most relevant to the target JD first without erasing the others), while incorporating their top JD-matched functional responsibilities and verified category-peer bridges.

### Failure Mode 5: Unassigned Skills Dumped into `existingCategoryNames[0]`
- **Universal Symptom:** When a candidate profile has skills in `all_skills` or `confirmedSkills` that are not yet present in `skills_categorized`, `inferSkillCategory()` falls back to `existingCategoryNames[0]` whenever a skill does not match a narrow regex—polluting the first category with unrelated skills from other categories.
- **Universal Algorithmic Solution — Co-Occurrence Sibling Affinity & 16-Industry Taxonomy (`inferSkillCategory` + `repairProfileCategorizedSkills`):**
  1. **Parser Category Preservation:** Ensure `local-resume-extractor.js` and `resume-to-profile.js` keep 100% of skills extracted from a categorized skill line attached to that category in `skills_categorized`, and self-heal any profile where `all_skills` contains items missing from `skills_categorized`.
  2. **3-Tier Universal Category Inference:**
     - **Tier 1 (Category Name Stem Overlap):** Direct token/stem match between the skill and the candidate's existing category titles.
     - **Tier 2 (Co-Occurrence Sibling Affinity):** Check which existing category's skills co-occur most frequently with the target skill in the candidate's own experience bullets and summary.
     - **Tier 3 (16-Industry Universal Taxonomy Mapping):** Match against 16 balanced global industry/functional rules (Clinical/Healthcare, Finance/Accounting, Civil/Mechanical/Electrical Engineering, Supply Chain/Logistics/ERP, Legal/Compliance, Marketing/Sales/CRM, HR/Education, Hospitality/Operations, Spreadsheet/Quantitative Modeling, BI/Visualization, Databases/Data Management, Cloud/Infrastructure, Programming/Statistical Science, Cybersecurity, Design/Media, Project/Workflow Delivery) and map to the candidate's closest existing category by stem overlap.
     - **Tier 4 (Safe Fallback):** Route remaining unmatched items to `'Additional Core Competencies'`—**never** dump them into `existingCategoryNames[0]`.

### Failure Mode 6: Omission of Work Authorization / Licensure (`profile.contact.status`) in Resume Headers
- **Universal Symptom:** Candidates worldwide include critical screening credentials in their header (`Permanent Resident`, `Citizen`, `Right to Work`, `EU Blue Card`, `RN License`, `PE License`, `CPA`, `Security Clearance`), stored in `profile.contact.status` or `profile.work_authorization`. Both `render-resume-docx.js` and `render-resume-pdf.js` omitted `profile.contact.status` from `contactParts`.
- **Universal Algorithmic Solution:** Include `profile.contact?.status || profile.work_authorization` in the contact header of both DOCX and PDF renderers whenever present and not already duplicated in `location`.

### Failure Mode 7: Concatenated Degree & Institution in Education Section
- **Universal Symptom:** Multi-line or compact international education entries often have the degree and institution merged into `edu.degree` with `edu.institution: ""` or missing spaces before parenthetical degree abbreviations (`B.Sc.(Hons)`, `B.Tech(ECE)`, `M.Eng.(Mechanical)`), causing the entire institution string to render in bold with no separator.
- **Universal Algorithmic Solution (`normalizeEducationEntry`):**
  - Normalize spacing before parenthetical degree abbreviations (`([A-Za-z])(\([A-Za-z.]{2,15}\))` -> `$1 $2`).
  - If `edu.institution` is empty and `edu.degree` contains both a degree phrase and a universal institution indicator (`University|Institute|College|School|Polytechnic|Academy|Universität|Université|Universidad|Universidade|Hochschule|Conservatory|Seminary|Faculty|Hospital`), split them cleanly into `{ degree, field, institution }` so the degree/discipline renders in bold and the institution renders after ` — ` in regular weight.
