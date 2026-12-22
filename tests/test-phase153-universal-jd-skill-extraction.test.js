'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const vm = require('node:vm');

const { extractRoleRequirements } = require('../scripts/engine/requirement-extractor');
const { reconcileJobSkills } = require('../scripts/engine/tailor-gap-classifier');
const { isLegitimateCompetency } = require('../scripts/engine/term-matcher');
const { runParseScore } = require('../scripts/engine/node-logic');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');

function sha256File(p) {
  if (!fs.existsSync(p)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

const FIDELITY_JD = `
Job Description
Job Posting - Software Developer

You will be working on a 100% remote schedule as part of Fidelity’s dynamic working arrangement.
Current work authorization for Canada is required for all openings.

How You'll Make An Impact
The Software Developer is responsible for having a strong aptitude for understanding complex business problems and translating their technical knowledge into practical, implementable solutions.

What We Are Looking For

University degree, preferably in the field of Computer Science.

Minimum 1-2+ years of Software development experience.

Strong understanding of Internet programming languages (Java, Angular JS, React, JavaScript, HTML/HTML5, XHTML, CSS, CSS3, jQuery, Spring, Spring Boot).

Good knowledge of SQL or other database platforms such as Oracle.

Hands-on experience with AWS cloud services.

Experience with CI/CD Pipelines and tools.

Content Management System experience would be an asset, specifically Adobe Experience Manager.

Prior Investment, Mutual Fund or Financial Industry experience is an asset.

Excellent written and verbal communication.

Strong attention to detail with innovative problem-solving abilities.

Ability to work independently while being in a team environment.

Technical insight and experience to inform, guide, challenge and support technical decision.

Commitment to continuously evolve skills and keep up to date with latest technology.

Total Rewards That Reflect Your Impact
Base Salary and Discretionary Performance Bonus A competitive annual range of $101,000 to $118,000.
RRSP Contribution After 6 months of employment.
Fidelity Canada is an equal opportunity employer.
Why Work at Fidelity?
Awards
Canada's Top 100 Employers
`;

async function run() {
  console.log('=== Phase 153: Universal AI + Structural JD Skill Extraction & Noise Gate E2E Suite ===');

  const realDbPath = path.join(__dirname, '..', 'data', 'tracking', 'jobs.db');
  const realDbBefore = sha256File(realDbPath);

  const sampleProfile = {
    name: 'Global Candidate',
    current_role: 'Full Stack Software Developer',
    target_titles: ['Software Developer', 'Full Stack Engineer'],
    years_of_experience: 4,
    locations: ['Toronto, ON, Canada'],
    skills: ['Java', 'Spring Boot', 'SQL', 'React', 'JavaScript'],
    skills_categorized: [
      { category: 'Languages & Frameworks', items: ['Java', 'Spring Boot', 'JavaScript', 'React'] },
      { category: 'Databases', items: ['SQL'] }
    ],
    experience: [
      {
        title: 'Software Developer',
        company: 'Acme Tech',
        dates: '2022 - Present',
        bullets: [
          'Built RESTful microservices with Java, Spring Boot, and SQL serving 50,000 daily users.',
          'Developed responsive front-end modules using React and JavaScript.'
        ]
      }
    ]
  };

  // 1. Exact Fidelity Canada Paragraph + Parenthetical + Asset Benchmark
  {
    const ext = extractRoleRequirements(FIDELITY_JD, sampleProfile, {
      targetRole: 'Software Developer',
      company: 'Fidelity Canada',
      location: 'Toronto, Ontario, Canada'
    });
    const reqLower = new Set(ext.requiredCandidates.map(s => s.toLowerCase()));
    const prefLower = new Set(ext.preferredCandidates.map(s => s.toLowerCase()));
    const allLower = new Set(ext.allCandidates.map(s => s.toLowerCase()));

    const expectedRequired = [
      'java', 'angularjs', 'react', 'javascript', 'html5', 'xhtml',
      'css', 'css3', 'jquery', 'spring', 'spring boot', 'sql', 'oracle', 'aws', 'ci/cd'
    ];
    for (const s of expectedRequired) {
      assert.ok(reqLower.has(s), `Fidelity required_skills must include "${s}" (got: ${JSON.stringify(ext.requiredCandidates)})`);
    }
    assert.ok(prefLower.has('adobe experience manager'), `Fidelity preferred_skills must include "Adobe Experience Manager" (got: ${JSON.stringify(ext.preferredCandidates)})`);
    assert.ok(prefLower.has('cms'), `Fidelity preferred_skills must include "CMS" (got: ${JSON.stringify(ext.preferredCandidates)})`);

    const forbiddenNoise = [
      'internet', 'pipelines', 'university degree', 'adobe', 'prior investment',
      'technical insight', 'commitment to continuously evolve', 'verbal communications',
      'rrsp', 'equal opportunity', 'innovative'
    ];
    for (const bad of forbiddenNoise) {
      assert.ok(!allLower.has(bad), `Fidelity extraction must NOT contain noise "${bad}"`);
    }

    // Verify runParseScore recovers all Fidelity skills even when LLM lazily returns only 4 items
    const lazyLlmJson = JSON.stringify({
      key_matched_skills: ['SQL'],
      missing_skills: ['Oracle', 'AWS', 'CI/CD'],
      disqualification_reasons: [],
      why_this_fits: 'Strong SQL foundation.',
      notes_concerns: 'Needs cloud ramp-up.',
      reasoning: 'Solid match.',
      company_tier: 'TOP_ENTERPRISE',
      work_type: 'Remote',
      breakdown: { skills_fit_score: 82, seniority_fit_score: 90, function_fit_score: 90 }
    });
    const parsedScore = runParseScore(lazyLlmJson, {
      id: 'fidelity_test_1',
      title: 'Software Developer',
      company: 'Fidelity Canada',
      location: 'Toronto, Ontario, Canada',
      jd_completeness: 'full',
      description: FIDELITY_JD
    }, sampleProfile, { score_threshold: 60 });

    const scoreAllLower = new Set((parsedScore.requirements || []).map(s => s.toLowerCase()));
    for (const s of ['java', 'react', 'spring', 'spring boot', 'javascript', 'aws', 'oracle', 'ci/cd', 'adobe experience manager']) {
      assert.ok(scoreAllLower.has(s), `runParseScore hybrid reconciliation must recover "${s}" even when LLM only emitted 4 skills`);
    }
    console.log('  ✓ 1. Fidelity Canada exact paragraph/parenthetical/asset + hybrid runParseScore passed');
  }

  // 2. 10-Industry x 10-Country Global Gold JD Matrix
  {
    const fixtures = [
      {
        name: 'Healthcare PICU RN (UK)',
        title: 'Paediatric ICU Registered Nurse',
        company: 'NHS Trust',
        location: 'London, United Kingdom',
        jd: `Requirements:\n\nCurrent RN registration with experience in PICU or ICU acute care.\n\nProficiency with clinical systems (Epic EHR, Medication Titration, CRRT) and certifications including ACLS and BLS.\n\nBenefits: NHS pension and 27 days annual leave.`,
        mustHave: ['rn', 'picu', 'icu', 'epic ehr', 'crrt', 'acls', 'bls'],
        mustNotHave: ['nhs pension', 'annual leave']
      },
      {
        name: 'Finance & Audit (Germany)',
        title: 'Senior Financial Accountant',
        company: 'DACH Capital GmbH',
        location: 'Frankfurt, Germany',
        jd: `Qualifications:\n- CPA or equivalent accounting credential.\n- Deep expertise in financial reporting standards (US GAAP, IFRS 16, SOX Compliance) and ERP platforms such as SAP S/4HANA and Excel.\n- Continuously monitor ledger close cycles.`,
        mustHave: ['cpa', 'us gaap', 'ifrs 16', 'sox compliance', 'sap s/4hana', 'excel'],
        mustNotHave: ['continuously monitor']
      },
      {
        name: 'Civil & Structural Engineering (Australia)',
        title: 'Structural Engineer',
        company: 'Southern Cross Infra',
        location: 'Sydney, Australia',
        jd: `What We Are Looking For\n\nHands-on proficiency with CAD and modelling tools (AutoCAD, Revit, BIM, ANSYS, FEA).\n\nSuperannuation and salary packaging provided.`,
        mustHave: ['autocad', 'revit', 'bim', 'ansys', 'fea'],
        mustNotHave: ['superannuation', 'salary packaging']
      },
      {
        name: 'Supply Chain & Operations (Japan)',
        title: 'Supply Chain Operations Specialist',
        company: 'Kanto Logistics',
        location: 'Tokyo, Japan',
        jd: `Required Qualifications:\n· Experience with ERP and warehouse platforms (SAP MM, WMS, MRP).\n· Certification in Lean Six Sigma and Kaizen methodology.`,
        mustHave: ['sap mm', 'wms', 'mrp', 'lean six sigma'],
        mustNotHave: ['· experience']
      },
      {
        name: 'Legal & Compliance (Singapore)',
        title: 'Regulatory Compliance Counsel',
        company: 'Merlion Legal',
        location: 'Singapore',
        jd: `Qualifications:\n- Expertise in regulatory frameworks (GDPR, AML/KYC) and legal tools such as LexisNexis and CLM.`,
        mustHave: ['gdpr', 'aml/kyc', 'lexisnexis', 'clm'],
        mustNotHave: ['legal tools']
      },
      {
        name: 'Skilled Industrial Trades (USA)',
        title: 'Industrial Maintenance Electrician',
        company: 'Midwest Manufacturing',
        location: 'Chicago, IL, USA',
        jd: `Requirements:\n- Proven experience with PLC Programming, 480V 3-Phase troubleshooting, LOTO, and OSHA 30 safety compliance.\n- 401(k) matching and tool stipend.`,
        mustHave: ['plc programming', 'loto', 'osha 30'],
        mustNotHave: ['401(k)', 'tool stipend']
      },
      {
        name: 'Digital Marketing (Brazil)',
        title: 'Growth Marketing Manager',
        company: 'Paulista Commerce',
        location: 'Sao Paulo, Brazil',
        jd: `Requirements:\n- Hands-on experience with analytics and CRM platforms (GA4, HubSpot, SEO, A/B Testing).\n- Rapidly diagnose funnel drop-offs.`,
        mustHave: ['ga4', 'hubspot', 'seo', 'a/b testing'],
        mustNotHave: ['rapidly diagnose']
      },
      {
        name: 'Education & Curriculum (Netherlands)',
        title: 'Instructional Designer',
        company: 'Randstad Academy',
        location: 'Amsterdam, Netherlands',
        jd: `Qualifications:\n- Proficiency with learning platforms (Canvas LMS, Moodle) and frameworks such as IEP and Curriculum Design.`,
        mustHave: ['canvas lms', 'moodle', 'iep', 'curriculum design'],
        mustNotHave: ['learning platforms']
      },
      {
        name: 'Government RFP Weighted Rubric (Canada)',
        title: 'Systems Analyst',
        company: 'Public Sector Consulting',
        location: 'Ottawa, ON, Canada',
        jd: `Evaluation Criteria:\nAnalytical Skills 30%\nCommunications Skills 15%\nPublic Sector Experience 5%\nTechnical Requirements:\nExperience with .NET Core, Azure DevOps, Docker, Kubernetes, and SQL.`,
        mustHave: ['.net core', 'azure devops', 'docker', 'kubernetes', 'sql'],
        mustNotHave: ['analytical skills 30%', 'communications skills 15%', 'public sector experience 5%']
      },
      {
        name: 'Single-Line Flattened Unicode-Bullet JD (India)',
        title: 'Full Stack Engineer',
        company: 'Global Systems',
        location: 'Bengaluru, India',
        jd: `**Job Title:** Full Stack Engineer **In this role, you will:** · Build scalable microservices using Java, Spring Boot, React, Node.js, and TypeScript. · Implement API security with OAuth 2.0 and OIDC. · Automate CI/CD with Azure DevOps and AWS CDK. · Don't miss January deadlines where teams collaborate.`,
        mustHave: ['java', 'spring boot', 'react', 'node.js', 'typescript', 'oauth 2.0', 'oidc', 'azure devops', 'aws cdk'],
        mustNotHave: ['don', 'january', 'where', '· build']
      }
    ];

    for (const fx of fixtures) {
      const ext = extractRoleRequirements(fx.jd, {}, {
        targetRole: fx.title,
        company: fx.company,
        location: fx.location
      });
      const gotLower = new Set(ext.allCandidates.map(s => s.toLowerCase()));
      let hits = 0;
      for (const req of fx.mustHave) {
        if (gotLower.has(req) || [...gotLower].some(g => g.includes(req))) hits++;
      }
      const recall = hits / fx.mustHave.length;
      assert.ok(recall >= 0.85, `[${fx.name}] recall too low (${hits}/${fx.mustHave.length}). Got: ${JSON.stringify(ext.allCandidates)}`);
      for (const bad of fx.mustNotHave) {
        assert.ok(!gotLower.has(bad), `[${fx.name}] leaked noise "${bad}" in ${JSON.stringify(ext.allCandidates)}`);
      }
    }
    console.log('  ✓ 2. 10-Industry x 10-Country global gold JD matrix passed');
  }

  // 3. Adversarial Linguistic Gate + Sandboxed 93-Job Live SQLite Audit + Tailoring E2E
  {
    const adversarialNoise = [
      'Internet', 'Pipelines', 'University degree', 'Prior Investment',
      'Technical insight', 'Commitment to continuously evolve',
      '· Develop responsive', '· Build', 'Don', 'Where', 'January',
      'Generation', 'Kit', 'Analytical Skills 30%', 'Communications Skills 15%',
      'Public Sector Experience 5%', 'Continuously monitor', 'Rapidly diagnose',
      'AA', 'Job Title', 'verbal communications', 'Site Merchandisers', 'Digital Marketers'
    ];
    for (const noise of adversarialNoise) {
      assert.equal(
        isLegitimateCompetency(noise, { targetRole: 'Software Developer', company: 'Fidelity Canada', location: 'Toronto' }, {}),
        false,
        `isLegitimateCompetency must reject noise token "${noise}"`
      );
    }

    if (fs.existsSync(realDbPath)) {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p153-'));
      const tmpDbPath = path.join(tmpDir, 'jobs.db');
      fs.copyFileSync(realDbPath, tmpDbPath);
      try {
        const { DatabaseSync } = require('node:sqlite');
        const db = new DatabaseSync(tmpDbPath, { open: true, readOnly: true });
        const cols = db.prepare('PRAGMA table_info(pending_jobs)').all().map(c => c.name);
        const jsonCol = cols.find(c => /json|data|payload/i.test(c)) || 'raw_json';
        const rows = db.prepare(`SELECT id, ${jsonCol} AS raw FROM pending_jobs`).all();
        db.close();

        const forbiddenLiveLeakRe = /^(?:[·•‣▪◦]\s*|don$|where$|january$|february$|march$|april$|may$|june$|july$|august$|september$|october$|november$|december$|internet$|pipelines$|university degree$|soap\)db|continuously monitor$|rapidly diagnose$|.*\b\d{1,3}\s*%$)/i;
        let checked = 0;
        for (const r of rows) {
          const job = JSON.parse(r.raw);
          const desc = String(job.description || '').trim();
          if (desc.length < 200) continue;
          const ext = extractRoleRequirements(desc, sampleProfile, {
            targetRole: job.title || '',
            company: job.company || '',
            location: job.location || ''
          });
          const rec = reconcileJobSkills(ext.allCandidates, sampleProfile, {
            targetRole: job.title || '',
            company: job.company || '',
            location: job.location || ''
          });
          for (const term of rec.requirements) {
            assert.ok(!forbiddenLiveLeakRe.test(term), `Live job ${r.id} leaked banned noise "${term}"`);
          }
          checked++;
        }
        assert.ok(checked > 0, 'Expected to audit live pending jobs in sandbox copy');
        console.log(`  ✓ 3a. Sandboxed audit of ${checked} live pending JDs passed with 0 banned noise leaks`);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }

    // Full tailoring E2E on Fidelity Canada with skipLlm:true
    const drafted = await draftTailoredApplication(sampleProfile, {
      id: 'fidelity_tailor_e2e',
      title: 'Software Developer',
      company: 'Fidelity Canada',
      location: 'Toronto, Ontario, Canada',
      description: FIDELITY_JD
    }, { skipLlm: true });

    assert.ok(drafted.tailoredSummary && drafted.tailoredSummary.length > 40, 'Tailored summary must be generated');
    const gapAll = new Set([
      ...(drafted.gapAnalysis?.existing || []),
      ...(drafted.gapAnalysis?.supportedByResume || []),
      ...(drafted.gapAnalysis?.gap || [])
    ].map(s => String(s).toLowerCase()));
    assert.ok(gapAll.has('java') && gapAll.has('spring boot') && gapAll.has('aws') && gapAll.has('oracle'), 'Tailoring gap analysis must include core Fidelity skills');
    assert.ok(!gapAll.has('internet') && !gapAll.has('pipelines'), 'Tailoring gap analysis must exclude noise tokens');
    console.log('  ✓ 3b. Fidelity Canada full tailoring E2E passed');
  }

  // 4. Frontend Expandable +N more Card Skill Chips Verification
  {
    const oppSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'opportunities.js'), 'utf8');
    const sandbox = {
      window: {},
      document: { getElementById: () => null, querySelectorAll: () => [], addEventListener: () => {} },
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      console,
      setTimeout: () => 0,
      clearTimeout: () => {},
      setInterval: () => 0,
      clearInterval: () => {},
      escapeHtml: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
    };
    vm.createContext(sandbox);
    vm.runInContext(oppSrc, sandbox, { filename: 'opportunities.js' });
    const html = sandbox.renderCardRequiredStackHtml({
      id: 'fidelity_ui_1',
      key_matched_skills: ['Java', 'SQL'],
      supported_by_resume: ['React'],
      required_skills: ['Java', 'SQL', 'React', 'AngularJS', 'JavaScript', 'HTML5', 'XHTML', 'CSS', 'CSS3', 'jQuery', 'Spring', 'Oracle', 'AWS', 'CI/CD'],
      preferred_skills: ['Adobe Experience Manager', 'CMS'],
      missing_skills: ['AngularJS', 'JavaScript', 'HTML5', 'XHTML', 'CSS', 'CSS3', 'jQuery', 'Spring', 'Oracle', 'AWS', 'CI/CD', 'Adobe Experience Manager']
    });
    assert.ok(html.includes('Needs: AngularJS'), 'Card must show required missing skills');
    assert.ok(html.includes('data-opp-action="toggle-more-skills"'), 'Card must render delegated +N more expansion toggle');
    assert.ok(html.includes('+4 more'), 'Card must show exact remaining hidden skill count (+4 more)');
    console.log('  ✓ 4. Frontend expandable card skill chips (+N more & Asset/Needs distinction) passed');
  }

  // 5. Real User Data Integrity Gate
  const realDbAfter = sha256File(realDbPath);
  assert.equal(realDbAfter, realDbBefore, 'Real user data/tracking/jobs.db MUST remain 100% untouched during tests');

  console.log('✅ Phase 153 Universal JD Skill Extraction & Noise Gate E2E Suite PASSED!');
}

run().catch(err => {
  console.error('❌ Phase 153 test failed:', err);
  process.exit(1);
});
