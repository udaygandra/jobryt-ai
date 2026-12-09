const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { runParseScore } = require('../scripts/engine/node-logic');

function runTests() {
  console.log('======================================================================');
  console.log('🧪 PHASE 122: TRANSPARENT GEMINI vs HEURISTIC SCORING LOGS & BADGES');
  console.log('======================================================================\n');

  const testProfile = {
    name: 'Global Candidate',
    target_titles: ['Full Stack Developer'],
    locations: ['Toronto, ON, Canada'],
    country_scope: 'CA',
    experience_years: 6,
    skills: {
      'Programming': ['TypeScript', 'JavaScript', 'Node.js', 'React', 'SQL']
    }
  };

  const testJob = {
    id: 'job_122_test',
    title: 'Full Stack Developer',
    company: 'NorthStar Tech',
    location: 'Toronto, ON',
    description: 'Looking for a Full Stack Developer with TypeScript, React, Node.js, and SQL experience.'
  };

  // 1. Valid Gemini JSON -> scored_by === 'Gemini' + scoring_model preserved
  const validRaw = JSON.stringify({
    breakdown: {
      skills_fit_score: 90,
      seniority_fit_score: 88,
      function_fit_score: 92,
      location_fit_score: 95
    },
    should_apply: true,
    priority_level: 'High',
    key_matched_skills: ['TypeScript', 'React', 'Node.js'],
    missing_skills: [],
    reasoning: 'Strong match across TypeScript, React, and Node.js in Toronto.',
    why_this_fits: 'Direct alignment with full-stack requirements.'
  });

  const geminiRes = runParseScore(
    { json: { ...testJob, rawText: validRaw, scoring_model: 'gemini-3.8-flash' } },
    testProfile,
    { country_scope: 'CA' }
  ).json;

  assert.strictEqual(geminiRes.scored_by, 'Gemini', 'Valid LLM JSON must set scored_by="Gemini"');
  assert.strictEqual(geminiRes.scoring_model, 'gemini-3.8-flash', 'scoring_model must be preserved');
  assert.ok(geminiRes.score >= 80, `Expected high Gemini score, got ${geminiRes.score}`);
  console.log('  ✔ [1] Valid Gemini JSON -> scored_by="Gemini", scoring_model preserved');

  // 2. Malformed LLM JSON -> scored_by === 'Heuristic' + explicit heuristic_reason
  const malformedRes = runParseScore(
    { json: { ...testJob, rawText: '{not valid json at all', scoring_model: 'gemini-3.8-flash' } },
    testProfile,
    { country_scope: 'CA' }
  ).json;

  assert.strictEqual(malformedRes.scored_by, 'Heuristic', 'Malformed JSON must fall back to scored_by="Heuristic"');
  assert.strictEqual(
    malformedRes.heuristic_reason,
    'Malformed or unparseable LLM JSON response',
    `Unexpected heuristic_reason: ${malformedRes.heuristic_reason}`
  );
  console.log('  ✔ [2] Malformed LLM JSON -> scored_by="Heuristic" with explicit JSON parse reason');

  // 3. Explicit llm_failed -> scored_by === 'Heuristic' + explicit LLM failure reason
  const failedRes = runParseScore(
    { json: { ...testJob, llm_failed: true } },
    testProfile,
    { country_scope: 'CA' }
  ).json;

  assert.strictEqual(failedRes.scored_by, 'Heuristic');
  assert.strictEqual(failedRes.heuristic_reason, 'LLM provider call failed');
  console.log('  ✔ [3] llm_failed=true -> scored_by="Heuristic" with explicit LLM failure reason');

  // 4. Pipeline & UI static contract verification
  const pipelineSrc = fs.readFileSync(path.join(__dirname, '../src/routes/pipeline.js'), 'utf8');
  assert.ok(pipelineSrc.includes('[Gemini Scoring]'), 'pipeline.js must log [Gemini Scoring]');
  assert.ok(pipelineSrc.includes('[Heuristic Scoring]'), 'pipeline.js must log [Heuristic Scoring]');
  assert.ok(!pipelineSrc.includes('[AI Scoring]'), 'pipeline.js must not emit ambiguous [AI Scoring] label');
  assert.ok(pipelineSrc.includes('scoredByGemini') && pipelineSrc.includes('scoredByHeuristic'), 'pipeline.js must track scoredByGemini and scoredByHeuristic');
  assert.ok(pipelineSrc.includes('heuristicReasons'), 'pipeline.js must track heuristicReasons breakdown');

  const oppSrc = fs.readFileSync(path.join(__dirname, '../public/js/opportunities.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.ok(!oppSrc.includes('scoring-engine-badge'), 'opportunities.js must not clutter job cards with internal scoring-engine-badge');
  assert.ok(!htmlSrc.includes('id="metric-model"') && !htmlSrc.includes('Active Model: gemini-3.8-flash'), 'index.html must not display static Model: gemini-3.8-flash badge');
  console.log('  ✔ [4] pipeline.js backend logs/telemetry & clean UI contracts verified');

  console.log('\n🎉 ALL PHASE 122 SCORING TRANSPARENCY TESTS PASSED!');
}

runTests();
