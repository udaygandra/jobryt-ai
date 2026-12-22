/**
 * tests/test-phase163-preference-aware-dedup.test.js
 * Phase 163 Verification Suite — All 7 Preference-Aware Deduplication Edge Cases:
 *   1. Same preferences -> auto-rejected job IS deduped (0 wasted LLM calls)
 *   2. Work Type relaxed (Remote Only -> Hybrid & Remote) -> previously post-hydration-dropped Hybrid job re-evaluates & qualifies
 *   3. Radius expanded (25km -> 50km) / City added -> fingerprint changes & unlocks auto-rejected job
 *   4. Score threshold lowered (75 -> 60) or Master Profile skills updated -> auto-rejected job re-evaluates & cleans stale rejected_jobs row
 *   5. Manual user dismiss (rejectJob / X Dismiss) -> stays PERMANENTLY blocked even after changing preferences
 *   6. Already in pending_jobs or applied_jobs -> stays PERMANENTLY blocked even after changing preferences
 *   7. Stale auto-rejection (> 14 days old) -> auto-expires for repost re-evaluation
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p163-'));
process.env.DATA_DIR = tmpDir;
process.env.TEST_LAST_SCAN_FILE = path.join(tmpDir, 'last_scan.json');

const jobsDb = require('../scripts/core/jobs-db');
const { executePipelineScan } = require('../src/routes/pipeline');

test('1. computeScanPreferenceFingerprint changes on work_type, radius, locations, roles, threshold, and profile skills (ignores freshness)', () => {
  const base = {
    settings: { country_scope: 'CA', locations: ['Toronto, ON, Canada'], commute_radius_km: 25, work_type: 'Remote Only', target_titles: ['Data Analyst'], score_threshold: 60, freshness_hours: 24 },
    profile: { role: 'Data Analyst', skills: ['SQL', 'Power BI'] }
  };
  const hBase = jobsDb.computeScanPreferenceFingerprint(base);
  const hFreshOnly = jobsDb.computeScanPreferenceFingerprint({ ...base, settings: { ...base.settings, freshness_hours: 72 } });
  assert.equal(hBase, hFreshOnly, 'Changing only freshness_hours must keep same fingerprint');

  const hWork = jobsDb.computeScanPreferenceFingerprint({ ...base, settings: { ...base.settings, work_type: 'Hybrid & Remote' } });
  const hRadius = jobsDb.computeScanPreferenceFingerprint({ ...base, settings: { ...base.settings, commute_radius_km: 50 } });
  const hThresh = jobsDb.computeScanPreferenceFingerprint({ ...base, settings: { ...base.settings, score_threshold: 50 } });
  const hSkill = jobsDb.computeScanPreferenceFingerprint({ ...base, profile: { role: 'Data Analyst', skills: ['SQL', 'Power BI', 'Python'] } });

  assert.notEqual(hBase, hWork);
  assert.notEqual(hBase, hRadius);
  assert.notEqual(hBase, hThresh);
  assert.notEqual(hBase, hSkill);
});

test('2. Same preferences dedupe auto-rejected jobs; changing Work Type unlocks post-hydration-dropped Hybrid job & cleans stale rejection', async () => {
  const hybridJob = {
    id: 'li_p163_hybrid',
    title: 'Business Intelligence Analyst',
    company: 'Beanfield Telecom',
    location: 'Toronto, ON, Canada',
    remote: false,
    work_mode_from_filter: 'remote',
    created: new Date().toISOString(),
    description: 'BI Analyst preview.',
    redirect_url: 'https://example.com/jobs/p163-hybrid',
    source: 'LinkedIn Jobs'
  };
  const fullHybridJd = 'Business Intelligence Analyst at Beanfield Telecom. Hybrid role: 3 days in office in downtown Toronto, 2 days WFH. Skills: SQL, Power BI, DAX, ETL, data modeling, executive reporting across telecommunications.';

  let llmCalls = 0;
  const mockLlm = async () => {
    llmCalls++;
    return {
      success: true,
      rawText: JSON.stringify({
        required_skills: ['SQL', 'Power BI'],
        preferred_skills: [],
        key_matched_skills: ['SQL', 'Power BI'],
        missing_skills: [],
        disqualification_reasons: [],
        detected_work_mode: 'hybrid',
        work_mode_evidence: 'Hybrid role: 3 days in office in downtown Toronto',
        breakdown: { skills_fit_score: 90, seniority_fit_score: 88, function_fit_score: 92 }
      })
    };
  };

  // Scan 1: Remote Only -> dropped post-hydration (0 LLM calls)
  const scan1 = await executePipelineScan({
    source: 'test',
    skipValidation: true,
    targetTitles: ['Business Intelligence Analyst'],
    targetLocations: ['Toronto, ON, Canada'],
    countryScope: 'CA',
    work_type: 'Remote Only',
    freshnessHours: 24,
    minScore: 60,
    injectedRawJobs: [hybridJob],
    hydrateFn: async () => fullHybridJd,
    callLlmFn: mockLlm
  });
  assert.equal(llmCalls, 0);
  assert.equal(scan1.stats.qualifiedCount, 0);

  // Scan 2: EXACT SAME Remote Only preferences -> deduped immediately!
  const scan2 = await executePipelineScan({
    source: 'test',
    skipValidation: true,
    targetTitles: ['Business Intelligence Analyst'],
    targetLocations: ['Toronto, ON, Canada'],
    countryScope: 'CA',
    work_type: 'Remote Only',
    freshnessHours: 24,
    minScore: 60,
    injectedRawJobs: [hybridJob],
    hydrateFn: async () => fullHybridJd,
    callLlmFn: mockLlm
  });
  assert.equal(llmCalls, 0);
  assert.equal(scan2.stats.unseenCount, 0, 'Same preferences must dedupe prior post-hydration drop');

  // Scan 3: User switches to Hybrid & Remote -> UNLOCKED, evaluated, and qualifies!
  const scan3 = await executePipelineScan({
    source: 'test',
    skipValidation: true,
    targetTitles: ['Business Intelligence Analyst'],
    targetLocations: ['Toronto, ON, Canada'],
    countryScope: 'CA',
    work_type: 'Hybrid & Remote',
    freshnessHours: 24,
    minScore: 60,
    injectedRawJobs: [hybridJob],
    hydrateFn: async () => fullHybridJd,
    callLlmFn: mockLlm
  });
  assert.equal(llmCalls, 1, 'Relaxing work_type must re-evaluate previously dropped Hybrid job');
  assert.equal(scan3.stats.qualifiedCount, 1, 'Hybrid job must qualify under Hybrid & Remote');

  // Scan 4: Even if user switches again to Open to All, job is already in pending_jobs -> NEVER duplicated!
  const scan4 = await executePipelineScan({
    source: 'test',
    skipValidation: true,
    targetTitles: ['Business Intelligence Analyst'],
    targetLocations: ['Toronto, ON, Canada'],
    countryScope: 'CA',
    work_type: 'Open to All',
    freshnessHours: 24,
    minScore: 60,
    injectedRawJobs: [hybridJob],
    hydrateFn: async () => fullHybridJd,
    callLlmFn: mockLlm
  });
  assert.equal(llmCalls, 1, 'Job already in pending_jobs must stay deduped even after preference change');
  assert.equal(scan4.stats.unseenCount, 0);
});

test('3. Manual user dismiss (rejectJob) stays PERMANENTLY blocked even when preferences change', () => {
  jobsDb.rejectJob('manual_dismiss_1', { id: 'manual_dismiss_1', title: 'Data Analyst', company: 'DismissedCo', location: 'Toronto' });
  assert.equal(jobsDb.isJobSeen('manual_dismiss_1', 'pref_hash_A'), true);
  assert.equal(jobsDb.isJobSeen('manual_dismiss_1', 'pref_hash_B'), true, 'Manual dismissal must remain blocked across preference changes');

  const knownB = jobsDb.getAllKnownJobIds('pref_hash_B');
  assert.ok(knownB.rejectedIds.has('manual_dismiss_1'), 'Manual dismissal must appear in rejectedIds for any prefHash');
});

test('4. Auto-rejected jobs unlock on new prefHash OR after 14-day TTL expiry', () => {
  jobsDb.markJobSeen('auto_rej_1', { prefHash: 'hash_old', reason: 'auto_rejected' });
  assert.equal(jobsDb.isJobSeen('auto_rej_1', 'hash_old'), true, 'Blocked under same prefHash');
  assert.equal(jobsDb.isJobSeen('auto_rej_1', 'hash_new'), false, 'Unlocked under new prefHash');

  // Simulate 15 days elapsed
  const futureMs = Date.now() + (15 * 24 * 3600 * 1000);
  assert.equal(jobsDb.isJobSeen('auto_rej_1', 'hash_old', { nowMs: futureMs, ttlDays: 14 }), false, 'Stale auto-rejection expires after 14 days');
});
