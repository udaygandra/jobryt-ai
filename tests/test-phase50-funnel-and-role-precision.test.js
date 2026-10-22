/**
 * tests/test-phase50-funnel-and-role-precision.test.js
 *
 * Phase 50 Verification Suite:
 * 1. Role-Relevance Precision: Rejects off-role titles observed in user scan
 *    (power engineer, Software Engineer PL-SQL, data administrator, DataOps, Lead Financial Data Analyst)
 *    while accepting genuine Data Analyst & BI roles.
 * 2. Multi-Discipline Generality: Zero hardcoded candidate titles; works across all career fields.
 * 3. Default Radius: 50 km default across settings, schemas, and scoring fallbacks.
 * 4. Ingestion Hygiene: HTML entity decoding (&amp; -> &) in title, company, location, desc.
 * 5. Funnel Telemetry: Counters and reject samples correctly tracked.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { isJobRoleRelevant, verifyRoleCategoryRelevance } = require('../scripts/core/geo-helper');
const { decodeHtmlEntities, normalizeJob, toLightweightJobDTO, computeHeuristicScore } = require('../scripts/engine/node-logic');
const settingsHelper = require('../scripts/core/settings-helper');
const { locationGate } = require('../scripts/engine/scoring-v2');

describe('Phase 50 - Role Relevance Precision & Funnel Diagnostics', () => {

  const userTargetTitles = [
    'Data Analyst',
    'Senior Data Analyst',
    'BI Developer',
    'Power BI Analyst',
    'Business Intelligence Analyst',
    'SQL Data Analyst'
  ];

  it('1. Rejects off-role false-positive titles observed in user scan', () => {
    // 1. "power engineer" (stationary / electrical / power plant trade engineer)
    assert.strictEqual(
      isJobRoleRelevant('power engineer', userTargetTitles),
      false,
      'power engineer must NOT qualify for Data/BI analyst'
    );
    assert.strictEqual(
      verifyRoleCategoryRelevance('power engineer', 'Operating steam boilers and power systems', userTargetTitles),
      false,
      'verifyRoleCategoryRelevance must reject power engineer'
    );

    // 2. "Software Engineer (Python/PL-SQL)" (software engineering role, not data analyst)
    assert.strictEqual(
      verifyRoleCategoryRelevance('Software Engineer (Python/PL-SQL)', 'Build backend microservices in Python', userTargetTitles),
      false,
      'verifyRoleCategoryRelevance must reject Software Engineer (Python/PL-SQL)'
    );

    // 3. "data administrator" (database administration / IT maintenance, not data analyst)
    assert.strictEqual(
      isJobRoleRelevant('data administrator', userTargetTitles),
      false,
      'data administrator must NOT qualify for Data/BI analyst'
    );

    // 4. "DataOps / Cloud Data Engineer" (data engineering infrastructure)
    assert.strictEqual(
      isJobRoleRelevant('Senior DataOps / Cloud Data Engineer', userTargetTitles),
      false,
      'DataOps / Cloud Data Engineer must NOT qualify for Data Analyst'
    );

    // 5. "Lead Financial Data Analyst" (Finance domain + unrequested Lead seniority)
    assert.strictEqual(
      isJobRoleRelevant('Lead Financial Data Analyst', userTargetTitles),
      false,
      'Lead Financial Data Analyst must be rejected due to finance domain and unrequested lead seniority'
    );
  });

  it('2. Accepts genuine target Data & BI titles without false rejections', () => {
    assert.strictEqual(
      isJobRoleRelevant('Senior Data Analyst', userTargetTitles),
      true,
      'Senior Data Analyst must be relevant'
    );
    assert.strictEqual(
      isJobRoleRelevant('Business Intelligence Analyst', userTargetTitles),
      true,
      'Business Intelligence Analyst must be relevant'
    );
    assert.strictEqual(
      isJobRoleRelevant('Power BI Analyst', userTargetTitles),
      true,
      'Power BI Analyst must be relevant'
    );
    assert.strictEqual(
      isJobRoleRelevant('SQL Data Analyst', userTargetTitles),
      true,
      'SQL Data Analyst must be relevant'
    );
    assert.strictEqual(
      isJobRoleRelevant('BI Developer', userTargetTitles),
      true,
      'BI Developer must be relevant'
    );
    assert.strictEqual(
      isJobRoleRelevant('Data Analytics Specialist', userTargetTitles),
      true,
      'Data Analytics Specialist must be relevant'
    );
    assert.strictEqual(
      verifyRoleCategoryRelevance('Senior Data Analyst', 'Design Power BI dashboards and write SQL queries', userTargetTitles),
      true,
      'verifyRoleCategoryRelevance must accept Senior Data Analyst'
    );
  });

  it('3. Generality across multiple career fields and professions (Zero Hardcoding)', () => {
    // Software Engineer candidate
    const swTitles = ['Senior Software Engineer', 'Full Stack Developer'];
    assert.strictEqual(isJobRoleRelevant('Full Stack Developer', swTitles), true);
    assert.strictEqual(verifyRoleCategoryRelevance('Software Engineer (Python/PL-SQL)', 'Backend engineering', swTitles), true);
    assert.strictEqual(verifyRoleCategoryRelevance('Clinical Nurse Specialist', 'Hospital care', swTitles), false);
    assert.strictEqual(verifyRoleCategoryRelevance('Certified Public Accountant', 'Tax filing', swTitles), false);

    // Nurse candidate
    const nurseTitles = ['Registered Nurse', 'ICU Nurse'];
    assert.strictEqual(isJobRoleRelevant('Staff ICU Nurse', nurseTitles), true);
    assert.strictEqual(verifyRoleCategoryRelevance('Software Engineer', 'Code writing', nurseTitles), false);
    assert.strictEqual(verifyRoleCategoryRelevance('Data Analyst', 'SQL reporting', nurseTitles), false);

    // Accountant candidate
    const cpaTitles = ['Senior Accountant', 'Financial Analyst'];
    assert.strictEqual(isJobRoleRelevant('Senior Financial Analyst', cpaTitles), true);
    assert.strictEqual(verifyRoleCategoryRelevance('Mechanical Engineer', 'CAD modeling', cpaTitles), false);
  });

  it('4. Default commute radius is 50 km instead of 25 km', () => {
    // settings-helper defaults
    const defaults = settingsHelper.DEFAULT_SETTINGS;
    assert.strictEqual(defaults.commute_radius_km, 50, 'settingsHelper.DEFAULT_SETTINGS must have commute_radius_km = 50');

    // sanitizeSettings fallback
    const sanitized = settingsHelper.sanitizeSettings({});
    assert.strictEqual(sanitized.commute_radius_km, 50, 'sanitizeSettings must fallback to 50 km');

    // settings.json config file
    const settingsJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'config', 'settings.json'), 'utf8'));
    assert(typeof settingsJson.commute_radius_km === 'number' && settingsJson.commute_radius_km >= 0, 'data/config/settings.json must have valid numeric commute_radius_km');

    // locationGate fallback: 35 km away should pass with 50 km default radius
    const mockJob = {
      title: 'Data Analyst',
      location: 'Mississauga, ON, Canada',
      description: 'Onsite in Mississauga office'
    };
    const mockProfile = {
      locations: ['Toronto, ON, Canada'],
      country_scope: 'CA',
      work_type: 'Open to All'
    };
    // Mississauga is ~28 km from Toronto center. With 50km radius it must pass!
    const gateRes = locationGate(mockJob, mockProfile, {});
    assert.strictEqual(gateRes.pass, true, 'Mississauga (28km) must pass under 50km radius default');
  });

  it('5. HTML entity decoding in titles, companies, locations, and descriptions', () => {
    assert.strictEqual(
      decodeHtmlEntities('Analytics Engineer (dbt &amp; Snowflake)'),
      'Analytics Engineer (dbt & Snowflake)'
    );
    assert.strictEqual(
      decodeHtmlEntities('Company &quot;A&quot; &amp; Co. &#39;Ltd&#39;'),
      'Company "A" & Co. \'Ltd\''
    );

    const raw = {
      id: 'job_123',
      title: 'BI Analyst &amp; Developer',
      company: 'DataCorp &amp; Partners',
      location: 'Toronto &amp; Surrounding Areas',
      description: 'Seeking candidate proficient in SQL &amp; Power BI &lt;strong&gt;Rockstar&lt;/strong&gt;'
    };

    const dto = toLightweightJobDTO(raw, 'test');
    assert.strictEqual(dto.title, 'BI Analyst & Developer');
    assert.strictEqual(dto.company, 'DataCorp & Partners');
    assert.strictEqual(dto.location, 'Toronto & Surrounding Areas');
    assert(!dto.description.includes('&amp;'), 'Description should not contain raw &amp;');
    assert(!dto.description.includes('<strong>'), 'Description should not contain raw HTML tags');
  });

  it('6. Scoring calibration caps unrequested Lead seniority and unstated skills on thin postings', () => {
    const thinJob = {
      title: 'Lead Financial Data Analyst',
      location: 'Toronto, ON, Canada',
      description: 'Quick posting looking for candidates to join our team.'
    };
    const profile = {
      target_titles: userTargetTitles,
      skills: ['SQL', 'Power BI', 'Excel', 'Python'],
      locations: ['Toronto, ON, Canada']
    };

    const res = computeHeuristicScore(thinJob, profile, { commute_radius_km: 50 });
    assert(res.score < 60, `Lead Financial Data Analyst score should be < 60, got ${res.score}`);
    assert.strictEqual(res.should_apply, false, 'should_apply must be false for disqualified role');
  });
});
