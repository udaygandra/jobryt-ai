'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

// Minimal browser shim so browser-first public/js/opportunities.js can be imported in Node tests
global.window = global.window || {};
global.document = global.document || {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {}
};
global.localStorage = global.localStorage || {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {}
};

const _origSetTimeout = global.setTimeout;
global.setTimeout = () => 0;
const {
  formatFullJobDescription,
  formatJobDescriptionSummary,
  normalizeRawJobDescription,
  isPartialJobDescription,
  buildPartialJdNoticeHtml
} = require('../public/js/opportunities');
global.setTimeout = _origSetTimeout;

function runTests() {
  console.log('======================================================================');
  console.log('🧪 PHASE 124: SINGLE-BOX JD EXPAND, LITERAL \\n CLEANUP & PARTIAL NOTICE');
  console.log('======================================================================\n');

  // 1. Literal \n & duplicate "Job Description" cleanup
  const uglyAdzuna = 'Job Description Job Description Role: Senior Full Stack Developer\\nLocation: Toronto - Hybrid\\n\\nRequirements:\\n* Node.js\\n* React...';
  const normalized = normalizeRawJobDescription(uglyAdzuna);
  assert.ok(!normalized.includes('\\n'), 'Literal \\n must be converted to real newlines');
  assert.ok(!normalized.startsWith('Job Description Job Description'), 'Duplicate "Job Description" header must be collapsed');
  const gluedClean = normalizeRawJobDescription('Job DescriptionJob DescriptionSenior Full Stack Developer');
  assert.strictEqual(gluedClean, 'Senior Full Stack Developer', 'Glued "Job DescriptionJob DescriptionSenior..." prefix must be stripped cleanly');

  const summary = formatJobDescriptionSummary(uglyAdzuna);
  assert.ok(!summary.includes('\\n'), 'Summary must not contain literal \\n');

  const fullHtml = formatFullJobDescription(uglyAdzuna);
  assert.ok(fullHtml.includes('<ul') && fullHtml.includes('<li'), 'Bullet lines after \\n unescaping must render as HTML lists');
  console.log('  ✔ [1] Literal \\n & duplicate "Job Description" cleanup verified');

  // 2. Partial JD detection
  assert.strictEqual(isPartialJobDescription('Senior Full Stack Software Designer (Java & React) at CGI in Toronto, Ontario, Canada'), true);
  assert.strictEqual(isPartialJobDescription('a'.repeat(497) + '...'), true);
  assert.strictEqual(isPartialJobDescription('a'.repeat(900)), false);
  console.log('  ✔ [2] Partial vs full JD classification verified');

  // 3. Partial JD notice & Google search fallback link
  const adzunaNotice = buildPartialJdNoticeHtml({
    title: 'Senior Full Stack Developer',
    company: 'Epsilon Solutions LTD',
    location: 'Toronto, Ontario',
    source: 'Adzuna',
    job_url: 'https://www.adzuna.ca/details/12345'
  });
  assert.ok(adzunaNotice.includes('500-character preview'), 'Adzuna partial notice must explain 500-char limit');
  assert.ok(adzunaNotice.includes('Open Original Posting'), 'Notice must include original posting link');
  assert.ok(adzunaNotice.includes('https://www.google.com/search?q='), 'Notice must include Google search link');
  assert.ok(adzunaNotice.includes(encodeURIComponent('"Senior Full Stack Developer"')), 'Google query must encode job title');

  const linkedinNotice = buildPartialJdNoticeHtml({
    title: 'Software Engineer',
    company: 'CGI',
    location: 'Toronto',
    source: 'LinkedIn_Jobs',
    job_url: 'https://www.linkedin.com/jobs/view/123'
  });
  assert.ok(linkedinNotice.includes('LinkedIn rate-limited'), 'LinkedIn partial notice must explain rate-limit');
  console.log('  ✔ [3] Partial JD explanations & Google Search links verified');

  // 4. Static layout & route contract checks (no duplicate second box)
  const oppSrc = fs.readFileSync(path.join(__dirname, '../public/js/opportunities.js'), 'utf8');
  const customSrc = fs.readFileSync(path.join(__dirname, '../public/js/custom-tailor.js'), 'utf8');
  const jobsRouteSrc = fs.readFileSync(path.join(__dirname, '../src/routes/jobs.js'), 'utf8');

  assert.ok(!oppSrc.includes('Full Job Specification & Requirements'), 'opportunities.js must not render duplicate second JD box');
  assert.ok(!customSrc.includes('Full Job Specification & Requirements'), 'custom-tailor.js must not render duplicate second JD box');
  assert.ok(oppSrc.includes('jd-preview-${job.id}') && oppSrc.includes('jd-full-${job.id}'), 'opportunities.js must toggle in-place inside single container');
  assert.ok(oppSrc.includes('/refresh-details'), 'opportunities.js must hydrate partial JDs on-demand');
  assert.ok(jobsRouteSrc.includes('isPartial') && jobsRouteSrc.includes('hydrated'), 'jobs.js /refresh-details must return hydrated & isPartial metadata');
  console.log('  ✔ [4] Single-box in-place expand & /refresh-details contracts verified');

  console.log('\n🎉 ALL PHASE 124 JD CARD UX TESTS PASSED!');
}

runTests();
