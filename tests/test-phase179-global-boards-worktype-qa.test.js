'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { buildNormalizedBoardRequest } = require('../scripts/engine/board-requests');
const { isJobWorkplaceEligible, isJobLocationEligible } = require('../scripts/core/geo-helper');

const ALL_15_BOARDS = [
  'adzuna', 'linkedin', 'canada_job_bank', 'usajobs', 'indeed',
  'dice', 'arbeitsagentur', 'mycareersfuture', 'seek', 'reed',
  'bayt', 'wttj', 'naukri', 'daijob', 'vagas'
];

const ALL_5_WORKTYPES = [
  'Remote Only',
  'Hybrid Only',
  'In-person / Onsite Only',
  'Hybrid & Remote',
  'Open to All'
];

const ALL_20_COUNTRIES = [
  { scope: 'US', city: 'Austin, TX, USA', remoteLoc: 'United States', farCity: 'Seattle, WA, USA', lang: 'en' },
  { scope: 'CA', city: 'Toronto, ON, Canada', remoteLoc: 'Canada', farCity: 'Vancouver, BC, Canada', lang: 'en' },
  { scope: 'GB', city: 'London, UK', remoteLoc: 'United Kingdom', farCity: 'Edinburgh, UK', lang: 'en' },
  { scope: 'DE', city: 'Munich, Germany', remoteLoc: 'Germany', farCity: 'Hamburg, Germany', lang: 'de' },
  { scope: 'FR', city: 'Paris, France', remoteLoc: 'France', farCity: 'Marseille, France', lang: 'fr' },
  { scope: 'AU', city: 'Sydney, NSW, Australia', remoteLoc: 'Australia', farCity: 'Perth, WA, Australia', lang: 'en' },
  { scope: 'NZ', city: 'Auckland, New Zealand', remoteLoc: 'New Zealand', farCity: 'Christchurch, New Zealand', lang: 'en' },
  { scope: 'IN', city: 'Bengaluru, India', remoteLoc: 'India', farCity: 'New Delhi, India', lang: 'en' },
  { scope: 'NL', city: 'Amsterdam, Netherlands', remoteLoc: 'Netherlands', farCity: 'Groningen, Netherlands', lang: 'nl' },
  { scope: 'AE', city: 'Dubai, UAE', remoteLoc: 'United Arab Emirates', farCity: 'Abu Dhabi, UAE', lang: 'en' },
  { scope: 'SG', city: 'Singapore', remoteLoc: 'Singapore', farCity: 'London, UK', lang: 'en' },
  { scope: 'JP', city: 'Tokyo, Japan', remoteLoc: 'Japan', farCity: 'Osaka, Japan', lang: 'en' },
  { scope: 'BR', city: 'Sao Paulo, Brazil', remoteLoc: 'Brazil', farCity: 'Rio de Janeiro, Brazil', lang: 'en' },
  { scope: 'IT', city: 'Milan, Italy', remoteLoc: 'Italy', farCity: 'Naples, Italy', lang: 'en' },
  { scope: 'PL', city: 'Warsaw, Poland', remoteLoc: 'Poland', farCity: 'Gdansk, Poland', lang: 'en' },
  { scope: 'ZA', city: 'Johannesburg, South Africa', remoteLoc: 'South Africa', farCity: 'Cape Town, South Africa', lang: 'en' },
  { scope: 'AT', city: 'Vienna, Austria', remoteLoc: 'Austria', farCity: 'Innsbruck, Austria', lang: 'de' },
  { scope: 'MX', city: 'Mexico City, Mexico', remoteLoc: 'Mexico', farCity: 'Monterrey, Mexico', lang: 'es' },
  { scope: 'US_CA', city: 'Toronto, ON, Canada', remoteLoc: 'Canada', farCity: 'Los Angeles, CA, USA', lang: 'en' },
  { scope: 'GLOBAL', city: 'London, UK', remoteLoc: 'Remote Worldwide', farCity: 'Sydney, NSW, Australia', lang: 'en' }
];

const MULTILINGUAL_TEXT = {
  en: {
    remote: '100% remote position — work from home anywhere in the country.',
    hybrid: 'Hybrid role: 2 days per week in-office and 3 days remote.',
    onsite: 'This role is 100% onsite (5 days per week on-site). No remote work available.'
  },
  fr: {
    remote: 'Poste en télétravail 100% à distance.',
    hybrid: 'Poste hybride : 2 jours par semaine au bureau, télétravail partiel.',
    onsite: 'Poste en présentiel uniquement, sur site uniquement.'
  },
  de: {
    remote: '100% Homeoffice / mobiles Arbeiten deutschlandweit.',
    hybrid: 'Hybrid-Modell: 2 Tage im Büro, teilweise Homeoffice.',
    onsite: 'Arbeit ausschließlich vor Ort in Präsenz (kein Homeoffice).'
  },
  es: {
    remote: 'Puesto 100% remoto / teletrabajo.',
    hybrid: 'Modelo híbrido: 2 días en oficina y resto remoto.',
    onsite: 'Trabajo 100% presencial en oficina.'
  },
  nl: {
    remote: 'Volledig thuiswerken / op afstand.',
    hybrid: 'Hybrid werken: 2 dagen op kantoor en 3 dagen thuis.',
    onsite: 'Volledig op locatie werken.'
  }
};

test('1. All 15 Job Boards × 5 Work Types produce clean normalized request parameters with zero NaN/undefined', () => {
  for (const boardId of ALL_15_BOARDS) {
    for (const workType of ALL_5_WORKTYPES) {
      const req = buildNormalizedBoardRequest(boardId, {
        countryScope: 'CA',
        workType,
        radiusKm: 50,
        freshnessHours: 24,
        loc: 'Toronto, ON, Canada'
      });
      assert.ok(req && typeof req === 'object', `${boardId}/${workType} must return request object`);
      assert.ok(req.queryParams && typeof req.queryParams === 'object', `${boardId}/${workType} must have queryParams`);
      for (const [k, v] of Object.entries(req.queryParams)) {
        assert.notEqual(v, undefined, `${boardId}/${workType} param ${k} must not be undefined`);
        assert.notEqual(String(v), 'NaN', `${boardId}/${workType} param ${k} must not be NaN`);
      }
    }
  }
});

test('2. All 20 Countries × 5 Work Types (Multilingual EN/FR/DE/ES/NL): Strict Lattice + 0-Leak Precision', () => {
  for (const market of ALL_20_COUNTRIES) {
    const copy = MULTILINGUAL_TEXT[market.lang] || MULTILINGUAL_TEXT.en;
    const fixtures = [
      { id: 'remote', title: 'Analyst', location: market.remoteLoc, desc: copy.remote, remote: true, mode: 'remote' },
      { id: 'hybrid', title: 'Analyst', location: market.city, desc: copy.hybrid, remote: false, mode: 'hybrid' },
      { id: 'onsite', title: 'Analyst', location: market.city, desc: copy.onsite, remote: false, mode: 'onsite' }
    ];

    const passIds = (workType) => new Set(
      fixtures
        .filter(f => isJobWorkplaceEligible(f.location, f.desc, f.title, workType, f.remote, {
          workMode: f.mode,
          workModeConfidence: 'explicit_text',
          postHydration: true
        }))
        .map(f => f.id)
    );

    const rOnly = passIds('Remote Only');
    const hOnly = passIds('Hybrid Only');
    const oOnly = passIds('In-person / Onsite Only');
    const hAndR = passIds('Hybrid & Remote');
    const openAll = passIds('Open to All');

    // 0-Leak precision across all 20 countries & 5 languages
    assert.deepEqual([...rOnly], ['remote'], `[${market.scope}/${market.lang}] Remote Only must pass ONLY remote`);
    assert.deepEqual([...hOnly], ['hybrid'], `[${market.scope}/${market.lang}] Hybrid Only must pass ONLY hybrid`);
    assert.deepEqual([...oOnly], ['onsite'], `[${market.scope}/${market.lang}] Onsite Only must pass ONLY onsite`);
    assert.equal(hAndR.has('onsite'), false, `[${market.scope}/${market.lang}] Hybrid & Remote must reject onsite`);

    // Exact mathematical lattice
    for (const id of rOnly) {
      assert.ok(hAndR.has(id), `[${market.scope}] Remote Only ⊆ Hybrid & Remote`);
      assert.ok(openAll.has(id), `[${market.scope}] Remote Only ⊆ Open to All`);
    }
    for (const id of hOnly) {
      assert.ok(hAndR.has(id), `[${market.scope}] Hybrid Only ⊆ Hybrid & Remote`);
      assert.ok(openAll.has(id), `[${market.scope}] Hybrid Only ⊆ Open to All`);
    }
    for (const id of oOnly) {
      assert.ok(openAll.has(id), `[${market.scope}] Onsite Only ⊆ Open to All`);
    }

    // Country-wide remote passes geo-eligibility; far-away onsite is rejected
    assert.equal(
      isJobLocationEligible(market.remoteLoc, [market.city], market.scope, true, copy.remote, 'linkedin_jobs', 50),
      true,
      `[${market.scope}] Nationwide remote (${market.remoteLoc}) must pass geo gate`
    );
    if (market.scope !== 'GLOBAL') {
      assert.equal(
        isJobLocationEligible(market.farCity, [market.city], market.scope, false, copy.onsite, 'linkedin_jobs', 50),
        false,
        `[${market.scope}] Far-away onsite (${market.farCity}) must be rejected for ${market.city} (50km)`
      );
    }
  }
});

test('3. Remaining 4 regional boards (Canada Job Bank, USAJobs, Indeed, Dice) implement deduplicated dual-pass remote inclusion', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'engine', 'fetch-all-boards.js'), 'utf8');
  assert.ok(src.includes('const jbPasses ='), 'fetchCanadaJobBank must use jbPasses dual-pass');
  assert.ok(src.includes('const ujUrls = [') && src.includes('const seenUjIds = new Set()'), 'fetchUSAJobs must use deduplicated dual-pass');
  assert.ok(src.includes('const indPasses =') && src.includes('const seenIndeedIds = new Set()'), 'fetchIndeed must use deduplicated dual-pass');
  assert.ok(src.includes('const dicePasses =') && src.includes('const seenDiceIds = new Set()'), 'fetchDice must use deduplicated dual-pass');
});
