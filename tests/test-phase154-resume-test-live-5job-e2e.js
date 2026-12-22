'use strict';

/**
 * Phase 154 Wave 3 — Live Multi-Profession `profiles/Resume_test` 5-Job Scan -> Stop -> AI Skill Match
 * & Context-Aware Resume + Cover Letter Tailoring E2E Benchmark.
 *
 * Strictly isolated inside an ephemeral os.tmpdir() DATA_DIR sandbox (0-byte mutation on real data/ & .env).
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const RESUME_DIR = path.join(ROOT, 'profiles', 'Resume_test');
const REAL_DB = path.join(ROOT, 'data', 'tracking', 'jobs.db');
const REAL_PROFILE = path.join(ROOT, 'data', 'profiles', 'master-profile.json');
const REAL_SETTINGS = path.join(ROOT, 'data', 'config', 'settings.json');
const REAL_ENV = path.join(ROOT, '.env');

function sha256(p) {
  if (!fs.existsSync(p)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

// Load .env read-only so Gemini API keys & board creds are available in process.env
const { loadEnv } = require('../scripts/core/load-env');
if (typeof loadEnv === 'function') loadEnv();

// Create isolated sandbox BEFORE requiring engine modules so getDataDir() binds to sandbox
const SANDBOX_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p154-live5-'));
process.env.DATA_DIR = SANDBOX_ROOT;
process.env.JOBRYT_SANDBOX_MODE = '1';

// Copy ONLY Gemini API keys & board credentials read-only into sandbox settings so live AI & boards run authentically
const realSettingsObj = fs.existsSync(REAL_SETTINGS)
  ? JSON.parse(fs.readFileSync(REAL_SETTINGS, 'utf8'))
  : {};
const realKeysPool = realSettingsObj.api_keys || {};
const realGeminiKeys = Array.isArray(realKeysPool.gemini_keys) ? realKeysPool.gemini_keys : [];
if (!process.env.GEMINI_API_KEY) {
  const firstActive = realGeminiKeys.find(k => k && (k.key || k.apiKey) && k.enabled !== false && k.status !== 'invalid');
  if (firstActive) process.env.GEMINI_API_KEY = firstActive.key || firstActive.apiKey;
  else if (typeof realKeysPool.gemini === 'string' && realKeysPool.gemini.startsWith('AIza')) process.env.GEMINI_API_KEY = realKeysPool.gemini;
}

const { parseResume, extractDocxText } = require('../scripts/engine/resume-to-profile');
const { extractResumeLocallyFromText } = require('../scripts/engine/local-resume-extractor');
const { fetchLinkedIn, fetchUSAJobs, fetchReedUK, fetchGlobalRemoteFeeds, allFetchedJobs, setSearchContext } = require('../scripts/engine/fetch-all-boards');
const { fetchFullJobDescription, classifyJdCompleteness } = require('../scripts/engine/jd-fetcher');
const { buildDynamicScoringPrompt, callLlmWithWaterfall } = require('../scripts/engine/llm-provider');
const { runParseScore } = require('../scripts/engine/node-logic');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');
const { verifyFactualGrounding } = require('../scripts/engine/tailor-fact-verifier');
const { renderResumeDocx } = require('../scripts/engine/render-resume-docx');
const { renderResumePdf } = require('../scripts/engine/render-resume-pdf');
const { renderCoverLetterDocx, renderCoverLetterPdf } = require('../scripts/engine/render-cover-letter');
const { getEnabledBoardsForCountry } = require('../scripts/core/country-boards-registry');
const jobsDb = require('../scripts/core/jobs-db');

const DEFAULT_COHORT = [
  { file: '01_US_Raleigh_ICU_Registered_Nurse_Hannah_Miller.docx', country: 'US', city: 'Raleigh, NC, United States', family: 'Healthcare / ICU Nursing' },
  { file: '02_UK_Manchester_Corporate_Finance_Associate_Oliver_Bennett.docx', country: 'UK', city: 'Manchester, United Kingdom', family: 'Finance & Banking' },
  { file: '06_FR_Lyon_Pharma_QA_Specialist_Camille_Laurent.docx', country: 'FR', city: 'Lyon, France', family: 'Pharma QA / Biotech' },
  { file: '08_NL_Rotterdam_Maritime_Supply_Chain_Daan_van_Dijk.docx', country: 'NL', city: 'Rotterdam, Netherlands', family: 'Maritime Supply Chain' },
  { file: '16_AT_Graz_Hotel_Operations_Manager_Sophie_Gruber.docx', country: 'AT', city: 'Graz, Austria', family: 'Hospitality / Hotel Ops' },
  { file: '07_IN_Pune_FullStack_Software_Engineer_Rohan_Kulkarni.docx', country: 'IN', city: 'Pune, India', family: 'Software Engineering' }
];

const BANNED_NOISE_RE = /^(?:[·•‣▪◦]\s*|don$|where$|january$|february$|march$|april$|may$|june$|july$|august$|september$|october$|november$|december$|internet$|pipelines$|university degree$|soap\)db|continuously monitor$|rapidly diagnose$|.*\b\d{1,3}\s*%$)/i;

function resetSandboxForPersona(persona) {
  try { if (typeof jobsDb.closeDb === 'function') jobsDb.closeDb(); } catch (_) { }
  for (const sub of ['tracking', 'profiles', 'config', 'tailored', 'cache']) {
    const dir = path.join(SANDBOX_ROOT, sub);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { }
    fs.mkdirSync(dir, { recursive: true });
  }
  const sandboxSettings = {
    ...realSettingsObj,
    api_keys: realKeysPool,
    country_scope: persona.country,
    locations: [persona.city],
    score_threshold: 50,
    job_freshness_hours: 168
  };
  fs.writeFileSync(path.join(SANDBOX_ROOT, 'config', 'settings.json'), JSON.stringify(sandboxSettings, null, 2));
  return sandboxSettings;
}

async function runPersonaE2E(persona) {
  const resumePath = path.join(RESUME_DIR, persona.file);
  assert.ok(fs.existsSync(resumePath), `Missing resume fixture: ${resumePath}`);

  const sandboxSettings = resetSandboxForPersona(persona);
  const report = {
    file: persona.file,
    family: persona.family,
    country: persona.country,
    city: persona.city,
    parsed: {},
    scan: { retrievedRaw: 0, scoredTarget: 5, stoppedEarlyAt: 0, jobs: [] },
    tailoring: null,
    issues: []
  };

  // Stage 1: Parse real .docx resume into Master Profile (with local fallback on transient DNS/network errors)
  console.log(`\n━━━ [${persona.family}] ${persona.file} (${persona.country}) ━━━`);
  let profile;
  try {
    profile = await parseResume(resumePath, { skipLlm: false });
  } catch (parseErr) {
    report.issues.push(`parseResume LLM error (${parseErr.message}) — fell back to local-resume-extractor`);
    const rawText = await extractDocxText(fs.readFileSync(resumePath));
    profile = extractResumeLocallyFromText(rawText);
  }
  assert.ok(profile && profile.name, 'Parsed profile must have name');
  const flatSkills = [
    ...(Array.isArray(profile.skills) ? profile.skills : []),
    ...((Array.isArray(profile.skills_categorized) ? profile.skills_categorized : []).flatMap(c => c.items || c.skills || []))
  ].map(s => (typeof s === 'string' ? s : (s?.name || ''))).filter(Boolean);
  const currentRole = profile.current_role || (Array.isArray(profile.experience) && profile.experience[0] ? (profile.experience[0].title || profile.experience[0].role || '') : '');
  const targetRoles = Array.isArray(profile.target_titles) && profile.target_titles.length > 0
    ? profile.target_titles.slice(0, 2)
    : [currentRole || persona.family.split('/')[0].trim()];

  profile.current_role = currentRole;
  profile.locations = [persona.city];
  profile.country_scope = persona.country;
  fs.writeFileSync(path.join(SANDBOX_ROOT, 'profiles', 'master-profile.json'), JSON.stringify(profile, null, 2));

  report.parsed = {
    name: profile.name,
    currentRole,
    targetRoles,
    skillsCount: new Set(flatSkills.map(s => s.toLowerCase())).size,
    experienceCount: Array.isArray(profile.experience) ? profile.experience.length : 0,
    certificationsCount: Array.isArray(profile.certifications) ? profile.certifications.length : 0
  };
  console.log(`  [1/4] Parsed: ${profile.name} | Role: "${currentRole}" | Skills: ${report.parsed.skillsCount} | Targets: ${JSON.stringify(targetRoles)}`);

  // Stage 2: Live Targeted Multi-Board Quick Scan -> STOP IMMEDIATELY Once 5 Live Jobs Are Retrieved
  let rawJobs = [];
  const primaryRole = targetRoles[0];
  const shortCity = persona.city.split(',')[0].trim();
  allFetchedJobs.length = 0;
  setSearchContext({
    target_roles: targetRoles,
    locations: [persona.city],
    country_scope: persona.country,
    job_freshness_hours: 168
  });

  const collectFromFetchedBuffer = (maybeArr) => {
    const src = [...(Array.isArray(maybeArr) ? maybeArr : []), ...allFetchedJobs];
    for (const j of src) {
      if (rawJobs.length >= 5) break;
      if (!j || !j.title) continue;
      if (rawJobs.some(x => x.id === j.id || (x.title === j.title && x.company === j.company))) continue;
      rawJobs.push(j);
    }
    allFetchedJobs.length = 0;
  };

  try {
    const liJobs = await Promise.race([
      fetchLinkedIn(primaryRole, persona.city, { maxPages: 1, maxJobs: 5, countryScope: persona.country }),
      new Promise(r => setTimeout(() => r([]), 18000))
    ]);
    collectFromFetchedBuffer(liJobs);
  } catch (err) {
    report.issues.push(`LinkedIn fetch warning: ${err.message}`);
  }

  if (rawJobs.length < 5 && persona.country === 'US' && typeof fetchUSAJobs === 'function') {
    try {
      const usaJobs = await Promise.race([
        fetchUSAJobs(primaryRole, shortCity),
        new Promise(r => setTimeout(() => r([]), 12000))
      ]);
      collectFromFetchedBuffer(usaJobs);
    } catch (_) { }
  }
  if (rawJobs.length < 5 && persona.country === 'UK' && typeof fetchReedUK === 'function') {
    try {
      const reedJobs = await Promise.race([
        fetchReedUK(primaryRole, shortCity),
        new Promise(r => setTimeout(() => r([]), 12000))
      ]);
      collectFromFetchedBuffer(reedJobs);
    } catch (_) { }
  }
  if (rawJobs.length < 5 && targetRoles[1]) {
    try {
      const liJobs2 = await Promise.race([
        fetchLinkedIn(targetRoles[1], persona.city, { maxPages: 1, maxJobs: 5, countryScope: persona.country }),
        new Promise(r => setTimeout(() => r([]), 18000))
      ]);
      collectFromFetchedBuffer(liJobs2);
    } catch (_) { }
  }
  if (rawJobs.length < 5 && typeof fetchGlobalRemoteFeeds === 'function') {
    try {
      const remoteJobs = await Promise.race([
        fetchGlobalRemoteFeeds(primaryRole),
        new Promise(r => setTimeout(() => r([]), 12000))
      ]);
      collectFromFetchedBuffer(remoteJobs);
    } catch (_) { }
  }

  report.scan.retrievedRaw = rawJobs.length;
  console.log(`  [2/4] Live targeted scan stopped cleanly at ${rawJobs.length}/5 jobs`);

  // Hydrate & AI-score up to 5 live jobs, then STOP immediately
  const scoredJobs = [];
  for (const job of rawJobs) {
    if (scoredJobs.length >= 5) {
      break;
    }
    const copy = { ...job };
    let desc = String(copy.description || copy.snippet || '').trim();
    if (desc.length < 700 && copy.job_url) {
      try {
        const hyd = await fetchFullJobDescription(copy.job_url, { timeoutMs: 7000 });
        if (hyd && hyd.description && hyd.description.length > desc.length) {
          desc = hyd.description;
          copy.description = desc;
        }
      } catch (_) { }
    }
    copy.jd_completeness = classifyJdCompleteness(desc, false);

    // Live Gemini AI scoring & skill extraction
    let scored;
    try {
      const prompt = buildDynamicScoringPrompt(copy, profile, sandboxSettings);
      const llmResp = await callLlmWithWaterfall(prompt.systemPrompt, prompt.userPrompt, {
        temperature: 0.1,
        timeoutMs: 16000,
        maxTotalMs: 22000
      });
      scored = runParseScore(llmResp?.text || '', copy, profile, sandboxSettings);
    } catch (err) {
      scored = runParseScore({ ...copy, llm_failed: true, heuristic_reason: err.message }, profile, sandboxSettings);
      report.issues.push(`LLM score fallback on "${copy.title}": ${err.message}`);
    }
    scoredJobs.push(scored);
  }
  report.scan.stoppedEarlyAt = scoredJobs.length;

  // Stage 3: Audit AI Skill Extraction & Resume Matching Across the 5 Retrieved Jobs
  for (const sj of scoredJobs) {
    const reqSkills = Array.isArray(sj.required_skills) ? sj.required_skills : [];
    const prefSkills = Array.isArray(sj.preferred_skills) ? sj.preferred_skills : [];
    const matched = Array.isArray(sj.key_matched_skills) ? sj.key_matched_skills : [];
    const supported = Array.isArray(sj.supported_by_resume) ? sj.supported_by_resume : [];
    const missing = Array.isArray(sj.missing_skills) ? sj.missing_skills : [];
    const allTerms = [...new Set([...reqSkills, ...prefSkills, ...matched, ...supported, ...missing])];
    const noiseHits = allTerms.filter(t => BANNED_NOISE_RE.test(t));

    // Check mutual exclusivity between matched and missing
    const matchedLow = new Set(matched.map(s => s.toLowerCase()));
    const overlap = missing.filter(s => matchedLow.has(s.toLowerCase()));

    if (noiseHits.length > 0) {
      report.issues.push(`Noise leaked on "${sj.title}": ${JSON.stringify(noiseHits)}`);
    }
    if (overlap.length > 0) {
      report.issues.push(`Matched/Missing overlap on "${sj.title}": ${JSON.stringify(overlap)}`);
    }

    report.scan.jobs.push({
      title: sj.title || '',
      company: sj.company || '',
      source: sj.source || '',
      score: sj.score ?? 0,
      jdCompleteness: sj.jd_completeness || 'unknown',
      skillSource: sj._skill_source || 'heuristic',
      requiredCount: reqSkills.length,
      preferredCount: prefSkills.length,
      matchedCount: matched.length,
      supportedCount: supported.length,
      missingCount: missing.length,
      noiseCount: noiseHits.length,
      sampleRequired: reqSkills.slice(0, 6),
      sampleMatched: matched.slice(0, 5),
      sampleMissing: missing.slice(0, 5)
    });
  }
  console.log(`  [3/4] Audited ${scoredJobs.length} live jobs | AI-first (llm_v1): ${report.scan.jobs.filter(j => j.skillSource === 'llm_v1').length}/${scoredJobs.length} | Noise leaks: ${report.scan.jobs.reduce((s, j) => s + j.noiseCount, 0)}`);

  // Stage 4: Context-Aware Resume & Cover Letter Tailoring Audit on Top Retrieved Job
  const bestJob = [...scoredJobs].sort((a, b) => (Number(b.score || 0) - Number(a.score || 0)))[0];
  if (bestJob) {
    const drafted = await draftTailoredApplication(profile, bestJob, {
      tone: 'professional',
      tailoringDepth: 'standard',
      skipLlm: false,
      maxTotalMs: 22000,
      timeoutMs: 12000
    });
    const verified = verifyFactualGrounding(drafted, profile, { company: bestJob.company });
    const finalApp = verified.repaired;

    const outDir = path.join(SANDBOX_ROOT, 'tailored', `p_${persona.country}`);
    fs.mkdirSync(outDir, { recursive: true });
    const rDocx = path.join(outDir, 'resume.docx');
    const rPdf = path.join(outDir, 'resume.pdf');
    const cDocx = path.join(outDir, 'cover.docx');
    const cPdf = path.join(outDir, 'cover.pdf');

    await Promise.all([
      renderResumeDocx({ profile, targetRole: finalApp.targetRole, tailoredSummary: finalApp.tailoredSummary, categorizedSkills: finalApp.categorizedSkills, tailoredExperience: finalApp.tailoredExperience, outputPath: rDocx }),
      renderResumePdf({ profile, targetRole: finalApp.targetRole, tailoredSummary: finalApp.tailoredSummary, categorizedSkills: finalApp.categorizedSkills, tailoredExperience: finalApp.tailoredExperience, outputPath: rPdf }),
      renderCoverLetterDocx({ profile, coverLetterText: finalApp.coverLetter, companyName: bestJob.company, roleTitle: bestJob.title, outputPath: cDocx }),
      renderCoverLetterPdf({ profile, coverLetterText: finalApp.coverLetter, companyName: bestJob.company, roleTitle: bestJob.title, outputPath: cPdf })
    ]);

    const summaryWords = String(finalApp.tailoredSummary || '').split(/\s+/).filter(Boolean).length;
    const coverText = String(finalApp.coverLetter || '');
    const coverMentionsCompany = bestJob.company ? coverText.toLowerCase().includes(bestJob.company.toLowerCase().slice(0, 6)) : true;
    const artifactsValid = [rDocx, rPdf, cDocx, cPdf].every(p => fs.existsSync(p) && fs.statSync(p).size > 800);

    report.tailoring = {
      jobTitle: bestJob.title,
      company: bestJob.company,
      targetRoleRendered: finalApp.targetRole,
      summaryMode: drafted.sectionStatus?.summary?.mode || 'deterministic',
      coverMode: drafted.sectionStatus?.coverLetter?.mode || 'deterministic',
      summaryWords,
      summaryPreview: String(finalApp.tailoredSummary || '').slice(0, 220),
      coverMentionsCompany,
      coverPreview: coverText.slice(0, 220).replace(/\s+/g, ' '),
      truthCheckPassed: Boolean(verified.passed ?? verified.valid ?? (verified.violations || []).length === 0),
      truthViolations: Array.isArray(verified.violations) ? verified.violations : [],
      roleDivergenceWarning: drafted.roleDivergenceWarning || null,
      artifactsValid
    };
    console.log(`  [4/4] Tailored "${bestJob.title}" @ "${bestJob.company}" | TruthGate: ${report.tailoring.truthCheckPassed} | Summary: ${summaryWords}w (${report.tailoring.summaryMode}) | CoverMentionsCo: ${coverMentionsCompany} | DOCX/PDF: ${artifactsValid}`);
  } else {
    report.issues.push('No live jobs returned from boards for this country/role within 35s window.');
  }

  return report;
}

async function main() {
  const beforeHashes = {
    db: sha256(REAL_DB),
    profile: sha256(REAL_PROFILE),
    settings: sha256(REAL_SETTINGS),
    env: sha256(REAL_ENV)
  };

  const results = [];
  try {
    for (const persona of DEFAULT_COHORT) {
      const r = await runPersonaE2E(persona);
      results.push(r);
    }
  } finally {
    try { if (typeof jobsDb.closeDb === 'function') jobsDb.closeDb(); } catch (_) { }
    try { fs.rmSync(SANDBOX_ROOT, { recursive: true, force: true }); } catch (_) { }
  }

  const afterHashes = {
    db: sha256(REAL_DB),
    profile: sha256(REAL_PROFILE),
    settings: sha256(REAL_SETTINGS),
    env: sha256(REAL_ENV)
  };
  assert.deepEqual(afterHashes, beforeHashes, 'CRITICAL: Real production data/ or .env was mutated!');

  const outJsonPath = process.env.E2E_OUT_JSON
    ? path.resolve(ROOT, process.env.E2E_OUT_JSON)
    : path.join(ROOT, '.planning', 'phases', '154', '154-live-5job-results.json');
  fs.mkdirSync(path.dirname(outJsonPath), { recursive: true });
  fs.writeFileSync(outJsonPath, JSON.stringify({ generatedAt: new Date().toISOString(), realDataIntegrityVerified: true, results }, null, 2));
  console.log(`\n✅ Wave 3 Live 5-Job Multi-Profession E2E Complete! Saved results to ${outJsonPath}`);
}

main().catch(err => {
  console.error('❌ Wave 3 E2E failed:', err);
  try { fs.rmSync(SANDBOX_ROOT, { recursive: true, force: true }); } catch (_) { }
  process.exit(1);
});
