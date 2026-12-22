---
phase: 161
plan: 1
wave: 1
---

# Plan 161: Verified Legit Free-API Job Boards Integration (`Jobspresso` + `Virtual Vocations`)

## Objective
Empirically audit all 11 job boards from the user's list for live free APIs / RSS feeds, legitimacy, low fake-job risk, and regional usage — then integrate the **2 verified, live, safe, multi-industry boards** (`Jobspresso` via official WP-JSON API and `Virtual Vocations` via official human-vetted RSS feed) while confirming `Remotive` is already active and excluding dead, spam-prone, paywalled, or Cloudflare-blocked sites.

## Context
- `scripts/core/country-boards-registry.js`
- `scripts/engine/fetch-all-boards.js`
- `scripts/engine/board-requests.js`
- `tests/test-phase161-verified-job-boards.test.js`

## Tasks

<task type="auto">
  <name>Register Jobspresso (Global Multi-Industry) & Virtual Vocations (US/Global Human-Vetted) in Board Registry & Remote-First Normalizer</name>
  <files>scripts/core/country-boards-registry.js, scripts/engine/board-requests.js</files>
  <action>
    1. In `scripts/core/country-boards-registry.js`:
       - Add `jobspresso` to `GLOBAL_REMOTE_BOARDS` (`id: 'jobspresso'`, `name: 'Jobspresso (Curated Remote)'`, `tier: 'remote'`, `is_free_api: true`, `fake_risk: 'Zero (Curated)'`, `description: 'Editor-curated remote roles across tech, healthcare, finance, marketing, product, and operations with direct ATS links.'`).
       - Add `virtualvocations` to `COUNTRY_BOARDS['US']` (and `GLOBAL`/`AUTO` fallback) (`id: 'virtualvocations'`, `name: 'Virtual Vocations (US Vetted Remote)'`, `tier: 'remote'`, `is_free_api: true`, `fake_risk: 'Zero (Human Vetted)'`, `description: 'Human-screened US telecommute & remote roles across healthcare, insurance, finance, legal, education, and tech.'`).
       - Add `'jobspresso'` and `'virtualvocations'` to `IMPLEMENTED_FETCHER_IDS`.
       - Keep BOTH OUT of `TECH_ONLY_BOARD_IDS` (`domain_scope: 'all'`) because both carry strong non-tech multi-industry listings (healthcare, finance, insurance, support, marketing, operations).
    2. In `scripts/engine/board-requests.js`:
       - Add `jobspresso` and `virtual\s*vocations|virtualvocations` to `REMOTE_FIRST_BOARD_RE` so Tier 4 remote-first classification recognizes both automatically.
    3. Do NOT add dead/blocked/spam-prone boards (`GitHub Jobs`, `EuropeRemotely`, `CloudPeeps`, `Outsourcely`, `Pangian`, `Career Hound`, `Dynamite Jobs`, `SkipTheDrive`).
  </action>
  <verify>node -e "const r = require('./scripts/core/country-boards-registry'); const us = r.getBoardsForCountry('US'); const ca = r.getBoardsForCountry('CA'); console.log('US has both:', us.some(b=>b.id==='jobspresso') && us.some(b=>b.id==='virtualvocations'), 'CA has jobspresso only:', ca.some(b=>b.id==='jobspresso') && !ca.some(b=>b.id==='virtualvocations'));"</verify>
  <done>Jobspresso is active for all supported countries (domain_scope='all'), Virtual Vocations is scoped to US/GLOBAL (domain_scope='all'), both are in IMPLEMENTED_FETCHER_IDS and REMOTE_FIRST_BOARD_RE.</done>
</task>

<task type="auto">
  <name>Implement Jobspresso WP-JSON & Virtual Vocations RSS Fetchers with Per-Scan URL Deduplication</name>
  <files>scripts/engine/fetch-all-boards.js</files>
  <action>
    1. Implement `fetchJobspresso()` inside `fetchGlobalRemoteFeeds()` (or as a dedicated exported fetcher invoked within `fetchGlobalRemoteFeeds()`):
       - Query `https://jobspresso.co/wp-json/wp/v2/job-listings?per_page=25&search=${encodeURIComponent(cleanRole)}`.
       - Deduplicate URLs per scan via `fetchedRemoteFeedUrls`.
       - Skip listings where `item.meta?._filled === 1 || item.meta?._filled === '1'`.
       - Extract:
         - `id`: `jobspresso_${item.id}`
         - `title`: decoded `item.title?.rendered`
         - `company`: `item.meta?._company_name || 'Curated Remote Employer'`
         - `location`: normalized `item.meta?._job_location` (append `(Remote)` if not already containing `remote`, default `'Worldwide (Remote)'`)
         - `remote`: `item.meta?._remote_position !== 0` (true by default)
         - `work_mode`: `'remote'`
         - `created`: ISO timestamp from `item.date_gmt || item.date` (null if unparseable)
         - `description`: `preserveRichJobDescription(item.content?.rendered, ...)` (full 4,000–6,000 char JD already included!)
         - `redirect_url`: direct ATS link `item.meta?._application` if valid `http(s)://` URL, else `item.link`
         - `source`: `'Jobspresso'`
    2. Implement `fetchVirtualVocations()` inside `fetchGlobalRemoteFeeds()` (only when `boardsEnabled.virtualvocations !== false` AND `['US', 'US_CA', 'GLOBAL', 'AUTO'].includes(scopeKey)`):
       - Fetch `https://www.virtualvocations.com/jobs/rss` ONCE per scan (deduplicated via `fetchedRemoteFeedUrls`).
       - Parse `<item>` blocks cleanly (title, link, description, pubDate if present; `created: parsedDate || null`).
       - Set `location: 'United States (Remote)'`, `remote: true`, `work_mode: 'remote'`, `source: 'Virtual Vocations'`.
    3. Export pure parsers `parseJobspressoResponse(items)` and `parseVirtualVocationsRss(xml)` from `fetch-all-boards.js` for deterministic unit testing.
  </action>
  <verify>node --test tests/test-phase161-verified-job-boards.test.js</verify>
  <done>Both fetchers parse real payloads cleanly, skip filled Jobspresso jobs, prefer direct ATS links, deduplicate URLs per scan, and respect country scope and work-mode settings.</done>
</task>

<task type="auto">
  <name>Add Phase 161 Regression Test Suite, Wire into npm test & Run Full Verification</name>
  <files>tests/test-phase161-verified-job-boards.test.js, package.json</files>
  <action>
    1. Create `tests/test-phase161-verified-job-boards.test.js` testing:
       - Registry routing: `jobspresso` present in CA/US/GB/DE/AU/IN/GLOBAL (`implemented: true`, `domain_scope: 'all'`); `virtualvocations` present in US/US_CA/GLOBAL (`implemented: true`, `domain_scope: 'all'`) and excluded from DE/JP/IN.
       - Non-tech professions (e.g. `['Registered Nurse']`, `['Claims Advocate']`) retain both `jobspresso` and `virtualvocations` in `getSmartBoardsForCountry()`.
       - `parseJobspressoResponse()` skips `_filled: 1`, prefers direct ATS `_application` URL, preserves `remote: true`, `work_mode: 'remote'`, and ISO `created`.
       - `parseVirtualVocationsRss()` parses XML `<item>` blocks with HTML entities decoded and sets `United States (Remote)`.
       - `isRemoteFirstBoard('Jobspresso')` and `isRemoteFirstBoard('Virtual Vocations')` both return `true`.
    2. Prepend `node --test tests/test-phase161-verified-job-boards.test.js` to `package.json` `test` script.
    3. Run `npm test`, `npm run verify:boot`, `npm run audit:security`, and rebuild Docker `web` container.
  </action>
  <verify>npm run verify:boot && npm run audit:security && npm test</verify>
  <done>30/30 QA suites pass, 7/7 security audit passes with 0 vulnerabilities, and Docker container is healthy.</done>
</task>

## Success Criteria
- [ ] `Jobspresso` (official WP-JSON API) integrated across all remote-capable countries with direct ATS links & filled-job filtering.
- [ ] `Virtual Vocations` (official human-vetted RSS) integrated for US/GLOBAL markets.
- [ ] Zero dead, Cloudflare-blocked, paywalled, or spam-prone boards added.
- [ ] `npm test` (30/30), `verify:boot`, `audit:security` (7/7), and healthy Docker rebuild verified.
