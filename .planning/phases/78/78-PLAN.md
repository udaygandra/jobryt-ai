# Phase 78: CareerOps Intelligence Integration: Work-Auth Gating, Ghost Job Telemetry & Targeted Outreach Generator

## Context & Inspiration from CareerOps (`career-ops-hq/career-ops`)
Analyzing `career-ops-hq/career-ops` reveals key capabilities that make candidate workflows drastically more successful beyond pure resume tailoring:
1. **Work-Auth & Citizenship Hard-Blocker Detection**: Catches explicit non-sponsorship clauses ("Must be US/Canadian citizen", "No visa sponsorship", "Security Clearance required", "W2 only / No C2C") and flags them before candidates waste time applying. Essential for JobRyt AI's 20-country global candidate base.
2. **Ghost Job & Repost Telemetry**: Detects repeated cycles of identical listings across feeds and detects stagnant postings (>30-60 days or frequent repost cycles) to alert candidates of potential ghost jobs.
3. **High-Conversion Contact Outreach (`contacto`)**: Auto-drafts 3-sentence, high-conversion connection messages for LinkedIn (strictly enforcing the ≤300 character limit) tailored specifically for three distinct personas:
   - **Hiring Manager**: Problem hook from JD + Candidate quantified achievement + Low-friction inquiry.
   - **Recruiter**: Match criteria + Core credentials/availability + CV offering CTA.
   - **Team Peer**: Shared technical domain/engineering interest + Informal connection request.
4. **Direct Application Email Generator**: Formulates structured subject lines and email pitch bodies for positions that require direct email submissions.

---

## Execution Plans

### Plan 78.1: Work-Authorization & Citizenship Restriction Detector (`scripts/engine/work-auth-detector.js`)
- [ ] Implement `detectWorkAuthRequirements(jdText, candidateProfile)`:
  - Detect citizenship requirements (`must be a Canadian citizen / US citizen`, `citizenship or permanent residency required`, `active security clearance required`, `Secret / Top Secret clearance`).
  - Detect sponsorship restrictions (`no visa sponsorship available`, `unable to sponsor work visas`, `not eligible for sponsorship`, `must be legally authorized without sponsorship`).
  - Detect contract barriers (`no C2C`, `W2 only`).
- [ ] Determine compatibility status:
  - `RESTRICTED`: Role explicitly prohibits non-citizens or refuses sponsorship when candidate indicates visa/relocation interest.
  - `REQUIRES_CLEARANCE`: Requires national security clearances.
  - `OPEN_OR_UNSPECIFIED`: Standard open posting with no restrictive legal barriers mentioned.
- [ ] Expose in `/api/pipeline/evaluate-custom` and job analyzer payloads.

### Plan 78.2: Ghost Job & Stagnant Repost Telemetry (`scripts/engine/ghost-job-detector.js`)
- [ ] Implement `detectGhostJobSignals(jobRecord, historicalJobs)`:
  - Calculate posting age and flags postings older than 45 days.
  - Cross-check company job history across SQLite / `jobs.json` to detect identical or near-identical titles at the same company posted repeatedly (repost cycle indicator).
  - Score repost confidence level (`Active Opening`, `Frequent Repost / High Evergreen Risk`, `Stale Listing`).
- [ ] Provide concise explanation tokens (e.g. `First seen 60+ days ago`, `Reposted 3+ times this quarter`) to inform candidate decisions.

### Plan 78.3: 3-Tier Targeted Outreach Message Drafter (`scripts/engine/outreach-generator.js`)
- [ ] Implement `generateOutreachMessages(jobRecord, profile, options)`:
  - **Hiring Manager Note (≤300 chars)**: Identifies team pain-point/stack from JD, anchors candidate's verified highest-impact metric, and adds a natural conversational CTA.
  - **Recruiter Note (≤300 chars)**: Summarizes exact role alignment, verified core skills, and readiness to share materials.
  - **Peer / Referral Note (≤300 chars)**: Focuses on shared craft/methodology without a direct job pitch.
  - **Direct Email Draft**: Creates a clean `Subject: [Job Title] Application — [Candidate Name]` and a concise 3-paragraph email pitch with an attachment checklist.
- [ ] Enforce strict character limits (`text.length <= 300` for LinkedIn connection requests) and zero metric fabrication (drawn strictly from candidate's verified profile).
- [ ] Add API endpoint: `POST /api/jobs/:id/outreach` and `POST /api/jobs/custom-outreach`.

### Plan 78.4: UI Badges, Outreach Panel & Market-Wide Verification
- [ ] Update Job Cards and Tailor Modal (`public/index.html` & `public/app.js`):
  - Add visual status pill for Work-Auth (`🟢 Open`, `🟡 Clearance Required`, or `🔴 No Sponsorship`).
  - Add Ghost Job indicator if high repost risk is detected (`⚠️ Possible Ghost Job / Stale`).
  - In Tailor Modal, add an **Outreach & Networking** tab featuring:
    - Persona toggle (Hiring Manager / Recruiter / Team Peer / Direct Email).
    - Character counter (e.g. `245 / 300 chars - LinkedIn Ready`).
    - One-click copy buttons with toast notifications.
- [ ] Create automated test suite `tests/test-careerops-intelligence.test.js`:
  - Verify work-auth blocker detection across US, Canadian, and European job samples.
  - Verify character limits strictly ≤ 300 chars for LinkedIn notes.
  - Verify zero fabrication of metrics or credentials.
  - Verify ghost job repost detection logic.
