'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDynamicGenerationPrompt, callLLMProvider } = require('../scripts/engine/llm-provider');

const sampleProfile = {
  name: 'Alex Mercer',
  headline: 'Full Stack Engineer',
  years_of_experience: 7,
  target_titles: ['Senior Software Engineer', 'Lead Developer'],
  skills: ['TypeScript', 'Node.js', 'PostgreSQL', 'React', 'Docker'],
  experience: [
    {
      id: 'role-1',
      title: 'Senior Software Engineer',
      company: 'TechFlow Systems',
      period: '2021 - Present',
      bullets: [
        'Architected real-time messaging pipeline handling 40,000 events/sec with 99.99% uptime',
        'Led transition from monolith to containerized microservices reducing deploy cycles by 60%'
      ]
    }
  ]
};

test('Wave 0 Contract - Options Object Calling Style injects JD, Title, and Company', (t) => {
  const uniqueJdMarker = 'UNIQUE_JD_REQ_78492019482_MUST_APPEAR';
  const uniqueTitleMarker = 'Principal Distributed Systems Architect';
  const uniqueCompanyMarker = 'Aetherius Quantum Corp';

  const prompt = buildDynamicGenerationPrompt({
    profile: sampleProfile,
    jdText: uniqueJdMarker,
    targetRole: uniqueTitleMarker,
    companyName: uniqueCompanyMarker,
    guardedTitle: uniqueTitleMarker,
    yearsExperience: '7 years',
    confirmedAdditions: ['Kubernetes']
  });

  assert(prompt.includes(uniqueJdMarker), 'Prompt must include the unique JD marker');
  assert(prompt.includes(uniqueTitleMarker), 'Prompt must include the unique job title');
  assert(prompt.includes(uniqueCompanyMarker), 'Prompt must include the unique company name');
  assert(!prompt.includes('Title: Target Role'), 'Prompt must NOT contain default "Title: Target Role" when real title is supplied');
  assert(!prompt.includes('Company: Target Company'), 'Prompt must NOT contain default "Company: Target Company" when real company is supplied');
});

test('Wave 0 Contract - Positional Calling Style injects JD, Title, and Company', (t) => {
  const uniqueJdMarker = 'POSITIONAL_JD_MARKER_9938172648';
  const uniqueTitleMarker = 'Lead Cloud Reliability Engineer';
  const uniqueCompanyMarker = 'Vertex Cloud Services';

  const prompt = buildDynamicGenerationPrompt(
    sampleProfile,
    uniqueJdMarker,
    uniqueTitleMarker,
    uniqueCompanyMarker
  );

  assert(prompt.includes(uniqueJdMarker), 'Prompt must include the positional JD marker');
  assert(prompt.includes(uniqueTitleMarker), 'Prompt must include the positional job title');
  assert(prompt.includes(uniqueCompanyMarker), 'Prompt must include the positional company name');
  assert(!prompt.includes('Title: Target Role'), 'Prompt must NOT contain default "Title: Target Role"');
  assert(!prompt.includes('Company: Target Company'), 'Prompt must NOT contain default "Company: Target Company"');
});

test('Wave 0 Contract - Gemini systemInstruction & generationConfig temperature/maxOutputTokens plumbing', async (t) => {
  let capturedRequest = null;
  const mockHttp = async (config) => {
    capturedRequest = config;
    return {
      candidates: [{
        content: {
          parts: [{ text: JSON.stringify({ ok: true }) }]
        }
      }]
    };
  };

  const res = await callLLMProvider({
    prompt: 'User prompt test text',
    systemInstruction: 'System instruction contract test',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    env: { GEMINI_API_KEY: 'test-fake-key' },
    httpRequestHelper: mockHttp,
    options: {
      temperature: 0.35,
      maxOutputTokens: 6000
    }
  });

  assert(res.success, 'LLM call must succeed');
  assert(capturedRequest, 'HTTP request must be captured');
  assert.equal(capturedRequest.body.systemInstruction?.parts?.[0]?.text, 'System instruction contract test');
  assert.equal(capturedRequest.body.generationConfig?.temperature, 0.35);
  assert.equal(capturedRequest.body.generationConfig?.maxOutputTokens, 6000);
  assert.equal(capturedRequest.body.generationConfig?.responseMimeType, 'application/json');
  // Prompt is in user contents, not duplicated in user role for system instruction
  assert.equal(capturedRequest.body.contents.length, 1);
  assert.equal(capturedRequest.body.contents[0].parts[0].text, 'User prompt test text');
});

test('Wave 0 Contract - OpenAI & Claude options plumbing', async (t) => {
  // 1. OpenAI
  let capturedOpenAi = null;
  await callLLMProvider({
    prompt: 'OpenAI prompt',
    systemInstruction: 'OpenAI system',
    provider: 'openai',
    model: 'gpt-4o-mini',
    env: { OPENAI_API_KEY: 'test-fake-openai' },
    httpRequestHelper: async (cfg) => {
      capturedOpenAi = cfg;
      return { choices: [{ message: { content: '{}' } }] };
    },
    options: { temperature: 0.25, maxOutputTokens: 3500 }
  });

  assert.equal(capturedOpenAi.body.temperature, 0.25);
  assert.equal(capturedOpenAi.body.max_tokens, 3500);
  assert.equal(capturedOpenAi.body.messages[0].role, 'system');
  assert.equal(capturedOpenAi.body.messages[0].content, 'OpenAI system');

  // 2. Claude
  let capturedClaude = null;
  await callLLMProvider({
    prompt: 'Claude prompt',
    systemInstruction: 'Claude system',
    provider: 'claude',
    model: 'claude-3-5-sonnet-20241022',
    env: { ANTHROPIC_API_KEY: 'test-fake-claude' },
    httpRequestHelper: async (cfg) => {
      capturedClaude = cfg;
      return { content: [{ text: '{}' }] };
    },
    options: { temperature: 0.15, maxOutputTokens: 8192 }
  });

  assert.equal(capturedClaude.body.temperature, 0.15);
  assert.equal(capturedClaude.body.max_tokens, 8192);
  assert.equal(capturedClaude.body.system, 'Claude system');
});
