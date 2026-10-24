'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { analyzeJobDescription } = require('../scripts/engine/jd-analyzer');
const { assembleDeterministicPackage } = require('../scripts/engine/tailor-engine');
const { matchKeyphrases } = require('../scripts/engine/term-matcher');

test('Keyphrase Hygiene - Strips connector symbols and bans recruiter boilerplate n-grams', () => {
  const jdText = `
    Job Title: Power BI Product Specialist
    Company: Scotiabank
    Location: Toronto, ON

    About our purpose driven winning team:
    We are looking for a successful candidate will work candidate will work closely with enterprise developer tools.
    The successful candidate will ensure best possible solutions and collaborate with finance teams.

    Requirements:
    • Strong proficiency in Power BI Desktop & Power BI Service
    • Extensive hands-on background in DAX and Power Query
    • Experience with Semantic Model / Data Model Design and SQL Development
    • Query Optimization, Star Schema, and Dimensional Modeling
    • Automated regulatory reporting automation
    • Will design enterprise reports
  `;

  const brief = analyzeJobDescription(jdText, { jobTitle: 'Power BI Product Specialist', company: 'Scotiabank' });
  const phrases = brief.keyphrases.map(kp => kp.term);

  // 1. None of the keyphrases should contain trailing or leading '&', '/', '+'
  for (const p of phrases) {
    assert(!/^[&/+\-–—*]/.test(p), `Keyphrase "${p}" must not start with connector symbol`);
    assert(/[a-zA-Z0-9]$/.test(p), `Keyphrase "${p}" must end with alphanumeric character`);
    assert(!/^\s*&\s*$/.test(p), 'Isolated "&" must not be a keyphrase');
    assert(!/^\s*\/\s*$/.test(p), 'Isolated "/" must not be a keyphrase');
  }

  // 2. Banned conversational boilerplate fragments must NOT appear
  const phrasesLower = phrases.map(p => p.toLowerCase());
  assert(!phrasesLower.includes('will'), 'Standalone "will" must not be a keyphrase');
  assert(!phrasesLower.includes('best'), 'Standalone "best" must not be a keyphrase');
  assert(!phrasesLower.includes('solutions'), 'Standalone "solutions" must not be a keyphrase');
  assert(!phrasesLower.includes('purpose driven winning team'), 'Recruiter filler phrase must not be a keyphrase');
  assert(!phrasesLower.includes('teams ensure best possible'), 'Fluff phrase must not be a keyphrase');
  assert(!phrasesLower.includes('candidate will work closely'), 'Conversational filler must not be a keyphrase');
  assert(!phrasesLower.includes('power bi desktop &'), 'Trailing connector phrase must not exist');
  assert(!phrasesLower.includes('& power bi service'), 'Leading connector phrase must not exist');

  // 3. Meaningful technical keyphrases MUST be extracted
  assert(phrasesLower.some(p => p.includes('power bi desktop')), 'Must extract Power BI Desktop');
  assert(phrasesLower.some(p => p.includes('dax')), 'Must extract DAX');
  assert(phrasesLower.some(p => p.includes('sql development') || p.includes('sql')), 'Must extract SQL');
});

test('Suggested Skills To Confirm - Produces strings only (zero [object Object])', () => {
  const profile = {
    name: 'Sahana Rao D',
    target_titles: ['Power BI Developer', 'Data Analyst'],
    skills: ['Power BI', 'SQL', 'DAX', 'Power Query'],
    experience: [{
      title: 'Data Analyst',
      company: 'Wipro',
      bullets: ['Built Power BI reports using DAX and SQL queries.']
    }]
  };

  const keyphrases = [
    { term: 'DAX', weight: 3.0, kind: 'must_have' },
    { term: 'Power BI Service', weight: 2.5, kind: 'must_have' },
    { term: 'Star Schema', weight: 2.0, kind: 'must_have' }
  ];

  const matches = matchKeyphrases(keyphrases, profile);
  const pkg = assembleDeterministicPackage({
    profile,
    jobBrief: { keyphrases },
    termMatches: matches,
    evidenceSelection: { rankedBullets: [] },
    company: 'Scotiabank',
    targetRole: 'Power BI Product Specialist'
  });

  assert(Array.isArray(pkg.suggested_skills_to_confirm), 'suggested_skills_to_confirm must be an array');
  for (const item of pkg.suggested_skills_to_confirm) {
    assert.strictEqual(typeof item, 'string', `Suggested item must be a string, got ${typeof item}`);
    assert(!item.includes('[object Object]'), `Item must not contain [object Object], got "${item}"`);
  }

  for (const item of pkg.unmatched_requirements) {
    assert.strictEqual(typeof item, 'string', `Unmatched item must be a string, got ${typeof item}`);
    assert(!item.includes('[object Object]'), `Item must not contain [object Object], got "${item}"`);
  }
});
