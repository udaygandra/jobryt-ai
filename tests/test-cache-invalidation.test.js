const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buildCacheKey } = require('../scripts/engine/tailor-engine');
const { normalizeIngestedText, mergeSplitSentenceBullets, generatePositionId } = require('../scripts/engine/local-resume-extractor');

test('Universal Text Normalizer: cleans punctuation spacing without domain bias', () => {
  assert.equal(normalizeIngestedText('Python (Pandas, Matplotlib )'), 'Python (Pandas, Matplotlib)');
  assert.equal(normalizeIngestedText('AutoCAD (2D, 3D )'), 'AutoCAD (2D, 3D)');
  assert.equal(normalizeIngestedText('ACLS (Certified )'), 'ACLS (Certified)');
  assert.equal(normalizeIngestedText('Kakatiya Institute (, Kakatiya, University)'), 'Kakatiya Institute (Kakatiya University)');
  assert.equal(normalizeIngestedText('Tools : SQL , Python ; Excel .'), 'Tools: SQL, Python; Excel.');
});

test('Universal Sentence Merger: merges split-sentence bullets into single coherent statements', () => {
  const input = [
    'Led clinical triage procedures for incoming patients across high-volume departments.',
    'Quantified the operational cost of the manual testing procedure - approximately 30-90 minutes per sample',
    'and documented variation between observers and labs as part of the baseline case for automation.',
    'Wrote automated Python scripts for data extraction.'
  ];

  const merged = mergeSplitSentenceBullets(input);
  assert.equal(merged.length, 3);
  assert.match(merged[1], /Quantified the operational cost.+30-90 minutes per sample and documented variation between observers/);
  assert.equal(merged[0], input[0]);
  assert.equal(merged[2], input[3]);
});

test('Universal Algorithmic Position ID: generates deterministic IDs for any career', () => {
  const id1 = generatePositionId('Registered Nurse', 'Toronto General Hospital', '2022 - Present');
  const id2 = generatePositionId('Registered Nurse', 'Toronto General Hospital', '2022 - Present');
  const id3 = generatePositionId('Mechanical Engineer', 'Siemens', '2020 - 2022');

  assert.equal(id1, id2, 'Same inputs must produce identical position ID');
  assert.notEqual(id1, id3, 'Different inputs must produce different IDs');
  assert.match(id1, /^pos_[a-f0-9]{8}$/);
});

test('Multi-Factor Cache Key: produces deterministic SHA-256 hash', () => {
  const base = {
    profile: { name: 'Alex Doe', skills: ['SQL'] },
    promptTemplate: 'Template {{JOB_TITLE}}',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    jobTitle: 'Data Analyst',
    company: 'Acme Corp',
    normalizedJd: 'We are looking for a Data Analyst with SQL.',
    confirmedAdditions: []
  };

  const key1 = buildCacheKey(base);
  const key2 = buildCacheKey({ ...base });

  assert.equal(key1, key2);
  assert.equal(typeof key1, 'string');
  assert.equal(key1.length, 64);
});

test('Multi-Factor Cache Key: invalidates on profile change', () => {
  const base = {
    profile: { name: 'Alex Doe', skills: ['SQL'] },
    promptTemplate: 'Template',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    jobTitle: 'Data Analyst',
    company: 'Acme Corp',
    normalizedJd: 'Job details',
    confirmedAdditions: []
  };

  const keyBase = buildCacheKey(base);
  const keyModified = buildCacheKey({
    ...base,
    profile: { name: 'Alex Doe', skills: ['SQL', 'Python'] }
  });

  assert.notEqual(keyBase, keyModified, 'Profile change must produce cache miss');
});

test('Multi-Factor Cache Key: invalidates on prompt template change', () => {
  const base = {
    profile: { name: 'Alex Doe' },
    promptTemplate: 'Prompt v1',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    jobTitle: 'Nurse',
    company: 'Hospital',
    normalizedJd: 'Details',
    confirmedAdditions: []
  };

  const keyBase = buildCacheKey(base);
  const keyModified = buildCacheKey({ ...base, promptTemplate: 'Prompt v2' });

  assert.notEqual(keyBase, keyModified, 'Prompt change must produce cache miss');
});

test('Multi-Factor Cache Key: invalidates on model or provider change', () => {
  const base = {
    profile: { name: 'Alex Doe' },
    promptTemplate: 'Prompt',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    jobTitle: 'Accountant',
    company: 'Firm',
    normalizedJd: 'Details',
    confirmedAdditions: []
  };

  const keyBase = buildCacheKey(base);
  const keyDiffModel = buildCacheKey({ ...base, model: 'gemini-3.7-flash' });
  const keyDiffProvider = buildCacheKey({ ...base, provider: 'openai', model: 'gpt-4o' });

  assert.notEqual(keyBase, keyDiffModel, 'Model change must produce cache miss');
  assert.notEqual(keyBase, keyDiffProvider, 'Provider change must produce cache miss');
});

test('Multi-Factor Cache Key: invalidates on JD or confirmed additions change', () => {
  const base = {
    profile: { name: 'Alex Doe' },
    promptTemplate: 'Prompt',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    jobTitle: 'Accountant',
    company: 'Firm',
    normalizedJd: 'Original JD text',
    confirmedAdditions: []
  };

  const keyBase = buildCacheKey(base);
  const keyDiffJd = buildCacheKey({ ...base, normalizedJd: 'Updated JD text with new requirements' });
  const keyDiffAdditions = buildCacheKey({ ...base, confirmedAdditions: ['SAP'] });

  assert.notEqual(keyBase, keyDiffJd, 'JD change must produce cache miss');
  assert.notEqual(keyBase, keyDiffAdditions, 'Confirmed additions change must produce cache miss');
});
