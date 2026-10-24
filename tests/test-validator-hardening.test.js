'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTailored } = require('../scripts/engine/validate-tailored');

const baseProfile = {
  name: 'Jordan Lee',
  profession: 'Operations Manager',
  verified_titles: ['Operations Manager'],
  skills: ['Inventory Control', 'SAP ERP', 'Process Optimization'],
  experience: [
    {
      id: 'pos_1',
      role: 'Operations Manager',
      company: 'Logistics Pro',
      bullets: [
        'Assisted with warehouse inventory audits across 3 distribution facilities.',
        'Maintained daily tracking reports in SAP ERP.'
      ]
    }
  ]
};

const basePackage = {
  fit_level: 'strong',
  tailored_role_title: 'Operations Manager | Inventory Logistics',
  tailored_summary: 'Dedicated operations manager with 6 years experience in inventory logistics and supply chain optimization.',
  cover_letter: 'Dear Hiring Manager, I am writing to express my enthusiasm for the Operations Manager position.',
  core_competencies: ['Inventory Control', 'SAP ERP'],
  categorized_skills: {
    'Operations': ['Inventory Control', 'SAP ERP']
  },
  tailored_experience: [
    {
      source_id: 'pos_1',
      role: 'Operations Manager',
      company: 'Logistics Pro',
      bullets: [
        { text: 'Conducted warehouse inventory audits across 3 distribution facilities.', source_refs: [0] }
      ]
    }
  ]
};

test('Validator Hardening - Dual signature support', (t) => {
  // Signature 1: validateTailored(package, ctx)
  const res1 = validateTailored(basePackage, { profile: baseProfile, company: 'Apex Freight' });
  assert.equal(res1.ok, true);
  assert.equal(res1.valid, true);

  // Signature 2: validateTailored(profile, package, opts)
  const res2 = validateTailored(baseProfile, basePackage, { company: 'Apex Freight' });
  assert.equal(res2.ok, true);
  assert.equal(res2.valid, true);
});

test('Validator Hardening - Catches STYLE_BANNED in summary and bullets', (t) => {
  // Summary with banned cliché
  const pkgSummary = {
    ...basePackage,
    tailored_summary: 'Proven track record of success as a results-driven operations leader.'
  };
  const resSum = validateTailored(baseProfile, pkgSummary);
  assert.equal(resSum.valid, false);
  assert(resSum.errors.some(e => e.code === 'STYLE_BANNED'));

  // Bullet with banned cliché
  const pkgBullet = {
    ...basePackage,
    tailored_experience: [
      {
        ...basePackage.tailored_experience[0],
        bullets: [{ text: 'Acted as a seasoned professional managing daily warehouse tasks.', source_refs: [0] }]
      }
    ]
  };
  const resBul = validateTailored(baseProfile, pkgBullet);
  assert.equal(resBul.valid, false);
  assert(resBul.errors.some(e => e.code === 'STYLE_BANNED'));
});

test('Validator Hardening - Catches FIRST_PERSON in resume summary and bullets but permits in cover letter', (t) => {
  // First person in summary
  const pkgSummary = {
    ...basePackage,
    tailored_summary: 'I have 6 years experience managing inventory and leading teams.'
  };
  const resSum = validateTailored(baseProfile, pkgSummary);
  assert.equal(resSum.valid, false);
  assert(resSum.errors.some(e => e.code === 'FIRST_PERSON'));

  // First person in bullet
  const pkgBullet = {
    ...basePackage,
    tailored_experience: [
      {
        ...basePackage.tailored_experience[0],
        bullets: [{ text: 'Led our team to complete warehouse audits across 3 facilities.', source_refs: [0] }]
      }
    ]
  };
  const resBul = validateTailored(baseProfile, pkgBullet);
  assert.equal(resBul.valid, false);
  assert(resBul.errors.some(e => e.code === 'FIRST_PERSON'));

  // First person in cover letter: PERMITTED
  const pkgLetter = {
    ...basePackage,
    cover_letter: 'I am excited to apply for this role. Throughout my career, I have focused on operational excellence.'
  };
  const resLetter = validateTailored(baseProfile, pkgLetter);
  assert.equal(resLetter.valid, true);
});

test('Validator Hardening - Catches INTENSIFIER_NOT_IN_SOURCE when ownership is fabricated', (t) => {
  const pkgIntensifier = {
    ...basePackage,
    tailored_experience: [
      {
        ...basePackage.tailored_experience[0],
        bullets: [{ text: 'Single-handedly revolutionized warehouse inventory across all facilities.', source_refs: [0] }]
      }
    ]
  };
  const res = validateTailored(baseProfile, pkgIntensifier);
  assert.equal(res.valid, false);
  assert(res.errors.some(e => e.code === 'INTENSIFIER_NOT_IN_SOURCE'));
});

test('Validator Hardening - Catches TEXT_HYGIENE for code leaks and markdown artifacts', (t) => {
  const pkgHygiene = {
    ...basePackage,
    tailored_summary: 'Experienced manager specialized in undefined logistics and [object Object] optimization.'
  };
  const res = validateTailored(baseProfile, pkgHygiene);
  assert.equal(res.valid, false);
  assert(res.errors.some(e => e.code === 'TEXT_HYGIENE'));
});
