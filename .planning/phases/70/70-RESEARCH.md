# Phase 70 Research: Universal Truth-Locked Tailoring Pipeline

## 1. Context & Architectural Prime Directive
This application is designed as a **universal platform for any user** across any industry, skill set, role, seniority, country, or work-type preference (Healthcare, Engineering, Finance, Education, Trades, Legal, Sales, Technology, Administration, etc.).

**Strict Non-Coupling Rules:**
1. **Zero Hardcoded Values**: No logic may hardcode or assume specific roles (e.g. "Data Analyst"), companies, specific tools (e.g. "Power BI", "Snowflake"), specific degrees, or locations.
2. **Dynamic Ingestion & Processing**: Every algorithm, validator, normalizer, and guardrail must operate dynamically on whatever profile, resume, and job description data is supplied.
3. **Deterministic Truth-Locking**: Zero fabrication invariant applies universally—the engine selects, emphasizes, and formats only verifiable facts present in the candidate's active profile or confirmed additions.
4. **In-Place Updates**: Update existing files directly in place (no migrations, no parallel `v2` directory structures).

---

## 2. Requirements & Universal Architecture Mapping

### R1. Universal Prompt Specification (`prompts/resume-tailoring.txt`)
- Injected placeholders computed dynamically in code:
  - `{{GUARDED_TITLE}}`: Pre-calculated candidate headline matching candidate's verified title history.
  - `{{YEARS_EXPERIENCE}}`: Calculated total experience from profile.
  - `{{JOB_TITLE}}`: Target posting title from any job board.
  - `{{COMPANY}}`: Target employer name.
  - `{{JOB_DESCRIPTION}}`: Raw posting body.
  - `{{PROFILE_JSON}}`: Dynamic candidate profile JSON.
  - `{{CONFIRMED_ADDITIONS_JSON}}`: Confirmed additions array.
- Prompt directives use generic placeholders (`{{role}}`, `{{specialty}}`, `{{seniority}}`, `{{country}}`) and multi-industry examples to prevent LLM bias toward any single domain.

### R2. Output Schema & Universal Local TF-IDF ATS Fit
- Schema fields: `fit_level`, `fit_note`, `tailored_role_title`, `headline_keywords`, `tailored_summary`, `core_competencies`, `categorized_skills`, `tailored_experience[]` (`source_id`, `role`, `role_descriptor`, `company`, `dates`, `bullets[]` with `{text, source_refs[]}`), `cover_letter`, `key_matching_strengths`, `interview_talking_points`, `unmatched_requirements`, `suggested_skills_to_confirm`, `metric_questions`.
- Remove LLM `ats_keyword_fit` field.
- Compute ATS keyword alignment locally using a domain-agnostic TF-IDF matcher:
  - Tokenizes arbitrary job description and arbitrary candidate text (lowercased, alphanumeric tokens, standard stop-words removed).
  - Computes term frequency and inverse document frequency across the posting.
  - Produces an authentic keyword match percentage (0–100%) without artificial floors.

### R3. Post-Parse Validation & One Repair Retry
- Target: `scripts/engine/validate-tailored.js`
- Universal validation rules (zero external dependencies, stable error codes):
  - `UNVERIFIED_SKILL`: A skill appears in output that does not exist in candidate's `profile.skills` or `confirmed_additions`.
  - `QUALIFIER_ALTERED`: Any skill qualifier in parentheses `(qualifier)` was dropped or modified (e.g. `Skill (Basic)` -> `Skill`).
  - `SENIORITY_INFLATION`: Headline or summary claims a seniority tier higher than candidate's verified background.
  - `EMPLOYER_NAME_LEAK`: The target employer name appears in the resume headline, summary, skills, or bullets (permitted only in cover letter).
  - `DUPLICATE_BULLET`: The same bullet sentence is repeated across positions.
  - `UNVERIFIED_METRIC`: A metric in output is not present in the referenced source bullet(s).
  - `TEMPLATE_PLACEHOLDER_LEAK`: Unresolved template tokens (e.g. "Target Role", "{{...}}").
- Immediate validation following LLM JSON extraction:
  - On error: invoke 1 repair retry passing the specific error codes and descriptions.
  - If retry still fails: flag package as `needs_review: true`, store validation diagnostics, and suppress DOCX/PDF export. Warnings never block.

### R4. Universal Deterministic Guards in Code
- **Seniority Scope Guard**:
  - Word-boundary regexes `\b(senior|lead|principal|staff|director|vp|head)\b` to prevent substring collisions (e.g., matching "ahead" as "head" or "Lead Generation" as leadership).
  - Dynamic comparison: if candidate's verified roles do not contain executive/senior indicators, target title is capped to candidate's verified level.
- **Verbatim Qualifier Reconciliation**:
  - Programmatic check for any pattern `Skill Name (Qualifier)` across the candidate's profile. If the LLM omitted or stripped the qualifier, code automatically restores the verbatim string.
- **Target Employer Scrubber**:
  - Dynamically scrubs `job.company` from the resume summary and bullets, allowing it only in `cover_letter`.

### R5. Universal Profile Ingestion Text Normalizer
- Operates universally on any resume text parsed from PDF, DOCX, or text:
  - Punctuation spacing: `text.replace(/\s+([),.?!;:])/g, '$1')`
  - Stray paren commas: `text.replace(/\(\s*,\s*/g, '(').replace(/\s*,\s*\)/g, ')')`
  - Sentence fragment merger: if a bullet lacks terminating punctuation (`.`, `!`, `?`) and the subsequent bullet begins with a lowercase letter or coordinating conjunction (`and`, `or`, `but`, `with`, `to`), merge them into a single coherent bullet.
  - Stable Position IDs: Programmatically derived via deterministic hash: `pos_${crypto.createHash('md5').update((role||'') + (company||'') + (dates||'')).digest('hex').slice(0, 8)}`.

### R6. Universal Fit Gate
- UI and engine inspect `fit_level`:
  - `strong`: Core requirements evidenced.
  - `moderate`: Core evidenced, auxiliary domain or secondary tools missing.
  - `low`: Hard prerequisite missing (e.g., required clinical licensure, required engineering certification, mandatory years).
- For `low`, display a non-blocking modal itemizing the unmet requirements and require user to explicitly confirm before proceeding. Screening questions are never answered automatically.

### R7. Multi-Factor Cache Key (`buildCacheKey`)
- SHA-256 hash across all generation variables:
  `SHA256(hash(profile) + hash(prompt) + provider + model + jobTitle + company + normalized(jd) + hash(confirmedAdditions))`
- Any update to candidate profile, prompt template, model choice, or job description results in a cache miss. Legacy v1 cache items lacking `cache_key` are treated as stale.

### R8. Universal Candidate Confirmation Store
- Dedicated store (`data/profiles/confirmed-additions.json` or table) separate from the candidate's master profile.
- Tracks:
  - `confirmed_skills`: User-confirmed skills passed to prompt and validator.
  - `confirmed_metrics`: User-provided metric values for specific roles.
  - `declined_items`: Items the user declined, remembered so they are not prompted again.
- Master profile remains immutable from automated tailoring.

### R9. Universal Document Generators (DOCX & PDF)
- Renders any candidate's profile regardless of field:
  - Headline: `{{Verified Title}} | {{keyword}}, {{keyword}} & {{keyword}}`
  - Role Line: `{{role}} — {{role_descriptor}}`
  - Bullets: `bullets[].text`
  - Skills: Category headers and verbatim qualified skills from `categorized_skills`.
  - Core Competencies: "Key Focus" line from `core_competencies`.
  - Education: Extracted strictly from candidate profile.
  - Layout: Single-column, no tables, native bullets, Letter/A4 support, Unicode-capable font rendering in PDF.
