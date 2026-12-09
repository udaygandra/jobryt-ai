# Phase 132 Plan: HR-Grade JD Intelligence, Canonical Alias Registry, Upward Hierarchical Subsumption & Hydrate-Time Feed↔Modal Parity

## Objective
Eliminate remaining Main Feed Card vs. Apply & Tailor Modal skill discrepancies, duplicate aliases (`REST APIs` vs `RESTful APIs`), false umbrella gaps (`Relational Databases`, `Backend Development`), prose-fragment leakage, and stale browser cache rendering.

## Steps
1. **Create `scripts/engine/canonical-skill-registry.js`**: Exact-alias map across Tech, Healthcare, Finance, Engineering, Ops, Delivery, and Marketing (zero umbrella aliases; case-sensitive collision guards for `Go`, `SAFe`, `R`, `C`) plus `isProseClauseNoise` filtering gerund/imperative/soft-modifier/collaborator fragments.
2. **Wire into `scripts/engine/tailor-gap-classifier.js`**: Canonicalize direct skills and candidate terms via `canonicalizeSkillAlias` and reject `isProseClauseNoise` before deduplicating into `existing`, `supportedByResume`, and `gap`.
3. **Add Upward-Only Hierarchical Subsumption (`data/taxonomies/noc.json` & `scripts/core/taxonomy-resolver.js`)**: Add parent-umbrella concepts (`database_management` + `Relational Databases`/`RDBMS`, `backend_development`, `frontend_development`, `version_control`, `automated_testing`, `cloud_infrastructure`, `financial_reporting`, `supply_chain_ops`, `digital_marketing`), singular/plural label check, and object-map `profile.skills` evidence support.
4. **Required vs. Preferred Extraction & Hydrate/Pending Sync (`scripts/engine/requirement-extractor.js`, `scripts/engine/tailor-drafter.js`, `src/routes/jobs.js`)**: Split `Bonus Points For`/`Preferred` from mandatory requirements, forward `required_skills`/`preferred_skills`, lazily reconcile & extract full-JD skills in `GET /api/jobs/pending` and `POST /api/jobs/:id/refresh-details`, and sync SQLite.
5. **Frontend Cache Invalidation & Live Updates (`public/index.html`, `public/js/opportunities.js`)**: Bump pending deck cache key to `jobryt_cached_pending_html_v3`, sync `.js-card-required-stack` inside `isSameDeck` and `hydrateJobDescription`, and show `Bonus` pill on preferred-only gaps.
6. **Empirical QA & Regression Verification**: Create & pass `tests/test-phase132-hr-jd-intelligence.test.js` and re-run `131`, `130`, `129`, `115`, and `116`.
