const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');

const { router } = require('../src/routes/profile');
const { validateTailored } = require('../scripts/engine/validate-tailored');

test('Confirmed Additions Store and Profile Invariance', async (t) => {
  const dataDir = path.join(__dirname, '..', 'data', 'profiles');
  const masterPath = path.join(dataDir, 'master-profile.json');
  const confirmedPath = path.join(dataDir, 'confirmed-additions.json');

  // Snapshot master profile before test
  const originalMaster = fs.readFileSync(masterPath, 'utf8');

  // Setup express test app
  const app = express();
  app.use(express.json());
  app.use('/api/profile', router);

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;
  const baseUrl = `http://localhost:${port}/api/profile/confirmed-additions`;

  await t.test('GET /confirmed-additions returns store structure', async () => {
    const res = await fetch(baseUrl);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.candidate_id, 'Should have candidate_id');
    assert.ok(Array.isArray(data.confirmed_skills), 'Should have confirmed_skills array');
    assert.ok(Array.isArray(data.confirmed_metrics), 'Should have confirmed_metrics array');
    assert.ok(Array.isArray(data.denied_additions), 'Should have denied_additions array');
  });

  await t.test('POST /confirmed-additions adds a confirmed skill and metric', async () => {
    // Add confirmed skill
    const skillRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'skill',
        item: {
          name: 'Apache Kafka',
          category: 'Streaming',
          evidence: 'Used in side project 2024'
        }
      })
    });
    assert.equal(skillRes.status, 200);
    const skillData = await skillRes.json();
    assert.ok(skillData.success);
    assert.ok(skillData.store.confirmed_skills.some(s => s.name === 'Apache Kafka'));

    // Add confirmed metric
    const metricRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'metric',
        item: {
          position_id: 'pos_01',
          metric: 'Processed 500k records/sec',
          notes: 'Benchmarked in Q3'
        }
      })
    });
    assert.equal(metricRes.status, 200);
    const metricData = await metricRes.json();
    assert.ok(metricData.success);
    assert.ok(metricData.store.confirmed_metrics.some(m => m.metric.includes('500k')));
  });

  await t.test('Validator allows confirmed skill that is not in master profile', () => {
    const mockProfile = {
      name: 'Test Candidate',
      profession: 'Software Engineer',
      skills: ['Python', 'SQL'],
      experience: []
    };

    const tailoredWithUnconfirmed = {
      fit_level: 'high',
      tailored_role_title: 'Software Engineer',
      tailored_summary: 'Experienced software engineer delivering scalable solutions.',
      cover_letter: 'Dear Hiring Manager, I am writing to express interest in the role.',
      categorized_skills: {
        'Big Data': ['Apache Kafka', 'Python']
      },
      tailored_experience: []
    };

    // Without confirmed addition: fails with UNVERIFIED_SKILL
    const unconfirmedResult = validateTailored(tailoredWithUnconfirmed, mockProfile, []);
    assert.equal(unconfirmedResult.isValid, false);
    assert.ok(unconfirmedResult.errors.some(e => e.code === 'UNVERIFIED_SKILL' && (e.message || e.details || '').includes('Apache Kafka')));

    // With confirmed addition: PASSES!
    const confirmedResult = validateTailored(tailoredWithUnconfirmed, mockProfile, [
      { name: 'Apache Kafka', category: 'Streaming' }
    ]);
    assert.equal(confirmedResult.isValid, true);

  });

  await t.test('DELETE /confirmed-additions removes skill and metric', async () => {
    // Delete skill
    const delSkill = await fetch(`${baseUrl}?type=skill&value=Apache%20Kafka`, {
      method: 'DELETE'
    });
    assert.equal(delSkill.status, 200);
    const delSkillData = await delSkill.json();
    assert.ok(!delSkillData.store.confirmed_skills.some(s => s.name === 'Apache Kafka'));

    // Delete metric
    const delMetric = await fetch(`${baseUrl}?type=metric&value=Processed%20500k%20records/sec`, {
      method: 'DELETE'
    });
    assert.equal(delMetric.status, 200);
    const delMetricData = await delMetric.json();
    assert.ok(!delMetricData.store.confirmed_metrics.some(m => m.metric.includes('500k')));
  });

  await t.test('Master profile is 100% immutable throughout confirmed additions workflow', () => {
    const currentMaster = fs.readFileSync(masterPath, 'utf8');
    assert.equal(currentMaster, originalMaster, 'master-profile.json must NEVER be altered during confirmed additions operations');
  });

  // Teardown
  server.close();
  // Reset confirmed-additions.json to clean state
  fs.writeFileSync(confirmedPath, JSON.stringify({
    candidate_id: 'master-profile',
    version: 1,
    confirmed_skills: [],
    confirmed_metrics: [],
    denied_additions: []
  }, null, 2), 'utf8');
});
