'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const {
  isJobDescriptionSufficient,
  resolveAtsApi,
  htmlToStructuredText,
  resolveWorkdayCxs,
  resolveGreenhouseApi,
  resolveLeverApi,
  resolveAshbyApi,
  resolveSmartRecruitersApi,
  resolveWorkableApi
} = require('../scripts/engine/jd-fetcher');

const { toLightweightJobDTO } = require('../scripts/engine/node-logic');
const { extractRoleRequirements } = require('../scripts/engine/requirement-extractor');
const { isLegitimateCompetency } = require('../scripts/engine/term-matcher');

test('Phase 79: CareerOps-Grade ATS Resolver & Deep End-Link Resolution Ladder', async (t) => {
  await t.test('1. resolveAtsApi: maps canonical URLs to zero-token ATS API endpoints', () => {
    // Workday
    const wd = resolveAtsApi('https://scotiabank.wd3.myworkdayjobs.com/en-US/scotiabank/job/Toronto-ON/Product-Specialist_312984');
    assert.ok(wd, 'Workday resolved');
    assert.equal(wd.ats, 'workday');
    assert.ok(wd.apiUrl.includes('/wday/cxs/scotiabank/scotiabank/job/Toronto-ON/Product-Specialist_312984'));

    // Greenhouse
    const gh = resolveAtsApi('https://boards.greenhouse.io/stripe/jobs/6192847');
    assert.ok(gh, 'Greenhouse resolved');
    assert.equal(gh.ats, 'greenhouse');
    assert.equal(gh.apiUrl, 'https://boards-api.greenhouse.io/v1/boards/stripe/jobs/6192847');

    // Greenhouse embed with ?gh_jid=
    const ghEmbed = resolveAtsApi('https://careers.airbnb.com/positions?gh_jid=5938472');
    assert.ok(ghEmbed, 'Greenhouse embed resolved');
    assert.equal(ghEmbed.ats, 'greenhouse');
    assert.equal(ghEmbed.apiUrl, 'https://boards-api.greenhouse.io/v1/boards/careers/jobs/5938472');

    // Lever
    const lev = resolveAtsApi('https://jobs.lever.co/netflix/9d4a8b1c-7f2e-4b3a-9c1d-8e5f2a1b3c4d');
    assert.ok(lev, 'Lever resolved');
    assert.equal(lev.ats, 'lever');
    assert.equal(lev.apiUrl, 'https://api.lever.co/v0/postings/netflix/9d4a8b1c-7f2e-4b3a-9c1d-8e5f2a1b3c4d');

    // Ashby
    const ash = resolveAtsApi('https://jobs.ashbyhq.com/openai/4a7f2e1c-8b3d-4c5e-9f1a-2d3e4b5c6a7b');
    assert.ok(ash, 'Ashby resolved');
    assert.equal(ash.ats, 'ashby');
    assert.equal(ash.apiUrl, 'https://api.ashbyhq.com/posting-api/job-board/openai/job/4a7f2e1c-8b3d-4c5e-9f1a-2d3e4b5c6a7b');

    // SmartRecruiters
    const sr = resolveAtsApi('https://jobs.smartrecruiters.com/Square/743999982341234-senior-backend-engineer');
    assert.ok(sr, 'SmartRecruiters resolved');
    assert.equal(sr.ats, 'smartrecruiters');
    assert.equal(sr.apiUrl, 'https://api.smartrecruiters.com/v1/companies/Square/postings/743999982341234-senior-backend-engineer');

    // Workable
    const wrk = resolveAtsApi('https://apply.workable.com/datadog/j/7B9A1C2D3E/');
    assert.ok(wrk, 'Workable resolved');
    assert.equal(wrk.ats, 'workable');
    assert.equal(wrk.apiUrl, 'https://apply.workable.com/api/v3/accounts/datadog/jobs/7B9A1C2D3E');

    // Canada Job Bank
    const jb = resolveAtsApi('https://www.jobbank.gc.ca/jobsearch/jobposting/43219876');
    assert.ok(jb, 'JobBank resolved');
    assert.equal(jb.ats, 'jobbank');

    // LinkedIn
    const li = resolveAtsApi('https://www.linkedin.com/jobs/view/4447196351/');
    assert.ok(li, 'LinkedIn resolved');
    assert.equal(li.ats, 'linkedin');
  });

  await t.test('2. isJobDescriptionSufficient: accurately differentiates complete JDs from teaser stubs', () => {
    // Rich JD with requirements and structured bullets
    const richJd = `
About the Role:
We are seeking an experienced specialist to drive operational delivery across distributed teams.

Key Qualifications and Requirements:
- At least 5 years of hands-on experience with modern scalable architectures
- Demonstrated expertise in distributed systems, asynchronous event flows, and container management
- Deep understanding of data modeling, schema optimization, and query performance tuning
- Experience working with CI/CD deployment automation and operational reliability practices
- Excellent communication and ability to mentor junior peers across cross-functional teams
- Proven ability to manage technical debt while delivering predictable milestone releases

What We Offer:
- Competitive compensation, comprehensive health benefits, and flexible hybrid remote options.
    `.repeat(2);

    assert.ok(richJd.length > 800, 'Rich JD length > 800');
    assert.equal(isJobDescriptionSufficient(richJd), true, 'Rich JD is marked sufficient (0 extra network calls)');

    // Teaser stub ending in ellipsis
    const truncatedStub = `
About the Company:
Global Technology Partners is hiring.
Responsibilities:
- Collaborate with engineers to solve problems and devise solutions to these problems Excellent understanding...
    `;
    assert.equal(isJobDescriptionSufficient(truncatedStub), false, 'Truncated ellipsis stub is marked insufficient');

    // Short teaser < 800 chars
    const shortTeaser = 'We are hiring a specialist. Please click apply to view the full posting on our career portal.';
    assert.equal(isJobDescriptionSufficient(shortTeaser), false, 'Short teaser < 800 chars is marked insufficient');
  });

  await t.test('3. toLightweightJobDTO: preserves HTML structure without single-space flattening or 1,500-char truncation', () => {
    const rawPosting = {
      title: 'Principal Systems Architect',
      company: 'Enterprise Cloud Systems',
      location: 'Toronto, ON (Hybrid)',
      description: `
<p>Join our core engineering organization building global multi-tenant platforms.</p>
<h3>What You Will Bring To Succeed</h3>
<ul>
  <li>10+ years architecting cloud-native solutions in AWS or Azure</li>
  <li>Expertise in Kubernetes container orchestration and Terraform IaC</li>
  <li>Deep knowledge of Kafka event streaming and distributed caching with Redis</li>
  <li>Hands-on proficiency in Go, Python, and SQL database optimization</li>
  <li>Experience with CI/CD deployment pipelines, zero-downtime releases, and observability (Prometheus/Grafana)</li>
</ul>
<p>Additional responsibilities include mentoring staff engineers and setting architectural standards across the organization.</p>
      `.repeat(5) // Produces ~3,500 chars of structured HTML
    };

    const dto = toLightweightJobDTO(rawPosting, 'test-board');
    assert.ok(dto, 'DTO created');
    assert.ok(dto.description.length > 2000, `Description length (${dto.description.length}) preserved beyond 1500 chars`);
    assert.ok(dto.description.includes('\n- '), 'Contains structured bullet markdown (\\n- )');
    assert.ok(!dto.description.includes('<li>'), 'Raw <li> tags cleanly converted');
    assert.ok(!dto.description.includes('<p>'), 'Raw <p> tags cleanly converted');
    assert.ok(!dto.description.includes('...'), 'No artificial ellipsis truncation added');
  });
});

test('Phase 79: 20+ Diverse Jobs Matrix Across 10+ Industries & Pure Competency Extraction', async (t) => {
  const jdsDir = path.join(__dirname, 'fixtures', 'tailoring', 'jds');
  const jdFiles = fs.readdirSync(jdsDir).filter(f => f.endsWith('.json') && !f.includes('thin') && !f.includes('non-english'));

  assert.ok(jdFiles.length >= 20, `At least 20 diverse job fixtures exist (found ${jdFiles.length})`);

  // Universal noisy non-skills that must NEVER be surfaced as gaps
  const FORBIDDEN_NOISE_TERMS = new Set([
    'requisition', 'committed', 'inclusive', 'expect', 'devise', 'bugs', 'bug',
    'language', 'problems excellent', 'design', 'solution', 'solutions', 'data',
    'infrastructure', 'architecture', 'responsiveness', 'culture', 'finance',
    'results', 'result', 'initiative', 'initiatives', 'successful', 'responsible',
    'provide advice', 'assist users', 'workplace', 'environment'
  ]);

  let totalJobsTested = 0;
  let totalCompetenciesExtracted = 0;

  for (const filename of jdFiles) {
    totalJobsTested++;
    const jdData = JSON.parse(fs.readFileSync(path.join(jdsDir, filename), 'utf8'));
    const jdText = jdData.description || '';
    const jobTitle = jdData.title || '';

    // Test requirement extraction
    const reqs = extractRoleRequirements(jdText, { targetRole: jobTitle, company: jdData.company || '' });
    assert.ok(reqs, `Requirements extracted for ${filename}`);

    const allGaps = [
      ...(reqs.hardGap || []).map(g => (g.term || '').toLowerCase().trim()),
      ...(reqs.supportedByResume || []).map(s => (s.term || '').toLowerCase().trim()),
      ...(reqs.existing || []).map(e => (e.term || '').toLowerCase().trim())
    ];

    totalCompetenciesExtracted += allGaps.length;

    // Check that ZERO forbidden noise terms are extracted
    for (const noise of FORBIDDEN_NOISE_TERMS) {
      assert.ok(
        !allGaps.includes(noise),
        `Fixture "${filename}" (${jobTitle}) must NOT extract forbidden noise term: "${noise}"`
      );
    }

    // Verify legitimate competencies pass validator
    for (const gap of allGaps) {
      assert.ok(
        isLegitimateCompetency(gap, { targetRole: jobTitle }),
        `Extracted competency "${gap}" in "${filename}" must satisfy isLegitimateCompetency`
      );
    }
  }

  assert.ok(totalJobsTested >= 20, `Tested ${totalJobsTested} distinct jobs across the matrix`);
  assert.ok(totalCompetenciesExtracted >= 50, `Extracted ${totalCompetenciesExtracted} legitimate competencies across the matrix`);
});
