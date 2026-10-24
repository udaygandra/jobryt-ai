const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { assembleDeterministicPackage } = require('../scripts/engine/tailor-engine');
const { validateTailored } = require('../scripts/engine/validate-tailored');
const { analyzeJobDescription } = require('../scripts/engine/jd-analyzer');
const { matchKeyphrases } = require('../scripts/engine/term-matcher');
const { computeAtsScore, deriveFitLevel } = require('../scripts/engine/ats-scorer');

const personasDir = path.join(__dirname, 'fixtures', 'tailoring', 'personas');
const jdsDir = path.join(__dirname, 'fixtures', 'tailoring', 'jds');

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
  if (!fs.existsSync(filePath)) return '';
  if (filename.endsWith('.json')) {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return data.description || '';
  }
  return fs.readFileSync(filePath, 'utf8');
}

test('Wave 6 Matrix - 10 Cross-Domain Personas pass Truth-Lock Validation with 100% pass rate', () => {
  const personas = loadPersonas();
  const personaKeys = Object.keys(personas);
  assert.ok(personaKeys.length >= 10, `Expected at least 10 personas, found ${personaKeys.length}`);

  const pairings = [
    { persona: 'software-engineer', jdFile: '01-software-engineer.json', role: 'Senior Software Engineer', company: 'Stripe' },
    { persona: 'data-analyst', jdFile: '02-data-engineer.json', role: 'Data Analyst', company: 'Klick Health' },
    { persona: 'registered-nurse', jdFile: '03-registered-nurse.json', role: 'Staff Nurse', company: 'Mayo Clinic' },
    { persona: 'accountant', jdFile: '04-staff-accountant.json', role: 'Senior Accountant', company: 'Deloitte' },
    { persona: 'mechanical-engineer', jdFile: '05-mechanical-engineer.json', role: 'Mechanical Design Engineer', company: 'Lockheed Martin' },
    { persona: 'electrician', jdFile: '06-commercial-electrician.json', role: 'Commercial Electrician', company: 'Rosendin Electric' },
    { persona: 'account-executive', jdFile: '07-b2b-sales-rep.json', role: 'Account Executive', company: 'Salesforce' },
    { persona: 'high-school-teacher', jdFile: '08-high-school-teacher.json', role: 'High School Teacher', company: 'Unified School District' },
    { persona: 'logistics-specialist', jdFile: '09-logistics-coordinator.json', role: 'Logistics Coordinator', company: 'C.H. Robinson' },
    { persona: 'marketing-manager', jdFile: '11-digital-marketing-mgr.json', role: 'Marketing Manager', company: 'HubSpot' }
  ];

  for (const pair of pairings) {
    const profile = personas[pair.persona];
    assert.ok(profile, `Persona ${pair.persona} must exist`);
    const jdText = loadJd(pair.jdFile) || `Opening for ${pair.role} at ${pair.company}.`;

    const jobBrief = analyzeJobDescription(jdText, { jobTitle: pair.role, company: pair.company });
    const termMatches = matchKeyphrases(jobBrief.keyphrases, profile, { confirmedAdditions: [], acronyms: jobBrief.acronyms });

    const pkg = assembleDeterministicPackage({
      profile,
      jobBrief,
      termMatches,
      company: pair.company,
      targetRole: pair.role,
      confirmedAdditions: []
    });

    // 1. Validator must pass with 0 errors
    const valReport = validateTailored(pkg, {
      profile,
      company: pair.company,
      targetRole: pair.role,
      confirmedAdditions: [],
      jobDescription: jdText
    });

    assert.equal(valReport.valid, true, `Persona ${pair.persona} failed validation with errors: ${JSON.stringify(valReport.errors)}`);

    // 2. Zero skills dropped in categorized_skills
    const allProfileSkills = profile.skills || [];
    let categorizedCount = 0;
    const catSkillsFlat = [];
    for (const list of Object.values(pkg.categorized_skills || {})) {
      categorizedCount += list.length;
      catSkillsFlat.push(...list);
    }
    assert.equal(categorizedCount, allProfileSkills.length, `Persona ${pair.persona}: expected ${allProfileSkills.length} skills, found ${categorizedCount}`);

    // 3. ATS score calculation
    const atsReport = computeAtsScore({
      jobBrief,
      candidateProfile: profile,
      tailoredPackage: pkg,
      matchedKeyphrases: termMatches
    });

    assert.ok(atsReport.score >= 50, `ATS score for ${pair.persona} should be >= 50 on matching JD, got ${atsReport.score}`);
    assert.ok(atsReport.score_vs_ceiling >= 0.85, `score_vs_ceiling for ${pair.persona} should be >= 0.85, got ${atsReport.score_vs_ceiling}`);
    assert.ok(atsReport.matchable_ceiling >= atsReport.score, `Ceiling (${atsReport.matchable_ceiling}) should be >= score (${atsReport.score})`);
  }
});

test('Wave 6 Matrix - Mismatched cross-domain pairings correctly detect low/moderate fit and do not hallucinate', () => {
  const personas = loadPersonas();
  const nurse = personas['registered-nurse'];
  const sweJd = loadJd('01-software-engineer.json');

  const jobBrief = analyzeJobDescription(sweJd, { jobTitle: 'Senior Software Engineer', company: 'Google' });
  const termMatches = matchKeyphrases(jobBrief.keyphrases, nurse, { confirmedAdditions: [], acronyms: jobBrief.acronyms });

  const pkg = assembleDeterministicPackage({
    profile: nurse,
    jobBrief,
    termMatches,
    company: 'Google',
    targetRole: 'Senior Software Engineer',
    confirmedAdditions: []
  });

  // Nurse title cannot become "Senior Software Engineer" (title precedent guard)
  assert.equal(pkg.tailored_role_title, 'Staff Nurse - ICU');

  // Compute ATS score
  const atsReport = computeAtsScore({
    jobBrief,
    candidateProfile: nurse,
    tailoredPackage: pkg,
    matchedKeyphrases: termMatches
  });

  const fitLevel = deriveFitLevel(atsReport.score, { missingMustHaves: atsReport.missing });
  assert.equal(fitLevel, 'low', `Nurse applying for Senior Software Engineer must have low fit level, got ${fitLevel}`);

  // Validator still passes because nothing was fabricated!
  const valReport = validateTailored(pkg, {
    profile: nurse,
    company: 'Google',
    targetRole: 'Senior Software Engineer',
    confirmedAdditions: [],
    jobDescription: sweJd
  });

  assert.equal(valReport.valid, true, `Mismatched pairing must remain truth-locked: ${JSON.stringify(valReport.errors)}`);
});
