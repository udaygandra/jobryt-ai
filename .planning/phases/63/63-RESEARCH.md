# Phase 63 Research: Zero-Drop Skill Curation, Acronym/Subset Bridging & Anti-AI Humanized Tailoring Engine

## Executive Summary
In Phase 62, we introduced dynamic role titles, categorized skill formatting, and bullet prioritization. However, the user identified key opportunities for next-level refinement:
1. **Zero-Drop Categorized Skills**: Resumes were dropping over 30 verified skills (53 skills down to 20) due to hardcoded slicing and prompt constraints. All verified skills must be preserved, front-loaded within categories, and the most relevant categories elevated to the top.
2. **Acronym / Shortform & Subset Skill Bridging**:
   - If the candidate writes an acronym (`AML`, `DAX`, `ETL`, `EDA`, `RLS`, `GCP`, `AWS`, `ADF`, `SSMS`, `KPIs`, `CTEs`) and the JD uses the full form ("Anti-Money Laundering", "Extract, Transform, Load"), or vice-versa, tailor the resume to use the dual-term pattern (`Anti-Money Laundering (AML)`) or match the exact phrasing of the ATS/JD.
   - If the JD mentions a specific subset or component skill (e.g. "data wrangling", "event streaming", "drill-through reporting", "schema validation") that is part of the candidate's responsibilities or skill list, explicitly surface and emphasize that subset skill in the experience bullets and summary.
3. **Anti-AI Humanization**: Strip out all robotic AI hallmarks ("spearheaded", "orchestrated", "testament", "delve", "seamlessly", "tapestry", "in today's fast-paced environment") and adopt a natural, grounded practitioner voice.
4. **Universal Fact-Grounded Tailoring Matrix**: Enable optimal tailoring across any role, level (Senior, Lead, Specialist, Consultant), work type (Remote, Hybrid, Onsite), industry domain (Healthcare/Life Sciences, Banking/FinTech, Energy, Retail), and location, with 100% factual integrity (zero hallucination of dates or employers).

---

## 1. Zero-Drop Skill Architecture Analysis

### Current Problem:
In `scripts/engine/tailor-engine.js`:
```javascript
function buildIntelligentCategorizedSkills(allSkills = [], jdText = '', targetRole = '') {
  ...
  return {
    'Core Competencies': prioritizedSkills.slice(0, 10),
    'Tools & Technologies': prioritizedSkills.slice(10, 20)
  };
}
```
This dropped 33+ verified skills from Sahana Rao D's master profile (which contains 53 skills across 6 categories: `SQL & Querying`, `BI & Visualization`, `Programming`, `Excel & Reporting`, `Data Management`, `Databases & Cloud`).

### Required Architecture:
1. **Preserve 100% of Verified Skills**:
   If `profile.skills_categorized` is present, preserve all 6 categories and every single skill within them. Zero items dropped.
2. **Within-Category Front-Loading**:
   Inside each category, score each skill against the target role and JD text. Reorder the skills so that matching skills appear first, followed by the remaining verified skills.
3. **Category Elevation**:
   Sum the relevance scores of all skills within each category. Order the categories so that the highest-scoring category for that job is printed at the very top under "Core Competencies & Skills".
4. **Flat Skill Fallback**:
   If the candidate only provides a flat `skills` array, partition 100% of the skills into balanced categories without truncating.

---

## 2. Acronym / Shortform & Subset Skill Bridging

### A. Dual-Term Acronym Expansion & Matching:
Recruiters and ATS parsers often filter strictly for one form (either the acronym or the full term).
- If candidate has `AML` and JD says `Anti-Money Laundering`:
  - Tailored bullet: *"Built DAX measures for the Anti-Money Laundering (AML) Power BI dashboard..."*
- If candidate has `DAX` and JD says `Data Analysis Expressions`:
  - Tailored bullet: *"Created reusable Data Analysis Expressions (DAX) measures..."*
- If candidate has `ETL/ELT` and JD says `Extract, Transform, Load`:
  - Tailored skill/bullet: *"Extract, Transform, Load (ETL/ELT) data pipelines..."*
- If candidate has `RLS` and JD says `Row-Level Security`:
  - Tailored bullet: *"Row-Level Security (RLS) scoping analysts to their assigned queue..."*
- If candidate has `GCP Pub/Sub` and JD says `Google Cloud Platform`:
  - Tailored bullet: *"Profiled event logs streamed via Google Cloud Platform (GCP) Pub/Sub..."*
- If candidate has `EDA` and JD says `Exploratory Data Analysis`:
  - Tailored bullet: *"Conducted exploratory data analysis (EDA) using Python..."*

### B. Subset / Component Skill Mapping:
When a JD mentions a specific technique or sub-skill that is an integral part of the candidate's existing work, the bullet points should explicitly surface that exact terminology:
- Candidate has *Python (Pandas, Matplotlib)* -> JD asks for *"data wrangling"* or *"data cleaning"*:
  - Surface: *"Conducted Python data wrangling and exploratory analysis using Pandas..."*
- Candidate has *GCP Pub/Sub subscriber health* -> JD asks for *"message queue monitoring"* or *"event streaming"*:
  - Surface: *"Monitored event streaming and message queue health across GCP Pub/Sub..."*
- Candidate has *star schema separating fact from location weather dimension* -> JD asks for *"dimensional modeling"* or *"fact-dimension design"*:
  - Surface: *"Designed dimensional models and star schemas separating transaction fact tables from dimension tables..."*
- Candidate has *Wipro fertility clinic classification project* -> JD asks for *"healthcare data analytics"*, *"clinical data validation"*, or *"life sciences KPIs"*:
  - Surface: *"Partnered with clinical healthcare stakeholders on patient diagnostic data analytics..."*

---

## 3. Anti-AI Humanization Principles (Zero AI Trace)

### Banned AI Vocabulary:
`spearhead`, `orchestrate`, `leverage`, `testament`, `delve`, `tapestry`, `beacon`, `seamlessly`, `vital`, `foster`, `pivotal`, `in today's fast-paced environment`, `dynamic professional`, `proven track record of delivering measurable value`, `cutting-edge`, `synergy`, `paradigm`.

### Natural Senior Practitioner Voice:
- **Active, Grounded Verbs**: `built`, `designed`, `wrote`, `profiled`, `analyzed`, `automated`, `cut`, `tuned`, `monitored`, `partnered`, `deployed`.
- **Engineering Reality**: Focus on data latency, schema drift, null checks, row-level security, query optimization, and stakeholder decision-making.
- **Conversational Tone**: Sound like an experienced human data professional who knows their craft and communicates directly without corporate fluff.

---

## 4. Universal Fact-Grounded Tailoring Matrix

| Dimension | Dynamic Adaptation | Factual Boundary |
| :--- | :--- | :--- |
| **Role Seniority** | **Senior/Lead**: Emphasize architectural decisions, model maintainability, cross-functional collaboration, data quality governance.<br>**Consultant**: Emphasize translating technical findings to non-technical business stakeholders, client delivery, KPI reconciliation.<br>**Analyst/Developer**: Emphasize query optimization, ETL pipeline reliability, dashboard performance, technical execution. | Verified employment dates, job titles, and employers are never fabricated. |
| **Industry / Domain** | **Healthcare/Life Sciences**: Elevate clinical classification project, diagnostic data integrity, healthcare stakeholder reporting.<br>**Banking/FinTech**: Elevate AML reporting, GCP Pub/Sub transaction fraud detection, row-level security.<br>**Energy/Trading**: Elevate market price distributions, spot price modeling, trading desk dashboard delivery.<br>**General/Commercial**: Elevate dimensional modeling, data quality checks, cross-department analytics. | Every domain project cited is 100% genuine and present in candidate's profile. |
| **Work Arrangement** | **Remote**: Highlight asynchronous documentation, git workflows, distributed cross-functional alignment.<br>**Onsite/Hybrid**: Highlight close stakeholder partnership, daily trading desk support, live requirement gathering. | Stated location and work authorization remain authentic. |
| **Skills Curation** | Keep 100% of candidate's skills. Front-load JD-matching skills within categories; elevate most relevant category to top of skills block. | No fabricated skills added; only verified profile skills utilized. |
