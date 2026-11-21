'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  extractDivContent,
  visibleHtml,
  stripInvisible,
  decodeHtmlEntities,
  parseJobCards,
  parseJobDetail,
  jobageToTPR,
  workTypeFlag,
  normalizeLinkedInId,
  searchLinkedInGuest,
  getLinkedInJobDetail
} = require('../../scripts/engine/linkedin-guest-scraper');

test('LinkedIn Guest Scraper - HTML & Unicode Hygiene', async (t) => {
  await t.test('1. decodes standard and numeric HTML entities', () => {
    assert.equal(decodeHtmlEntities('Google &amp; Apple &lt;Tech&gt; &#39;Inc&#39; &#x26; Co'), "Google & Apple <Tech> 'Inc' & Co");
  });

  await t.test('2. strips invisible characters, zero-width spaces, and tag characters', () => {
    const dirty = 'Software\u200B \uFEFFEngineer\u{E0067}\u{E0062}';
    assert.equal(stripInvisible(dirty), 'Software Engineer');
  });

  await t.test('3. visibleHtml drops comments, script, style, and hidden CSS tags', () => {
    const html = '<div>Public<!-- secret --> <style>.a{color:red}</style><span style="display:none">Hidden payload</span>Visible text</div>';
    const cleaned = visibleHtml(html);
    assert.ok(!cleaned.includes('secret'));
    assert.ok(!cleaned.includes('.a{color:red}'));
    assert.ok(!cleaned.includes('Hidden payload'));
    assert.ok(cleaned.includes('Public'));
    assert.ok(cleaned.includes('Visible text'));
  });

  await t.test('4. extractDivContent accurately handles nested div depth', () => {
    const nested = '<div>outer prefix <div class="show-more-less-html__markup"><div>Level 1 <div>Level 2</div></div>End of markup</div> other text</div>';
    const extracted = extractDivContent(nested, 'show-more-less-html__markup');
    assert.equal(extracted, '<div>Level 1 <div>Level 2</div></div>End of markup');
  });
});

test('LinkedIn Guest Scraper - URL Normalization & Flag Helpers', async (t) => {
  await t.test('1. normalizes job IDs from diverse inputs', () => {
    assert.equal(normalizeLinkedInId('4123456789'), '4123456789');
    assert.equal(normalizeLinkedInId('urn:li:jobPosting:4123456789'), '4123456789');
    assert.equal(normalizeLinkedInId('https://www.linkedin.com/jobs/view/senior-software-engineer-4123456789'), '4123456789');
    assert.equal(normalizeLinkedInId('https://ca.linkedin.com/jobs/view/4123456789?refId=xyz'), '4123456789');
    assert.equal(normalizeLinkedInId('software-engineer-4123456789'), '4123456789');
    // Rejects spoofed or malicious domains
    assert.equal(normalizeLinkedInId('https://evil-linkedin.com/jobs/view/4123456789'), null);
  });

  await t.test('2. computes job age TPR and work type flags', () => {
    assert.equal(jobageToTPR(1), 'r86400');
    assert.equal(jobageToTPR(7), 'r604800');
    assert.equal(workTypeFlag('remote'), '2');
    assert.equal(workTypeFlag('hybrid'), '3');
    assert.equal(workTypeFlag('onsite'), '1');
  });
});

test('LinkedIn Guest Scraper - Parsing Job Cards & Detail Pages', async (t) => {
  await t.test('1. parses job card HTML with clean extraction', () => {
    const mockCardHtml = `
      <ul class="jobs-search__results-list">
        <li>
          <div class="base-card" data-entity-urn="urn:li:jobPosting:3991234567">
            <a class="base-card__full-link" href="https://ca.linkedin.com/jobs/view/martech-specialist-at-starcom-3991234567?trk=public_jobs">
              <span class="sr-only">MarTech Specialist</span>
            </a>
            <div class="base-search-card__info">
              <h3 class="base-search-card__title">Specialist, MarTech &amp; Data</h3>
              <h4 class="base-search-card__subtitle"><a href="https://ca.linkedin.com/company/starcom">Starcom Canada</a></h4>
              <div class="base-search-card__metadata">
                <span class="job-search-card__location">Toronto, ON, Canada</span>
                <time class="job-search-card__listdate" datetime="2026-10-25">2 days ago</time>
              </div>
            </div>
          </div>
        </li>
      </ul>
    `;

    const cards = parseJobCards(mockCardHtml);
    assert.equal(cards.length, 1);
    assert.equal(cards[0].id, '3991234567');
    assert.equal(cards[0].title, 'Specialist, MarTech & Data');
    assert.equal(cards[0].company, 'Starcom Canada');
    assert.equal(cards[0].location, 'Toronto, ON, Canada');
    assert.equal(cards[0].date, '2026-10-25');
  });

  await t.test('2. parses full job detail markup with criteria and description', () => {
    const mockDetailHtml = `
      <div class="topcard">
        <h1 class="top-card-layout__title">Specialist, MarTech &amp; Data Intelligence</h1>
        <a class="topcard__org-name-link" href="https://ca.linkedin.com/company/starcom">Starcom Canada</a>
        <span class="topcard__flavor topcard__flavor--bullet">Toronto, ON</span>
      </div>
      <div class="description__text description__text--rich">
        <div class="show-more-less-html__markup">
          <p>We are seeking a Specialist in MarTech and Data Intelligence.</p>
          <p>Requirements include SQL, API integration, and DoubleClick platforms.</p>
        </div>
      </div>
      <ul class="description__job-criteria-list">
        <li class="description__job-criteria-item">
          <h3 class="description__job-criteria-subheader">Seniority level</h3>
          <span class="description__job-criteria-text">Associate</span>
        </li>
        <li class="description__job-criteria-item">
          <h3 class="description__job-criteria-subheader">Employment type</h3>
          <span class="description__job-criteria-text">Full-time</span>
        </li>
      </ul>
    `;

    const detail = parseJobDetail(mockDetailHtml, '3991234567');
    assert.equal(detail.id, '3991234567');
    assert.equal(detail.title, 'Specialist, MarTech & Data Intelligence');
    assert.equal(detail.company, 'Starcom Canada');
    assert.equal(detail.location, 'Toronto, ON');
    assert.equal(detail.seniority, 'Associate');
    assert.equal(detail.employmentType, 'Full-time');
    assert.ok(detail.description.includes('SQL, API integration, and DoubleClick'));
    assert.equal(detail.isActive, true);
  });
});

test('LinkedIn Guest Scraper - Mock Network Search & Detail with Backoff', async (t) => {
  let callCount = 0;
  const mockFetch = async (url) => {
    callCount++;
    if (callCount === 1) {
      // Simulate temporary 429
      return {
        status: 429,
        statusText: 'Too Many Requests',
        ok: false
      };
    }
    // Return sample cards
    return {
      status: 200,
      ok: true,
      text: async () => `
        <div data-entity-urn="urn:li:jobPosting:4000000001">
          <h3 class="base-search-card__title">Cloud DevOps Engineer</h3>
          <h4 class="base-search-card__subtitle">AWS Cloud Partner</h4>
          <span class="job-search-card__location">Vancouver, BC</span>
          <time class="job-search-card__listdate" datetime="2026-10-30"></time>
        </div>
      `
    };
  };

  const searchRes = await searchLinkedInGuest({
    query: 'Cloud DevOps',
    location: 'Vancouver, BC',
    jobage: 7,
    remote: 'hybrid',
    fetchFn: mockFetch,
    initialDelay: 10
  });

  assert.equal(callCount, 2, 'Should retry after 429 with backoff');
  assert.equal(searchRes.count, 1);
  assert.equal(searchRes.results[0].title, 'Cloud DevOps Engineer');
  assert.equal(searchRes.results[0].company, 'AWS Cloud Partner');
});
