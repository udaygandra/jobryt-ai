---
phase: 119
level: 2
researched_at: 2026-11-23
---

# Phase 119 Research: Master Profile Field Usage Across Tailoring, Rendering, Scoring & Settings

## Questions Investigated
1. Which fields on the **My Resume & Profile / Master Profile** page are actually used to generate the tailored resume (DOCX/PDF) and cover letter?
2. Which fields are used to make decisions for tailoring, gap classification, job scoring, geo filtering, or search settings?
3. Which fields are tech-skewed vs. universal across all industries, and where do empty subheadings currently leak into rendered resumes?

---

## Findings

### 1. Complete Field-by-Field Usage Matrix (Cited to Source)

#### Group A: Rendered Into Tailored Resume & Cover Letter
| Master Profile Field | UI Input (`public/index.html`) | Tailored DOCX (`render-resume-docx.js`) | Tailored PDF (`render-resume-pdf.js`) | Cover Letter (`render-cover-letter.js`) |
| :--- | :--- | :--- | :--- | :--- |
| `name` | `#prof-name` | Header title (`L128`) | Header title (`L103`) | Header title (`L43, L173`) |
| `contact.location` | `#prof-location` | Contact line (`L141`) | Contact line (`L115`) | Contact line (`L55, L178`) |
| `contact.phone` | `#prof-phone` | Contact line (`L142`) | Contact line (`L115`) | Contact line (`L56, L179`) |
| `contact.email` | `#prof-email` | Contact line (`L143`) | Contact line (`L115`) | Contact line (`L57, L180`) |
| `contact.linkedin` | `#prof-linkedin` | Contact line (`L144`) | Contact line (`L115`) | Not rendered |
| `contact.status` | `#prof-status` | Contact line via `formatWorkAuthorization` (`L146`) | Contact line via `formatWorkAuthorization` (`L115`) | Not rendered |
| `contact.portfolio` | `#prof-portfolio` | **Not rendered yet** (Gap) | **Not rendered yet** (Gap) | Not rendered |
| `contact.github` | `#prof-github` | **Not rendered yet** (Gap) | **Not rendered yet** (Gap) | Not rendered |
| `role` / `title` | `#prof-current-role` | Role headline (`L174`) | Role headline (`L126`) | Not rendered |
| `summary` | `#prof-summary` | **Professional Summary** (`L192–207`) | **Professional Summary** (`L134–140`) | Fallback context (`tailor-drafter.js:1009`) |
| `skills_categorized` | Derived from `#prof-skill-input` + parser | **Core Competencies** (`L210–242`) | **Core Competencies** (`L143–164`) | Not rendered |
| `experience[]` | `#prof-experience-container` | **Work Experience** (`L245–313`) | **Work Experience** (`L167–233`) | Grounded evidence (`tailor-drafter.js:930`) |
| `education[]` | `#prof-education-container` | **Education** (`L316–354`) | **Education** (`L236–273`) | Not rendered |
| `certifications[]` | `#prof-certifications-container` | **Certifications & Credentials** (`L357–379`) | **Certifications & Credentials** (`L276–294`) | Not rendered |
| `projects[]` | `#prof-projects-container` | **Not rendered yet** (Gap) | **Not rendered yet** (Gap) | Not rendered |
| `languages[]` | `#prof-languages` | **Not rendered yet** (Gap) | **Not rendered yet** (Gap) | Not rendered |

#### Group B: Decision-Making Fields (Tailoring Logic, Scoring, Geo, Settings — NOT Printed Directly)
| Master Profile Field | Consumer(s) | Decision / Behavior Driven |
| :--- | :--- | :--- |
| `target_titles` / `target_roles` | `settings-helper.js:586–590`, `node-logic.js:438, 705` | Populates Search Settings target roles; drives job board search queries and role-relevance scoring |
| `locations` | `settings-helper.js:595–597`, `node-logic.js:350, 439` | Populates Search Settings target locations; drives commute radius & location eligibility |
| `country_code` / `contact.country_code` | `settings-helper.js:623`, `geo-helper.js` | Sets country scope (`CA`, `US`, `GB`, `DE`, `IN`, `AU`, etc.) for board selection & locale formatting (`A4` vs `LETTER`) |
| `years_of_experience` / `total_experience_stated` | `tailor-drafter.js:969`, `node-logic.js` | Grounds experience-years claims in summary synthesis & scoring |
| `skills` / `all_skills` | `tailor-drafter.js:650, 1067`, `node-logic.js:429` | Drives skill-match scoring, 3-bucket gap classification (`matched` / `supported` / `gap`), and `skills_categorized` self-healing |
| `skills_familiar` | `profile.js:333–342`, `tailor-drafter.js` | Tracks non-expert/familiar tools separately from core mastery |
| `timezone` / `work_type` | `settings-helper.js:158, 544` | Syncs candidate timezone & work arrangement (`Remote` / `Hybrid` / `Open to All`) |
| `seniority_level`, `industry_domains`, `work_preferences` (`workplace_preference`, `willing_to_relocate`, `notice_period`, `sponsorship_required`, `desired_salary`, `salary_currency`) | `profile.js` (Phase 118 additive) | Universal ATS application & matching metadata; never printed on tailored resumes |

---

### 2. Empty-Subheading & Tech-Skew Bugs Identified

1. **Empty `"Core Competencies"` Heading**:
   - `render-resume-docx.js:214` and `render-resume-pdf.js:147` check `if (skillsToRender.length > 0)` without checking whether any category actually has non-empty `skills` or `items`. Also, `cat.skills` is checked while `cat.items` is ignored (`render-resume-docx.js:218`, `render-resume-pdf.js:151`).
2. **Empty `"Education"` / `"Certifications & Credentials"` / `"Work Experience"` Headings**:
   - `render-resume-docx.js:249, 316, 357` and `render-resume-pdf.js:171, 236, 276` only check `.length > 0`, so an array containing an empty object (e.g. `[{ name: "" }]` or `[{ degree: "", institution: "" }]`) still prints the section heading.
3. **Unrendered Optional User Sections (`projects`, `languages`, `contact.portfolio`, `contact.github`)**:
   - If a user fills in Projects, Spoken Languages, or Portfolio/GitHub in Master Profile, they are currently ignored by `render-resume-docx.js` and `render-resume-pdf.js`.
4. **Tech-Skewed UI Labels (`public/index.html`)**:
   - `GitHub` is a prominent standalone field irrelevant to non-tech professions (Healthcare, Finance, Legal, Engineering, Operations, Education).
   - `Key Projects` uses tech-only copy (`"No technical projects added yet... Technologies / Tools / Methods Used... Project Description & Architecture"`).

---

## Decisions Made
| Decision | Choice | Rationale |
| :--- | :--- | :--- |
| **Empty-Section Suppression** | Filter every section array to strictly non-empty items *before* rendering its heading | Guarantees zero empty subheadings in DOCX and PDF |
| **Optional Sections (`projects`, `languages`, `portfolio`, `github`)** | Render ONLY when non-empty; completely omit heading/field when empty | Supports all professions (tech & non-tech) without clutter |
| **UI Field Grouping** | Separate **Resume Content** vs **Job Search & Application Preferences**; generalize `GitHub` and `Key Projects` labels | Makes Master Profile intuitive for all industries while preserving 100% of DOM IDs and JSON keys |

## Ready for Planning
- [x] Questions answered with exact `file:line` citations
- [x] Empty-subheading bugs & unrendered fields identified
- [x] Plan 119.1 & Plan 119.2 ready in `.planning/phases/119/119-PLAN.md`
