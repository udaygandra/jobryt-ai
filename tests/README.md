# Jobryt AI — Test Suite

A concise, high-signal test pyramid covering global job-board protocols, security & ACID guarantees, scheduler/ATS integration, cloud hardening, and full-browser Playwright E2E workflows.

## Commands

```bash
# Run all unit, integration, security & production-hardening tests
npm test

# Run Playwright browser E2E suite (Chromium)
npm run test:e2e

# Run static + dependency security & hardening audit
npm run audit:security
```

## Coverage Map

| Suite | Scope |
|---|---|
| `tests/board-requests.test.js` | All 21 global job boards, newest-first sorting, sub-day freshness windows, 10-country × 5-profession matrix |
| `tests/security-and-acid.test.js` | SSRF private-IP guard, path traversal, XSS escaping, CSV formula neutralization, ZIP bomb guard, SQLite ACID |
| `tests/scheduler-and-ats.test.js` | Direct Employer ATS watchlist (Workday, Greenhouse, Lever, Ashby, SmartRecruiters) & multi-country cron scheduler |
| `tests/readiness-and-journey.test.js` | Empty-state readiness gates, multi-country non-tech profiles, anti-hallucination guardrails |
| `tests/production-hardening.test.js` | Disk-backed SQLite WAL/FILE PRAGMAs (2 GB RAM / 50 GB disk), timing-safe Cloud Auth, Docker hardening |
| `tests/e2e/full-journey-ui.spec.js` | 6-pillar navigation, Master-Detail Split View, Referrals quick-picks, Light/Dark parity |
| `tests/e2e/schedule-studio-and-alerts.spec.js` | Schedule Studio cadence cards, opt-in Scan Alerts, sub-day freshness, Early Applicant UI |
| `tests/e2e/scan-alerts-architecture.spec.js` | Boot-time alert hydration, running→complete notifications, reload deduplication, zero-match silence |
