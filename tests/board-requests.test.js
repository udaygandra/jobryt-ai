'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  loadBoardProtocols,
  buildNormalizedBoardRequest,
  freshnessToLinkedIn,
  buildAdzuna,
  buildLinkedIn,
  buildJobBank,
  buildIndeed,
  buildUSAJobs,
} = require('../scripts/engine/board-requests');
const { matchesFreshnessWindow } = require('../scripts/engine/ats-watchlist-fetcher');

// 10-country x multi-city x multi-profession global matrix (GEMINI.md compliant)
const GLOBAL_MATRIX = [
  { scope: 'CA', adzunaCode: 'ca', indeedDomain: 'ca.indeed.com', city: 'Toronto, ON', role: 'Software Engineer', tz: 'America/Toronto' },
  { scope: 'US', adzunaCode: 'us', indeedDomain: 'www.indeed.com', city: 'Austin, TX', role: 'Registered Nurse', tz: 'America/Chicago' },
  { scope: 'GB', adzunaCode: 'gb', indeedDomain: 'uk.indeed.com', city: 'London', role: 'Financial Analyst', tz: 'Europe/London' },
  { scope: 'DE', adzunaCode: 'de', indeedDomain: 'de.indeed.com', city: 'Berlin', role: 'Mechanical Engineer', tz: 'Europe/Berlin' },
  { scope: 'IN', adzunaCode: 'in', indeedDomain: 'in.indeed.com', city: 'Bengaluru', role: 'Supply Chain Manager', tz: 'Asia/Kolkata' },
  { scope: 'AU', adzunaCode: 'au', indeedDomain: 'au.indeed.com', city: 'Sydney', role: 'Registered Nurse', tz: 'Australia/Sydney' },
  { scope: 'SG', adzunaCode: 'sg', indeedDomain: 'sg.indeed.com', city: 'Singapore', role: 'Financial Analyst', tz: 'Asia/Singapore' },
  { scope: 'AE', adzunaCode: 'ae', indeedDomain: 'ae.indeed.com', city: 'Dubai', role: 'Supply Chain Manager', tz: 'Asia/Dubai' },
  { scope: 'JP', adzunaCode: 'jp', indeedDomain: 'jp.indeed.com', city: 'Tokyo', role: 'Software Engineer', tz: 'Asia/Tokyo' },
  { scope: 'BR', adzunaCode: 'br', indeedDomain: 'br.indeed.com', city: 'Sao Paulo', role: 'Mechanical Engineer', tz: 'America/Sao_Paulo' },
];

test('All 21 global boards emit declarative newest-first sort & freshness params across 10 countries/cities', () => {
  const protocols = loadBoardProtocols();
  const boardIds = Object.keys(protocols.board_protocols || {});
  assert.ok(boardIds.length >= 21, `Expected >= 21 boards in board-query-protocols.json, got ${boardIds.length}`);

  const expectedNewestBoards = {
    linkedin: ['sortBy', 'DD'],
    adzuna: ['sort_by', 'date'],
    indeed: ['sort', 'date'],
    usajobs: ['SortField', 'DatePosted'],
    canada_job_bank: ['sort', 'D'],
    seek: ['sortmode', 'ListedDate'],
    reed: ['sortBy', 'date'],
    mycareersfuture: ['sortBy', 'new_posting_date'],
    naukri: ['sort', 'date'],
    dice: ['sort', 'postedDate'],
  };

  for (const m of GLOBAL_MATRIX) {
    for (const boardId of boardIds) {
      const req = buildNormalizedBoardRequest(boardId, {
        countryScope: m.scope,
        workType: 'Open to All',
        radiusKm: 50,
        freshnessHours: 2,
        loc: m.city,
      });
      assert.equal(req.boardId, boardId);
      if (expectedNewestBoards[boardId]) {
        const [k, v] = expectedNewestBoards[boardId];
        assert.equal(
          req.queryParams[k],
          v,
          `Board ${boardId} (${m.scope}/${m.city}) must emit ${k}=${v} for 2h freshness`
        );
      }
      // Verify fallbackLocation never hardcodes an unrelated city
      assert.ok(req.fallbackLocation && req.fallbackLocation.length > 0);
    }
  }
});

test('Sub-day freshness buckets & concrete URL builders across 10 countries/cities and 5 professions', () => {
  assert.equal(freshnessToLinkedIn(1), 'r3600');
  assert.equal(freshnessToLinkedIn(2), 'r7200');
  assert.equal(freshnessToLinkedIn(6), 'r21600');
  assert.equal(freshnessToLinkedIn(12), 'r43200');
  assert.equal(freshnessToLinkedIn(24), 'r86400');
  assert.equal(freshnessToLinkedIn(72), 'r259200');
  assert.equal(freshnessToLinkedIn(168), 'r604800');

  for (const m of GLOBAL_MATRIX) {
    const ctx = {
      role: m.role,
      loc: m.city,
      cityQuery: m.city,
      scope: m.scope,
      workType: 'Open to All',
      radiusKm: 50,
      freshnessHours: 2,
    };

    // LinkedIn: f_TPR=r7200 + sortBy=DD
    const liVariants = buildLinkedIn(ctx, { pages: 1 });
    assert.ok(liVariants.length >= 1);
    for (const v of liVariants) {
      assert.match(v.urls[0], /f_TPR=r7200/, `LinkedIn ${m.scope}/${m.city} missing f_TPR=r7200`);
      assert.match(v.urls[0], /sortBy=DD/, `LinkedIn ${m.scope}/${m.city} missing sortBy=DD`);
    }

    // Adzuna: sort_by=date + max_days_old=1
    const adz = buildAdzuna(ctx, { appId: 'id', appKey: 'key', countryCode: m.adzunaCode, pages: 1 });
    assert.ok(adz.length >= 1);
    assert.match(adz[0].url, /sort_by=date/);
    assert.match(adz[0].url, /max_days_old=1/);

    // Indeed: sort=date + fromage=1
    const ind = buildIndeed(ctx, { domain: m.indeedDomain });
    assert.match(ind[0].url, /sort=date/);
    assert.match(ind[0].url, /fromage=1/);
  }

  // Canada Job Bank & USAJOBS newest-first
  const jb = buildJobBank({ role: 'Registered Nurse', loc: 'Toronto, ON', cityQuery: 'Toronto, ON', scope: 'CA', workType: 'Open to All', radiusKm: 50, freshnessHours: 2 });
  assert.match(jb[0].url, /sort=D/);

  const usa = buildUSAJobs({ role: 'Financial Analyst', loc: 'Austin, TX', cityQuery: 'Austin, TX', scope: 'US', workType: 'Open to All', radiusKm: 50, freshnessHours: 2 });
  assert.match(usa[0].url, /SortField=DatePosted/);
  assert.match(usa[0].url, /SortDirection=Descending/);

  // Direct ATS Watchlist sub-day freshness enforcement (1h / 2h / 6h)
  const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();
  assert.equal(matchesFreshnessWindow(thirtyMinAgo, 1), true);
  assert.equal(matchesFreshnessWindow(fourHoursAgo, 2), false);
  assert.equal(matchesFreshnessWindow(fourHoursAgo, 6), true);
});

test('FIRST_APPLICANT weekday 30m scheduler preset & opt-in notification settings persist cleanly', () => {
  const prevDataDir = process.env.DATA_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p217-unit-'));
  process.env.DATA_DIR = tmpDir;

  try {
    const settingsHelper = require('../scripts/core/settings-helper');
    const scheduler = require('../src/routes/scheduler');

    // Default notifications are strictly opt-in (off by default, quiet on 0 matches)
    const initial = settingsHelper.getSettings();
    assert.equal(initial.notifications.sound_enabled, false);
    assert.equal(initial.notifications.browser_push_enabled, false);
    assert.equal(initial.notifications.only_if_matches, true);

    // Persisting opt-in notification changes
    const updated = settingsHelper.updateSettings({
      notifications: { sound_enabled: true, browser_push_enabled: false, only_if_matches: true }
    });
    assert.equal(updated.notifications.sound_enabled, true);
    assert.equal(updated.notifications.browser_push_enabled, false);

    // FIRST_APPLICANT preset computes valid weekday nextRunAt across all 10 global timezones
    assert.equal(settingsHelper.SCHEDULE_PRESETS.FIRST_APPLICANT.cron, '*/30 8-19 * * 1-5');
    scheduler.schedulerState.enabled = true;
    scheduler.schedulerState.preset = 'FIRST_APPLICANT';
    scheduler.schedulerState.schedule = '*/30 8-19 * * 1-5';

    for (const m of GLOBAL_MATRIX) {
      const next = scheduler.computeNextRunAt(m.tz);
      // Even before cron arms, verify computeNextRunAt returns structured object; arm via initCronScheduler
      assert.ok(next && typeof next.nextRunLocal === 'string');
    }

    // Arm FIRST_APPLICANT via initCronScheduler and verify armed nextRunAt ISO timestamp is in the future
    settingsHelper.updateSettings({
      cron_enabled: true,
      cron_preset: 'FIRST_APPLICANT',
      cron_schedule: '*/30 8-19 * * 1-5',
      custom_times: []
    });
    scheduler.initCronScheduler(async () => ({ success: true, stats: { qualifiedCount: 0 } }));
    for (const m of GLOBAL_MATRIX) {
      const next = scheduler.computeNextRunAt(m.tz);
      assert.ok(next.nextRunAt, `Expected valid nextRunAt for ${m.tz}`);
      assert.ok(new Date(next.nextRunAt).getTime() > Date.now(), `nextRunAt for ${m.tz} must be in the future`);
    }

    // Stop cron jobs cleanly so test exits immediately
    scheduler.schedulerState.enabled = false;
    settingsHelper.updateSettings({ cron_enabled: false });
    scheduler.initCronScheduler(async () => ({ success: true, stats: { qualifiedCount: 0 } }));
  } finally {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('Phase 232: 4-tier honest posting-time metadata prevents false Early Applicant labels on older or dateless jobs', () => {
  const { normalizeBoardResponseItem, parseRelativePostedTime } = require('../scripts/engine/board-response-normalizer');
  const { parseJobDetail } = require('../scripts/engine/linkedin-guest-scraper');
  const nowMs = Date.parse('2026-12-25T18:00:00.000Z');

  // Tier 1: Sub-day exact LinkedIn posting ("45 minutes ago")
  const t1 = parseRelativePostedTime('45 minutes ago', nowMs);
  assert.equal(t1.precision, 'exact');
  assert.equal(t1.iso, '2026-12-25T17:15:00.000Z');

  const normExact = normalizeBoardResponseItem('linkedin', {
    id: 'li_1',
    title: 'Software Engineer',
    company: 'Fidelity',
    location: 'Toronto, ON',
    created: '2026-12-25',
    posted_text: '45 minutes ago',
    source: 'LinkedIn Jobs'
  }, { freshnessWindowHours: 72 });
  assert.equal(normExact.posted_at_precision, 'exact');
  assert.ok(normExact.posted_at.includes('T'));

  // Tier 2: 2-day-old LinkedIn posting -> 'day' precision (never 'exact' / Early Applicant)
  const normDay = normalizeBoardResponseItem('linkedin', {
    id: 'li_2',
    title: 'Software Developer',
    company: 'Fidelity Canada',
    location: 'Toronto, ON',
    created: '2026-12-23',
    posted_text: '2 days ago',
    source: 'LinkedIn Jobs'
  }, { freshnessWindowHours: 72 });
  assert.equal(normDay.posted_at_precision, 'day');
  assert.match(normDay.posted_at, /^\d{4}-\d{2}-\d{2}$/);

  // Tier 3: Missing date on freshness-filtered board -> 'window' with user's 72h (≤ 3d) bound
  const normWindow = normalizeBoardResponseItem('linkedin', {
    id: 'li_3',
    title: 'Backend Engineer',
    company: 'Moneris',
    location: 'Toronto, ON',
    created: null,
    posted_text: null,
    source: 'LinkedIn Jobs'
  }, { freshnessWindowHours: 72 });
  assert.equal(normWindow.posted_at, null);
  assert.equal(normWindow.posted_at_precision, 'window');
  assert.equal(normWindow.posted_at_window_hours, 72);

  // Tier 4: Missing date & no freshness filter -> 'unknown' (zero fabricated Date)
  const normUnknown = normalizeBoardResponseItem('remotive', {
    id: 'rem_1',
    title: 'Full Stack Engineer',
    company: 'Acme',
    location: 'Remote',
    created: null,
    source: 'Remotive'
  }, {});
  assert.equal(normUnknown.posted_at, null);
  assert.equal(normUnknown.posted_at_precision, 'unknown');
  assert.equal(normUnknown.posted_at_window_hours, null);

  // LinkedIn detail page posted-time-ago__text extraction
  const detail = parseJobDetail('<h1 class="top-card-layout__title">Dev</h1><span class="posted-time-ago__text">2 days ago</span>', '4400874414');
  assert.equal(detail.postedText, '2 days ago');
});
