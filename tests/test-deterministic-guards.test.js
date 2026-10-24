const test = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveGuardedRoleTitle,
  computeTfIdfAtsScore,
  reconcileSkillsWithMasterProfile,
  scrubEmployerNameFromText
} = require('../scripts/engine/tailor-engine');

test('Seniority Guard: caps unearned seniority across domains', () => {
  // Case 1: Candidate with only Data Analyst titles applying for Senior Financial Analyst
  const profileMidData = {
    verified_titles: ['Data Analyst', 'Data Analyst II'],
    experience: [{ role: 'Data Analyst II' }, { role: 'Data Analyst' }]
  };
  const title1 = resolveGuardedRoleTitle('Senior Financial Analyst', profileMidData);
  assert.equal(title1, 'Data Analyst', 'Must not adopt Senior without verified senior background');

  // Case 2: Candidate with only Registered Nurse applying for Charge Nurse / Director of Nursing
  const profileNurse = {
    verified_titles: ['Registered Nurse'],
    experience: [{ role: 'Registered Nurse' }]
  };
  const title2 = resolveGuardedRoleTitle('Director of Nursing', profileNurse);
  assert.equal(title2, 'Registered Nurse');

  // Case 3: Candidate who already holds Senior Accountant applying for Senior Cost Accountant
  const profileSenior = {
    verified_titles: ['Senior Accountant'],
    experience: [{ role: 'Senior Accountant' }]
  };
  const title3 = resolveGuardedRoleTitle('Senior Cost Accountant', profileSenior);
  assert.equal(title3, 'Senior Cost Accountant', 'Candidate with verified Senior may hold Senior title');
});

test('Seniority Guard Word Boundaries: avoids false positives on ahead or Lead Generation', () => {
  const profileEntry = {
    verified_titles: ['Lead Generation Specialist'],
    experience: [{ role: 'Lead Generation Specialist' }]
  };
  // "Lead Generation" is marketing/sales, not executive leadership
  const title = resolveGuardedRoleTitle('Head of Engineering', profileEntry);
  assert.equal(title, 'Lead Generation Specialist', 'Must not treat Lead Generation as executive leadership');

  // Word containing "ahead" must not match "head"
  const profileTech = {
    verified_titles: ['Software Developer'],
    experience: [{ role: 'Software Developer' }]
  };
  const titleAhead = resolveGuardedRoleTitle('Looking Ahead Developer', profileTech);
  assert.equal(titleAhead, 'Looking Ahead Developer', 'Must not match ahead as head');
});

test('Skill Qualifier Reconciliation: restores verbatim qualifiers when dropped by LLM', () => {
  const profile = {
    skills: ['SQL', 'Snowflake (Familiar)', 'Python', 'VBA (basic)'],
    skills_categorized: [
      { category: 'Databases & Cloud', items: ['SQL', 'Snowflake (Familiar)'] },
      { category: 'Tools', items: ['VBA (basic)'] }
    ]
  };

  // LLM output dropped qualifiers
  const llmCategorizedOutput = {
    'Databases & Cloud': ['SQL', 'Snowflake'],
    'Tools': ['VBA', 'Git']
  };

  const reconciled = reconcileSkillsWithMasterProfile(llmCategorizedOutput, profile);

  assert.ok(reconciled['Databases & Cloud'].includes('Snowflake (Familiar)'), 'Must restore Snowflake (Familiar)');
  assert.ok(!reconciled['Databases & Cloud'].includes('Snowflake'), 'Plain Snowflake must be replaced by verbatim qualified form');
  assert.ok(reconciled['Tools'].includes('VBA (basic)'), 'Must restore VBA (basic)');
  assert.ok(reconciled['Tools'].includes('Git'), 'Must keep newly categorized skills');
});

test('Employer Scrubber: strictly eliminates company name from resume body', () => {
  const company = 'Goldman Sachs';
  const summary = 'Partnered with teams at Goldman Sachs to analyze market data. Delighted stakeholders at Goldman Sachs.';
  const cleaned = scrubEmployerNameFromText(summary, company);

  assert.ok(!cleaned.includes('Goldman Sachs'), 'Employer name must never appear in resume body text');
  assert.ok(cleaned.includes('collaborative teams') || cleaned.includes('organization'));
});

test('TF-IDF ATS Matcher: authentic keyword calculation without artificial floors', () => {
  const jd = 'Seeking a Registered Nurse with ACLS, BLS, and acute patient care experience in ICU environments.';
  const goodResume = 'Registered Nurse with 6 years experience in ICU patient care, holding active ACLS and BLS certifications.';
  const poorResume = 'Executive chef specialized in culinary arts, menu design, kitchen management, and French pastry baking.';

  const goodScore = computeTfIdfAtsScore(jd, goodResume);
  const poorScore = computeTfIdfAtsScore(jd, poorResume);

  assert.ok(goodScore >= 65, `Relevant candidate should score well (got ${goodScore})`);
  assert.ok(poorScore < 30, `Unrelated candidate should score low (got ${poorScore}, no floor)`);
  assert.ok(goodScore > poorScore, 'Relevant candidate must score higher than unrelated candidate');
});
