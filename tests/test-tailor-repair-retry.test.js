const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { validateTailored } = require('../scripts/engine/validate-tailored');
const { tailorJobApplication } = require('../scripts/engine/tailor-engine');

test('Validator: catches UNVERIFIED_SKILL', () => {
  const profile = {
    skills: ['SQL', 'Python'],
    experience: []
  };
  const pkg = {
    fit_level: 'strong',
    tailored_role_title: 'Developer',
    tailored_summary: 'Experienced developer.',
    cover_letter: 'Cover letter content.',
    core_competencies: ['SQL', 'Quantum Computing', 'Fortran']
  };

  const res = validateTailored(pkg, { profile });
  assert.equal(res.valid, false);
  const unverified = res.errors.filter(e => e.code === 'UNVERIFIED_SKILL');
  assert.ok(unverified.length >= 2, 'Should flag Quantum Computing and Fortran as unverified');
});

test('Validator: catches QUALIFIER_ALTERED when qualifier is stripped', () => {
  const profile = {
    skills: ['Snowflake (Familiar)', 'VBA (basic)'],
    experience: []
  };
  const pkg = {
    fit_level: 'strong',
    tailored_role_title: 'Data Analyst',
    tailored_summary: 'Solid background.',
    cover_letter: 'Cover letter content.',
    categorized_skills: {
      'Cloud': ['Snowflake'], // Stripped qualifier
      'Office': ['VBA (basic)']
    }
  };

  const res = validateTailored(pkg, { profile });
  assert.equal(res.valid, false);
  const altered = res.errors.filter(e => e.code === 'QUALIFIER_ALTERED');
  assert.equal(altered.length, 1);
  assert.match(altered[0].message, /Snowflake/);
});

test('Validator: catches SENIORITY_INFLATION for non-senior candidate', () => {
  const profile = {
    verified_titles: ['Registered Nurse'],
    experience: [{ role: 'Registered Nurse' }]
  };
  const pkg = {
    fit_level: 'strong',
    tailored_role_title: 'Senior Clinical Director of Nursing',
    tailored_summary: 'Summary text.',
    cover_letter: 'Letter text.'
  };

  const res = validateTailored(pkg, { profile });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some(e => e.code === 'SENIORITY_INFLATION'));
});

test('Validator: catches EMPLOYER_NAME_LEAK in summary or bullets', () => {
  const profile = { skills: [] };
  const company = 'Morgan Stanley';
  const pkg = {
    fit_level: 'strong',
    tailored_role_title: 'Analyst',
    tailored_summary: 'Led analytics projects for teams at Morgan Stanley to improve reporting.',
    cover_letter: 'I look forward to contributing at Morgan Stanley.' // Cover letter is allowed
  };

  const res = validateTailored(pkg, { profile, company });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some(e => e.code === 'EMPLOYER_NAME_LEAK'));
});

test('Validator: catches TEMPLATE_PLACEHOLDER_LEAK', () => {
  const pkg = {
    fit_level: 'strong',
    tailored_role_title: 'Target Role',
    tailored_summary: 'Applying for the Target Role at the organization.',
    cover_letter: 'Cover letter.'
  };

  const res = validateTailored(pkg, {});
  assert.equal(res.valid, false);
  assert.ok(res.errors.some(e => e.code === 'TEMPLATE_PLACEHOLDER_LEAK'));
});

test('Validator: catches DUPLICATE_BULLET repeated across positions', () => {
  const bullet = 'Maintained quality standards across daily shift operations.';
  const profile = {
    experience: [
      { id: 'p1', role: 'Staff Nurse', company: 'Hospital A' },
      { id: 'p2', role: 'Staff Nurse', company: 'Hospital B' }
    ]
  };
  const pkg = {
    fit_level: 'strong',
    tailored_role_title: 'Staff Nurse',
    tailored_summary: 'Experienced nurse.',
    cover_letter: 'Letter.',
    tailored_experience: [
      { source_id: 'p1', role: 'Staff Nurse', company: 'Hospital A', bullets: [{ text: bullet }] },
      { source_id: 'p2', role: 'Staff Nurse', company: 'Hospital B', bullets: [{ text: bullet }] }
    ]
  };

  const res = validateTailored(pkg, { profile });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some(e => e.code === 'DUPLICATE_BULLET'));
});

test('Validator: catches UNVERIFIED_METRIC not traceable to source refs', () => {
  const profile = {
    experience: [
      {
        id: 'p1',
        role: 'Accountant',
        company: 'Corp',
        bullets: ['Processed monthly financial statements and conducted variance analysis.'] // No numbers
      }
    ]
  };
  const pkg = {
    fit_level: 'strong',
    tailored_role_title: 'Accountant',
    tailored_summary: 'Experienced accountant.',
    cover_letter: 'Letter.',
    tailored_experience: [
      {
        source_id: 'p1',
        role: 'Accountant',
        company: 'Corp',
        bullets: [{ text: 'Processed financial statements reducing cycle time by 45%.', source_refs: [0] }] // 45% is invented
      }
    ]
  };

  const res = validateTailored(pkg, { profile });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some(e => e.code === 'UNVERIFIED_METRIC'));
});
