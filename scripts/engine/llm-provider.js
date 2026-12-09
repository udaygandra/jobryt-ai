/**
 * llm-provider.js — Unified LLM API Integration
 *
 * PURPOSE:
 *   Provides a unified interface for calling multiple LLM providers:
 *   Gemini, OpenAI, Anthropic/Claude, Groq, DeepSeek, OpenRouter, and Ollama.
 *   Handles retries, rate limiting, and unified JSON response parsing.
 *
 * USAGE:
 *   const { callLLMProvider } = require('./llm-provider');
 *   const result = await callLLMProvider({ provider: 'gemini', prompt: 'Hello' });
 */

const { loadPrompt } = require('../core/prompt-loader');
const {
  getNextAvailableKeyAndModel,
  recordKeyModelCall,
  recordKeyModelError,
  releaseInFlight,
  getNextWaterfallModel,
  getAvailableWaterfallModels,
  isModelAvailable,
  recordModelCall,
  recordModelError
} = require('./llm-state-manager');


// ── Default Models Configuration ─────────────────────────────────────────────
const DEFAULT_MODELS = {
  gemini: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3-flash-preview', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemma-4-31b', 'gemma-4-26b'],
  google: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3-flash-preview', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemma-4-31b', 'gemma-4-26b'],
  openai: ['gpt-4o-mini', 'gpt-4o', 'o3-mini', 'gpt-3.5-turbo'],
  claude: ['claude-3-5-haiku-20241022', 'claude-3-5-sonnet-20241022', 'claude-3-haiku-20240307'],
  anthropic: ['claude-3-5-haiku-20241022', 'claude-3-5-sonnet-20241022', 'claude-3-haiku-20240307'],
  groq: ['llama-3.3-70b-versatile', 'deepseek-r1-distill-llama-70b', 'llama-3.1-8b-instant'],
  deepseek: ['deepseek-chat', 'deepseek-reasoner'],
  openrouter: ['meta-llama/llama-3.3-70b-instruct', 'openai/gpt-4o-mini', 'anthropic/claude-3.5-haiku'],
  ollama: ['llama3.2', 'llama3', 'mistral', 'qwen2.5'],
};

// ── Core LLM Calling Function ───────────────────────────────────────────────
/**
 * Calls an LLM provider using either a provided HTTP helper or the native fetch API.
 * Supports fallback to a list of models if the primary model fails.
 */
async function callLLMProvider({ prompt, systemInstruction = '', provider, model, env = process.env, httpRequestHelper = null, options = {} }) {
  const selectedProvider = (provider || env.LLM_PROVIDER || 'gemini').toLowerCase().trim();
  const waterfallStartMs = Date.now();
  const maxTotalMs = Number(options.maxTotalMs || 0);

  // Helper for making HTTP requests with automatic 429 rate limit retries
  const makeRequest = async (config) => {
    if (httpRequestHelper) return await httpRequestHelper(config);

    const headers = config.headers || {};
    if (config.json && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

    const defaultTimeout = options.lowLatency ? 4500 : 8000;
    const baseTimeout = config.timeoutMs || options.timeoutMs || defaultTimeout;
    const remainingBudgetMs = maxTotalMs > 0 ? (maxTotalMs - (Date.now() - waterfallStartMs)) : null;
    if (remainingBudgetMs !== null && remainingBudgetMs <= 0) {
      throw new Error(`Waterfall deadline exceeded (${maxTotalMs}ms)`);
    }
    const effectiveTimeout = remainingBudgetMs !== null
      ? Math.max(2500, Math.min(baseTimeout, remainingBudgetMs))
      : baseTimeout;

    const res = await fetch(config.url, {
      method: config.method || 'POST',
      headers,
      body: config.body ? JSON.stringify(config.body) : undefined,
      signal: AbortSignal.timeout(effectiveTimeout)
    });

    if (!res.ok) {
      const errText = await res.text();
      const isExhausted = errText.includes('RESOURCE_EXHAUSTED') || errText.includes('Quota exceeded');

      // Auto-retry once on 429 (Rate Limit) if not completely exhausted
      if (res.status === 429 && !isExhausted && (!config._retryCount || config._retryCount < 1)) {
        let waitMs = 3000;
        try {
          const parsedErr = JSON.parse(errText);
          const retryInfo = parsedErr.error?.details?.find(d => d['@type']?.includes('RetryInfo'));
          if (retryInfo?.retryDelay?.endsWith('s')) {
            waitMs = (parseFloat(retryInfo.retryDelay.replace('s', '')) + 1) * 1000;
          }
        } catch (_) { }

        const actualWait = Math.min(waitMs, 3000);
        console.log(`⚠️ HTTP 429 Rate limited. Waiting ${Math.round(actualWait / 1000)}s before retry...`);
        await new Promise(r => setTimeout(r, actualWait));

        config._retryCount = (config._retryCount || 0) + 1;
        return await makeRequest(config);
      }
      throw new Error(`HTTP ${res.status}: ${errText}`);
    }
    return await res.json();
  };

  // Helper to resolve API keys from env or durable settings.json
  const getKey = (envVarName, providerKeyName) => {
    if (env && env[envVarName]) return env[envVarName];
    if (process.env[envVarName]) return process.env[envVarName];
    try {
      const { getSettings } = require('../core/settings-helper');
      const s = getSettings();
      if (s && s.api_keys) {
        if (s.api_keys.llm && s.api_keys.llm.key && (s.api_keys.llm.provider === selectedProvider || s.api_keys.llm.provider === providerKeyName)) {
          return s.api_keys.llm.key;
        }
        if (s.api_keys[providerKeyName]) return s.api_keys[providerKeyName];
      }
    } catch (_) { }
    return '';
  };

  // 1. Google Gemini Multi-Key Pool & Highest-Model Waterfall Execution
  if (selectedProvider === 'gemini' || selectedProvider === 'google') {
    let poolKeys = Array.isArray(options.keys) && options.keys.length > 0
      ? options.keys.filter(k => k && k.is_active !== false && k.key)
      : [];
    if (poolKeys.length === 0) {
      try {
        const { getSettings } = require('../core/settings-helper');
        const s = getSettings();
        if (s?.api_keys?.gemini_keys && Array.isArray(s.api_keys.gemini_keys) && s.api_keys.gemini_keys.length > 0) {
          poolKeys = s.api_keys.gemini_keys.filter(k => k.is_active !== false);
        }
      } catch (_) { }
    }

    if (poolKeys.length === 0) {
      const singleKey = getKey('GEMINI_API_KEY', 'gemini') || getKey('GOOGLE_API_KEY', 'google');
      if (singleKey) {
        poolKeys = [{ id: 'default_key', key: singleKey, label: 'Default Account', is_active: true }];
      }
    }

    if (poolKeys.length === 0) {
      throw new Error('GEMINI_API_KEY is not set. Please add a Gemini API key in Settings.');
    }

    const estTokens = prompt?.length ? Math.ceil(prompt.length / 4) : 0;
    const taskType = options.taskType || (options.lowLatency ? 'score' : 'default');
    const maxAttempts = Math.max(10, poolKeys.length * 6);
    let lastGeminiError = null;
    let waitedForCooldown = false;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (maxTotalMs > 0 && (Date.now() - waterfallStartMs) >= maxTotalMs) {
        lastGeminiError = new Error(`Waterfall deadline exceeded (${maxTotalMs}ms)`);
        break;
      }
      const selection = getNextAvailableKeyAndModel({ keys: poolKeys, estTokens, taskType, reserve: !model });

      if (!model && selection.waitMs > 0) {
        if (!options.lowLatency && !waitedForCooldown && selection.waitMs <= 25000) {
          waitedForCooldown = true;
          console.log(`⏳ [Gemini Pool] All tiers in brief RPM cooldown — waiting ${Math.ceil(selection.waitMs / 1000)}s before resuming...`);
          await new Promise(r => setTimeout(r, selection.waitMs));
          continue;
        }
        lastGeminiError = new Error(`All Gemini keys in RPM cooldown (next available in ${Math.ceil(selection.waitMs / 1000)}s)`);
        break;
      }

      const currentModel = model || selection.modelId || selection.model?.modelId || selection.model?.id || 'gemini-4-hydrogen';
      const activeKey = selection.key;
      const keyId = selection.keyId;

      try {
        // Skip non-JSON / high-latency Gemma or stalled upstream tiers when structured JSON or fast interactive mode is requested
        if (!model && (options.skipGemma || options.lowLatency) && /^gemma-/i.test(currentModel)) {
          recordKeyModelError(keyId, currentModel, new Error('Skipped slow Gemma tier for fast JSON synthesis'));
          continue;
        }

        const wantPlainText = options.responseFormat === 'text' || options.jsonMode === false;
        const cleanPrompt = (typeof prompt === 'string' && prompt.trim().length > 0) ? prompt : (options.prompt || 'Evaluate fit and output JSON: {"score": 75, "reason": "Evaluated"}');
        const contents = [{ role: 'user', parts: [{ text: cleanPrompt }] }];
        const body = {
          contents,
          generationConfig: {
            responseMimeType: wantPlainText ? 'text/plain' : 'application/json',
            temperature: typeof options.temperature === 'number' ? options.temperature : 0.4,
            maxOutputTokens: options.maxOutputTokens || options.max_tokens || 8192
          }
        };
        if (options.topP !== undefined) body.generationConfig.topP = options.topP;
        if (systemInstruction) {
          body.systemInstruction = { parts: [{ text: systemInstruction }] };
        }

        const response = await makeRequest({
          url: `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:generateContent`,
          headers: { 'x-goog-api-key': activeKey },
          body,
          json: true,
        });

        const rawText = response.candidates?.[0]?.content?.parts?.[0]?.text || '';
        recordKeyModelCall(keyId, currentModel, estTokens);

        return {
          success: true,
          provider: 'gemini',
          model: currentModel,
          model_used: currentModel,
          keyId,
          email: selection.email || '',
          rawText,
          response
        };
      } catch (err) {
        const errMsg = err.message || '';
        console.warn(`[Gemini Pool] Key [${keyId || 'default'}] on model [${currentModel}] failed: ${errMsg}`);
        recordKeyModelError(keyId, currentModel, err);
        lastGeminiError = err;

        if (model) break; // User explicitly locked a single model
      } finally {
        if (selection.reserved) {
          releaseInFlight(keyId, selection.modelId || currentModel, estTokens);
        }
      }
    }

    return {
      success: false,
      provider: 'gemini',
      error: lastGeminiError ? lastGeminiError.message : 'All Gemini pool keys and models exhausted'
    };
  }

  // 2. Non-Gemini Providers (OpenAI, Claude, etc.)
  let modelList = model ? [model] : (DEFAULT_MODELS[selectedProvider] || DEFAULT_MODELS.gemini);
  let lastError = null;

  for (const currentModel of modelList) {
    if (maxTotalMs > 0 && (Date.now() - waterfallStartMs) >= maxTotalMs) {
      lastError = new Error(`Waterfall deadline exceeded (${maxTotalMs}ms)`);
      break;
    }
    try {

      // 2. OpenAI / Groq / DeepSeek / OpenRouter (OpenAI-compatible APIs)
      if (['openai', 'groq', 'deepseek', 'openrouter'].includes(selectedProvider)) {
        const keyMap = { openai: 'OPENAI_API_KEY', groq: 'GROQ_API_KEY', deepseek: 'DEEPSEEK_API_KEY', openrouter: 'OPENROUTER_API_KEY' };
        const baseMap = { openai: 'https://api.openai.com/v1', groq: 'https://api.groq.com/openai/v1', deepseek: 'https://api.deepseek.com/v1', openrouter: 'https://openrouter.ai/api/v1' };

        const apiKey = getKey(keyMap[selectedProvider], selectedProvider);
        const baseUrl = (env[`${selectedProvider.toUpperCase()}_BASE_URL`] || baseMap[selectedProvider]).replace(/\/+$/, '');

        if (!apiKey) throw new Error(`${keyMap[selectedProvider]} is not set.`);

        const messages = [];
        if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });
        messages.push({ role: 'user', content: prompt });

        const wantPlainText = options.responseFormat === 'text' || options.jsonMode === false;
        const body = {
          model: currentModel,
          messages,
          temperature: typeof options.temperature === 'number' ? options.temperature : 0.4,
          max_tokens: options.maxOutputTokens || options.max_tokens || 4096
        };
        if (!wantPlainText) body.response_format = { type: 'json_object' };
        if (options.topP !== undefined) body.top_p = options.topP;

        const response = await makeRequest({
          url: `${baseUrl}/chat/completions`,
          headers: { 'Authorization': `Bearer ${apiKey}` },
          body,
          json: true,
        });
        const rawText = response.choices?.[0]?.message?.content || '';
        return { success: true, provider: selectedProvider, model: currentModel, model_used: currentModel, rawText, response };
      }

      // 3. Anthropic (Claude)
      if (selectedProvider === 'claude' || selectedProvider === 'anthropic') {
        const apiKey = getKey('ANTHROPIC_API_KEY', 'claude') || getKey('CLAUDE_API_KEY', 'claude');
        if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set.');

        const body = {
          model: currentModel,
          max_tokens: options.maxOutputTokens || options.max_tokens || 8192,
          system: systemInstruction || undefined,
          messages: [{ role: 'user', content: prompt }],
        };
        if (typeof options.temperature === 'number') body.temperature = options.temperature;
        if (options.topP !== undefined) body.top_p = options.topP;

        const response = await makeRequest({
          url: 'https://api.anthropic.com/v1/messages',
          headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
          body,
          json: true,
        });
        const rawText = response.content?.[0]?.text || '';
        return { success: true, provider: 'claude', model: currentModel, model_used: currentModel, rawText, response };
      }

      // 4. Ollama (Local)
      if (selectedProvider === 'ollama') {
        const baseUrl = (env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/+$/, '');
        const fullPrompt = systemInstruction ? `${systemInstruction}\n\n${prompt}` : prompt;

        const wantPlainText = options.responseFormat === 'text' || options.jsonMode === false;
        const body = { model: currentModel, prompt: fullPrompt, stream: false };
        if (!wantPlainText) body.format = 'json';
        if (typeof options.temperature === 'number') body.options = { temperature: options.temperature };

        const response = await makeRequest({
          url: `${baseUrl}/api/generate`,
          body,
          json: true,
        });
        const rawText = response.response || response.choices?.[0]?.message?.content || '';
        return { success: true, provider: selectedProvider, model: currentModel, model_used: currentModel, rawText, response };
      }

      throw new Error(`Unsupported LLM provider: ${selectedProvider}`);
    } catch (err) {
      const errMsg = err.message || '';
      console.log(`[LLM] Provider ${selectedProvider} with model ${currentModel} failed:`, errMsg);
      recordModelError(currentModel, err);
      lastError = err;
    }
  }

  return { success: false, provider: selectedProvider, error: lastError ? lastError.message : 'All models failed' };
}

// ── Utility: Parse JSON output across different providers ───────────────────
function extractLLMResponseText(item) {
  if (!item) return '';
  if (typeof item === 'string') return item;
  if (item.candidates?.[0]?.content?.parts?.[0]) return item.candidates[0].content.parts[0].text || ''; // Gemini
  if (item.choices?.[0]?.message) return item.choices[0].message.content || ''; // OpenAI/Groq/Ollama Chat
  if (item.content?.[0]?.text) return item.content[0].text || ''; // Anthropic
  if (item.response) return item.response || ''; // Ollama native
  if (item.rawText) return item.rawText;
  return '';
}

function parseLLMJsonResponse(rawText) {
  if (!rawText) return null;
  const cleanText = String(rawText)
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  try {
    return JSON.parse(cleanText);
  } catch (_) { }

  const start = cleanText.indexOf('{');
  const end = cleanText.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    try {
      return JSON.parse(cleanText.slice(start, end + 1));
    } catch (_) { }
  }
  return null;
}


// ── Dynamic Prompts ─────────────────────────────────────────────────────────

function buildDynamicScoringPrompt(profileObj, jobTitle, jobDescription, company = 'Direct Employer') {
  const name = profileObj.name || 'Candidate';
  const targetTitles = Array.isArray(profileObj.target_titles) ? profileObj.target_titles.join(', ') : (profileObj.target_titles || 'N/A');
  const skills = Array.isArray(profileObj.skills) ? profileObj.skills.join(', ') : (profileObj.skills || 'N/A');
  const locations = Array.isArray(profileObj.locations) ? profileObj.locations.join(', ') : (profileObj.locations || 'Remote / Any');
  const summary = profileObj.summary || '';
  const workStatus = profileObj.contact?.status || profileObj.work_authorization || 'Permanent Resident / Authorized to work';
  const yearsExperience = profileObj.years_of_experience || (Array.isArray(profileObj.experience) ? Math.max(1, profileObj.experience.length * 2) : 3);

  const experienceSummary = Array.isArray(profileObj.experience)
    ? profileObj.experience.map(e => `${e.role}${e.project ? ` (${e.project})` : ''} at ${e.company} (${e.dates})`).join('; ')
    : '';

  const fallbackScoringPrompt = `You are evaluating one job posting against one candidate.
<candidate>
Name: {{CANDIDATE_NAME}}
Target roles: {{TARGET_ROLES}}
Locations / work preferences: {{LOCATIONS}}
Work authorization: {{WORK_STATUS}}
Years of experience: {{YEARS_EXPERIENCE}}
Skills: {{SKILLS}}
Summary: {{SUMMARY}}
Experience overview: {{EXPERIENCE_SUMMARY}}
</candidate>

<job_posting>
Title: {{JOB_TITLE}}
Company: {{COMPANY}}
Description: {{JOB_DESCRIPTION}}
</job_posting>

SPECIAL EDGE CASE: If no specific technical skills are mentioned in the job description, set skills_fit_score = 90.
SKILL FIELD CONTRACT: For key_matched_skills and missing_skills, emit ONLY atomic resume-addable hard skills, tools, domain methodologies, or licenses/certifications (1-4 words each). Exclude degrees, years of experience, action clauses, soft traits, work conditions, cities/employers, UI chrome, or bundled "A or B" compounds.

Return ONLY JSON. Do NOT compute overall_score or should_apply.
{
  "key_matched_skills": [string],
  "missing_skills": [string],
  "disqualification_reasons": [string],
  "experience_match_summary": string,
  "why_this_fits": string,
  "notes_concerns": string,
  "reasoning": string,
  "compensation_insight": string,
  "company_tier": "FAANG_TOP_PRODUCT|TOP_ENTERPRISE|STRONG_STARTUP|MID_TIER|LOW_QUALITY|UNKNOWN",
  "work_type": "Remote|Hybrid|Onsite|Unknown",
  "breakdown": {"skills_fit_score": number, "seniority_fit_score": number, "location_fit_score": number, "title_fit_score": number}
}`;

  return loadPrompt('job-scoring.txt', {
    CANDIDATE_NAME: name,
    TARGET_ROLES: targetTitles,
    LOCATIONS: locations,
    COMMUTE_RADIUS_KM: String(profileObj.commute_radius_km || 50),
    WORK_STATUS: workStatus,
    YEARS_EXPERIENCE: String(yearsExperience),
    SKILLS: skills,
    SUMMARY: summary,
    EXPERIENCE_SUMMARY: experienceSummary,
    JOB_TITLE: jobTitle,
    COMPANY: company,
    JOB_DESCRIPTION: jobDescription,
  }, fallbackScoringPrompt);
}

async function callLlmWithWaterfall(systemInstruction, prompt, options = {}) {
  const res = await callLLMProvider({
    prompt,
    systemInstruction,
    options
  });
  const text = typeof res === 'string' ? res : (res?.rawText || res?.text || '');
  return { ...(typeof res === 'object' && res ? res : {}), text, rawText: text };
}

module.exports = {
  callLLMProvider,
  callLlmWithWaterfall,
  extractLLMResponseText,
  parseLLMJsonResponse,
  buildDynamicScoringPrompt,
};
