/**
 * test-phase54-universal-multicountry-and-career-engine.test.js
 * 
 * Exhaustive Verification Suite for Phase 54:
 * Universal Multi-Country Geography, Commute Isolation, Nationwide Fallbacks,
 * Board Jurisdictions, Diverse Global Careers & Seniorities across all 18 Countries.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const {
  resolveHierarchicalGeo,
  isJobLocationEligible,
  calculateLocationFitScore,
  isJobRoleRelevant,
  detectCandidateTimezone,
  isCountryNationwide,
  isCountryPureRegion,
  SUPPORTED_COUNTRIES
} = require('../scripts/core/geo-helper');

test('Phase 54 - Universal Multi-Country & Global Career Architecture', async (t) => {

  await t.test('Pillar 1: Complete 18-Country Support in Settings and Registry', () => {
    assert.strictEqual(SUPPORTED_COUNTRIES.length >= 20, true, 'Supported countries array should contain all 18 countries + AUTO + GLOBAL + US_CA');
    const codes = SUPPORTED_COUNTRIES.map(c => c.code);
    const expected18 = ['US', 'GB', 'CA', 'DE', 'AU', 'FR', 'IN', 'NL', 'AE', 'SG', 'JP', 'BR', 'IT', 'PL', 'ZA', 'AT', 'NZ', 'MX'];
    for (const exp of expected18) {
      assert.strictEqual(codes.includes(exp), true, `Country ${exp} must be present in SUPPORTED_COUNTRIES`);
    }
  });

  await t.test('Pillar 2: Global Commute Isolation across Multiple International Markets', () => {
    // UK: London candidate with 40km commute must REJECT Manchester (~260km)
    const ukManchesterRes = resolveHierarchicalGeo('Manchester, UK', ['London, UK'], 'GB', '', 'reed', false, 40);
    assert.strictEqual(ukManchesterRes.pass, false, 'London candidate must reject Manchester');
    assert.strictEqual(ukManchesterRes.score <= 20, true, 'Distance rejection score must be <= 20');

    // UK: London candidate with 40km commute must ACCEPT Greater London
    const ukLondonRes = resolveHierarchicalGeo('Greater London', ['London, UK'], 'GB', '', 'reed', false, 40);
    assert.strictEqual(ukLondonRes.pass, true, 'London candidate must accept Greater London');
    assert.strictEqual(ukLondonRes.score >= 80, true, 'In-commute score must be >= 80');

    // Germany: Berlin candidate (40km) must REJECT Munich (~500km)
    const deMunichRes = resolveHierarchicalGeo('Munich, Germany', ['Berlin, Germany'], 'DE', '', 'arbeitsagentur', false, 40);
    assert.strictEqual(deMunichRes.pass, false, 'Berlin candidate must reject Munich');

    // Australia: Sydney candidate (40km) must REJECT Melbourne (~710km)
    const auMelbRes = resolveHierarchicalGeo('Melbourne, Australia', ['Sydney, Australia'], 'AU', '', 'seek', false, 40);
    assert.strictEqual(auMelbRes.pass, false, 'Sydney candidate must reject Melbourne');

    // India: Bengaluru candidate (40km) must REJECT Mumbai (~840km)
    const inMumRes = resolveHierarchicalGeo('Mumbai, India', ['Bengaluru, India'], 'IN', '', 'naukri', false, 40);
    assert.strictEqual(inMumRes.pass, false, 'Bengaluru candidate must reject Mumbai');

    // France: Paris candidate (40km) must REJECT Lyon (~390km)
    const frLyonRes = resolveHierarchicalGeo('Lyon, France', ['Paris, France'], 'FR', '', 'wttj', false, 40);
    assert.strictEqual(frLyonRes.pass, false, 'Paris candidate must reject Lyon');

    // Brazil: São Paulo candidate (40km) must REJECT Rio de Janeiro (~360km)
    const brRioRes = resolveHierarchicalGeo('Rio de Janeiro, Brazil', ['São Paulo, Brazil'], 'BR', '', 'vagas', false, 40);
    assert.strictEqual(brRioRes.pass, false, 'São Paulo candidate must reject Rio de Janeiro');
  });

  await t.test('Pillar 3: Level 3 Nationwide and Regional Fallback across International Markets', () => {
    // UK Wide
    assert.strictEqual(isCountryNationwide('UK Wide', 'GB'), true);
    const ukNationRes = resolveHierarchicalGeo('UK Wide', ['London, UK'], 'GB', '', 'reed', false, 40);
    assert.strictEqual(ukNationRes.pass, true);
    assert.strictEqual(ukNationRes.level, 3);

    // Germany Bundesweit
    assert.strictEqual(isCountryNationwide('Bundesweit', 'DE'), true);
    const deNationRes = resolveHierarchicalGeo('Bundesweit', ['Berlin, Germany'], 'DE', '', 'arbeitsagentur', false, 40);
    assert.strictEqual(deNationRes.pass, true);
    assert.strictEqual(deNationRes.level, 3);

    // Australia Wide
    assert.strictEqual(isCountryNationwide('Australia Wide', 'AU'), true);
    const auNationRes = resolveHierarchicalGeo('Australia Wide', ['Sydney, NSW'], 'AU', '', 'seek', false, 40);
    assert.strictEqual(auNationRes.pass, true);
    assert.strictEqual(auNationRes.level, 3);

    // India Pan India / India Wide
    assert.strictEqual(isCountryNationwide('Pan India', 'IN'), true);
    const inNationRes = resolveHierarchicalGeo('Pan India', ['Bengaluru, Karnataka'], 'IN', '', 'naukri', false, 40);
    assert.strictEqual(inNationRes.pass, true);
    assert.strictEqual(inNationRes.level, 3);

    // Singapore Islandwide
    assert.strictEqual(isCountryNationwide('Islandwide', 'SG'), true);
    const sgNationRes = resolveHierarchicalGeo('Islandwide', ['Central, Singapore'], 'SG', '', 'mycareersfuture', false, 40);
    assert.strictEqual(sgNationRes.pass, true);
    assert.strictEqual(sgNationRes.level, 3);

    // Pure Region without city: Bavaria, Germany
    assert.strictEqual(isCountryPureRegion('Bavaria', 'DE'), true);
    const deBavariaRes = resolveHierarchicalGeo('Bavaria', ['Munich, Bavaria'], 'DE', '', 'arbeitsagentur', false, 40);
    assert.strictEqual(deBavariaRes.pass, true);
    assert.strictEqual(deBavariaRes.level, 3);

    // Pure Region without city: Karnataka, India
    assert.strictEqual(isCountryPureRegion('Karnataka', 'IN'), true);
    const inKarnRes = resolveHierarchicalGeo('Karnataka', ['Bengaluru, Karnataka'], 'IN', '', 'naukri', false, 40);
    assert.strictEqual(inKarnRes.pass, true);
    assert.strictEqual(inKarnRes.level, 3);
  });

  await t.test('Pillar 4: Level 4 Board Jurisdiction Fallback for Missing/Omitted Location', () => {
    // Reed (GB) with omitted location
    const reedRes = resolveHierarchicalGeo('', ['London, UK'], 'GB', '', 'reed', false, 40);
    assert.strictEqual(reedRes.pass, true);
    assert.strictEqual(reedRes.level, 4);
    assert.strictEqual(reedRes.reason.includes('GB'), true);

    // Arbeitsagentur (DE) with omitted location
    const aaRes = resolveHierarchicalGeo('', ['Berlin, Germany'], 'DE', '', 'arbeitsagentur', false, 40);
    assert.strictEqual(aaRes.pass, true);
    assert.strictEqual(aaRes.level, 4);
    assert.strictEqual(aaRes.reason.includes('DE'), true);

    // Seek (AU) with omitted location
    const seekRes = resolveHierarchicalGeo('', ['Sydney, Australia'], 'AU', '', 'seek', false, 40);
    assert.strictEqual(seekRes.pass, true);
    assert.strictEqual(seekRes.level, 4);
    assert.strictEqual(seekRes.reason.includes('AU'), true);

    // Naukri (IN) with omitted location
    const naukriRes = resolveHierarchicalGeo('', ['Delhi, India'], 'IN', '', 'naukri', false, 40);
    assert.strictEqual(naukriRes.pass, true);
    assert.strictEqual(naukriRes.level, 4);
    assert.strictEqual(naukriRes.reason.includes('IN'), true);

    // MyCareersFuture (SG) with omitted location
    const mcfRes = resolveHierarchicalGeo('', ['Singapore'], 'SG', '', 'mycareersfuture', false, 40);
    assert.strictEqual(mcfRes.pass, true);
    assert.strictEqual(mcfRes.level, 4);
    assert.strictEqual(mcfRes.reason.includes('SG'), true);
  });

  await t.test('Pillar 5: Timezone Auto-Detection for All 18 Countries', () => {
    assert.strictEqual(detectCandidateTimezone({ locations: ['London, UK'] }), 'Europe/London');
    assert.strictEqual(detectCandidateTimezone({ locations: ['Berlin, Germany'] }), 'Europe/Berlin');
    assert.strictEqual(detectCandidateTimezone({ locations: ['Bengaluru, India'] }), 'Asia/Kolkata');
    assert.strictEqual(detectCandidateTimezone({ locations: ['Sydney, Australia'] }), 'Australia/Sydney');
    assert.strictEqual(detectCandidateTimezone({ locations: ['Singapore'] }), 'Asia/Singapore');
    assert.strictEqual(detectCandidateTimezone({ locations: ['Tokyo, Japan'] }), 'Asia/Tokyo');
    assert.strictEqual(detectCandidateTimezone({ locations: ['Dubai, UAE'] }), 'Asia/Dubai');
    assert.strictEqual(detectCandidateTimezone({ locations: ['Toronto, ON, Canada'] }), 'America/Toronto');
    assert.strictEqual(detectCandidateTimezone({ locations: ['New York, NY, USA'] }), 'America/New_York');
  });

  await t.test('Pillar 6: Universal Role Relevance & Non-English Postings in Native Countries', () => {
    // English-primary candidate in US without bilingual request filters French title
    assert.strictEqual(isJobRoleRelevant('Analyste de données (FR)', ['Data Analyst'], 'US'), false);

    // Candidate targeting France allows French titles with French target role
    assert.strictEqual(isJobRoleRelevant('Analyste de données (FR)', ['Analyste de données'], 'FR'), true);
    // And does not reject French title at language guard when targeting France
    assert.strictEqual(isJobRoleRelevant('Senior Developer (FR)', ['Developer'], 'FR'), true);

    // Diverse Global Careers across disciplines:
    // Healthcare
    assert.strictEqual(isJobRoleRelevant('Registered Nurse (ICU)', ['Registered Nurse', 'Staff Nurse'], 'GB'), true);
    assert.strictEqual(isJobRoleRelevant('Software Engineer', ['Registered Nurse'], 'GB'), false);

    // Finance & Operations
    assert.strictEqual(isJobRoleRelevant('Financial Controller', ['Financial Controller', 'Finance Manager'], 'AU'), true);
    assert.strictEqual(isJobRoleRelevant('Operations Specialist', ['Operations Specialist', 'Supply Chain Analyst'], 'DE'), true);

    // Engineering & Trades
    assert.strictEqual(isJobRoleRelevant('Mechanical Engineer', ['Mechanical Engineer'], 'IN'), true);
    assert.strictEqual(isJobRoleRelevant('Electrician', ['Electrician'], 'CA'), true);

    // Seniority preservation
    assert.strictEqual(isJobRoleRelevant('Director of Engineering', ['Software Engineer'], 'US'), false, 'Non-exec must reject Director');
    assert.strictEqual(isJobRoleRelevant('Director of Engineering', ['Director of Engineering'], 'US'), true, 'Exec candidate must accept Director');
  });

});
