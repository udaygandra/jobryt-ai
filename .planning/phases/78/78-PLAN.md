# Phase 78: CareerOps Intelligence & Next-Gen Tailoring Architecture

## Overview & Reverse-Engineered Methodology
Through reverse-engineering of `career-ops-hq/career-ops` and utilizing REA methodologies, this phase upgrades JobRyt AI's tailoring engine, cover letter generation, and candidate screening from basic keyword insertion to a structured, 4-pillar intelligence system:

1. **3-Way Skill Classification (`existing` / `supportedByResume` / `gap`)**:
   - Instead of a binary match/missing list, classify requirements into:
     - `existing`: Directly declared in the candidate's skills.
     - `supportedByResume`: Mentioned or proven in experience bullets but missing from skills list (safe to promote with 1 click into skills or highlighted keywords).
     - `gap`: Completely absent from candidate history (requires honest handling, confirmation, or interview preparation).
2. **Interactive 4-Angle Cover Letter Engine**:
   - Replaces generic cover letter templates with CareerOps's structured framework:
     - **The Hook / Company Angle**: Company mission & current challenges mined from the JD.
     - **Problems I Will Solve**: Pairs 2-3 verified candidate achievements with the JD's specific stated problems.
     - **Gap Resolution**: Honestly positions notice periods, relocation/work-authorization, or domain transitions without hallucinating unearned credentials.
     - **Call to Action**: High-confidence closing.
   - Outputs matching styled PDF, Word (.docx), and plain text.
3. **Pre-Flight Knock-Out & Work-Auth Scanner**:
   - Detects disqualifiers before tailoring: citizenship restrictions, no-sponsorship clauses, mandatory security clearances, strict degree floors, and fixed-term contract disclosures.
4. **Canonical Title-Drift Guard**:
   - Ensures job titles for previous positions remain 100% locked to the candidate's verified profile and never inflate during tailoring, while allowing the resume headline/target role to adapt.
5. **Targeted Outreach Generator (`contacto`)**:
   - Generates ≤300 character LinkedIn connection requests tailored to Hiring Managers, Recruiters, and Team Peers, plus formal Application Email drafts.

---

## Execution Plans

### Plan 78.1: 3-Way Requirement Classifier & Title-Drift Guard (`scripts/engine/jd-skill-gap.js` & `scripts/engine/title-guard.js`)
- [ ] Implement `classifyJdSkills(jdRequirements, candidateProfile)`:
  - Classify each JD requirement into:
    - `existing`: Present in candidate's skills taxonomy.
    - `supportedByResume`: Present in experience bullets / projects / certifications, enabling 1-click promotion to tailored skills.
    - `gap`: Truly unmentioned in candidate's background.
- [ ] Implement `assertCanonicalTitles(tailoredExperience, profileExperience)`:
  - Verify that each historical position's company and title match the master profile verbatim.
  - Flag any accidental title inflation (e.g. "Data Analyst" silently mutating to "Lead Systems Architect") while permitting headline adaptation.

### Plan 78.2: Pre-Flight Knock-Out & Work-Auth Scanner (`scripts/engine/knockout-scanner.js`)
- [ ] Implement `scanKnockoutCriteria(jdText, candidateProfile)`:
  - Detect work-authorization restrictions:
    - Citizenship demands (`must be a Canadian citizen / US citizen`, `citizenship or permanent residency required`).
    - Security clearance requirements (`Secret`, `Top Secret`, `active clearance required`).
    - Visa non-sponsorship (`no visa sponsorship available`, `unable to sponsor work visas`, `not eligible for sponsorship`).
    - Contract restrictions (`W2 only`, `no C2C`).
    - Fixed-term contract disclosures (`6-month contract`, `18-month term`, `temporary assignment`).
- [ ] Return risk telemetry and knock-out warnings to pipeline and UI.

### Plan 78.3: 4-Angle Cover Letter Generator & Document Styling (`scripts/engine/cover-letter-engine.js`)
- [ ] Re-engineer cover letter drafting with the 4-Angle Architecture:
  - **Angle 1 (Company & Problem Hook)**: Extracts company mission and operational priorities from the JD.
  - **Angle 2 (Value & Problem Solution)**: Maps candidate's verified achievements to the JD's specific operational needs.
  - **Angle 3 (Context & Transition)**: Integrates notice period, work authorization readiness, and confirmed competencies without fabrication.
  - **Angle 4 (Closing)**: Professional, confident call to action.
- [ ] Support styling parity with resume:
  - Export clean plain text, styled HTML, and PDF/DOCX formats matching candidate's chosen resume typography and header branding.

### Plan 78.4: Targeted Outreach Drafter & UI Integration (`scripts/engine/outreach-generator.js` & `public/app.js`)
- [ ] Implement `generateOutreachMessages(jobRecord, profile)`:
  - **Hiring Manager Note (≤300 chars)**: Problem hook + candidate quantified proof + conversational inquiry.
  - **Recruiter Note (≤300 chars)**: Exact match criteria + core credentials + CV offer.
  - **Peer / Referral Note (≤300 chars)**: Shared engineering craft/methodology connection.
  - **Direct Email Draft**: Formatted Subject line, 3-paragraph pitch, and attachment checklist.
- [ ] UI Updates:
  - Add Work-Auth status pill (`🟢 Open`, `🟡 Clearance Required`, or `🔴 Citizens Only / No Sponsorship`) to job cards.
  - In Tailor Modal, add an **Outreach & Networking** tab with 1-click copy for LinkedIn notes and emails with character counts.
  - In Tailor Modal, add a **Supported Skills** section showing competencies found in resume prose ready for 1-click promotion.
- [ ] Create automated test suite `tests/test-careerops-intelligence.test.js`:
  - Test 3-way skill gap classification.
  - Test title drift detection.
  - Test knock-out criteria detection across global postings.
  - Test 4-angle cover letter generation and ≤300 char LinkedIn outreach constraints.
