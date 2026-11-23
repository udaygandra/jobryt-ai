# Phase 114 Research: ATS-Grade Universal Skill & Gap Extraction Across All Industries & Countries

## Root Causes Observed in ATS Skill & Gap Extraction
1. **Prose & Sentence Fragments Leaking as Skills (`term-matcher.js` & `requirement-extractor.js`)**:
   - Article/quantifier phrases across any JD (e.g., `"a related field"`, `"a related discipline"`, `"similar technologies"`, `"similar tools"`, `"other platforms"`).
   - Evaluative adjective fragments (e.g., `"Strong analytical"`, `"Strong presentation"`, `"Strong bedside"`, `"advanced formulas"`).
   - Experience/action-verb wrappers (e.g., `"Experience developing..."`, `"Experience using..."`, `"Experience supporting..."`, `"identify trends"`, `"implementing reporting"`, `"delivering patient care"`).
   - Vague prose/environment endings (e.g., `"... environment"`, `"... concepts"`, `"... initiatives"`, `"... programs"`, `"... projects"`, `"... methodologies"`, `"... processes"`, `"... workflows"`).
   - Redundant `"X for <domain>"` wrappers (e.g., `"CAD for civil projects"`, `"Python for analytics"`, `"Epic for inpatient care"`).
2. **Academic Degree Majors Treated as Missing Skills**:
   - Education clauses like `"Post-secondary education in Finance, Economics, Mathematics, Statistics, or a related discipline"` or `"Degree in Mechanical Engineering, Physics, or related field"` emit standalone academic majors as missing skills.
3. **ATS / Hiring Manager Standard**:
   - Real ATS engines extract **concrete hard skills, tools, software/platforms, licenses/certifications, and named domain methodologies** (typically 10–25 crisp competencies per posting), stripping wrapper nouns and rejecting prose fragments universally across all industries and countries.
