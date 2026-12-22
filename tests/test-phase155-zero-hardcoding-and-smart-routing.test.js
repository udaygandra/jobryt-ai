'use strict';

/**
 * Phase 155 Regression Suite — Zero-Hardcoded-Taxonomy AI-Native Semantic Matching,
 * Self-Learning Equivalence Cache, Smart Multi-Country Board Routing, Tailoring Reliability,
 * and Clean-Room IP Hygiene.
 *
 * Strictly sandboxed to os.tmpdir() (0-byte mutation to real data/ or .env).
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const SANDBOX = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p155-qa-'));
process.env.DATA_DIR = SANDBOX;
process.env.SKIP_LLM = 'true';

const jobsDb = require('../scripts/core/jobs-db');
const { isTechTargetProfile, getSmartBoardsForCountry, TECH_ONLY_BOARD_IDS } = require('../scripts/core/country-boards-registry');
const { normalizeJobFromSource } = require('../scripts/engine/job-normalizer');
const { GEMINI_WATERFALL } = require('../scripts/engine/gemini-models');
const { reconcileJobSkills, classifyCompetencyGaps } = require('../scripts/engine/tailor-gap-classifier');
const { isProseClauseNoise } = require('../scripts/engine/canonical-skill-registry');
const { runParseScore } = require('../scripts/engine/node-logic');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');

let passed = 0;
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`  ✅ ${name}`);
    });
}

(async () => {
  console.log('\n🧪 Phase 155 — Zero-Hardcoding Semantic Cache, Smart Routing & Clean-Room Hygiene');

  try {
    await test('1. Smart board routing excludes tech-only boards (Dice) for non-tech professions across countries', () => {
      assert.equal(isTechTargetProfile(['ICU Registered Nurse', 'Critical Care RN']), false);
      assert.equal(isTechTargetProfile(['Corporate Finance Associate', 'M&A Analyst']), false);
      assert.equal(isTechTargetProfile(['Hotel Operations Manager']), false);
      assert.equal(isTechTargetProfile(['Pharma QA Specialist', 'GMP Auditor']), false);
      assert.equal(isTechTargetProfile(['Full-Stack Software Engineer', 'Backend Developer']), true);
      assert.equal(isTechTargetProfile(['Site Reliability Engineer', 'DevOps Engineer']), true);

      const usNurseBoards = getSmartBoardsForCountry('US', ['ICU Registered Nurse']);
      const usDevBoards = getSmartBoardsForCountry('US', ['Full-Stack Software Engineer']);
      for (const techId of TECH_ONLY_BOARD_IDS) {
        assert.equal(usNurseBoards.some(b => b.id === techId), false, `US Nurse should skip tech-only board ${techId}`);
      }
      assert.ok(usNurseBoards.some(b => b.id === 'usajobs' || b.id === 'linkedin_jobs'), 'US Nurse retains general/public boards');
      assert.ok(usDevBoards.length >= usNurseBoards.length, 'US Developer gets at least as many boards as Nurse');
    });

    await test('2. Job normalizer decodes HTML entities (&amp;, &#39;, &quot;) in title, company, and location', () => {
      const normalized = normalizeJobFromSource({
        id: 'ent_1',
        title: 'Senior Financial Planning &amp; Analysis Manager',
        company: 'Johnson &amp; Johnson &#39;MedTech&#39;',
        location: 'Z&uuml;rich &amp; Basel, Switzerland',
        description: 'Lead FP&amp;A budgeting and IFRS reporting.'
      }, 'linkedin_jobs');
      assert.equal(normalized.title, 'Senior Financial Planning & Analysis Manager');
      assert.equal(normalized.company, "Johnson & Johnson 'MedTech'");
      assert.ok(!normalized.title.includes('&amp;'));
      assert.ok(!normalized.company.includes('&amp;'));
    });

    await test('3. GEMINI_WATERFALL has zero deprecated HTTP 404 gemini-2.5-flash models', () => {
      const ids = GEMINI_WATERFALL.map(m => m.modelId);
      assert.equal(ids.includes('gemini-2.5-flash'), false, 'gemini-2.5-flash must be evicted');
      assert.equal(ids.includes('gemini-2.5-pro'), false, 'gemini-2.5-pro must be evicted');
      assert.ok(ids.length >= 6, 'Waterfall must retain healthy active models');
    });

    await test('4. SQLite skill_equivalence_cache persists and retrieves AI-learned non-tech equivalences', () => {
      const n = jobsDb.upsertSkillEquivalences([
        { jd_skill: 'Continuous Renal Replacement Therapy', profile_evidence: 'Prismaflex CRRT' },
        { jd_skill: 'Hotel Property Management System', profile_evidence: 'Opera Cloud PMS' },
        { jd_skill: 'Good Manufacturing Practice', profile_evidence: 'EU GMP Annex 1' }
      ]);
      assert.ok(n >= 3, `Expected >= 3 cached rows, got ${n}`);
      const hits = jobsDb.getCachedSkillEquivalences(['Continuous Renal Replacement Therapy', 'Hotel Property Management System']);
      assert.ok(hits.some(h => h.jd_skill.includes('continuous renal') && h.profile_evidence.includes('prismaflex')));
      assert.ok(hits.some(h => h.jd_skill.includes('hotel property') && h.profile_evidence.includes('opera cloud')));
    });

    await test('5. AI-native semantic_matches matches unseen non-tech domain equivalents with zero hardcoded dictionary entries', () => {
      const nurseProfile = {
        name: 'Hannah Miller',
        current_role: 'ICU Registered Nurse',
        skills: ['Prismaflex CRRT', 'Mechanical Ventilation & SBT', 'Epic EHR'],
        experience: [{
          title: 'ICU Registered Nurse',
          company: 'Duke Health',
          bullets: ['Operated Prismaflex CRRT circuits and managed Mechanical Ventilation & SBT protocols for critically ill patients.']
        }]
      };
      const llmJson = JSON.stringify({
        score: 91,
        required_skills: ['Extracorporeal Blood Purification', 'Mechanical Ventilation', 'SBT', 'Epic EHR'],
        preferred_skills: ['ECMO'],
        semantic_matches: [
          { jd_skill: 'Extracorporeal Blood Purification', profile_evidence: 'Prismaflex CRRT' }
        ],
        summary_reason: 'Strong ICU clinical alignment.'
      });
      const scored = runParseScore(
        llmJson,
        { id: 'icu_1', title: 'ICU Registered Nurse', company: 'WakeMed', location: 'Raleigh, NC', source: 'linkedin_jobs', description: 'Require Extracorporeal Blood Purification, Mechanical Ventilation, SBT, Epic EHR.' },
        nurseProfile,
        {}
      );
      const matchedLow = (scored.key_matched_skills || []).map(s => s.toLowerCase());
      const missingLow = (scored.missing_skills || []).map(s => s.toLowerCase());
      assert.ok(matchedLow.some(s => s.includes('extracorporeal')), `Expected unseen semantic match, got matched=${JSON.stringify(scored.key_matched_skills)}`);
      assert.ok(matchedLow.some(s => s.includes('mechanical ventilation')), 'Expected & compound decomposition for Mechanical Ventilation');
      assert.ok(matchedLow.some(s => s === 'sbt'), 'Expected & compound decomposition for SBT');
      assert.equal(missingLow.some(s => s.includes('extracorporeal')), false, 'Matched semantic skill must not remain in missing_skills');
    });

    await test('6. Compound profile skill decomposition handles prefix-shared slash pairs (SAP TM / SD, Mechanical Ventilation & SBT)', () => {
      const sapProfile = {
        skills: ['SAP TM / SD', 'Incoterms 2020', 'Container Chartering & Demurrage'],
        experience: []
      };
      const gaps = classifyCompetencyGaps(['SAP TM', 'SAP SD', 'Container Chartering', 'Demurrage', 'Customs Brokerage'], sapProfile);
      const existingLow = gaps.existing.map(s => s.toLowerCase());
      assert.ok(existingLow.includes('sap tm'), `Expected SAP TM matched, got ${JSON.stringify(gaps.existing)}`);
      assert.ok(existingLow.includes('sap sd'), `Expected SAP SD matched, got ${JSON.stringify(gaps.existing)}`);
      assert.ok(existingLow.includes('container chartering'), 'Expected Container Chartering matched');
      assert.ok(existingLow.includes('demurrage'), 'Expected Demurrage matched');
      assert.ok(gaps.gap.some(g => g.toLowerCase().includes('customs brokerage')), 'Unmatched skill remains in gap');
    });

    await test('7. Prose-clause noise guard rejects Wave 3 non-skill adjective/verb leaks', () => {
      for (const noise of ['Passionate', 'Supporter', 'defining', 'use', 'staff', 'partners', 'creativity', 'patterns', 'errors', 'degree', 'outliers']) {
        assert.equal(isProseClauseNoise(noise), true, `Expected "${noise}" to be rejected as prose noise`);
      }
      // Legitimate non-tech competencies remain accepted
      for (const valid of ['GAAP', 'ACLS', 'SAP TM', 'Epic EHR', 'EU GMP', 'Opera Cloud']) {
        assert.equal(isProseClauseNoise(valid), false, `Legitimate competency "${valid}" must not be rejected`);
      }
    });

    await test('8. Tailoring emits roleDivergenceWarning on cross-profession mismatch and strips cover-letter bracket placeholders', async () => {
      const financeProfile = {
        name: 'Oliver Bennett',
        current_role: 'Corporate Finance Associate',
        target_titles: ['Corporate Finance Associate', 'M&A Analyst'],
        skills: ['DCF Valuation', 'IFRS', 'Financial Modeling', 'LBO Modeling'],
        experience: [{
          title: 'Corporate Finance Associate',
          company: 'Barclays',
          dates: '2021 - Present',
          bullets: ['Built 3-statement DCF and LBO models for GBP 250M European M&A transactions.']
        }]
      };
      const nurseJob = {
        id: 'mismatch_1',
        title: 'Pediatric ICU Registered Nurse',
        company: 'Royal Manchester Hospital',
        location: 'Manchester, UK',
        description: 'Active NMC RN registration, PICU clinical care, mechanical ventilation, PALS certification required.',
        required_skills: ['PICU', 'Mechanical Ventilation', 'PALS'],
        missing_skills: ['PICU', 'Mechanical Ventilation', 'PALS'],
        key_matched_skills: []
      };
      const drafted = await draftTailoredApplication(financeProfile, nurseJob, { skipLlm: true });
      assert.ok(drafted.roleDivergenceWarning && drafted.roleDivergenceWarning.length > 10, 'Expected roleDivergenceWarning for cross-profession mismatch');
      assert.equal(/\[Hiring Manager Name\]|\[Company Name\]|\[Date\]/i.test(drafted.coverLetter || ''), false, 'Cover letter must not contain raw bracket placeholders');
    });

    await test('9. Clean-Room IP Hygiene: zero third-party tool names in server.js, src/, scripts/, public/, prompts/', () => {
      const ipPattern = /\b(?:career[- ]?ops|ai-job-search|AienTech|HireRaft)\b/i;
      const hits = [];
      const walk = (p) => {
        if (!fs.existsSync(p)) return;
        const st = fs.statSync(p);
        if (st.isDirectory()) {
          for (const e of fs.readdirSync(p, { withFileTypes: true })) walk(path.join(p, e.name));
          return;
        }
        if (!/\.(js|txt|html|css|md)$/i.test(p) || path.basename(p) === 'security-audit.js') return;
        const txt = fs.readFileSync(p, 'utf8');
        const m = txt.match(ipPattern);
        if (m) hits.push(`${path.relative(ROOT, p)} (${m[0]})`);
      };
      for (const t of ['server.js', 'src', 'scripts', 'public', 'prompts']) walk(path.join(ROOT, t));
      assert.deepEqual(hits, [], `Unexpected third-party tool references: ${hits.join(', ')}`);
    });

    console.log(`\n✅ Phase 155 QA Suite: ${passed}/9 passed.\n`);
  } finally {
    try { jobsDb.closeDb && jobsDb.closeDb(); } catch (_) { }
    try { fs.rmSync(SANDBOX, { recursive: true, force: true }); } catch (_) { }
  }
})().catch(err => {
  console.error('❌ Phase 155 QA Suite FAILED:', err);
  process.exit(1);
});
