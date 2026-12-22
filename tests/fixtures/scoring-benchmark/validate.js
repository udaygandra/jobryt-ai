'use strict';

const assert = require('assert');
const { FIXTURES } = require('./fixtures');

assert.ok(Array.isArray(FIXTURES) && FIXTURES.length >= 24, `Expected >= 24 fixtures, got ${FIXTURES.length}`);

const professions = new Set(FIXTURES.map(f => f.profession));
const countries = new Set(FIXTURES.map(f => f.country));
const lateReqs = FIXTURES.filter(f => f.reqsInSecondHalf);
const validLabels = new Set(['strong', 'good', 'moderate', 'weak', 'poor']);

assert.ok(professions.size >= 10, `Expected >= 10 professions, got ${professions.size}: ${[...professions].join(', ')}`);
assert.ok(countries.size >= 6, `Expected >= 6 countries, got ${countries.size}: ${[...countries].join(', ')}`);
assert.ok(lateReqs.length >= 4, `Expected >= 4 second-half-requirement JDs, got ${lateReqs.length}`);

for (const f of FIXTURES) {
  assert.ok(f.id && f.candidate && f.job && f.gold, `Invalid fixture shape: ${f.id}`);
  assert.ok(validLabels.has(f.gold.fit_label), `Invalid fit_label on ${f.id}: ${f.gold.fit_label}`);
  assert.ok(Array.isArray(f.gold.required_skills) && f.gold.required_skills.length >= 3, `Need >= 3 gold required_skills on ${f.id}`);
  if (f.reqsInSecondHalf) {
    const preview = f.job.description.slice(0, 500).toLowerCase();
    const leakedInPreview = f.gold.required_skills.filter(s => preview.includes(s.toLowerCase()));
    assert.strictEqual(leakedInPreview.length, 0, `Fixture ${f.id} marked reqsInSecondHalf but leaked skills in first 500 chars: ${leakedInPreview.join(', ')}`);
  }
}

console.log(`✅ Validated ${FIXTURES.length} multi-industry gold fixtures across ${professions.size} professions and ${countries.size} countries (${lateReqs.length} second-half truncation traps).`);
