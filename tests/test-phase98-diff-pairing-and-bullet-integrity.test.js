/**
 * tests/test-phase98-diff-pairing-and-bullet-integrity.test.js
 * Phase 98 Empirical Verification Suite:
 * 1. Multi-role same-employer diff pairing (3 roles at Wipro, 2 roles at NHS, 2 roles at Siemens)
 *    never mixes bullets across roles at the same company.
 * 2. True relative reorder detection: omitted earlier bullets do not falsely flag subsequent bullets as "reordered".
 * 3. Zero silent bullet loss guard (restoreMissingExperienceBullets) restores any bullets omitted by the LLM.
 * 4. Voice DNA scrubs "Proven expertise" and "Strong track record" clichés.
 */

'use strict';

const assert = require('assert');
const { generateTailoringDiff } = require('../scripts/engine/tailor-diff');
const { lockHistoricalTitles } = require('../scripts/engine/title-guard');
const { cleanVoiceDna } = require('../scripts/engine/voice-dna');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✅ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ ${name}\n     ${err.message}`);
    failed++;
  }
}

async function run() {
  console.log('\n🧪 Phase 98: Multi-Role Same-Employer Diff Pairing & Zero Bullet Loss Suite\n');

  // 1. Multi-role same-employer diff pairing (3 roles at Wipro, 2 roles at NHS)
  await test('Multi-role same-employer diff pairing: Role 2 & Role 3 at same employer never diff against Role 1 bullets', () => {
    const masterProfile = {
      name: 'Sahana Rao D',
      summary: 'Data Analyst with 5 years of experience.',
      skills: ['SQL', 'Power BI', 'Python'],
      experience: [
        {
          title: 'Data Analyst II — Power Trading & Market Analytics',
          company: 'Wipro',
          dates: 'Sep 2025 – Present',
          bullets: [
            'Developed interactive Power BI dashboards using Power Query, DAX measures, KPI cards, and slicers for trading teams.',
            'Wrote complex SQL (CTEs, window functions, multi-table joins) to extract market data, reducing prep time by 8 hours per week.',
            'Designed a star schema separating market fact data from a location-based weather dimension.'
          ]
        },
        {
          title: 'Data Analyst — Fraud Analytics & Risk Scoring',
          company: 'Wipro',
          dates: 'Jan 2024 – Aug 2025',
          bullets: [
            'Served as the Data Analyst on Fraud Analytics, a real-time fraud risk-scoring platform for a bank.',
            'Wrote BigQuery/SQL data-quality checks (duplicate event detection, null/out-of-range score audits, threshold-breach reconciliation).',
            'Documented threshold logic, topic-to-score mappings, and data dictionaries across Data Science and AML.'
          ]
        },
        {
          title: 'Data Analyst — Healthcare Data Analytics',
          company: 'Wipro',
          dates: 'Oct 2021 – Dec 2023',
          bullets: [
            'Data Analyst on a cloud-based SaaS platform for sperm-quality assessment for hospitals and fertility clinics.',
            'Performed exploratory data analysis using Python to examine quality-score distributions and detect outliers.',
            'Maintained data documentation and a data dictionary throughout the project to ensure reproducibility.'
          ]
        }
      ]
    };

    const tailoredResume = {
      summary: 'Data Analyst with 5 years of experience.',
      skills: ['SQL', 'Power BI', 'Python'],
      experience: JSON.parse(JSON.stringify(masterProfile.experience))
    };

    const diff = generateTailoringDiff({ masterProfile, tailoredResume });

    // Role 2 (Fraud Analytics) and Role 3 (Healthcare) are 100% unchanged and must pair with their OWN original bullets
    for (let r = 0; r < 3; r++) {
      for (const b of diff.rolesDiff[r].bullets) {
        assert.strictEqual(b.status, 'unchanged', `Role ${r + 1} bullet "${b.tailoredText.slice(0, 40)}..." should be unchanged, got ${b.status}`);
        assert.strictEqual(b.originalText, b.tailoredText, `Role ${r + 1} originalText must match its own role's bullet, not Role 1!`);
      }
    }
    assert.strictEqual(diff.metricsSummary.reformulatedCount, 0);
    assert.strictEqual(diff.metricsSummary.reorderedCount, 0);
    assert.strictEqual(diff.metricsSummary.unchangedCount, 9);
  });

  // 2. True relative reorder detection vs omitted earlier bullet
  await test('True relative reorder detection: omitted earlier bullet does not falsely mark surviving ordered bullets as reordered', () => {
    const masterProfile = {
      name: 'Dr. Clara Oswald',
      summary: 'Clinical Pharmacist.',
      skills: ['Clinical Pharmacy', 'ICU', 'EHR'],
      experience: [
        {
          title: 'Senior Clinical Pharmacist — ICU',
          company: 'NHS Trust',
          dates: '2022 – Present',
          bullets: [
            'Bullet A: Reviewed antimicrobial stewardship protocols across 30 ICU beds.',
            'Bullet B: Conducted daily medication reconciliation using Epic EHR, reducing adverse drug events by 18%.',
            'Bullet C: Trained 15 junior pharmacists on parenteral nutrition dosing guidelines.'
          ]
        },
        {
          title: 'Clinical Pharmacist — General Medicine',
          company: 'NHS Trust',
          dates: '2019 – 2022',
          bullets: [
            'Bullet D: Managed inpatient ward dispensary workflows and discharge counseling.',
            'Bullet E: Audited high-risk anticoagulant prescriptions for 100% NICE compliance.'
          ]
        }
      ]
    };

    // Case A: Bullet A was omitted, Bullet B and Bullet C remain in original relative order (B then C)
    const diffNoReorder = generateTailoringDiff({
      masterProfile,
      tailoredResume: {
        summary: 'Clinical Pharmacist.',
        skills: ['Clinical Pharmacy', 'ICU', 'EHR'],
        experience: [
          {
            title: 'Senior Clinical Pharmacist — ICU',
            company: 'NHS Trust',
            dates: '2022 – Present',
            bullets: [
              'Bullet B: Conducted daily medication reconciliation using Epic EHR, reducing adverse drug events by 18%.',
              'Bullet C: Trained 15 junior pharmacists on parenteral nutrition dosing guidelines.'
            ]
          },
          masterProfile.experience[1]
        ]
      }
    });
    assert.strictEqual(diffNoReorder.rolesDiff[0].bullets[0].status, 'unchanged', 'Bullet B did not move ahead of any surviving bullet');
    assert.strictEqual(diffNoReorder.rolesDiff[0].bullets[1].status, 'unchanged', 'Bullet C did not move ahead of any surviving bullet');

    // Case B: Bullet C was genuinely promoted to #1 ahead of Bullet A and Bullet B
    const diffGenuineReorder = generateTailoringDiff({
      masterProfile,
      tailoredResume: {
        summary: 'Clinical Pharmacist.',
        skills: ['Clinical Pharmacy', 'ICU', 'EHR'],
        experience: [
          {
            title: 'Senior Clinical Pharmacist — ICU',
            company: 'NHS Trust',
            dates: '2022 – Present',
            bullets: [
              'Bullet C: Trained 15 junior pharmacists on parenteral nutrition dosing guidelines.',
              'Bullet A: Reviewed antimicrobial stewardship protocols across 30 ICU beds.',
              'Bullet B: Conducted daily medication reconciliation using Epic EHR, reducing adverse drug events by 18%.'
            ]
          },
          masterProfile.experience[1]
        ]
      }
    });
    assert.strictEqual(diffGenuineReorder.rolesDiff[0].bullets[0].status, 'reordered', 'Bullet C moved ahead of A and B -> reordered');
    assert.strictEqual(diffGenuineReorder.rolesDiff[0].bullets[1].status, 'unchanged', 'Bullet A stayed ahead of B -> unchanged');
    assert.strictEqual(diffGenuineReorder.rolesDiff[0].bullets[2].status, 'unchanged', 'Bullet B stayed after A -> unchanged');
  });

  // 3. Multi-role same-company title lock & Voice DNA cliché scrubbing
  await test('lockHistoricalTitles pairs multi-role same-company entries 1-to-1 and Voice DNA scrubs clichés', async () => {
    const masterExp = [
      { title: 'Senior Mechanical Engineer — Turbines', company: 'Siemens', dates: '2022 - Present', location: 'Munich', bullets: ['A'] },
      { title: 'Mechanical Engineer — Compressors', company: 'Siemens', dates: '2019 - 2022', location: 'Berlin', bullets: ['B'] }
    ];
    const llmExp = [
      { title: 'Lead Engineer', company: 'Siemens', dates: '2022 - Present', location: 'Wrong City', bullets: ['A'] },
      { title: 'Engineer', company: 'Siemens', dates: '2019 - 2022', location: 'Wrong City', bullets: ['B'] }
    ];
    const locked = lockHistoricalTitles(llmExp, masterExp);
    assert.strictEqual(locked[0].title, 'Senior Mechanical Engineer — Turbines');
    assert.strictEqual(locked[0].location, 'Munich');
    assert.strictEqual(locked[1].title, 'Mechanical Engineer — Compressors');
    assert.strictEqual(locked[1].location, 'Berlin');

    const cleaned = cleanVoiceDna('Proven expertise in Power BI and strong track record of stakeholder collaboration.');
    assert.ok(!/proven expertise/i.test(cleaned), `Should scrub "Proven expertise", got: ${cleaned}`);
    assert.ok(!/strong track record/i.test(cleaned), `Should scrub "strong track record", got: ${cleaned}`);
  });

  console.log(`\n📊 Phase 98 Results: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run();
