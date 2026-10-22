const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  resolveHierarchicalGeo,
  detectCountryFromLocation,
  getCandidateAllowedCountries
} = require('../scripts/core/geo-helper');

test('Phase 58 - Remote Role Country Restriction Guard & Live Hydration Suite', async (t) => {
  await t.test('detectCountryFromLocation accurately detects country codes', () => {
    assert.equal(detectCountryFromLocation('United States'), 'US');
    assert.equal(detectCountryFromLocation('Remote, USA'), 'US');
    assert.equal(detectCountryFromLocation('Toronto, ON, Canada'), 'CA');
    assert.equal(detectCountryFromLocation('Vancouver, BC'), 'CA');
    assert.equal(detectCountryFromLocation('London, United Kingdom'), 'GB');
    assert.equal(detectCountryFromLocation('Berlin, Germany'), 'DE');
    assert.equal(detectCountryFromLocation('Sydney, Australia'), 'AU');
    assert.equal(detectCountryFromLocation('Worldwide (Remote)'), null);
    assert.equal(detectCountryFromLocation('Anywhere'), null);
    assert.equal(detectCountryFromLocation(''), null);
  });

  await t.test('getCandidateAllowedCountries extracts permitted country set', () => {
    const caSet = getCandidateAllowedCountries(['Toronto, ON'], 'CA');
    assert.ok(caSet.has('CA'));
    assert.ok(!caSet.has('US'));

    const usSet = getCandidateAllowedCountries(['Austin, TX'], 'US');
    assert.ok(usSet.has('US'));
    assert.ok(!usSet.has('CA'));

    const autoSet = getCandidateAllowedCountries(['Toronto, ON'], 'AUTO');
    assert.ok(autoSet.has('CA'));
  });

  await t.test('resolveHierarchicalGeo rejects US-restricted remote job for Canadian candidate', () => {
    const job = {
      title: 'ETL/BI Application Engineer - Informatica/Cognos',
      company: 'Conduent',
      location: 'United States',
      source: 'himalayas',
      description: 'Remote position within the United States.'
    };
    const candidate = {
      countryScope: 'CA',
      locations: ['Toronto, ON'],
      commuteRadiusKm: 50
    };

    const res = resolveHierarchicalGeo(job, candidate);
    assert.equal(res.level, 5, 'Should evaluate at Level 5 Remote');
    assert.equal(res.pass, false, 'US remote job must NOT pass for Canadian candidate');
    assert.equal(res.isRemote, true, 'Job is classified as remote');
    assert.equal(res.score, 15, 'Rejected out-of-country remote gets 15 score');
    assert.ok(res.reason.includes('Remote role country restriction mismatch'));
  });

  await t.test('resolveHierarchicalGeo passes Canadian remote job for Canadian candidate', () => {
    const job = {
      title: 'Senior Data Engineer',
      company: 'Shopify',
      location: 'Canada (Remote)',
      source: 'himalayas',
      description: 'Work anywhere in Canada.'
    };
    const candidate = {
      countryScope: 'CA',
      locations: ['Toronto, ON'],
      commuteRadiusKm: 50
    };

    const res = resolveHierarchicalGeo(job, candidate);
    assert.equal(res.level, 5);
    assert.equal(res.pass, true, 'Canadian remote job must pass for Canadian candidate');
    assert.equal(res.isRemote, true);
    assert.equal(res.score, 100);
  });

  await t.test('resolveHierarchicalGeo passes Worldwide remote job for Canadian candidate', () => {
    const job = {
      title: 'Frontend Developer',
      company: 'GitLab',
      location: 'Worldwide (Remote)',
      source: 'remotive',
      description: 'Global remote role open to anyone worldwide.'
    };
    const candidate = {
      countryScope: 'CA',
      locations: ['Toronto, ON'],
      commuteRadiusKm: 50
    };

    const res = resolveHierarchicalGeo(job, candidate);
    assert.equal(res.level, 5);
    assert.equal(res.pass, true, 'Worldwide remote job must pass');
    assert.equal(res.isRemote, true);
    assert.equal(res.score, 100);
  });

  await t.test('resolveHierarchicalGeo passes US remote job for US candidate', () => {
    const job = {
      title: 'ETL/BI Application Engineer',
      company: 'Conduent',
      location: 'United States',
      source: 'himalayas'
    };
    const candidate = {
      countryScope: 'US',
      locations: ['New York, NY'],
      commuteRadiusKm: 50
    };

    const res = resolveHierarchicalGeo(job, candidate);
    assert.equal(res.level, 5);
    assert.equal(res.pass, true, 'US remote job must pass for US candidate');
    assert.equal(res.isRemote, true);
    assert.equal(res.score, 100);
  });

  await t.test('Scan logs parser handles both strings and structured log objects without throwing', () => {
    const sampleLogs = [
      'Scanning feeds across active job boards...',
      { timestamp: '2026-10-19T05:22:21.816Z', level: 'warn', message: 'LLM provider busy or rate-limited. Instant heuristic scorer active.' },
      { timestamp: '2026-10-19T05:23:50.160Z', level: 'info', message: 'Scan finished: 19 qualified opportunities added to approval queue!' }
    ];

    const rendered = sampleLogs.map(log => {
      const msg = typeof log === 'string' ? log : (log.message || log.text || JSON.stringify(log));
      const logLower = msg.toLowerCase();
      let colorClass = 'text-[#CBD5E1]';
      if (logLower.includes('complete') || logLower.includes('qualified') || logLower.includes('passed') || logLower.includes('finished')) colorClass = 'text-emerald-400';
      else if (logLower.includes('stop') || logLower.includes('abort') || logLower.includes('fail') || logLower.includes('error')) colorClass = 'text-rose-400';
      else if (logLower.includes('scanning') || logLower.includes('evaluating') || logLower.includes('scoring')) colorClass = 'text-blue-300';
      else if (logLower.includes('initializing') || logLower.includes('ingestion') || logLower.includes('fetching')) colorClass = 'text-[#D9A441]';
      return `<div class="${colorClass}">${msg}</div>`;
    });

    assert.equal(rendered.length, 3);
    assert.ok(rendered[0].includes('text-blue-300'));
    assert.ok(rendered[1].includes('text-[#CBD5E1]'));
    assert.ok(rendered[2].includes('text-emerald-400'));
  });

  await t.test('index.html contains scan modal viewport overflow guards and max-width layout', () => {
    const indexPath = path.join(__dirname, '..', 'public', 'index.html');
    const content = fs.readFileSync(indexPath, 'utf8');

    assert.ok(content.includes('id="scan-modal"'), 'scan-modal must exist');
    assert.ok(content.includes('overflow-y-auto'), 'overlay or card must have overflow-y-auto');
    assert.ok(content.includes('max-w-2xl sm:max-w-3xl'), 'card should have wider responsive container');
    assert.ok(content.includes('max-h-[88vh]'), 'card should constrain vertical height');
    assert.ok(content.includes('min-h-[80px] max-h-36'), 'scan-logs container should have compact height');
  });

  await t.test('settings.js and app.js implement optimistic settings hydration and FOUC guard', () => {
    const settingsPath = path.join(__dirname, '..', 'public', 'js', 'settings.js');
    const settingsContent = fs.readFileSync(settingsPath, 'utf8');

    assert.ok(settingsContent.includes('hydrateFromCachedSettings'), 'settings.js should define hydrateFromCachedSettings');
    assert.ok(settingsContent.includes('jobryt_cached_settings'), 'settings.js should cache settings in localStorage');
    assert.ok(settingsContent.includes('window._bootstrapComplete'), 'settings.js updateSettingsTabBadges should check bootstrap completion');

    const appPath = path.join(__dirname, '..', 'public', 'js', 'app.js');
    const appContent = fs.readFileSync(appPath, 'utf8');
    assert.ok(appContent.includes('hydrateFromCachedSettings()'), 'app.js should call hydrateFromCachedSettings on init');
    assert.ok(appContent.includes('window._bootstrapComplete = true'), 'app.js should flag bootstrap completion in finally block');
  });
});
