const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTailored } = require('../scripts/engine/validate-tailored');

test('Truth-Lock Validator Suite', async (t) => {
  const baseProfile = {
    name: 'Alex Rivera',
    profession: 'Software Engineer',
    verified_titles: ['Software Engineer', 'Full Stack Developer'],
    skills: ['JavaScript', 'Python', 'Docker', 'Snowflake (Familiar)', 'VBA (basic)'],
    experience: [
      {
        id: 'pos_1',
        role: 'Software Engineer',
        company: 'Alpha Corp',
        dates: '2021-01 - Present',
        bullets: [
          'Engineered microservices using JavaScript and Docker processing 10k requests daily.',
          'Optimized database queries decreasing load time by 30%.'
        ]
      },
      {
        id: 'pos_2',
        role: 'Full Stack Developer',
        company: 'Beta Inc',
        dates: '2019-03 - 2020-12',
        bullets: [
          'Maintained internal portal using Python and PostgreSQL.'
        ]
      }
    ]
  };

  const validPackage = {
    fit_level: 'strong',
    tailored_role_title: 'Software Engineer | Cloud & API Services',
    tailored_summary: 'Experienced software engineer focused on building robust cloud applications.',
    cover_letter: 'Dear Hiring Manager, I am writing to apply for the role at Gamma Technologies.',
    core_competencies: ['JavaScript', 'Python', 'Docker'],
    categorized_skills: {
      'Languages': ['JavaScript', 'Python'],
      'Tools': ['Docker', 'Snowflake (Familiar)', 'VBA (basic)']
    },
    tailored_experience: [
      {
        source_id: 'pos_1',
        role: 'Software Engineer',
        company: 'Alpha Corp',
        dates: 'Jan 2021 – Present',
        bullets: [
          'Engineered microservices using JavaScript and Docker processing 10k requests daily.',
          'Optimized database queries decreasing load time by 30%.'
        ]
      }
    ]
  };

  await t.test('1. Valid package passes validation with 0 errors', () => {
    const res = validateTailored(validPackage, {
      profile: baseProfile,
      company: 'Gamma Technologies',
      targetRole: 'Software Engineer'
    });
    assert.equal(res.valid, true);
    assert.equal(res.isValid, true);
    assert.equal(res.errors.length, 0);
  });

  await t.test('2. Catches UNVERIFIED_SKILL when skill is not in profile or confirmed additions', () => {
    const pkg = {
      ...validPackage,
      core_competencies: ['JavaScript', 'Kubernetes', 'Haskell']
    };
    const res = validateTailored(pkg, { profile: baseProfile });
    assert.equal(res.valid, false);
    const errs = res.errors.filter(e => e.code === 'UNVERIFIED_SKILL');
    assert.ok(errs.length >= 2, 'Should flag Kubernetes and Haskell');
  });

  await t.test('3. Allows unverified skill if present in confirmed_additions', () => {
    const pkg = {
      ...validPackage,
      core_competencies: ['JavaScript', 'Kubernetes']
    };
    const res = validateTailored(pkg, {
      profile: baseProfile,
      confirmedAdditions: [{ name: 'Kubernetes', category: 'DevOps' }]
    });
    assert.equal(res.valid, true);
    assert.equal(res.errors.length, 0);
  });

  await t.test('4. Catches QUALIFIER_ALTERED when qualifier is stripped or modified', () => {
    const pkg = {
      ...validPackage,
      categorized_skills: {
        'Tools': ['Docker', 'Snowflake', 'VBA (expert)'] // Snowflake lost (Familiar), VBA changed to (expert)
      }
    };
    const res = validateTailored(pkg, { profile: baseProfile });
    assert.equal(res.valid, false);
    const altered = res.errors.filter(e => e.code === 'QUALIFIER_ALTERED');
    assert.ok(altered.length >= 2, 'Should flag both altered qualifiers');
  });

  await t.test('5. Catches SENIORITY_INFLATION when junior/mid claims Senior or Director', () => {
    const pkg = {
      ...validPackage,
      tailored_role_title: 'Senior Staff Director of Software Architecture'
    };
    const res = validateTailored(pkg, { profile: baseProfile });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some(e => e.code === 'SENIORITY_INFLATION'));
  });

  await t.test('6. Allows Senior title when candidate history includes verified Senior experience', () => {
    const seniorProfile = {
      ...baseProfile,
      verified_titles: ['Senior Software Engineer', 'Lead Developer']
    };
    const pkg = {
      ...validPackage,
      tailored_role_title: 'Senior Software Engineer | Backend'
    };
    const res = validateTailored(pkg, { profile: seniorProfile });
    assert.equal(res.valid, true);
    assert.equal(res.errors.length, 0);
  });

  await t.test('7. Does not trigger false-positive seniority inflation for "Lead Generation"', () => {
    const pkg = {
      ...validPackage,
      tailored_role_title: 'Marketing Specialist - Lead Generation'
    };
    const res = validateTailored(pkg, { profile: baseProfile });
    assert.ok(!res.errors.some(e => e.code === 'SENIORITY_INFLATION'));
  });

  await t.test('8. Catches EMPLOYER_NAME_LEAK in resume headline, summary, or experience bullets', () => {
    const pkg = {
      ...validPackage,
      tailored_summary: 'Looking to bring engineering excellence to Gamma Technologies.',
      tailored_experience: [
        {
          source_id: 'pos_1',
          role: 'Software Engineer',
          company: 'Alpha Corp',
          bullets: ['Worked closely with Gamma Technologies team on shared protocol.']
        }
      ]
    };
    const res = validateTailored(pkg, { profile: baseProfile, company: 'Gamma Technologies' });
    assert.equal(res.valid, false);
    const leaks = res.errors.filter(e => e.code === 'EMPLOYER_NAME_LEAK');
    assert.equal(leaks.length, 2, 'Should catch leak in summary and experience bullet');
  });

  await t.test('9. Allows prospective employer name in cover letter', () => {
    const pkg = {
      ...validPackage,
      cover_letter: 'Dear Hiring Manager at Gamma Technologies, I am thrilled to apply.'
    };
    const res = validateTailored(pkg, { profile: baseProfile, company: 'Gamma Technologies' });
    assert.equal(res.valid, true);
  });

  await t.test('10. Catches TEMPLATE_PLACEHOLDER_LEAK', () => {
    const pkg = {
      ...validPackage,
      tailored_summary: 'Dynamic professional experienced as {{GUARDED_TITLE}}.',
      cover_letter: 'I am applying for the Target Role position at the Target Company.'
    };
    const res = validateTailored(pkg, { profile: baseProfile });
    assert.equal(res.valid, false);
    const leaks = res.errors.filter(e => e.code === 'TEMPLATE_PLACEHOLDER_LEAK');
    assert.ok(leaks.length >= 2, 'Should catch placeholder leaks');
  });

  await t.test('11. Catches DUPLICATE_BULLET across experience entries', () => {
    const duplicatePkg = {
      ...validPackage,
      tailored_experience: [
        {
          source_id: 'pos_1',
          role: 'Engineer 1',
          company: 'Company 1',
          bullets: ['Engineered microservices using JavaScript and Docker processing 10k requests daily.']
        },
        {
          source_id: 'pos_2',
          role: 'Engineer 2',
          company: 'Company 2',
          bullets: ['Engineered microservices using JavaScript and Docker processing 10k requests daily.']
        }
      ]
    };
    const res = validateTailored(duplicatePkg, { profile: baseProfile });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some(e => e.code === 'DUPLICATE_BULLET'));
  });

  await t.test('12. Catches UNVERIFIED_METRIC when bullet numbers are fabricated', () => {
    const pkg = {
      ...validPackage,
      tailored_experience: [
        {
          source_id: 'pos_1',
          role: 'Software Engineer',
          company: 'Alpha Corp',
          bullets: [
            // Original pos_1 has: 10k, 30%
            // Injected fabrication: 95%, 4.5M
            'Increased throughput by 95% and handled 4.5M users.'
          ]
        }
      ]
    };
    const res = validateTailored(pkg, { profile: baseProfile });
    assert.equal(res.valid, false);
    const metricsErr = res.errors.filter(e => e.code === 'UNVERIFIED_METRIC');
    assert.ok(metricsErr.length > 0, 'Should catch fabricated metric numbers');
  });

  await t.test('13. Catches MISSING_REQUIRED_FIELD when mandatory field is absent', () => {
    const pkg = {
      tailored_role_title: 'Software Engineer',
      tailored_summary: 'Summary.'
      // Missing fit_level and cover_letter
    };
    const res = validateTailored(pkg, { profile: baseProfile });
    assert.equal(res.valid, false);
    const missing = res.errors.filter(e => e.code === 'MISSING_REQUIRED_FIELD');
    assert.ok(missing.length >= 2);
  });

  await t.test('14. Handles invalid or null package gracefully', () => {
    const resNull = validateTailored(null, { profile: baseProfile });
    assert.equal(resNull.valid, false);
    assert.equal(resNull.isValid, false);
    assert.ok(resNull.errors.some(e => e.code === 'INVALID_PACKAGE'));

    const resEmpty = validateTailored({}, { profile: baseProfile });
    assert.equal(resEmpty.valid, false);
  });
});
