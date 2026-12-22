---
phase: 149
plan: 1
wave: 1
depends_on: []
---

# Plan 149.1: Codebase-Wide Universal Terminology Unification (All Industries, Markets & Experience Levels)

## Objective
Eliminate all remaining tech-centric wording (`Required Stack`, `tech stack`, `core stack`, `candidate's stack`, default `Technical Skills` fallback categories, and tech-only placeholders/prompts) across the UI, routes, parsers, renderers, and LLM prompts so **every label, placeholder, category fallback, and prompt reads naturally for ALL professions worldwide** (healthcare, finance, engineering, trades, legal, hospitality, logistics, agriculture, marketing, and software).

## Context
- `public/js/opportunities.js` (line 2776: `Required Stack:` → `Required Skills:`)
- `public/js/profile.js` (line 917: `tech stack` → `core skills`)
- `public/js/settings.js` (line 889: tech-only role placeholder → balanced multi-industry placeholder)
- `public/index.html` (lines 2161, 2672: `technical & domain skills` & tech-only help copy → universal copy)
- `src/routes/pipeline.js` (line 126: tech-only validation example → balanced multi-industry example)
- `src/routes/profile.js` (line 170: `Technical & Domain Competencies` → `Core Skills & Competencies`)
- `scripts/engine/local-resume-extractor.js` (line 874: fallback category `'Technical Skills'` → `'Core Skills'`)
- `scripts/engine/render-resume-docx.js` (line 235: fallback category `'Technical Skills'` → `'Core Skills'`)
- `scripts/engine/resume-to-profile.js` (lines 82, 978, 993, 1003: `candidate's stack` → `candidate's skills & background`, balanced examples)
- `scripts/engine/tailor-drafter.js` (line 2479: `core stack/tools` → `core skills & workflows`)
- `scripts/engine/llm-provider.js` (line 428: `technical skills` → `role skills or qualifications`)

## Tasks

<task type="auto">
  <name>Unify Frontend UI Labels, Placeholders & Copy to Universal All-Industry Terminology</name>
  <files>
    public/js/opportunities.js
    public/js/profile.js
    public/js/settings.js
    public/index.html
  </files>
  <action>
    1. `public/js/opportunities.js:2776`: Change `Required Stack:` → `Required Skills:`.
    2. `public/js/profile.js:917`: Change `'Extracting verified career achievements & tech stack...'` → `'Extracting verified career achievements & core skills...'`.
    3. `public/js/settings.js:889`: Change `'e.g. Data Analyst, Python Developer...'` → `'e.g. Registered Nurse, Financial Analyst, Project Manager, Software Engineer...'`.
    4. `public/index.html:2161`: Change `Add and manage technical & domain skills` → `Add and manage core skills & competencies`.
    5. `public/index.html:2672`: Change `(e.g., Data Analyst, Software Engineer)` → `(e.g., Registered Nurse, Financial Analyst, Project Manager, Software Engineer)`.
  </action>
  <verify>
    Re-run the terminology scanner across `public/` and assert `0` occurrences of `Required Stack`, `tech stack`, or tech-only role placeholders (`Data Analyst, Python Developer`).
  </verify>
  <done>
    All frontend labels, loading messages, and placeholders use universal all-profession terminology.
  </done>
</task>

<task type="auto">
  <name>Unify Backend Routes, Parsers, Renderers & LLM Prompts + Zero-Regression Gate & Docker Rebuild</name>
  <files>
    src/routes/pipeline.js
    src/routes/profile.js
    scripts/engine/local-resume-extractor.js
    scripts/engine/render-resume-docx.js
    scripts/engine/resume-to-profile.js
    scripts/engine/tailor-drafter.js
    scripts/engine/llm-provider.js
  </files>
  <action>
    1. `src/routes/pipeline.js:126`: Change `(e.g. Software Engineer, Data Analyst)` → `(e.g. Registered Nurse, Financial Analyst, Project Manager, Software Engineer)`.
    2. `src/routes/profile.js:170`: Change `'Technical & Domain Competencies'` → `'Core Skills & Competencies'`.
    3. `scripts/engine/local-resume-extractor.js:874`: Change uncategorized fallback category `'Technical Skills'` → `'Core Skills'`.
    4. `scripts/engine/render-resume-docx.js:235`: Change fallback category `'Technical Skills'` → `'Core Skills'`.
    5. `scripts/engine/resume-to-profile.js:82,978,993,1003`: Replace `candidate's stack` with `candidate's skills & background` and balance the role expansion example across professions.
    6. `scripts/engine/tailor-drafter.js:2479`: Change `'Can they execute the core stack/tools?'` → `'Can they execute the core skills & workflows?'`.
    7. `scripts/engine/llm-provider.js:428`: Change `If no specific technical skills are mentioned` → `If no specific role skills or qualifications are mentioned`.
    8. Run `npm test` (`18/18` QA suites) to confirm zero regressions, and rebuild/verify Docker (`jobryt-ai-web-1` `healthy`).
  </action>
  <verify>
    1. Terminology scanner reports `0` remaining `Required Stack`, `tech stack`, `core stack`, `candidate's stack`, or fallback `'Technical Skills'` hits across `public/`, `src/`, and `scripts/engine/`.
    2. `npm test` exits `0` (`18/18` QA suites pass).
    3. `jobryt-ai-web-1` rebuilt and responds `200` on `/api/health`.
  </verify>
  <done>
    Universal terminology is unified across the entire frontend, backend, parsers, renderers, and LLM prompts with zero regressions.
  </done>
</task>

## Success Criteria
- [ ] `Required Stack:` replaced with `Required Skills:` on job cards.
- [ ] Zero tech-centric blanket labels (`tech stack`, `core stack`, `candidate's stack`, fallback `Technical Skills`, tech-only placeholders) remain across `public/`, `src/`, and `scripts/engine/`.
- [ ] `npm test` (`18/18`) passes with `0` regressions and `jobryt-ai-web-1` is rebuilt & `healthy`.
