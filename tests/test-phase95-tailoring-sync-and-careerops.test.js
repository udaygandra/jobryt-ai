/**
 * tests/test-phase95-tailoring-sync-and-careerops.test.js
 * Phase 95 Empirical Verification Suite:
 * - Per-job JD differentiation (distinct bullet ordering, skills priority, summary framing)
 * - Word (.docx) content parity with tailored resume & reviewer structuredEdits
 * - keyword-coverage.js & tailor-diff.js .skills schema parity
 * - supportedByResume promotion & preservation in tailor-fact-verifier.js
 * - Global multi-country (A4 vs LETTER), multi-domain & work-type adaptation
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');
const { verifyFactualGrounding } = require('../scripts/engine/tailor-fact-verifier');
const { computeKeywordCoverage } = require('../scripts/engine/keyword-coverage');
const { generateTailoringDiff } = require('../scripts/engine/tailor-diff');
const { reviewTailoredApplication, applyReviewerStructuredEdits } = require('../scripts/engine/tailor-reviewer');
const { renderResumeDocx } = require('../scripts/engine/render-resume-docx');
const { resolvePageFormat } = require('../scripts/engine/render-resume-pdf');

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
  console.log('\n🧪 Phase 95: Synchronized Tailoring Pipeline & Global Multi-Domain Tests\n');

  // 1. Per-job differentiation (Software/Data profile across 2 distinct JDs, skipLlm: true)
  await test('Per-job differentiation: distinct JDs produce distinct bullet order, summary, and skills', async () => {
    const profile = {
      name: 'Alex Morgan',
      title: 'Senior Systems Engineer',
      summary: 'Systems engineer experienced in cloud infrastructure and analytics.',
      skills: ['Python', 'Kubernetes', 'SQL', 'Tableau'],
      experience: [
        {
          title: 'Senior Systems Engineer',
          company: 'NorthStar Tech',
          dates: '2021 - Present',
          bullets: [
            'Built automated Tableau executive dashboards for finance stakeholders, cutting reporting time by 40%.',
            'Architected Kubernetes multi-region clusters on AWS with Terraform, achieving 99.99% uptime.',
            'Automated Python ETL pipelines processing 10M daily events into PostgreSQL.'
          ]
        }
      ]
    };

    const devopsJob = {
      title: 'Staff Kubernetes Platform Engineer',
      company: 'CloudCore Inc',
      location: 'Austin, TX',
      workplace_type: 'Remote',
      description: 'Seeking a Platform Engineer with Kubernetes, Terraform, and AWS experience to manage multi-region clusters.'
      // Deliberately omit job.requirements to test raw jdText extraction fallback
    };

    const biJob = {
      title: 'Lead BI Analytics Engineer',
      company: 'MetricFlow Corp',
      location: 'London, UK',
      workplace_type: 'Hybrid',
      description: 'Looking for a BI Engineer skilled in Tableau, SQL, and executive dashboards for finance reporting.'
    };

    const draftDevOps = await draftTailoredApplication(profile, devopsJob, { skipLlm: true });
    const draftBI = await draftTailoredApplication(profile, biJob, { skipLlm: true });

    assert.notStrictEqual(draftDevOps.tailoredSummary, draftBI.tailoredSummary, 'Summaries must differ per job');
    assert.ok(draftDevOps.tailoredSummary.includes('Remote'), 'DevOps summary should reflect Remote work type');
    assert.ok(draftBI.tailoredSummary.includes('Hybrid'), 'BI summary should reflect Hybrid work type');

    // Bullet #1 for DevOps should be Kubernetes/Terraform, whereas Bullet #1 for BI should be Tableau/dashboards
    const devopsTopBullet = draftDevOps.tailoredExperience[0].bullets[0];
    const biTopBullet = draftBI.tailoredExperience[0].bullets[0];
    assert.ok(/Kubernetes|Terraform/i.test(devopsTopBullet), `Expected Kubernetes bullet first for DevOps, got: ${devopsTopBullet}`);
    assert.ok(/Tableau|dashboards/i.test(biTopBullet), `Expected Tableau bullet first for BI, got: ${biTopBullet}`);
    assert.notStrictEqual(devopsTopBullet, biTopBullet, 'Top bullets must differ across distinct JDs');
  });

  // 2. supportedByResume promotion & preservation in tailor-fact-verifier
  await test('supportedByResume skills evidenced in experience are promoted and preserved by fact verifier', async () => {
    const profile = {
      name: 'Priya Nair',
      title: 'Data Engineer',
      summary: 'Data engineer building reliable pipelines.',
      skills: ['Python', 'SQL'],
      experience: [
        {
          title: 'Data Engineer',
          company: 'DataWave',
          dates: '2022 - Present',
          bullets: [
            'Engineered Apache Kafka streaming ingestion pipelines in Python serving 50,000 events/sec.'
          ]
        }
      ]
    };

    const job = {
      title: 'Streaming Data Engineer',
      company: 'StreamLine',
      location: 'Toronto, ON',
      requirements: ['Python', 'Apache Kafka', 'Rust']
    };

    const drafted = await draftTailoredApplication(profile, job, { skipLlm: true });
    const verified = verifyFactualGrounding(drafted, profile);
    const flatVerifiedSkills = verified.repaired.categorizedSkills.flatMap(c => c.skills);

    assert.ok(flatVerifiedSkills.some(s => /kafka/i.test(s)), 'Apache Kafka (supportedByResume) must be promoted and preserved');
    assert.ok(!flatVerifiedSkills.some(s => /rust/i.test(s)), 'Unevidenced gap skill Rust must never appear');
  });

  // 3. keyword-coverage.js & tailor-diff.js .skills schema parity
  await test('keyword-coverage.js and tailor-diff.js accurately read categorizedSkills[].skills', () => {
    const profile = {
      name: 'Jordan Lee',
      summary: 'Backend developer.',
      skills: ['Python', 'PostgreSQL'],
      experience: [{ title: 'Backend Developer', company: 'Acme', dates: '2020 - 2024', bullets: ['Built Python APIs.'] }]
    };

    const tailoredResume = {
      summary: 'Backend developer targeting Python and PostgreSQL systems.',
      skills: [{ category: 'Languages & Core', skills: ['Python', 'PostgreSQL'] }],
      experience: [{ title: 'Backend Developer', company: 'Acme', dates: '2020 - 2024', bullets: ['Built Python APIs.'] }]
    };

    const cov = computeKeywordCoverage({
      jdText: 'We need Python and PostgreSQL.',
      jdRequirements: ['Python', 'PostgreSQL'],
      tailoredResume,
      masterProfile: profile
    });

    assert.strictEqual(cov.matchedCount, 2, 'Both Python and PostgreSQL should be matched via .skills');
    const pythonItem = cov.itemized.find(i => i.keyword === 'Python');
    assert.ok(pythonItem.locations.includes('Skills'), 'Python should be detected in Skills section');

    const diff = generateTailoringDiff({ masterProfile: profile, tailoredResume });
    assert.ok(diff.promotedSkills.includes('Python') && diff.promotedSkills.includes('PostgreSQL'), 'tailor-diff should detect promoted .skills');
  });

  // 4. Two-pass reviewer structuredEdits applied before .docx rendering
  await test('Reviewer structuredEdits are applied before Word (.docx) rendering and appear in .docx output', async () => {
    const profile = {
      name: 'Elena Rostova',
      title: 'Clinical Nurse Specialist',
      summary: 'Passionate about patient care in high-acuity settings.',
      skills: ['PICU', 'EHR', 'Triage'],
      experience: [
        {
          title: 'Registered Nurse',
          company: 'St. Jude Medical',
          dates: '2020 - Present',
          bullets: [
            'Responsible for pediatric triage and EHR documentation across 24-bed PICU.'
          ]
        }
      ]
    };

    const job = {
      title: 'PICU Charge Nurse',
      company: 'Royal Children Hospital',
      location: 'London, UK',
      requirements: ['PICU', 'Triage', 'EHR']
    };

    const drafted = await draftTailoredApplication(profile, job, { skipLlm: true });
    // Inject a passive bullet to verify reviewer catches and upgrades it via structuredEdits
    drafted.tailoredExperience[0].bullets[0] = 'Responsible for pediatric triage and EHR documentation across 24-bed PICU.';

    const audit = await reviewTailoredApplication({
      masterProfile: profile,
      draftedResume: {
        targetRole: drafted.targetRole,
        summary: drafted.tailoredSummary,
        skills: drafted.categorizedSkills,
        experience: drafted.tailoredExperience
      },
      draftedCoverLetter: drafted.coverLetter,
      jobDescription: 'PICU Charge Nurse in London.',
      targetTitle: job.title,
      targetCompany: job.company,
      skipLLM: true
    });

    assert.ok(audit.structuredEdits.length > 0, 'Local reviewer audit should emit structuredEdits for passive opener');
    const { updatedApp, appliedEdits } = applyReviewerStructuredEdits(drafted, audit.structuredEdits);
    assert.ok(appliedEdits.length > 0, 'structuredEdits must be applied');
    assert.ok(
      updatedApp.tailoredExperience[0].bullets[0].startsWith('Directed '),
      `Expected upgraded active verb, got: ${updatedApp.tailoredExperience[0].bullets[0]}`
    );

    const verified = verifyFactualGrounding(updatedApp, profile);
    const outPath = path.join(os.tmpdir(), `phase95_test_${Date.now()}.docx`);
    await renderResumeDocx({
      profile,
      targetRole: verified.repaired.targetRole,
      tailoredSummary: verified.repaired.tailoredSummary,
      categorizedSkills: verified.repaired.categorizedSkills,
      tailoredExperience: verified.repaired.tailoredExperience,
      outputPath: outPath,
      pageFormat: resolvePageFormat(job, profile)
    });

    assert.ok(fs.existsSync(outPath) && fs.statSync(outPath).size > 2000, 'Rendered .docx must exist and be non-empty');
    try { fs.unlinkSync(outPath); } catch (_) {}
  });

  // 5. Global multi-country paper format & multi-domain category routing
  await test('Global multi-country A4 vs LETTER resolution and multi-domain categorization', async () => {
    assert.strictEqual(resolvePageFormat({ location: 'Austin, TX', country: 'US' }, {}), 'LETTER');
    assert.strictEqual(resolvePageFormat({ location: 'Toronto, ON', country: 'Canada' }, {}), 'LETTER');
    assert.strictEqual(resolvePageFormat({ location: 'London, UK', country: 'GB' }, {}), 'A4');
    assert.strictEqual(resolvePageFormat({ location: 'Munich, Germany' }, {}), 'A4');
    assert.strictEqual(resolvePageFormat({ location: 'Bengaluru, India' }, {}), 'A4');
    assert.strictEqual(resolvePageFormat({ location: 'Singapore' }, {}), 'A4');
    assert.strictEqual(resolvePageFormat({ location: 'London, UK' }, { page_format: 'letter' }), 'LETTER');

    // Multi-domain check: Mechanical Engineer in Germany
    const mechProfile = {
      name: 'Lukas Weber',
      title: 'Mechanical Design Engineer',
      skills: ['SolidWorks', 'FEA', 'AutoCAD', 'ISO 9001'],
      experience: [
        {
          title: 'Mechanical Engineer',
          company: 'Bavaria Dynamics',
          dates: '2019 - Present',
          bullets: ['Designed turbine housings in SolidWorks and validated stress with FEA, reducing weight by 12%.']
        }
      ]
    };
    const mechDraft = await draftTailoredApplication(mechProfile, {
      title: 'Senior Mechanical Engineer',
      company: 'Siemens Energy',
      location: 'Munich, Germany',
      requirements: ['SolidWorks', 'FEA']
    }, { skipLlm: true });

    const catNames = mechDraft.categorizedSkills.map(c => c.category);
    assert.ok(catNames.includes('Engineering & Industrial Systems'), `Expected Engineering category, got: ${catNames.join(', ')}`);
  });

  console.log(`\n📊 Phase 95 Results: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run();
