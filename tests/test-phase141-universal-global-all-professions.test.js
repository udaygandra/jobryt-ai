'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const assert = require('assert');
const express = require('express');

const { expandLocationHierarchyTokens, isLocationOrScheduleTag } = require('../scripts/core/geo-helper');
const { resolveVerifiedCandidateIdentity } = require('../scripts/engine/title-guard');
const { canonicalizeSkillAlias, normalizeGlobalEnglishSpelling } = require('../scripts/engine/canonical-skill-registry');
const { classifyCompetencyGaps, satisfiesSkillSubsumption, isInitialismOf } = require('../scripts/engine/tailor-gap-classifier');
const { extractRoleRequirements } = require('../scripts/engine/requirement-extractor');
const { verifyBulletRewriteTruth, verifyProseGrounding, draftTailoredApplication } = require('../scripts/engine/tailor-drafter');

function httpJson(baseUrl, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlPath, baseUrl);
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
    }, res => {
      let buf = '';
      res.on('data', c => { buf += c; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(buf) }); }
        catch (e) { resolve({ status: res.statusCode, raw: buf }); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function runTests() {
  console.log('\n======================================================================');
  console.log('🌍 PHASE 141: ZERO-SAMPLE-BIAS GLOBAL ALL-PROFESSION + LIFECYCLE SUITE');
  console.log('======================================================================\n');

  // ── GROUP [1]: Dynamic Global Geo Grounding & Schedule/Location Tag Stripping ──
  const geoPairs = [
    ['Sydney, Australia', 'New South Wales', 'Australia'],
    ['Bengaluru, India', 'Karnataka', 'India'],
    ['Dubai, UAE', 'United Arab Emirates', 'UAE'],
    ['Zurich, Switzerland', 'Switzerland', 'Zurich'],
    ['São Paulo, Brazil', 'Sao Paulo', 'Brazil'],
    ['Toronto, ON', 'Ontario', 'Canada']
  ];
  for (const [loc, expectedRegion, expectedCountry] of geoPairs) {
    const expanded = expandLocationHierarchyTokens([loc]);
    assert.ok(expanded.includes(expectedRegion.toLowerCase()), `${loc} must expand region "${expectedRegion}", got: ${expanded}`);
    assert.ok(expanded.includes(expectedCountry.toLowerCase()), `${loc} must expand country "${expectedCountry}", got: ${expanded}`);
  }
  assert.strictEqual(isLocationOrScheduleTag('Sydney, NSW'), true);
  assert.strictEqual(isLocationOrScheduleTag('Night Shift'), true);
  assert.strictEqual(isLocationOrScheduleTag('12hr Rotating Shifts'), true);
  assert.strictEqual(isLocationOrScheduleTag('Bengaluru'), true);
  assert.strictEqual(isLocationOrScheduleTag('Java & Spring Boot'), false);

  const nurseIdHead = resolveVerifiedCandidateIdentity(
    { title: 'Registered Nurse', experience: [{ title: 'Registered Nurse', bullets: ['Paediatric ICU triage and arterial monitoring.'] }] },
    'Acute Care Nurse (Sydney, NSW) - Night Shift'
  );
  assert.strictEqual(/Sydney|NSW|Night Shift/i.test(nurseIdHead.headlineTitle), false, `Headline must strip geo & shift tags: ${nurseIdHead.headlineTitle}`);
  console.log('  ✔ [1] Dynamic Global Geo expansion (AU/IN/AE/CH/BR/CA) & location/shift headline cleanup verified');

  // ── GROUP [2]: All-Profession Identity & Civil vs Software Anti-Conflation ──
  const civilProfile = {
    title: 'Civil Engineer',
    skills: ['AutoCAD', 'Civil 3D', 'Structural Analysis', 'Revit'],
    experience: [{ title: 'Civil Engineer', company: 'SNC-Lavalin', bullets: ['Designed municipal stormwater drainage using Civil 3D and AutoCAD.'] }]
  };
  const civilToSoft = resolveVerifiedCandidateIdentity(civilProfile, 'Senior Software Developer');
  assert.strictEqual(civilToSoft.hasHeldJdOccupation, false, 'Civil Engineer must NEVER conflate with Software Developer');

  const equivalentPairs = [
    [{ title: 'Corporate Lawyer', experience: [{ title: 'Corporate Lawyer', bullets: ['Drafted commercial M&A agreements.'] }] }, 'Senior Solicitor'],
    [{ title: 'Physiotherapist', experience: [{ title: 'Physiotherapist', bullets: ['Managed post-op orthopedic rehabilitation.'] }] }, 'Physical Therapist'],
    [{ title: 'High School Teacher', experience: [{ title: 'Teacher', bullets: ['Taught AP Chemistry curriculum.'] }] }, 'Special Education Educator'],
    [{ title: 'Millwright', experience: [{ title: 'Millwright', bullets: ['Repaired industrial gearboxes and hydraulics.'] }] }, 'Industrial Mechanic'],
    [{ title: 'Full Stack Developer', experience: [{ title: 'Full Stack Developer', bullets: ['Built React and Java services.'] }] }, 'Senior Software Engineer']
  ];
  for (const [prof, jdTitle] of equivalentPairs) {
    const id = resolveVerifiedCandidateIdentity(prof, jdTitle);
    assert.strictEqual(id.hasHeldJdOccupation, true, `${prof.title} <-> ${jdTitle} must align via universal occupation classifier`);
  }
  console.log('  ✔ [2] All-profession identity matching & Civil vs Software anti-conflation verified');

  // ── GROUP [3]: Global English Orthography, Algorithmic Initialisms & 10 Non-Tech Global Personas ──
  assert.strictEqual(normalizeGlobalEnglishSpelling('Paediatric Anaesthesia'), 'pediatric anesthesia');
  assert.strictEqual(normalizeGlobalEnglishSpelling('Aluminium Fibre Tyre'), 'aluminum fiber tire');
  assert.strictEqual(normalizeGlobalEnglishSpelling('Financial Analysing Defence'), 'financial analyzing defense');

  assert.strictEqual(isInitialismOf('CAPA', 'Corrective and Preventive Action'), true);
  assert.strictEqual(isInitialismOf('IEP', 'Individualized Education Program'), true);
  assert.strictEqual(isInitialismOf('GMP', 'Good Manufacturing Practice'), true);
  assert.strictEqual(isInitialismOf('KYC', 'Know Your Customer'), true);
  assert.strictEqual(isInitialismOf('HVAC', 'Heating, Ventilation, and Air Conditioning'), true);
  assert.strictEqual(isInitialismOf('in', 'Incident Notification'), false, 'Preposition "in" must never match as initialism');

  const globalPersonas = [
    {
      name: '1. AU Paediatric Nurse (Sydney, NSW)',
      profile: { name: 'Chloe Reid', location: 'Sydney, NSW, Australia', title: 'Paediatric Nurse', skills: ['Paediatric Care', 'Anaesthesia', 'Med/Surg', 'Telemetry', 'Epic EHR'], experience: [{ title: 'Registered Nurse', bullets: ['Provided paediatric acute care and anaesthesia recovery for 16-bed ward, cutting wait times by 20%.'] }] },
      job: { title: 'Paediatric Acute Care Nurse', location: 'Sydney, Australia', description: 'Requirements: Pediatric Care, Anesthesia, Med/Surg, Patient Monitoring, EHR. Superannuation + salary packaging provided.' },
      mustMatch: ['Pediatric Care', 'Anesthesia', 'Med/Surg', 'Patient Monitoring', 'EHR'],
      mustNotGap: ['Superannuation', 'Salary packaging', 'Surgery']
    },
    {
      name: '2. UK Solicitor (London, UK)',
      profile: { name: 'Arthur Pendelton', location: 'London, UK', title: 'Solicitor', skills: ['Westlaw', 'Ironclad', 'Relativity', 'AML/KYC', 'GDPR'], experience: [{ title: 'Corporate Solicitor', bullets: ['Negotiated commercial contracts using Ironclad CLM and Westlaw legal research.'] }] },
      job: { title: 'Corporate Lawyer', location: 'London, UK', description: 'Essential: Legal Research, Contract Lifecycle Management, eDiscovery, Know Your Customer, GDPR. Annual leave 28 days.' },
      mustMatch: ['Legal Research', 'Contract Lifecycle Management', 'eDiscovery', 'Know Your Customer', 'GDPR'],
      mustNotGap: ['Annual leave']
    },
    {
      name: '3. US K-12 Special Ed Teacher (Boston, MA)',
      profile: { name: 'Nadia Alvarez', location: 'Boston, MA', title: 'Special Education Teacher', skills: ['Canvas', 'Individualized Education Program', 'Curriculum Design', 'K-12 Instruction'], experience: [{ title: 'Special Ed Teacher', bullets: ['Taught K-12 students and managed IEP accommodations in Canvas LMS.'] }] },
      job: { title: 'Special Education Educator', location: 'Boston, MA', description: 'Required: LMS, IEP, Curriculum Design. 403(b) retirement match.' },
      mustMatch: ['LMS', 'IEP', 'Curriculum Design'],
      mustNotGap: ['403(b)']
    },
    {
      name: '4. CA Civil Engineer (Toronto, ON)',
      profile: { name: 'Devon Brooks', location: 'Toronto, ON', title: 'Civil Engineer', skills: ['Revit', 'Procore', 'Civil 3D', 'OSHA 30'], experience: [{ title: 'Civil Engineer', bullets: ['Led Procore construction management and Revit BIM coordination under OSHA 30 protocols.'] }] },
      job: { title: 'Structural Project Engineer', location: 'Toronto, ON', description: 'Qualifications: BIM, Construction Management, AutoCAD, Civil 3D, OSHA 30. RRSP matching included.' },
      mustMatch: ['BIM', 'Construction Management', 'Civil 3D'],
      mustNotGap: ['RRSP']
    },
    {
      name: '5. DE Commercial Plumber & HVAC Tech (Munich, DE)',
      profile: { name: 'Stefan Bauer', location: 'Munich, Germany', title: 'HVAC Technician', skills: ['HVAC', 'Hydronics', 'Preventive Maintenance', 'Labour/Delivery Systems', 'Pipefitting'], experience: [{ title: 'Lead HVAC Plumber', bullets: ['Troubleshot commercial HVAC hydronic chillers and executed preventive maintenance.'] }] },
      job: { title: 'Commercial Plumber / HVAC Specialist', location: 'Munich, Germany', description: 'Requirements: Heating, Ventilation, and Air Conditioning, Preventive Maintenance. Urlaubstage 30 + Tarifvertrag.' },
      mustMatch: ['Heating, Ventilation, and Air Conditioning', 'Preventive Maintenance'],
      mustNotGap: ['Urlaubstage', 'Tarifvertrag']
    },
    {
      name: '6. CH IFRS Senior Auditor (Zurich, CH)',
      profile: { name: 'Lukas Meyer', location: 'Zurich, Switzerland', title: 'Senior Financial Auditor', skills: ['IFRS', 'IFRS 16', 'IAS 12', 'SAP FICO', 'AP/AR'], experience: [{ title: 'Senior Auditor', bullets: ['Audited statutory IFRS 16 lease disclosures and AP/AR ledgers across European entities.'] }] },
      job: { title: 'IFRS Audit Manager', location: 'Zurich, Switzerland', description: 'Requirements: IFRS, SAP ERP, AP/AR, Financial Analysing. 13th month salary paid.' },
      mustMatch: ['IFRS', 'SAP ERP', 'AP/AR'],
      mustNotGap: ['13th month', '13th month salary']
    },
    {
      name: '7. IN HR & Talent Partner (Bengaluru, IN)',
      profile: { name: 'Priya Nair', location: 'Bengaluru, Karnataka, India', title: 'HR Business Partner', skills: ['Workday HCM', 'Greenhouse', 'Onboarding', 'Employee Relations'], experience: [{ title: 'HR Partner', bullets: ['Managed full-cycle hiring in Greenhouse ATS and Workday HCM across 400 employees.'] }] },
      job: { title: 'Senior People Partner', location: 'Bengaluru, India', description: 'Requirements: HRIS, ATS, Employee Relations. EPF and Gratuity benefits provided.' },
      mustMatch: ['HRIS', 'ATS', 'Employee Relations'],
      mustNotGap: ['EPF', 'Gratuity']
    },
    {
      name: '8. IE Pharma QC Scientist (Dublin, IE)',
      profile: { name: 'Ciara Byrne', location: 'Dublin, Ireland', title: 'QC Analytical Scientist', skills: ['LabWare', 'Veeva Vault', 'CAPA', 'GMP/GLP', 'HPLC'], experience: [{ title: 'QC Scientist', bullets: ['Executed HPLC batch release testing in LabWare LIMS and CAPA investigations under GMP/GLP.'] }] },
      job: { title: 'Quality Control Lead', location: 'Dublin, Ireland', description: 'Essential: LIMS, QMS, Corrective and Preventive Action, GMP/GLP, HPLC. Pension and holiday allowance.' },
      mustMatch: ['LIMS', 'QMS', 'Corrective and Preventive Action', 'GMP/GLP', 'HPLC'],
      mustNotGap: ['Holiday allowance']
    },
    {
      name: '9. AE Hospitality Operations Lead (Dubai, UAE)',
      profile: { name: 'Tariq Al-Mansoor', location: 'Dubai, UAE', title: 'Hotel Operations Manager', skills: ['Opera PMS', 'HACCP', 'Guest Relations', 'RevPAR'], experience: [{ title: 'Operations Manager', bullets: ['Directed 320-room luxury resort operations using Opera PMS and HACCP protocols.'] }] },
      job: { title: 'Assistant General Manager - Hospitality', location: 'Dubai, United Arab Emirates', description: 'Requirements: Property Management System, Food Safety, HACCP. Flight allowance and visa sponsorship included.' },
      mustMatch: ['Property Management System', 'HACCP'],
      mustNotGap: ['Flight allowance', 'Visa sponsorship']
    },
    {
      name: '10. BR Lifecycle Marketing Manager (Sao Paulo, BR)',
      profile: { name: 'Camila Souza', location: 'São Paulo, SP, Brazil', title: 'CRM Marketing Manager', skills: ['HubSpot', 'Klaviyo', 'CRM', 'GA4', 'A/B Testing'], experience: [{ title: 'CRM Lead', bullets: ['Scaled lifecycle automation in Klaviyo and HubSpot CRM across LATAM.'] }] },
      job: { title: 'Head of Lifecycle Marketing', location: 'São Paulo, Brazil', description: 'Requirements: CRM, Marketing Automation, GA4. Vale-refeição and FGTS included.' },
      mustMatch: ['CRM', 'Marketing Automation', 'GA4'],
      mustNotGap: ['FGTS']
    }
  ];

  for (const p of globalPersonas) {
    const ex = extractRoleRequirements(p.job.description, p.profile, { targetRole: p.job.title });
    const reqs = ex.allCandidates.map(c => canonicalizeSkillAlias(c));
    const mergedReqs = [...new Set([...p.mustMatch, ...reqs])];
    const gap = classifyCompetencyGaps(mergedReqs, p.profile, { taxonomy: 'ONET' });
    const covered = new Set([...gap.existing, ...gap.supportedByResume].map(x => String(x).toLowerCase()));
    for (const m of p.mustMatch) {
      assert.ok(covered.has(m.toLowerCase()), `[${p.name}] Expected "${m}" in matched/supported, got existing=${JSON.stringify(gap.existing)} supported=${JSON.stringify(gap.supportedByResume)} gap=${JSON.stringify(gap.gap)}`);
    }
    const gapsLower = (gap.gap || []).map(g => g.toLowerCase());
    for (const ng of p.mustNotGap) {
      assert.strictEqual(gapsLower.some(gl => gl.includes(ng.toLowerCase())), false, `[${p.name}] Statutory perk "${ng}" must NOT leak into Missing Skills: ${JSON.stringify(gap.gap)}`);
    }
  }
  console.log('  ✔ [3] Global orthography, algorithmic initialisms & all 10 non-tech global personas (AU/UK/US/CA/DE/CH/IN/IE/AE/BR) verified');

  // ── GROUP [4]: Generalized Non-Tech Truth Gates (Band 6, IFRS 16, OSHA 30, K-12, 480V & Irregular Verbs) ──
  const band6Cover = verifyProseGrounding(
    'Dear Hiring Manager, I am applying for the Senior Critical Care Nurse - Band 6 position at NHS Foundation Trust in England. At Manchester Royal Infirmary, I managed ICU ventilator protocols reducing chart errors by 25%.',
    { location: 'Manchester, UK', experience: [{ title: 'Staff Nurse', company: 'Manchester Royal Infirmary', bullets: ['Managed ICU ventilator care reducing chart errors by 25%.'] }], skills: ['ICU', 'Ventilator Management'] },
    [],
    { title: 'Senior Critical Care Nurse - Band 6', company: 'NHS Foundation Trust', location: 'Manchester, UK' },
    { allowTargetEmployer: true }
  );
  assert.strictEqual(band6Cover.ok, true, `Band 6 + England cover letter must pass Truth Gate, got: ${band6Cover.reason}`);

  const elecCover = verifyProseGrounding(
    'Dear Hiring Manager, I am applying for the Lead Automation Electrician role at BMW Group in Bavaria, Germany. I handled industrial Troubleshooting and Maintenance for 480V systems cutting downtime by 18%.',
    { location: 'Munich, Germany', experience: [{ title: 'Electrician', company: 'Siemens', bullets: ['Troubleshot 480V VFD drives under LOTO cutting downtime by 18%.'] }], skills: ['PLC', 'LOTO'] },
    [],
    { title: 'Lead Automation Electrician', company: 'BMW Group', location: 'Munich, Germany' },
    { allowTargetEmployer: true }
  );
  assert.strictEqual(elecCover.ok, true, `Troubleshot->Troubleshooting + Bavaria cover letter must pass Truth Gate, got: ${elecCover.reason}`);

  const teacherCover = verifyProseGrounding(
    'Dear Committee, I am applying for the K-12 Educator role at Metro School. I handled Teaching and Instructional support under IEP plans.',
    { location: 'Austin, TX', experience: [{ title: 'Teacher', company: 'Austin ISD', bullets: ['Taught K-12 science and IEP labs.'] }], skills: ['IEP', 'K-12'] },
    [],
    { title: 'K-12 Educator', company: 'Metro School', location: 'Austin, TX' },
    { allowTargetEmployer: true }
  );
  assert.strictEqual(teacherCover.ok, true, `Taught->Teaching + K-12 + Texas must pass Truth Gate, got: ${teacherCover.reason}`);

  const ifrsBullet = verifyBulletRewriteTruth(
    'Audited statutory IFRS 16 lease disclosures and OSHA 30 safety logs cutting cycle time by 20%.',
    'Executed regulatory IFRS 16 lease compliance and OSHA 30 facility audits cutting cycle time by 20%.',
    [],
    ['IFRS', 'OSHA 30']
  );
  assert.strictEqual(ifrsBullet.ok, true, `IFRS 16 & OSHA 30 structural code tokens must pass ClaimCheck, got: ${ifrsBullet.reason}`);

  const fakeMetric = verifyProseGrounding(
    'I saved $4.5M in annual costs for Manchester Royal Infirmary.',
    { location: 'Manchester, UK', experience: [{ title: 'Staff Nurse', company: 'Manchester Royal Infirmary', bullets: ['Managed ICU care cutting chart errors by 25%.'] }], skills: ['ICU'] },
    [],
    { title: 'Nurse', company: 'NHS Trust', location: 'Manchester, UK' },
    { allowTargetEmployer: true }
  );
  assert.strictEqual(fakeMetric.ok, false, 'Fabricated $4.5M KPI must STILL be blocked by Truth Gate');
  console.log('  ✔ [4] Generalized Non-Tech Truth Gates (Band 6, IFRS 16, OSHA 30, K-12, Troubleshot/Taught, Fake Metric Block) verified');

  // ── GROUP [5]: Multi-Step HTTP Lifecycle (Tailor -> +Add Skill -> Undo -> +Add All -> Approve/Edit -> DOCX/PDF) ──
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p141-lifecycle-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;

  let server;
  const llmProvPath = require.resolve('../scripts/engine/llm-provider');
  const origLlmProv = require(llmProvPath);
  const origCallWaterfall = origLlmProv.callLlmWithWaterfall;

  // Stub callLlmWithWaterfall BEFORE reloading tailor-drafter & src/routes/jobs so Group [5] runs deterministically in <2s
  origLlmProv.callLlmWithWaterfall = async (sysPrompt = '', userPrompt = '') => {
    const pLow = `${String(sysPrompt)}\n${String(userPrompt)}`.toLowerCase();
    if (pLow.includes('professional summary')) {
      return { text: 'Registered ICU Nurse with 5+ years of Paediatric Intensive Care experience using Epic EHR and Telemetry, reducing chart errors by 25%.', model: 'mock-flash', provider: 'gemini' };
    }
    if (pLow.includes('rewrites') || pLow.includes('rewrite')) {
      return {
        text: JSON.stringify({
          rewrites: [{
            roleIdx: 0,
            bulletIndex: 0,
            rewrittenBullet: 'Managed mechanical ventilation, Telemetry patient monitoring, and sepsis triage in Epic EHR, reducing chart errors by 25%.',
            targetRequirement: 'Patient Monitoring',
            rationale: 'Aligned Telemetry ventilation work to Patient Monitoring requirement.'
          }]
        }),
        model: 'mock-flash',
        provider: 'gemini'
      };
    }
    return { text: 'Dear Hiring Manager, I am applying for the Paediatric ICU Nurse role at Sydney Children Hospital in New South Wales, Australia. I managed acute Epic EHR ventilation reducing chart errors by 25%. Sincerely, Chloe Reid', model: 'mock-flash', provider: 'gemini' };
  };

  try {
    for (const mod of ['../scripts/engine/tailor-drafter', '../src/routes/jobs', '../scripts/core/jobs-db', '../scripts/core/profile-loader']) {
      try { delete require.cache[require.resolve(mod)]; } catch (_) { }
    }

    fs.mkdirSync(path.join(tmpDir, 'profiles'), { recursive: true });
    const masterProfile = {
      name: 'Chloe Reid',
      email: 'chloe@example.au',
      location: 'Sydney, NSW, Australia',
      title: 'Paediatric ICU Nurse',
      years_of_experience: 5,
      summary: 'Paediatric ICU Nurse in Sydney.',
      skills: ['Paediatric Care', 'Epic EHR', 'Ventilator Management', 'Telemetry', 'Patient Monitoring'],
      experience: [{
        title: 'Registered Nurse — ICU',
        company: 'Royal North Shore Hospital',
        dates: '2021 - Present',
        bullets: [
          'Managed mechanical ventilation, telemetry, and sepsis triage using Epic EHR, reducing chart errors by 25%.',
          'Assisted with ward supply checks and shift handoffs.'
        ]
      }]
    };
    fs.writeFileSync(path.join(tmpDir, 'profiles/master-profile.json'), JSON.stringify(masterProfile, null, 2), 'utf8');

    const jobsDb = require('../scripts/core/jobs-db');
    const jobId = 'p141_e2e_au_nurse';
    jobsDb.savePendingJob({
      id: jobId,
      title: 'Paediatric ICU Nurse',
      company: 'Sydney Children Hospital',
      location: 'Sydney, NSW, Australia',
      score: 88,
      description: 'Responsibilities:\n- Monitor acute ICU patients with continuous bedside telemetry.\nEssential: Paediatric Care, Epic EHR, Ventilator Management, Patient Monitoring, ACLS, Anesthesia.',
      requirements: ['Paediatric Care', 'Epic EHR', 'Ventilator Management', 'Patient Monitoring', 'ACLS', 'Anesthesia'],
      _skill_ledger_version: 3
    });

    const { router: jobsRouter } = require('../src/routes/jobs');
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/jobs', jobsRouter);

    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Stage 1: Initial Tailor & Apply (LLM Mode)
    const stage1 = await httpJson(baseUrl, 'POST', '/api/jobs/apply', { jobId, commit: false, forceReTailor: true });
    assert.strictEqual(stage1.status, 200);
    const aj1 = stage1.data.appliedJob;
    assert.strictEqual(aj1.section_status?.summary?.mode, 'llm', 'Stage 1 must record LLM summary mode');
    const llmSummaryOrig = aj1.tailored_summary;
    assert.ok(llmSummaryOrig.includes('25%'), `Stage 1 LLM summary must include verified 25%: ${llmSummaryOrig}`);
    const reformCount1 = (aj1.tailoring_diff?.rolesDiff?.[0]?.bullets || []).filter(b => b.status === 'reformulated').length;
    assert.ok(reformCount1 >= 1, 'Stage 1 must produce at least 1 reformulated bullet');

    // Stage 2: Click + Add Skill ('ACLS', skipLlm: true) -> LLM summary AND bullet rewrite MUST NOT be wiped!
    const stage2 = await httpJson(baseUrl, 'POST', '/api/jobs/apply', {
      jobId,
      confirmedSkills: ['ACLS'],
      skipLlm: true,
      commit: false
    });
    assert.strictEqual(stage2.status, 200);
    const aj2 = stage2.data.appliedJob;
    assert.ok((aj2.key_matched_skills || []).some(s => s.toLowerCase() === 'acls'), 'Stage 2 must move ACLS into key_matched_skills');
    assert.strictEqual(aj2.tailored_summary, llmSummaryOrig, 'CRITICAL: Clicking + Add Skill must NEVER overwrite live LLM tailored_summary');
    assert.strictEqual(
      aj2.tailored_experience[0].bullets[0],
      aj1.tailored_experience[0].bullets[0],
      'CRITICAL: Clicking + Add Skill must preserve LLM tailored_experience bullet rewrite'
    );

    // Stage 2b: Undo ACLS and Batch + Add All ['ACLS', 'Anesthesia']
    const stageUndo = await httpJson(baseUrl, 'POST', '/api/jobs/apply', {
      jobId,
      unconfirmSkill: 'ACLS',
      skipLlm: true,
      commit: false
    });
    assert.strictEqual(stageUndo.status, 200);
    assert.strictEqual((stageUndo.data.appliedJob.missing_skills || []).includes('ACLS'), true, 'Undo ACLS must restore ACLS to missing_skills');

    const stageBatch = await httpJson(baseUrl, 'POST', '/api/jobs/apply', {
      jobId,
      confirmedSkills: ['ACLS', 'Anesthesia'],
      skipLlm: true,
      commit: false
    });
    assert.strictEqual(stageBatch.status, 200);
    assert.strictEqual(stageBatch.data.appliedJob.tailored_summary, llmSummaryOrig, 'Batch + Add All must preserve live LLM summary');

    // Stage 3 & 4: Approve the reformulated bullet dynamically, edit the other bullet via /api/jobs/reformulations
    const refIdx = aj1.tailoring_diff.rolesDiff[0].bullets.findIndex(b => b.status === 'reformulated');
    assert.ok(refIdx >= 0, 'Stage 1 must have a reformulated bullet index');
    const otherIdx = refIdx === 0 ? 1 : 0;
    const refKey = `0:${refIdx}`;
    const otherKey = `0:${otherIdx}`;
    const customBullet1 = 'Assisted with paediatric ward supply checks and shift handoffs.';
    const stageReform = await httpJson(baseUrl, 'POST', '/api/jobs/reformulations', {
      jobId,
      approvedReformulations: { [refKey]: true },
      customReformulations: { [otherKey]: customBullet1 }
    });
    assert.strictEqual(stageReform.status, 200);

    // Stage 5: Build Final DOCX & PDF Artifacts -> must use bDiff.tailoredText for approved rewrite AND customBullet1 AND preserve LLM summary
    const stageBuild = await httpJson(baseUrl, 'POST', '/api/jobs/build-artifacts', {
      jobId,
      commit: false,
      approvedReformulations: { [refKey]: true },
      customReformulations: { [otherKey]: customBullet1 }
    });
    assert.strictEqual(stageBuild.status, 200);
    assert.strictEqual(stageBuild.data.success, true);

    const diskRec = JSON.parse(fs.readFileSync(path.join(tmpDir, 'tailored', jobId, 'resume.json'), 'utf8'));
    assert.strictEqual(diskRec.tailored_summary, llmSummaryOrig, 'Built artifact resume.json must keep LLM tailored_summary');
    assert.ok(diskRec.tailored_experience[0].bullets[refIdx].includes('Telemetry'), `Approved ${refKey} rewrite must persist in built resume.json, got: ${JSON.stringify(diskRec.tailored_experience[0].bullets)}`);
    assert.strictEqual(diskRec.tailored_experience[0].bullets[otherIdx], customBullet1, `Edited ${otherKey} bullet must persist in built resume.json`);
    for (const fn of [stageBuild.data.docx_filename, stageBuild.data.pdf_filename, stageBuild.data.cover_docx_filename, stageBuild.data.cover_pdf_filename]) {
      const fp = path.join(tmpDir, 'tailored', jobId, fn);
      assert.ok(fs.existsSync(fp) && fs.statSync(fp).size > 1000, `Expected non-empty artifact ${fn}`);
    }
    console.log('  ✔ [5] Full 5-stage HTTP lifecycle (Tailor -> +Add Skill -> Undo -> +Add All -> Approve/Edit -> DOCX/PDF) verified');
    console.log('\n✅ ALL 5 PHASE 141 GLOBAL ALL-PROFESSION & LIFECYCLE TEST GROUPS PASSED!\n');
  } finally {
    origLlmProv.callLlmWithWaterfall = origCallWaterfall;
    if (server) await new Promise(resolve => server.close(resolve));
    try { require('../scripts/core/jobs-db').getDb().close(); } catch (_) { }
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) { }
  }
}

runTests().catch(err => {
  console.error('❌ PHASE 141 TEST FAILURE:', err);
  process.exit(1);
});
