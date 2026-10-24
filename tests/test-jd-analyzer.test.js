'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { analyzeJobDescription, learnAcronymPairs, segmentJobDescription } = require('../scripts/engine/jd-analyzer');

const fixturesDir = path.join(__dirname, 'fixtures', 'tailoring', 'jds');
const fixtureFiles = fs.readdirSync(fixturesDir).filter(f => f.endsWith('.json'));

test('Wave 1 JD Analyzer - At least 24 JD fixtures exist across diverse professions', (t) => {
  assert(fixtureFiles.length >= 24, `Expected >= 24 fixtures, found ${fixtureFiles.length}`);
});

test('Wave 1 JD Analyzer - Discards boilerplate sections and categorizes quality', (t) => {
  // Test noisy fixture
  const noisy = JSON.parse(fs.readFileSync(path.join(fixturesDir, '23-noisy-jd.json'), 'utf8'));
  const briefNoisy = analyzeJobDescription(noisy.title, noisy.description);

  assert.equal(briefNoisy.quality, 'noisy', 'Heavy boilerplate JD must be marked noisy');
  const allTerms = briefNoisy.keyphrases.map(k => k.canonical.toLowerCase());
  assert(!allTerms.includes('kombucha'), 'Boilerplate perks like kombucha must not appear in keyphrases');
  assert(!allTerms.includes('affirmative action'), 'EEO terms must not appear in keyphrases');
  assert(!allTerms.includes('ping pong'), 'Perks must not appear in keyphrases');

  // Test thin fixture
  const thin = JSON.parse(fs.readFileSync(path.join(fixturesDir, '22-thin-jd.json'), 'utf8'));
  const briefThin = analyzeJobDescription(thin.title, thin.description);
  assert.equal(briefThin.quality, 'thin', 'Very short JD must be marked thin');

  // Test rich normal fixture
  const sw = JSON.parse(fs.readFileSync(path.join(fixturesDir, '01-software-engineer.json'), 'utf8'));
  const briefSw = analyzeJobDescription(sw.title, sw.description);
  assert.equal(briefSw.quality, 'rich', 'Standard complete JD must be marked rich');
});

test('Wave 1 JD Analyzer - Detects non-English job descriptions', (t) => {
  const spanish = JSON.parse(fs.readFileSync(path.join(fixturesDir, '24-non-english-jd.json'), 'utf8'));
  const briefSpanish = analyzeJobDescription(spanish.title, spanish.description);

  assert.equal(briefSpanish.lang_supported, false, 'Spanish JD must be flagged with lang_supported: false');

  const english = JSON.parse(fs.readFileSync(path.join(fixturesDir, '01-software-engineer.json'), 'utf8'));
  const briefEnglish = analyzeJobDescription(english.title, english.description);
  assert.equal(briefEnglish.lang_supported, true, 'English JD must be flagged with lang_supported: true');
});

test('Wave 1 JD Analyzer - Learns acronym-expansion pairs', (t) => {
  const acct = JSON.parse(fs.readFileSync(path.join(fixturesDir, '04-staff-accountant.json'), 'utf8'));
  const nurse = JSON.parse(fs.readFileSync(path.join(fixturesDir, '03-registered-nurse.json'), 'utf8'));
  const mech = JSON.parse(fs.readFileSync(path.join(fixturesDir, '05-mechanical-engineer.json'), 'utf8'));

  const acctBrief = analyzeJobDescription(acct.title, acct.description);
  assert(acctBrief.acronyms['GAAP'], 'Must learn GAAP acronym');
  assert(acctBrief.acronyms['GAAP'].includes('Generally Accepted Accounting Principles'), 'Must learn GAAP expansion');

  const nurseBrief = analyzeJobDescription(nurse.title, nurse.description);
  assert(nurseBrief.acronyms['EHR'], 'Must learn EHR acronym');

  const mechBrief = analyzeJobDescription(mech.title, mech.description);
  assert(mechBrief.acronyms['FEA'], 'Must learn FEA acronym');
  assert(mechBrief.acronyms['FEA'].includes('Finite Element Analysis'), 'Must learn FEA expansion');
});

test('Wave 1 JD Analyzer - Extracts domain-relevant must-haves across diverse professions', (t) => {
  const testCases = [
    {
      file: '01-software-engineer.json',
      expectedMustHaves: ['typescript', 'node.js', 'react', 'postgresql'],
      expectedYears: 5,
      expectedSeniority: 'senior',
      expectedWorkMode: 'remote'
    },
    {
      file: '03-registered-nurse.json',
      expectedMustHaves: ['registered nurse', 'critical care', 'bls', 'acls'],
      expectedYears: 3,
      expectedSeniority: 'unspecified'
    },
    {
      file: '04-staff-accountant.json',
      expectedMustHaves: ['gaap', 'general ledger', 'reconciliation'],
      expectedYears: 3
    },
    {
      file: '05-mechanical-engineer.json',
      expectedMustHaves: ['solidworks', 'finite element analysis', 'gd&t'],
      expectedYears: 6,
      expectedSeniority: 'senior'
    },
    {
      file: '06-commercial-electrician.json',
      expectedMustHaves: ['electrician', 'conduit', 'nec', 'osha'],
      expectedYears: 4
    },
    {
      file: '07-b2b-sales-rep.json',
      expectedMustHaves: ['salesforce', 'quota', 'saas'],
      expectedYears: 5
    },
    {
      file: '12-cfo-finance-exec.json',
      expectedMustHaves: ['cfo', 'capital allocation', 'gaap'],
      expectedYears: 12,
      expectedSeniority: 'executive'
    }
  ];

  for (const tc of testCases) {
    const data = JSON.parse(fs.readFileSync(path.join(fixturesDir, tc.file), 'utf8'));
    const brief = analyzeJobDescription(data.title, data.description);

    const extractedCanonical = brief.keyphrases.map(k => k.canonical.toLowerCase()).join(' ');

    for (const term of tc.expectedMustHaves) {
      assert(
        extractedCanonical.includes(term.toLowerCase()),
        `Expected term "${term}" to be extracted for ${tc.file}. Extracted: ${extractedCanonical.slice(0, 200)}...`
      );
    }

    if (tc.expectedYears !== undefined) {
      assert.equal(brief.yearsRequired, tc.expectedYears, `Years required mismatch for ${tc.file}`);
    }
    if (tc.expectedSeniority !== undefined) {
      assert.equal(brief.seniority, tc.expectedSeniority, `Seniority mismatch for ${tc.file}`);
    }
    if (tc.expectedWorkMode !== undefined) {
      assert.equal(brief.workMode, tc.expectedWorkMode, `Work mode mismatch for ${tc.file}`);
    }
  }
});
