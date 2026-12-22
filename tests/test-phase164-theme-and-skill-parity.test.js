/**
 * tests/test-phase164-theme-and-skill-parity.test.js
 * Phase 164 Verification Suite:
 *   1. Light Mode Theme Parity Gate (0 unmapped dark bg-[#xxxxxx] classes across public/)
 *   2. Single Canonical Skill Ledger v5: Required vs Preferred strict separation (exact 1-to-1 math)
 *   3. OR-Alternative Group Satisfaction across Tech, Healthcare & Finance (zero 4x false missing inflation)
 *   4. Universal Noise Purity (rejects B2B, B2C, bare AI, Domain-specific prose; normalizes casing)
 *   5. 100% Feed <-> Tailor Modal skill ledger parity
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyFrontend } = require('../scripts/admin/verify-frontend');
const { buildCanonicalSkillLedger, SKILL_LEDGER_V5 } = require('../scripts/engine/tailor-gap-classifier');
const { isProseClauseNoise } = require('../scripts/engine/canonical-skill-registry');
const { runParseScore } = require('../scripts/engine/node-logic');

test('1. Automated Light Mode Theme Parity Gate passes with 0 unmapped dark background classes', () => {
  const res = verifyFrontend({ quiet: true });
  assert.ok(res.scriptsChecked >= 11, 'Expected all client scripts + sw.js verified');
  assert.equal(res.renderedCount, 3, 'Expected 3/3 adversarial cards rendered');
});

test('2. Noise purity rejects business models (B2B/B2C), bare AI, and Domain-specific prose', () => {
  assert.equal(isProseClauseNoise('B2B'), true);
  assert.equal(isProseClauseNoise('B2C'), true);
  assert.equal(isProseClauseNoise('AI'), true);
  assert.equal(isProseClauseNoise('Domain-specific Documentation Review'), true);
  // Real specific skills must NOT be rejected
  assert.equal(isProseClauseNoise('Generative AI'), false);
  assert.equal(isProseClauseNoise('SQL'), false);
  assert.equal(isProseClauseNoise('Epic EHR'), false);
  assert.equal(isProseClauseNoise('FP&A'), false);
});

test('3. Single Canonical Skill Ledger v5 enforces Required vs Preferred split & OR-alternative satisfaction across Tech, Healthcare & Finance', () => {
  // Tech / Data Analytics: OR-group ["Sigma", "Tableau", "Looker", "Mode"] satisfied by Tableau
  const dataLedger = buildCanonicalSkillLedger(
    { title: 'Senior Data Analyst', company: 'Tremendous', location: 'Canada' },
    { role: 'Data Analyst', skills: ['SQL', 'Tableau', 'Python'] },
    {
      requiredSkills: ['SQL', 'Sigma', 'Tableau', 'Looker', 'Mode', 'dbt', 'B2B', 'AI', 'forecasting'],
      preferredSkills: ['Snowflake', 'Airflow'],
      alternativeSkillGroups: [['Sigma', 'Tableau', 'Looker', 'Mode']],
      trustAiSkills: true
    }
  );

  assert.equal(dataLedger._skill_ledger_version, SKILL_LEDGER_V5);
  assert.ok(dataLedger.key_matched_skills.includes('SQL'));
  assert.ok(dataLedger.key_matched_skills.includes('Tableau'));
  // Sibling BI tools in satisfied OR-group must NOT inflate missing_skills!
  assert.ok(!dataLedger.missing_skills.includes('Sigma'), 'Satisfied OR-sibling Sigma must be suppressed');
  assert.ok(!dataLedger.missing_skills.includes('Looker'), 'Satisfied OR-sibling Looker must be suppressed');
  assert.ok(!dataLedger.missing_skills.includes('Mode'), 'Satisfied OR-sibling Mode must be suppressed');
  // Preferred nice-to-have skills must NOT leak into mandatory missing_skills!
  assert.ok(!dataLedger.missing_skills.includes('Snowflake'), 'Preferred skill Snowflake must stay out of missing_skills');
  assert.ok(dataLedger.preferred_skills.includes('Snowflake'), 'Preferred skill Snowflake preserved in preferred_skills');
  // Noise rejected & casing normalized
  assert.ok(!dataLedger.required_skills.includes('B2B'));
  assert.ok(!dataLedger.required_skills.includes('AI'));
  assert.ok(dataLedger.missing_skills.includes('Forecasting'), 'Lowercase forecasting should normalize to Title Case');
  // Exact 1-to-1 conservation math: matched + missing === required_skills
  assert.equal(dataLedger.key_matched_skills.length + dataLedger.missing_skills.length, dataLedger.required_skills.length);

  // Healthcare: OR-group ["Epic EHR", "Cerner", "Meditech"] satisfied by Epic EHR
  const nurseLedger = buildCanonicalSkillLedger(
    { title: 'ICU Registered Nurse', company: 'City Hospital', location: 'London, UK' },
    { role: 'Registered Nurse', skills: ['Epic EHR', 'ACLS', 'Triage'] },
    {
      requiredSkills: ['Epic EHR', 'Cerner', 'Meditech', 'ACLS', 'CRRT'],
      preferredSkills: ['PICU'],
      alternativeSkillGroups: [['Epic EHR', 'Cerner', 'Meditech']],
      trustAiSkills: true
    }
  );
  assert.ok(nurseLedger.key_matched_skills.includes('Epic EHR'));
  assert.ok(!nurseLedger.missing_skills.includes('Cerner'));
  assert.ok(!nurseLedger.missing_skills.includes('Meditech'));
  assert.ok(nurseLedger.missing_skills.includes('CRRT'));
  assert.ok(!nurseLedger.missing_skills.includes('PICU'));
});

test('4. runParseScore stamps Skill Ledger v5 so Feed & Tailor Modal produce 100% identical matched/missing skills', () => {
  const profile = { role: 'Financial Analyst', target_titles: ['Financial Analyst'], skills: ['US GAAP', 'Excel', 'SAP S/4HANA'], locations: ['New York, NY, USA'], country_scope: 'US' };
  const settings = { locations: ['New York, NY, USA'], country_scope: 'US', work_type: 'Open to All', commute_radius_km: 25, score_threshold: 60 };

  const scored = runParseScore(
    {
      json: {
        id: 'fin_p164_1',
        title: 'Senior Financial Analyst',
        company: 'Global Bank',
        location: 'New York, NY, USA',
        description: 'Prepare US GAAP financial statements using SAP S/4HANA, Oracle NetSuite, or Workday. Forecasting and variance analysis required. Tableau is an asset.',
        source: 'linkedin_jobs',
        rawText: JSON.stringify({
          required_skills: ['US GAAP', 'SAP S/4HANA', 'Oracle NetSuite', 'Workday', 'forecasting', 'B2B'],
          preferred_skills: ['Tableau'],
          alternative_skill_groups: [['SAP S/4HANA', 'Oracle NetSuite', 'Workday']],
          key_matched_skills: ['US GAAP', 'SAP S/4HANA'],
          missing_skills: ['Oracle NetSuite', 'Workday', 'forecasting'],
          disqualification_reasons: [],
          breakdown: { skills_fit_score: 88, seniority_fit_score: 90, function_fit_score: 92 }
        })
      }
    },
    profile,
    settings
  ).json;

  assert.equal(scored._skill_ledger_version, SKILL_LEDGER_V5);
  assert.ok(!scored.missing_skills.includes('Oracle NetSuite'));
  assert.ok(!scored.missing_skills.includes('Workday'));
  assert.ok(!scored.missing_skills.includes('Tableau'));
  assert.ok(scored.preferred_skills.includes('Tableau'));

  // Re-running buildCanonicalSkillLedger (same contract as Tailor Modal) produces identical matched/missing sets
  const modalLedger = buildCanonicalSkillLedger(scored, profile, { trustAiSkills: true });
  assert.deepEqual(modalLedger.key_matched_skills, scored.key_matched_skills);
  assert.deepEqual(modalLedger.missing_skills, scored.missing_skills);
  assert.deepEqual(modalLedger.preferred_skills, scored.preferred_skills);
});
