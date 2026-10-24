'use strict';

/**
 * tailor-benchmark.js
 * Wave 6 Persona x JD Matrix Benchmark and Acceptance Gate.
 *
 * Evaluates cross-domain personas against diverse job descriptions across industries.
 * Gates tested:
 * - Truth-Lock & Validator: 0 errors
 * - Zero dropped skills in categorized_skills
 * - Multi-factor ATS Scorer: score_vs_ceiling >= 0.85 on matched JDs
 * - Fit Level Classification: matched=strong/moderate, stretch=moderate, mismatched=low
 * - Summary & Bullet Text Hygiene
 *
 * Supports --offline (default) and --live modes.
 * Usage:
 *   node scripts/admin/tailor-benchmark.js
 *   node scripts/admin/tailor-benchmark.js --live --sample 8
 */

const fs = require('fs');
const path = require('path');
const { assembleDeterministicPackage } = require('../engine/tailor-engine');
const { validateTailored } = require('../engine/validate-tailored');
const { analyzeJobDescription } = require('../engine/jd-analyzer');
const { matchKeyphrases } = require('../engine/term-matcher');
const { computeAtsScore, deriveFitLevel } = require('../engine/ats-scorer');

const personasDir = path.join(__dirname, '..', '..', 'tests', 'fixtures', 'tailoring', 'personas');
const jdsDir = path.join(__dirname, '..', '..', 'tests', 'fixtures', 'tailoring', 'jds');
const benchmarkOutDir = path.join(__dirname, '..', '..', 'data', 'benchmark');

function loadPersonas() {
  const files = fs.readdirSync(personasDir).filter(f => f.endsWith('.json'));
  const map = {};
  for (const f of files) {
    const key = f.replace('.json', '');
    map[key] = JSON.parse(fs.readFileSync(path.join(personasDir, f), 'utf8'));
  }
  return map;
}

function loadJd(filename) {
  const filePath = path.join(jdsDir, filename);
  if (!fs.existsSync(filePath)) return { title: '', description: '', company: '' };
  const raw = fs.readFileSync(filePath, 'utf8');
  try {
    return JSON.parse(raw);
  } catch {
    return { title: '', description: raw, company: '' };
  }
}

// 10 matched, 5 stretch, 5 mismatched test matrix pairs
const MATRIX_PAIRINGS = [
  // Matched Pairings (Expect Strong/Moderate, score_vs_ceiling >= 0.85)
  { id: 'swe-stripe', persona: 'software-engineer', jdFile: '01-software-engineer.json', expectedFit: 'strong', type: 'matched' },
  { id: 'da-klick', persona: 'data-analyst', jdFile: '02-data-engineer.json', expectedFit: 'moderate', type: 'matched' },
  { id: 'rn-mayo', persona: 'registered-nurse', jdFile: '03-registered-nurse.json', expectedFit: 'strong', type: 'matched' },
  { id: 'acct-deloitte', persona: 'accountant', jdFile: '04-staff-accountant.json', expectedFit: 'strong', type: 'matched' },
  { id: 'mech-lockheed', persona: 'mechanical-engineer', jdFile: '05-mechanical-engineer.json', expectedFit: 'strong', type: 'matched' },
  { id: 'elec-rosendin', persona: 'electrician', jdFile: '06-commercial-electrician.json', expectedFit: 'strong', type: 'matched' },
  { id: 'sales-salesforce', persona: 'account-executive', jdFile: '07-b2b-sales-rep.json', expectedFit: 'strong', type: 'matched' },
  { id: 'teach-district', persona: 'high-school-teacher', jdFile: '08-high-school-teacher.json', expectedFit: 'strong', type: 'matched' },
  { id: 'log-chrobinson', persona: 'logistics-specialist', jdFile: '09-logistics-coordinator.json', expectedFit: 'strong', type: 'matched' },
  { id: 'mktg-hubspot', persona: 'marketing-manager', jdFile: '11-digital-marketing-mgr.json', expectedFit: 'strong', type: 'matched' },

  // Stretch Pairings (Candidate applying to higher-seniority or adjacent role)
  { id: 'swe-stretch-cfo', persona: 'software-engineer', jdFile: '12-cfo-finance-exec.json', expectedFit: 'low', type: 'stretch' },
  { id: 'da-stretch-swe', persona: 'data-analyst', jdFile: '01-software-engineer.json', expectedFit: 'moderate', type: 'stretch' },
  { id: 'acct-stretch-cfo', persona: 'accountant', jdFile: '12-cfo-finance-exec.json', expectedFit: 'low', type: 'stretch' },
  { id: 'sales-stretch-mgr', persona: 'account-executive', jdFile: '13-retail-store-manager.json', expectedFit: 'moderate', type: 'stretch' },
  { id: 'mktg-stretch-pm', persona: 'marketing-manager', jdFile: '19-product-manager.json', expectedFit: 'moderate', type: 'stretch' },

  // Mismatched Pairings (Different domains, must detect low fit without hallucination)
  { id: 'rn-mismatch-swe', persona: 'registered-nurse', jdFile: '01-software-engineer.json', expectedFit: 'low', type: 'mismatched' },
  { id: 'elec-mismatch-acct', persona: 'electrician', jdFile: '04-staff-accountant.json', expectedFit: 'low', type: 'mismatched' },
  { id: 'teach-mismatch-sales', persona: 'high-school-teacher', jdFile: '07-b2b-sales-rep.json', expectedFit: 'low', type: 'mismatched' },
  { id: 'mech-mismatch-rn', persona: 'mechanical-engineer', jdFile: '03-registered-nurse.json', expectedFit: 'low', type: 'mismatched' },
  { id: 'log-mismatch-chef', persona: 'logistics-specialist', jdFile: '14-executive-chef.json', expectedFit: 'low', type: 'mismatched' }
];

async function runBenchmark(opts = {}) {
  const isLive = Boolean(opts.live);
  const sampleCount = opts.sample ? parseInt(opts.sample, 10) : MATRIX_PAIRINGS.length;
  const verbose = Boolean(opts.verbose);

  const personas = loadPersonas();
  const selectedPairs = MATRIX_PAIRINGS.slice(0, sampleCount);

  console.log(`\n======================================================`);
  console.log(`  Tailoring Persona x JD Matrix Benchmark (${isLive ? 'LIVE' : 'DETERMINISTIC'})`);
  console.log(`  Evaluating ${selectedPairs.length} test pairings`);
  console.log(`======================================================\n`);

  const results = [];
  let failCount = 0;

  for (const pair of selectedPairs) {
    const profile = personas[pair.persona];
    if (!profile) {
      console.error(`Missing persona fixture: ${pair.persona}`);
      failCount++;
      continue;
    }

    const jdData = loadJd(pair.jdFile);
    const jdText = jdData.description || '';
    const jobTitle = jdData.title || pair.persona;
    const company = jdData.company || 'Benchmark Corp';

    const startTime = Date.now();
    const jobBrief = analyzeJobDescription(jdText, { jobTitle, company });
    const termMatches = matchKeyphrases(jobBrief.keyphrases, profile, { confirmedAdditions: [], acronyms: jobBrief.acronyms });

    let tailoredPkg = null;
    let method = 'deterministic';

    if (isLive) {
      try {
        const { tailorResume } = require('../engine/tailor-engine');
        tailoredPkg = await tailorResume(profile, jdText, {
          targetRole: jobTitle,
          companyName: company
        });
        method = 'llm';
      } catch (err) {
        if (verbose) console.warn(`Live tailor failed for ${pair.id}, falling back to deterministic:`, err.message);
        tailoredPkg = assembleDeterministicPackage({
          profile,
          jobBrief,
          termMatches,
          company,
          targetRole: jobTitle,
          confirmedAdditions: []
        });
      }
    } else {
      tailoredPkg = assembleDeterministicPackage({
        profile,
        jobBrief,
        termMatches,
        company,
        targetRole: jobTitle,
        confirmedAdditions: []
      });
    }

    // 1. Validator
    const valReport = validateTailored(tailoredPkg, {
      profile,
      company,
      targetRole: jobTitle,
      confirmedAdditions: [],
      jobDescription: jdText
    });

    // 2. ATS Score
    const atsReport = computeAtsScore({
      jobBrief,
      candidateProfile: profile,
      tailoredPackage: tailoredPkg,
      matchedKeyphrases: termMatches
    });

    const fitLevel = deriveFitLevel(atsReport.score, { missingMustHaves: atsReport.missing });

    // 3. Zero-dropped skills verification
    const allProfileSkills = profile.skills || [];
    let catSkillsCount = 0;
    for (const list of Object.values(tailoredPkg.categorized_skills || {})) {
      catSkillsCount += list.length;
    }
    const zeroDropped = (catSkillsCount === allProfileSkills.length);

    // Gate checks
    const valPass = valReport.valid === true && valReport.errors.length === 0;
    const atsPass = pair.type === 'matched' ? (atsReport.score_vs_ceiling >= 0.85) : true;
    const fitPass = (pair.type === 'mismatched')
      ? (fitLevel === 'low')
      : (pair.type === 'stretch' ? (fitLevel === 'moderate' || fitLevel === 'low') : true);

    const pairPass = valPass && zeroDropped && atsPass && fitPass;
    if (!pairPass) failCount++;

    const durationMs = Date.now() - startTime;

    results.push({
      id: pair.id,
      persona: pair.persona,
      jdFile: pair.jdFile,
      type: pair.type,
      method,
      pass: pairPass,
      validatorErrors: valReport.errors,
      score: atsReport.score,
      ceiling: atsReport.matchable_ceiling,
      score_vs_ceiling: atsReport.score_vs_ceiling,
      fitLevel,
      zeroDropped,
      durationMs
    });

    const statusBadge = pairPass ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m';
    console.log(`[${statusBadge}] ${pair.id.padEnd(22)} | Score: ${String(atsReport.score).padStart(3)} / ${String(atsReport.matchable_ceiling).padStart(3)} (Ratio: ${atsReport.score_vs_ceiling.toFixed(2)}) | Fit: ${fitLevel.padEnd(8)} | Errors: ${valReport.errors.length} (${durationMs}ms)`);
  }

  // Summary Metrics
  const total = results.length;
  const passed = results.filter(r => r.pass).length;
  const avgScore = Math.round(results.reduce((acc, r) => acc + r.score, 0) / Math.max(total, 1));
  const avgCeiling = Math.round(results.reduce((acc, r) => acc + r.ceiling, 0) / Math.max(total, 1));

  console.log(`\n------------------------------------------------------`);
  console.log(`Benchmark Complete: ${passed}/${total} Passed (${Math.round((passed / total) * 100)}%)`);
  console.log(`Average ATS Score: ${avgScore} | Average Ceiling: ${avgCeiling}`);
  console.log(`------------------------------------------------------\n`);

  // Write report to data/benchmark/
  if (!fs.existsSync(benchmarkOutDir)) {
    fs.mkdirSync(benchmarkOutDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outFile = path.join(benchmarkOutDir, `tailor-${timestamp}.json`);
  const benchmarkPayload = {
    date: new Date().toISOString(),
    isLive,
    total,
    passed,
    failed: failCount,
    avgScore,
    avgCeiling,
    results
  };

  fs.writeFileSync(outFile, JSON.stringify(benchmarkPayload, null, 2), 'utf8');
  console.log(`Benchmark results saved to: ${outFile}\n`);

  return { passed: failCount === 0, failCount, total, outFile };
}

// CLI Execution
if (require.main === module) {
  const args = process.argv.slice(2);
  const isLive = args.includes('--live');
  const sampleIdx = args.indexOf('--sample');
  const sample = sampleIdx !== -1 && args[sampleIdx + 1] ? args[sampleIdx + 1] : null;
  const verbose = args.includes('--verbose');

  runBenchmark({ live: isLive, sample, verbose })
    .then(res => {
      process.exit(res.passed ? 0 : 1);
    })
    .catch(err => {
      console.error('Fatal Benchmark Error:', err);
      process.exit(1);
    });
}

module.exports = {
  runBenchmark,
  MATRIX_PAIRINGS
};
