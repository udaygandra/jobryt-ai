---
phase: 101
plan: 1-4
wave: 1-2
status: planned
---

# Phase 101 Execution Plan: Universal Multi-Industry Evidence-Grounded Tailoring, Bipartite Responsibility Alignment, Category-Peer Bridging & Profile Fidelity

## Objective
Upgrade JobRyt AI's resume and cover letter tailoring engine from a surface-level keyword pass into an executive-grade, evidence-grounded tailoring architecture that works universally across **all professions, industries, and 20+ countries** with **zero hardcoding** and **zero single-career bias**:
1. **IDF-Weighted Bipartite JD-Responsibility-to-Bullet Alignment & Structural Evidence-Anchor Lock:** Match every JD responsibility clause to the candidate's strongest proving bullet across any profession (Healthcare, Finance, Engineering, Operations, Legal, Marketing, Hospitality, Technology), promote distinctive functional proofs to the top of each role, and weave authentic JD terminology into bullets while locking 100% of original domain acronyms, comparative clauses, and quantitative metrics—and eliminating generic AI filler suffixes.
2. **Syntactic Exemplar & Category-Peer Functional Bridging:** Detect JD tool/system categories (including `<Category> e.g., <Tool A>, <Tool B>` patterns and 16 universal industry taxonomy groups) and honestly bridge unpossessed vendor tools using the candidate's verified peer tools in that same functional category (`<Functional Category> (<Verified Candidate Tools>)`) across Summary and Cover Letter.
3. **Authentic Multi-Domain Summary Synthesis & Voice DNA Sentence-Case Guard:** Capitalize sentence boundaries after cliché removal, prevent single-industry overclaiming, and preserve the candidate's authentic multi-domain background ordered by JD relevance.
4. **Universal Skill Category Integrity, Work-Authorization Header & International Education Normalization:** Route skills via 3-tier stem/co-occurrence/16-industry affinity (never dumping unmatched skills into `existingCategoryNames[0]`), render `profile.contact.status` (`Permanent Resident`, `Citizen`, `Right to Work`, `RN/PE/CPA License`, etc.) in DOCX and PDF resume headers, and normalize `Degree — Institution (Dates)` across global credential formats.

## Context
- [GEMINI.md](file:///c:/Users/udays/Documents/jobryt-ai/GEMINI.md) — Permanent Core Mandate (20+ countries, all professions, strict zero-hardcoding invariant)
- [.planning/phases/101/101-RESEARCH.md](file:///c:/Users/udays/Documents/jobryt-ai/.planning/phases/101/101-RESEARCH.md) — Universal multi-industry research and algorithmic design
- [scripts/engine/tailor-drafter.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-drafter.js)
- [prompts/tailor-resume.txt](file:///c:/Users/udays/Documents/jobryt-ai/prompts/tailor-resume.txt)
- [scripts/engine/voice-dna.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/voice-dna.js)
- [scripts/engine/render-resume-docx.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/render-resume-docx.js)
- [scripts/engine/render-resume-pdf.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/render-resume-pdf.js)
- [scripts/engine/local-resume-extractor.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/local-resume-extractor.js)
- [scripts/engine/resume-to-profile.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/resume-to-profile.js)

---

## Plan 101.1: Universal Bipartite JD-Responsibility-to-Bullet Alignment & Evidence-Anchor Preservation (Wave 1)

### Objective
Ensure every tailored role across all professions promotes the bullets that prove the JD's most distinctive functional responsibilities (using IDF-weighted morphological stem & bigram overlap), weaves authentic JD responsibility terms into the top bullets without generic filler, and locks all structural evidence anchors (acronyms, parenthetical proofs, comparative hooks, and metrics).

### Tasks

<task type="auto">
  <name>Task 101.1.1: Implement Universal IDF-Weighted JD Responsibility Clause Extractor & Bipartite Bullet Matcher</name>
  <files>scripts/engine/tailor-drafter.js</files>
  <action>
    In `scripts/engine/tailor-drafter.js`:
    1. Implement universal morphological stemmer `stemToken(word)` (domain-agnostic suffix stripping of `-ing`, `-ed`, `-tion`, `-sion`, `-ment`, `-ance`, `-ence`, `-ity`, `-ies`, `-es`, `-s` to >=4-char root) and bigram extractor.
    2. Implement `extractJdResponsibilityClauses(jdText = '')`:
       - Segments the JD into discrete responsibility and requirement clauses (25–260 chars), filtering out EEO, accommodation, compensation/benefits, and company-history boilerplate.
       - Computes Inverse Document Frequency (IDF) weights across all extracted clauses in the JD so distinctive responsibility concepts in any profession (e.g. clinical triage protocol governance, subcontractor safety auditing, regulatory mapping specifications, lean warehouse replenishment, curriculum assessment) carry higher weight than generic repeated words.
       - Extracts each clause's high-IDF noun phrases / functional bigrams and stem set.
    3. Upgrade `scoreBulletRelevance(bullet, jdKeywords = [], jdThemeTokens = null, jdClauses = [])` and add `matchBulletToBestJdClause(bullet, jdClauses = [])`:
       - Computes IDF-weighted stem overlap + content bigram overlap between each candidate bullet and each JD responsibility clause.
       - Boosts the bullet's relevance score by its best JD responsibility clause match so functional proof bullets rank in the top 2–3 positions of their role even if they don't repeat a generic tool name.
  </action>
  <verify>node -e "const { extractJdResponsibilityClauses, matchBulletToBestJdClause } = require('./scripts/engine/tailor-drafter'); const clauses = extractJdResponsibilityClauses('Coordinate acute bedside patient triage and ventilator care plans.\nAudit clinical medication administration compliance and safety protocols.'); const match = matchBulletToBestJdClause('Led rapid emergency resuscitation and clinical protocols, maintaining 99.4% medication administration compliance.', clauses); if (!match || !match.clause) process.exit(1); console.log('Matched universal clause:', match.clause);"</verify>
  <done>Universal IDF-weighted clause extractor and bipartite bullet matcher accurately pair and promote functional proof bullets across healthcare, engineering, finance, operations, legal, and technology JDs.</done>
</task>

<task type="auto">
  <name>Task 101.1.2: Implement Evidence-Grounded Responsibility Weaving & Structural Evidence-Anchor Lock</name>
  <files>scripts/engine/tailor-drafter.js, prompts/tailor-resume.txt, scripts/engine/voice-dna.js</files>
  <action>
    1. In `scripts/engine/tailor-drafter.js`:
       - Remove the canned boilerplate suffixes from `reformulateTopBulletsForJd()` (`"applying verified ... methodologies to deliver audit-ready operational decision support..."`, `"aligning ... workflows with enterprise quality..."`).
       - Replace them with universal **Clause-Guided Lexical Weaving (`weaveJdClauseIntoBullet(origBullet, matchedClause, verifiedMatches)`)**:
         - Identifies 1–2 concrete functional noun phrases from `matchedClause` (or `verifiedMatches`) whose stems are conceptually aligned with `origBullet`.
         - Weaves those authentic JD terms into the bullet's action/object or outcome phrase (or replaces generic nouns with the JD's specific functional phrase where stems overlap, e.g. aligning documentation/mapping/audit/triage/design terms with the JD's exact wording) while keeping 100% of the original bullet's factual clauses, acronyms, parenthetical proofs, and metrics intact.
       - Add `preserveBulletEvidenceAnchors(tailoredExperience, masterExperience, jdClauses, verifiedMatches)`:
         - Universally extracts structural anchors from each paired original bullet:
           a) All uppercase acronyms/initialisms (`/\b[A-Z]{2,}(?:[-/][A-Z0-9]{2,})*\b/g`),
           b) All quantitative metrics (`extractMetrics`),
           c) Parenthetical proof lists (`\([^()]{4,120}\)`), and
           d) Comparative/explanatory clauses (`comparable to [^.,;]+`).
         - If an LLM-rewritten bullet drops the original bullet's structural anchors, truncates >22% of the original bullet's length, or appends generic AI filler (`"delivering end-to-end ... solutions"`, `"to improve ... processes"`), reconstructs the bullet from the original full-detail bullet using `weaveJdClauseIntoBullet()`.
    2. In `scripts/engine/voice-dna.js`:
       - Update `cleanVoiceDna()` to enforce sentence-boundary capitalization (`/(?:^|[.!?]\s+)([a-z])/g, m => m.toUpperCase()`) after all banned-pattern replacements so a sentence never begins with a lowercase word.
       - Add generic AI filler phrases (`/\bdelivering\s+end-to-end\s+[a-z\s]{3,25}\s+solutions\b/gi`, `/\bdeliver\s+audit-ready\s+operational\s+decision\s+support\s+and\s+cross-functional\s+execution\b/gi`, `/\brobust\s+/gi`) to `BANNED_PATTERNS`.
    3. In `prompts/tailor-resume.txt`:
       - Update the system prompt with universal multi-industry rules requiring preservation of all domain acronyms, parenthetical examples, comparative analogies, and institution/sector context, prohibiting generic filler suffixes, and instructing the model to reframe top bullets using the exact functional terminology of the matched JD responsibilities.
  </action>
  <verify>node -e "const { cleanVoiceDna } = require('./scripts/engine/voice-dna'); const s = cleanVoiceDna('Experienced practitioner. proven expertise in acute clinical triage and robust care delivery.'); if (/\.\s+[a-z]/.test(s) || /\brobust\b/i.test(s)) { console.error('Failed:', s); process.exit(1); } console.log('Passed Voice DNA sentence case:', s);"</verify>
  <done>Bullets retain 100% of domain anchors, acronyms, comparative hooks, and metrics across all professions, weave authentic JD responsibility terms without generic filler, and never contain lowercase sentence starts.</done>
</task>

---

## Plan 101.2: Universal Syntactic Exemplar & Category-Peer Functional Bridging and Authentic Multi-Domain Summary (Wave 1)

### Objective
Automatically bridge tool/system gaps in any industry by pairing the JD's functional category with the candidate's verified peer tools in that same category (`<Functional Category> (<Verified Candidate Tools>)`), and synthesize an authentic Executive Summary that preserves the candidate's true multi-domain history without overclaiming.

### Tasks

<task type="auto">
  <name>Task 101.2.1: Implement Universal JD Exemplar Parser & 16-Industry Category-Peer Bridging Engine</name>
  <files>scripts/engine/tailor-drafter.js</files>
  <action>
    In `scripts/engine/tailor-drafter.js`:
    1. Expand `CATEGORY_RULES` to 16 comprehensive, globally balanced industry & functional categories covering all professions:
       - `Clinical & Healthcare Systems` (EHR/EMR, Epic, Cerner, Meditech, Triage, ICU/PICU, BLS/ACLS, Clinical Audit, Patient Care, Pharmacology)
       - `Finance, Accounting & Audit` (GAAP, IFRS, SOX, SEC Reporting, General Ledger, DCF, Financial Modeling, Valuation, Treasury, CPA/CFA, Audit, AML, Credit Risk)
       - `Enterprise ERP, Supply Chain & Operations` (SAP, Oracle ERP, NetSuite, Workday, Dynamics 365, Lean Six Sigma, Kaizen, Procurement, Inventory, Logistics, WMS/TMS, ISO 9001)
       - `Engineering, CAD, BIM & Simulation` (AutoCAD, Revit, SolidWorks, MicroStation, ArchiCAD, CATIA, BIM, FEA, ANSYS, Abaqus, MATLAB, PLC, SCADA, Structural Analysis, HVAC, Eurocode)
       - `Legal, Regulatory Compliance & Governance` (Regulatory Compliance, GDPR, HIPAA, Contract Management, CLM, Corporate Governance, Risk Management, Policy, Legal Research, Litigation)
       - `Marketing, Sales, Growth & CRM` (Salesforce, HubSpot, Dynamics CRM, Marketo, SEO, SEM, Google Analytics, Conversion Optimization, B2B/SaaS, Demand Generation, Product Roadmap)
       - `HR, Talent, Education & Training` (Workday HCM, BambooHR, Greenhouse, Lever, LMS, Canvas, Blackboard, Curriculum Design, Pedagogy, Instructional Design, Employee Relations)
       - `Hospitality, Retail & Service Operations` (POS Systems, Opera PMS, Workforce Scheduling, Merchandising, Guest Relations, Multi-Site Operations, Service Delivery, SLA Management)
       - `Spreadsheet & Quantitative Modeling` (Excel, MS Excel, Advanced Excel, Pivot Tables, XLOOKUP, VLOOKUP, INDEX-MATCH, SUMIFS, COUNTIFS, Conditional Formatting, VBA, Macros, Google Sheets)
       - `BI, Reporting & Data Visualization` (Power BI, Tableau, Looker, Qlik, Sigma, QuickSight, AWS QuickSight, DAX, Power Query, Metabase, Domo, Dashboard Development, Data Visualization)
       - `SQL, Databases & Data Warehousing` (SQL, T-SQL, PL/SQL, PostgreSQL, Postgres, MySQL, Microsoft SQL Server, Oracle DB, Snowflake, BigQuery, Big Query, Redshift, Databricks, CTEs, Window Functions, Subqueries, Stored Procedures, Views, Query Optimization, Data Modeling, Star Schema, Data Warehousing, Data Profiling, Data Cleansing, Data Validation, Data Reconciliation, Data Governance, Data Mapping)
       - `Cloud Platforms, DevOps & Infrastructure` (AWS, Azure, Microsoft Azure, GCP, Google Cloud, Docker, Kubernetes, Terraform, Ansible, Jenkins, CI/CD, GitHub Actions, Linux, Nginx)
       - `Programming, Data Science & ML` (Python, R, Java, JavaScript, TypeScript, C++, C#, Go, Rust, Pandas, NumPy, Matplotlib, SciPy, Scikit-Learn, PyTorch, TensorFlow, Statistical Analysis, Exploratory Data Analysis, EDA)
       - `Data Integration, ETL & Workflow Automation` (ETL/ELT, ETL, ELT, dbt, Airflow, Kafka, Spark, Power Automate, SSIS, Informatica, Talend)
       - `Cybersecurity & Information Assurance` (SIEM, Splunk, CrowdStrike, Penetration Testing, IAM, Zero Trust, SOC 2, ISO 27001, CISSP, Vulnerability Assessment)
       - `Project Delivery, Collaboration & Workflow Tools` (Agile, Scrum, Kanban, PMP, PRINCE2, Jira, Confluence, Git, GitHub, Microsoft Office Suite, ServiceNow, Stakeholder Management)
    2. Implement `buildFunctionalPeerBridges(jdText, gapAnalysis, profile)`:
       - **Pass A (Syntactic JD Exemplar Detection):** Parses lines/clauses in `jdText` matching `<Category Phrase> (?:e\.g\.|i\.e\.|such as|including|like)\s*[,:]?\s*([^\n.;]+)` (e.g., `"Visualization e.g., Sigma, AWS Quicksight"`, `"EHR system such as Cerner or Meditech"`, `"CAD software including MicroStation"`, `"Database system e.g., PostgreSQL, Snowflake"`, `"Cloud Technology e.g., AWS, Microsoft Azure"`).
       - **Pass B (Category-Peer Resolution):** For each detected exemplar group or gap skill in `gapAnalysis.gap`, identifies its functional category from `CATEGORY_RULES` / `profile.skills_categorized`. If the candidate lacks the specific JD vendor example but possesses verified skills in that same functional category, builds an honest bridge object `{ categoryLabel, jdExamples, candidatePeers, bridgePhrase }` (e.g. `BI & visualization dashboards (Power BI, DAX)`, `cloud data warehouse & database systems (BigQuery, GCP, Microsoft SQL Server)`, `clinical EHR systems (Epic)`, `BIM & CAD modeling (Revit, AutoCAD)`, `enterprise ERP systems (SAP)`).
  </action>
  <verify>node -e "const { buildFunctionalPeerBridges } = require('./scripts/engine/tailor-drafter'); const b1 = buildFunctionalPeerBridges('EHR system e.g., Cerner, Meditech', { gap: ['Cerner', 'Meditech'] }, { skills: ['Epic', 'ICU', 'Triage'] }); const b2 = buildFunctionalPeerBridges('Visualization e.g., Sigma, AWS Quicksight\nDatabase system e.g., PostgreSQL, Snowflake\nCloud Technology e.g., AWS, Microsoft Azure', { gap: ['Sigma', 'Snowflake', 'AWS'] }, { skills: ['Power BI', 'Big Query', 'GCP', 'Microsoft SQL Server'] }); if (b1.length === 0 || b2.length < 2) { console.error({ b1, b2 }); process.exit(1); } console.log('Universal peer bridges:', b1.map(x => x.bridgePhrase), b2.map(x => x.bridgePhrase));"</verify>
  <done>`buildFunctionalPeerBridges` works across Healthcare, Engineering, Finance, Operations, and Technology without claiming unverified tools.</done>
</task>

<task type="auto">
  <name>Task 101.2.2: Implement Universal Authentic Multi-Domain Summary Synthesizer & Repair Guard</name>
  <files>scripts/engine/tailor-drafter.js, prompts/tailor-resume.txt</files>
  <action>
    In `scripts/engine/tailor-drafter.js` and `prompts/tailor-resume.txt`:
    1. Implement `buildAuthenticTailoredSummary(profile, job, gapAnalysis, jdClauses, peerBridges, confirmedSkills)`:
       - Preserves the candidate's verified role headline, years of experience, top JD-matching primary skills, and authentic multi-domain/sector portfolio extracted from their original `profile.summary` and `profile.experience` (reordering the sector/domain that aligns with the target JD to the front of the list while retaining their other verified sectors so single-role industry experience is never exaggerated into 100% of their career).
       - Weaves the top 2 JD-aligned functional capabilities evidenced in the candidate's background (from `jdClauses` matched against the candidate's bullets) plus up to 2 verified `peerBridges` (`bridgePhrase`) so equivalent platform coverage is immediately clear to recruiters.
       - Closes with a concise collaboration & outcome sentence naming the cross-functional partners evidenced in both the candidate's history and the JD (e.g. engineers, scientists, clinicians, auditors, operations teams, stakeholders).
    2. Use `buildAuthenticTailoredSummary` in `buildDeterministicResume()` and as an automatic quality upgrade whenever an LLM summary drops the candidate's core tools/bridges or fails sentence-case/fidelity checks.
  </action>
  <verify>node -e "const { buildAuthenticTailoredSummary, extractJdResponsibilityClauses, buildFunctionalPeerBridges } = require('./scripts/engine/tailor-drafter'); const prof = { title: 'Registered Nurse', years_of_experience: 6, summary: 'Registered Nurse with 6 years of experience in acute care, PICU, and triage across pediatric and general hospital wards.', skills: ['PICU', 'ICU', 'Epic', 'Triage', 'BLS', 'ACLS'], experience: [{ title: 'Senior Nurse', company: 'NHS Trust', bullets: ['Led acute patient triage and Epic EHR documentation across 14-bed PICU.'] }] }; const jd = 'Seeking a Clinical Nurse Lead for acute patient triage and clinical audit governance. EHR system e.g., Cerner, Meditech.'; const clauses = extractJdResponsibilityClauses(jd); const bridges = buildFunctionalPeerBridges(jd, { gap: ['Cerner'] }, prof); const sum = buildAuthenticTailoredSummary(prof, { title: 'Clinical Nurse Lead', company: 'City Hospital', description: jd }, { existing: ['Triage', 'PICU'], supportedByResume: [], gap: ['Cerner'] }, clauses, bridges, []); console.log('Summary:', sum); if (!/Epic/i.test(sum) || !/triage/i.test(sum)) process.exit(1);"</verify>
  <done>Executive summaries across all professions are specific, truthful, grammatically clean, preserve multi-domain history, and bridge equivalent tools naturally.</done>
</task>

---

## Plan 101.3: Universal Skill Category Integrity, Work-Authorization Header & International Education Normalization (Wave 1)

### Objective
Ensure 100% of a candidate's skills route to their authentic semantic category (never dumping unmatched skills into `existingCategoryNames[0]`), render work authorization/licensure (`profile.contact.status`) in DOCX and PDF resume headers, and cleanly format `Degree — Institution (Dates)` across global educational systems.

### Tasks

<task type="auto">
  <name>Task 101.3.1: Upgrade 3-Tier Universal Skill Category Routing & Self-Healing Profile Category Sync</name>
  <files>scripts/engine/tailor-drafter.js, scripts/engine/local-resume-extractor.js, scripts/engine/resume-to-profile.js, data/profiles/master-profile.json</files>
  <action>
    1. In `scripts/engine/tailor-drafter.js`:
       - Upgrade `inferSkillCategory(skillName, existingCategoryNames = [], profile = null)`:
         - **Tier 1:** Match `skillName` against the 16 universal multi-industry `CATEGORY_RULES` first when the rule has an unambiguous functional match (e.g. `Pivot Tables`, `XLOOKUP`, `INDEX-MATCH`, `SUMIFS`, `COUNTIFS`, `VBA`, `Conditional Formatting` -> `Spreadsheet & Quantitative Modeling`; `CTEs`, `Views`, `Window Functions`, `Star Schema` -> `SQL, Databases & Data Warehousing`; `Statistical Analysis`, `EDA` -> `Programming, Data Science & ML`; `Confluence`, `Jira` -> `Project Delivery, Collaboration & Workflow Tools`; `BLS`, `ACLS`, `Triage` -> `Clinical & Healthcare Systems`; `GAAP`, `SOX`, `DCF` -> `Finance, Accounting & Audit`; `AutoCAD`, `Revit`, `FEA` -> `Engineering, CAD, BIM & Simulation`), and map that rule to the candidate's existing category whose title shares the strongest stem overlap with the rule's category keywords!
         - **Tier 2:** Direct token/stem overlap between `skillName` and `existingCategoryNames`.
         - **Tier 3 (Co-Occurrence Sibling Affinity):** If `profile` is available, check which existing category's skills co-occur with `skillName` in the same sentence/bullet of `profile.experience` or `profile.summary`.
         - **Tier 4:** If no existing category shares affinity, return `'Additional Core Competencies'` (never blindly return `existingCategoryNames[0]`).
    2. In `scripts/engine/local-resume-extractor.js` & `scripts/engine/resume-to-profile.js`:
       - Ensure every skill extracted from a categorized line (`Category: Skill A, Skill B (Subskill)`) is added to both `all_skills` and that category's `skills`/`items` array in `skills_categorized`.
       - Add `repairProfileCategorizedSkills(profile)` so any profile whose `all_skills` contains items missing from `skills_categorized` automatically assigns them to their true category via `inferSkillCategory()`.
       - Run `repairProfileCategorizedSkills` on `data/profiles/master-profile.json` so all 43 skills sit in their authentic categories.
  </action>
  <verify>node -e "const { inferSkillCategory } = require('./scripts/engine/tailor-drafter'); const cats = ['SQL & Data Management', 'BI & Visualization', 'Programming', 'Excel & Reporting', 'Databases & Cloud', 'Tools & Workflow']; for (const s of ['Pivot Tables', 'XLOOKUP', 'INDEX-MATCH', 'SUMIFS', 'COUNTIFS', 'VBA']) { if (inferSkillCategory(s, cats) !== 'Excel & Reporting') process.exit(1); } for (const s of ['CTEs', 'Views']) { if (inferSkillCategory(s, cats) !== 'SQL & Data Management') process.exit(1); } if (inferSkillCategory('Statistical Analysis', cats) !== 'Programming') process.exit(1); if (inferSkillCategory('Confluence', cats) !== 'Tools & Workflow') process.exit(1); console.log('Universal 3-tier skill routing verified');"</verify>
  <done>Zero cross-category skill pollution across all 16 global industries; all candidate skills sit in their authentic categories.</done>
</task>

<task type="auto">
  <name>Task 101.3.2: Render Work Authorization in DOCX/PDF Headers & Normalize International Education Entries</name>
  <files>scripts/engine/render-resume-docx.js, scripts/engine/render-resume-pdf.js, scripts/engine/local-resume-extractor.js, data/profiles/master-profile.json</files>
  <action>
    1. In `scripts/engine/render-resume-docx.js` and `scripts/engine/render-resume-pdf.js`:
       - Append `profile.contact?.status || profile.work_authorization` to `contactParts` when present and not already contained in `contactParts` (supporting global work authorization, residency, visa, or professional license strings across all 20+ countries).
       - Implement universal `normalizeEducationEntry(edu)`:
         - Inserts a space before attached parenthetical degree abbreviations (`([A-Za-z])(\([A-Za-z.]{2,15}\))` -> `$1 $2`).
         - When `edu.institution` is empty and `edu.degree` contains both a degree prefix and an institution phrase (detected via universal global institution tokens `University|Institute|College|School|Polytechnic|Academy|Universität|Université|Universidad|Universidade|Hochschule|Conservatory|Seminary|Faculty`), splits `degree` and `institution` cleanly so only the degree (plus `edu.field` / `edu.major` if stated) renders in bold and the institution renders in normal weight after ` — `.
    2. Normalize `education` in `scripts/engine/local-resume-extractor.js` and `data/profiles/master-profile.json` using `normalizeEducationEntry`.
  </action>
  <verify>node -e "const { renderResumeDocx } = require('./scripts/engine/render-resume-docx'); const { extractDocxText } = require('./scripts/engine/local-resume-extractor'); const os = require('os'); const path = require('path'); const out = path.join(os.tmpdir(), 'test_p101_header.docx'); renderResumeDocx({ profile: { name: 'Dr. Priya Nair', contact: { location: 'London, UK', email: 'priya@nhs.uk', status: 'Right to Work in the UK' }, education: [{ degree: 'Bachelor of Science(B.Sc.) Kings College University, London', institution: '', dates: '2016 - 2020' }] }, targetRole: 'Clinical Pharmacist', tailoredSummary: 'Clinical Pharmacist.', categorizedSkills: [], tailoredExperience: [], outputPath: out }).then(() => extractDocxText(out)).then(txt => { if (!txt.includes('Right to Work in the UK') || !txt.includes('Bachelor of Science (B.Sc.)')) { console.error(txt); process.exit(1); } console.log('Header & education verified'); });"</verify>
  <done>Work authorization/licensure renders in DOCX and PDF headers, and international education entries separate bold degree from regular-weight institution with clean spacing.</done>
</task>

---

## Plan 101.4: 8-Country, 8-Industry Global Empirical Verification Suite (Wave 2)

### Objective
Empirically verify all Phase 101 capabilities across **8 distinct global professions and 8 countries** (Healthcare/UK, Corporate Finance/US, Structural Engineering/Germany, Supply Chain/Singapore, Legal & Compliance/Australia, Product & Marketing/France, Hospitality & Service Operations/UAE, Wealth-Tech Analytics/Canada).

### Tasks

<task type="auto">
  <name>Task 101.4.1: Build 8-Industry Global Verification Suite & Regenerate Active Tailored Packages</name>
  <files>tests/test-phase101-universal-deep-tailoring.test.js</files>
  <action>
    Create `tests/test-phase101-universal-deep-tailoring.test.js` testing 8 real-world global personas and job descriptions:
    1. **Healthcare & Clinical Nursing (UK — London, NHS, A4):** PICU Charge Nurse applying to Acute Clinical Governance & Triage Lead (`Cerner/Meditech` bridged by `Epic EHR`; triage & medication audit responsibility promoted; `Right to Work in the UK` in header).
    2. **Finance, Accounting & Audit (US — New York, LETTER):** CPA Senior Financial Analyst applying to Corporate Reporting & Controls Lead (`Workday Financials` bridged by `SAP/NetSuite`; `GAAP/SOX 404` anchors preserved; `US Citizen` in header).
    3. **Civil & Structural Engineering (Germany — Munich, A4):** Structural & BIM Engineer applying to Principal Infrastructure Engineer (`MicroStation/Abaqus` bridged by `Revit/AutoCAD/ANSYS`; `Eurocode` & `14% steel reduction` anchors preserved; `EU Blue Card` in header).
    4. **Operations & Supply Chain (Singapore — APAC Hub, A4):** Regional Supply Chain Manager applying to Global Procurement & ERP Director (`Oracle ERP` bridged by `SAP ERP`; `Lean Six Sigma` & `$2.4M` anchors preserved).
    5. **Legal & Regulatory Compliance (Australia — Sydney, A4):** Regulatory Compliance Lead applying to Privacy & CLM Governance Manager (`Ironclad` bridged by `CLM/CRM`; `GDPR` & `650+ vendor agreements` anchors preserved).
    6. **Marketing, Growth & Product (France — Paris, A4):** Product & Growth Manager applying to B2B SaaS Lifecycle Lead (`Marketo` bridged by `HubSpot/Salesforce CRM`; conversion & ARR metrics preserved).
    7. **Hospitality & Multi-Site Service Operations (UAE — Dubai, A4):** Operations Manager applying to Regional Guest Experience & SLA Director (`Opera PMS` & multi-site SLA governance responsibility promoted).
    8. **Wealth-Tech Data & Analytics (Canada — Toronto, LETTER):** Data Analyst applying to Wealth Technology Data Solutions role (`Sigma/QuickSight` and `Snowflake/PostgreSQL/AWS/Azure` bridged by `Power BI` and `BigQuery/GCP/SQL Server`; `data mapping specifications and business rules to support data governance` responsibility matched and promoted to top of Fraud role; `bank`, `AML`, and `comparable to credit-risk model tuning` preserved; `Excel & Reporting` retains all 9 Excel/modeling skills; `Permanent Resident of Canada` rendered in header; `Bachelor of Technology (B.Tech) — Kakatiya Institute...` cleanly separated).
  </action>
  <verify>node --test tests/test-phase101-universal-deep-tailoring.test.js tests/test-phase100-universal-tailoring-and-clean-architecture.test.js tests/test-phase98-diff-pairing-and-bullet-integrity.test.js tests/test-phase97-multi-resume-e2e.test.js tests/test-phase96-metadata-lock-and-jd-tailoring.test.js tests/test-phase95-tailoring-sync-and-careerops.test.js</verify>
  <done>All 8 global cross-industry personas pass 100% of deep tailoring, responsibility promotion, peer bridging, anchor retention, skill categorization, header work-authorization, and education formatting assertions.</done>
</task>

## Success Criteria
- [ ] Zero single-occupation or single-profile hardcoding anywhere in `scripts/` or `src/`.
- [ ] IDF-weighted bipartite responsibility matching promotes the candidate's strongest functional proof bullet to the top of its role across all 8 global professions.
- [ ] Structural Evidence-Anchor Lock preserves 100% of original domain acronyms (`AML`, `PICU`, `GAAP`, `SOX`, `FEA`, `BIM`, `SAP`), parenthetical proofs, comparative hooks (`comparable to credit-risk model tuning`), and metrics, with zero generic filler suffixes.
- [ ] Syntactic Exemplar & Category-Peer Bridging honestly bridges gap vendor tools (`Cerner -> Epic`, `MicroStation -> Revit/AutoCAD`, `Oracle -> SAP`, `Sigma/QuickSight -> Power BI`, `Snowflake/AWS -> BigQuery/GCP/SQL Server`) without claiming unverified tools.
- [ ] 3-Tier skill category routing keeps 100% of skills in their authentic category (`Excel & Reporting`, `Clinical Systems`, `Engineering & CAD`, etc.) and never dumps unmatched skills into `existingCategoryNames[0]`.
- [ ] Work authorization (`profile.contact.status`) is rendered in DOCX and PDF headers, and international education entries separate bold degree from regular-weight institution.
