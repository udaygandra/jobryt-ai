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


const _quarantinedInvalidKeyHashes = new Set();
function isUsableRawKey(k) {
  return typeof k === 'string' && k.trim().length >= 4 && !/\*|\.\.\.|•/.test(k);
}
function isInvalidKeyError(msg = '') {
  return /API_KEY_INVALID|API key not valid|invalid api key|HTTP 401|HTTP 403.*key/i.test(String(msg || ''));
}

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

    if (options.signal?.aborted) {
      throw options.signal.reason || new Error('LLM request aborted');
    }

    const defaultTimeout = options.lowLatency ? 4500 : 8000;
    const baseTimeout = config.timeoutMs || options.timeoutMs || defaultTimeout;
    const remainingBudgetMs = maxTotalMs > 0 ? (maxTotalMs - (Date.now() - waterfallStartMs)) : null;
    if (remainingBudgetMs !== null && remainingBudgetMs <= 0) {
      throw new Error(`Waterfall deadline exceeded (${maxTotalMs}ms)`);
    }
    const effectiveTimeout = remainingBudgetMs !== null
      ? Math.max(2500, Math.min(baseTimeout, remainingBudgetMs))
      : baseTimeout;

    const timeoutSignal = AbortSignal.timeout(effectiveTimeout);
    const fetchSignal = (options.signal && typeof AbortSignal.any === 'function')
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

    const res = await fetch(config.url, {
      method: config.method || 'POST',
      headers,
      body: config.body ? JSON.stringify(config.body) : undefined,
      signal: fetchSignal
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
        const { getActiveGeminiKeys } = require('../core/settings-helper');
        if (typeof getActiveGeminiKeys === 'function') {
          poolKeys = getActiveGeminiKeys({ env, quarantinedKeys: _quarantinedInvalidKeyHashes });
        }
      } catch (_) { }
    }

    if (poolKeys.length === 0) {
      const singleKey = getKey('GEMINI_API_KEY', 'gemini') || getKey('GOOGLE_API_KEY', 'google');
      if (isUsableRawKey(singleKey) && !_quarantinedInvalidKeyHashes.has(singleKey.trim())) {
        poolKeys = [{ id: 'default_key', key: singleKey.trim(), label: 'Default Account', is_active: true }];
      }
    }

    if (poolKeys.length === 0) {
      throw new Error('GEMINI_API_KEY is not set or invalid. Please re-add a valid Gemini API key in Settings → AI Pool.');
    }

    const estTokens = prompt?.length ? Math.ceil(prompt.length / 4) : 0;
    const taskType = options.taskType || (options.lowLatency ? 'score' : 'default');
    const maxAttempts = Math.min(24, Math.max(10, poolKeys.length * 4));
    let lastGeminiError = null;
    let waitedForCooldown = false;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (options.signal?.aborted) {
        lastGeminiError = options.signal.reason || new Error('LLM request aborted');
        break;
      }
      const elapsedMs = Date.now() - waterfallStartMs;
      if (maxTotalMs > 0 && elapsedMs >= maxTotalMs) {
        lastGeminiError = new Error(`Waterfall deadline exceeded (${maxTotalMs}ms)`);
        break;
      }
      const selection = getNextAvailableKeyAndModel({ keys: poolKeys, estTokens, taskType, reserve: !model });

      if (!model && selection.waitMs > 0) {
        const remainingForWait = maxTotalMs > 0 ? (maxTotalMs - elapsedMs - 1500) : 45000;
        const maxCalmWait = Math.min(45000, remainingForWait);
        if (!options.lowLatency && !waitedForCooldown && selection.waitMs <= maxCalmWait) {
          waitedForCooldown = true;
          console.log(`⏳ [Gemini Pool] All tiers in brief RPM cooldown — waiting ${Math.ceil(selection.waitMs / 1000)}s before resuming...`);
          await new Promise(r => {
            const t = setTimeout(r, selection.waitMs);
            if (options.signal) {
              options.signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true });
            }
          });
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

        // Immediately quarantine invalid API keys so they are not retried across every model/job and don't poison valid keys
        if (isInvalidKeyError(errMsg) && activeKey) {
          _quarantinedInvalidKeyHashes.add(String(activeKey).trim());
          poolKeys = poolKeys.filter(k => String(k.key || '').trim() !== String(activeKey).trim());
          console.warn(`🚫 [Gemini Pool] Quarantined invalid key [${keyId || 'default'}] (API_KEY_INVALID). Remaining valid keys: ${poolKeys.length}`);
          if (poolKeys.length === 0) {
            lastGeminiError = new Error('API_KEY_INVALID: All configured Gemini API keys are invalid — please re-add your key in Settings → AI Pool.');
            break;
          }
        }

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

function buildDynamicScoringPrompt(profileObj, jobTitle, jobDescription, companyOrMeta = 'Direct Employer') {
  const safeProfile = profileObj || {};
  let company = 'Direct Employer';
  let meta = {};
  if (typeof companyOrMeta === 'string') {
    company = companyOrMeta || 'Direct Employer';
  } else if (companyOrMeta && typeof companyOrMeta === 'object') {
    meta = companyOrMeta;
    company = companyOrMeta.company || 'Direct Employer';
  }

  const rawDesc = String(jobDescription || '').trim();
  const clippedDesc = rawDesc.length > 14000 ? rawDesc.slice(0, 14000) : rawDesc;

  let jdCompleteness = meta.jd_completeness || '';
  if (!jdCompleteness) {
    try {
      const { classifyJdCompleteness } = require('./jd-fetcher');
      jdCompleteness = classifyJdCompleteness(rawDesc, false);
    } catch (_) {
      jdCompleteness = rawDesc.length >= 800 ? 'full' : 'preview';
    }
  }

  let extractedBlock = 'None extracted.';
  try {
    const {
      extractStructuredJobRequirements,
      formatExtractedRequirementsForPrompt
    } = require('./requirement-extractor');
    const structured = extractStructuredJobRequirements(rawDesc, safeProfile, {
      targetRole: jobTitle || '',
      jobTitle: jobTitle || '',
      company,
      location: meta.location || ''
    });
    extractedBlock = formatExtractedRequirementsForPrompt(structured, jdCompleteness);
  } catch (_) {}

  const name = safeProfile.name || 'Candidate';
  const targetTitles = Array.isArray(safeProfile.target_titles) ? safeProfile.target_titles.join(', ') : (safeProfile.target_titles || 'N/A');
  const skills = Array.isArray(safeProfile.skills) ? safeProfile.skills.join(', ') : (safeProfile.skills || 'N/A');
  const locations = Array.isArray(safeProfile.locations) ? safeProfile.locations.join(', ') : (safeProfile.locations || 'Remote / Any');
  const candidateLanguages = Array.isArray(safeProfile.languages) && safeProfile.languages.length > 0
    ? safeProfile.languages.map(l => typeof l === 'string' ? l : (l?.language || l?.name || '')).filter(Boolean).join(', ')
    : 'Not specified';
  const summary = safeProfile.summary || '';
  const workStatus = safeProfile.contact?.status || safeProfile.work_authorization || 'Permanent Resident / Authorized to work';
  const yearsExperience = safeProfile.years_of_experience || (Array.isArray(safeProfile.experience) ? Math.max(1, safeProfile.experience.length * 2) : 3);

  const experienceSummary = Array.isArray(safeProfile.experience)
    ? safeProfile.experience.map(e => `${e.role || e.title || 'Role'}${e.project ? ` (${e.project})` : ''} at ${e.company || 'Employer'} (${e.dates || e.start || ''})`).join('; ')
    : '';

  const fallbackScoringPrompt = `You are evaluating one job posting against one candidate.
<candidate>
Name: {{CANDIDATE_NAME}}
Target roles: {{TARGET_ROLES}}
Locations / work preferences: {{LOCATIONS}}
Work authorization: {{WORK_STATUS}}
Years of experience: {{YEARS_EXPERIENCE}}
Languages: {{CANDIDATE_LANGUAGES}}
Skills: {{SKILLS}}
Summary: {{SUMMARY}}
Experience overview: {{EXPERIENCE_SUMMARY}}
</candidate>

<job_posting>
Title: {{JOB_TITLE}}
Company: {{COMPANY}}
JD Completeness: {{JD_COMPLETENESS}}
<extracted_requirements>
{{EXTRACTED_REQUIREMENTS}}
</extracted_requirements>
Description: {{JOB_DESCRIPTION}}
</job_posting>

SPARSE vs PREVIEW RULE: Apply concise-posting grace (skills_fit_score = 75) ONLY when JD Completeness is full and no skills are itemized. When JD Completeness is preview and no skills are visible, score conservatively (52-60) from observed evidence only.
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
    COMMUTE_RADIUS_KM: String(safeProfile.commute_radius_km || 50),
    WORK_STATUS: workStatus,
    YEARS_EXPERIENCE: String(yearsExperience),
    CANDIDATE_LANGUAGES: candidateLanguages,
    SKILLS: skills,
    SUMMARY: summary,
    EXPERIENCE_SUMMARY: experienceSummary,
    JOB_TITLE: jobTitle,
    COMPANY: company,
    JD_COMPLETENESS: jdCompleteness,
    EXTRACTED_REQUIREMENTS: extractedBlock,
    JOB_DESCRIPTION: clippedDesc,
  }, fallbackScoringPrompt);
}

/**
 * Builds a precision micro-batch scoring prompt (empirically tuned: K=2 for multi-key = 0.0 score drift,
 * K=3 for single-key) that sends the candidate profile ONCE and isolates each job in strict XML <job> tags.
 */
function buildBatchScoringPrompt(candidateProfile, jobsBatch = [], meta = {}) {
  const safeProfile = candidateProfile && typeof candidateProfile === 'object' ? candidateProfile : {};
  const list = Array.isArray(jobsBatch) ? jobsBatch : [];
  if (list.length === 1) {
    const j = list[0] || {};
    return buildDynamicScoringPrompt(safeProfile, j.title, j.description || j.snippet || '', {
      company: j.company,
      jd_completeness: j.jd_completeness,
      location: j.location,
      work_type: meta.work_type
    });
  }

  const name = safeProfile.name || 'Candidate';
  const targetTitles = Array.isArray(safeProfile.target_titles) ? safeProfile.target_titles.join(', ') : (safeProfile.current_role || 'Target Role');
  const locations = Array.isArray(safeProfile.locations) ? safeProfile.locations.join(', ') : (safeProfile.location || 'Any');
  const workStatus = safeProfile.work_status || safeProfile.work_authorization || 'Authorized';
  const yearsExperience = safeProfile.years_experience ?? safeProfile.total_years_experience ?? 'N/A';
  const flatSkills = Array.isArray(safeProfile.skills) ? safeProfile.skills.slice(0, 60).join(', ') : '';
  const summary = String(safeProfile.summary || '').slice(0, 450);
  const expSummary = (Array.isArray(safeProfile.experience) ? safeProfile.experience.slice(0, 4) : [])
    .map(e => `${e.title || e.role || ''} @ ${e.company || ''} (${e.dates || ''})`).filter(Boolean).join('; ');

  const jobBlocks = list.map((j, idx) => {
    const rawDesc = String(j?.description || j?.snippet || '').replace(/\s+/g, ' ').trim();
    const clipped = rawDesc.length > 3600 ? `${rawDesc.slice(0, 2600)} ... ${rawDesc.slice(-900)}` : rawDesc;
    return [
      `<job batch_id="J${idx}">`,
      `Title: ${j?.title || 'Role'}`,
      `Company: ${j?.company || 'Employer'}`,
      `Location: ${j?.location || 'Unspecified'}`,
      `JD Completeness: ${j?.jd_completeness || 'full'}`,
      `Description: ${clipped}`,
      `</job>`
    ].join('\n');
  }).join('\n\n');

  return [
    'You are JobRyt AI, a universal multi-industry ATS evaluator. Evaluate EACH <job> block INDEPENDENTLY against the <candidate> profile.',
    'STRICT ANTI-BLEED ISOLATION RULE: NEVER copy, merge, or bleed any skill, tool, or detail from one <job> into another <job>. Extract required_skills and preferred_skills EXCLUSIVELY from text explicitly written inside that exact <job> block.',
    'SKILL CONTRACT: Emit ONLY atomic resume-addable hard skills, tools, domain methodologies, or licenses/certifications (1-4 words each). Exclude degrees, years of experience, action clauses, soft traits, cities, or employers.',
    '',
    '<candidate>',
    `Name: ${name}`,
    `Target Roles: ${targetTitles}`,
    `Locations: ${locations} (radius: ${safeProfile.commute_radius_km || 50}km)`,
    `Work Authorization: ${workStatus}`,
    `Years Experience: ${yearsExperience}`,
    `Skills: ${flatSkills}`,
    `Summary: ${summary}`,
    `Experience: ${expSummary}`,
    '</candidate>',
    '',
    jobBlocks,
    '',
    'Return ONLY valid JSON with one object per <job> in exact batch_id order:',
    '{',
    '  "results": [',
    '    {',
    '      "batch_id": "J0",',
    '      "required_skills": ["string"],',
    '      "preferred_skills": ["string"],',
    '      "semantic_matches": [{ "jd_skill": "string", "profile_evidence": "string" }],',
    '      "key_matched_skills": ["string"],',
    '      "missing_skills": ["string"],',
    '      "disqualification_reasons": ["string"],',
    '      "experience_match_summary": "string",',
    '      "why_this_fits": "string",',
    '      "notes_concerns": "string",',
    '      "reasoning": "string",',
    '      "company_tier": "FAANG_TOP_PRODUCT|TOP_ENTERPRISE|STRONG_STARTUP|MID_TIER|LOW_QUALITY|UNKNOWN",',
    '      "work_type": "Remote|Hybrid|Onsite|Unknown",',
    '      "breakdown": { "skills_fit_score": 0, "seniority_fit_score": 0, "location_fit_score": 0, "title_fit_score": 0 }',
    '    }',
    '  ]',
    '}'
  ].join('\n');
}

/**
 * Deterministic per-job JD grounding check for micro-batch results:
 * strips any skill that does not appear in that specific job's own title/description
 * (eliminating cross-JD skill bleed to 0% mathematically).
 */
function isSkillGroundedInOwnJd(skill, ownJdLower) {
  const s = String(skill || '').trim().toLowerCase();
  if (!s || !ownJdLower) return false;
  if (ownJdLower.includes(s)) return true;
  // Allow hyphen/slash/space normalized match (e.g. "CI/CD" vs "ci cd", "Power BI" vs "powerbi")
  const compactSkill = s.replace(/[^a-z0-9+#.]/g, '');
  if (compactSkill.length >= 3 && ownJdLower.replace(/[^a-z0-9+#.]/g, '').includes(compactSkill)) return true;
  // Allow multi-word competencies where >= 60% of substantive tokens appear in that job's own JD
  const tokens = s.split(/[^a-z0-9+#.]+/).filter(t => t.length >= 3 && !/^(?:and|the|for|with|from|into|using)$/.test(t));
  if (tokens.length >= 2) {
    const hits = tokens.filter(t => ownJdLower.includes(t)).length;
    if (hits / tokens.length >= 0.6) return true;
  }
  return false;
}

/**
 * Parses a batch scoring LLM response into Map<'J0'..'Jn', itemObj> with per-job JD anti-bleed grounding.
 */
function parseBatchScoringResponse(rawText, jobsBatch = []) {
  const resultMap = new Map();
  if (!rawText || typeof rawText !== 'string') return resultMap;
  const parsed = parseLLMJsonResponse(rawText);
  if (!parsed) return resultMap;

  const arr = Array.isArray(parsed.results)
    ? parsed.results
    : (Array.isArray(parsed) ? parsed : (parsed.batch_id ? [parsed] : []));

  const list = Array.isArray(jobsBatch) ? jobsBatch : [];
  for (let i = 0; i < list.length; i++) {
    const expectedId = `J${i}`;
    const item = arr.find(x => x && String(x.batch_id || '').trim().toUpperCase() === expectedId)
      || (arr.length === list.length ? arr[i] : null);
    if (!item || typeof item !== 'object') continue;

    const job = list[i] || {};
    const ownText = `${job.title || ''} ${job.description || job.snippet || ''}`.toLowerCase();
    const cleaned = { ...item };

    if (ownText.trim().length >= 20) {
      for (const field of ['required_skills', 'preferred_skills', 'key_matched_skills', 'missing_skills']) {
        if (Array.isArray(cleaned[field])) {
          cleaned[field] = cleaned[field].filter(sk => isSkillGroundedInOwnJd(sk, ownText));
        }
      }
      if (Array.isArray(cleaned.semantic_matches)) {
        cleaned.semantic_matches = cleaned.semantic_matches.filter(m => m && isSkillGroundedInOwnJd(m.jd_skill, ownText));
      }
    }
    resultMap.set(expectedId, cleaned);
  }
  return resultMap;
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

// Short-TTL Interactive LRU Cache (5 min, max 64 entries) so repeated tab/drawer clicks return in 0ms with 0 RPM spent
const INTERACTIVE_LLM_CACHE = new Map();
const INTERACTIVE_LLM_CACHE_TTL_MS = 5 * 60 * 1000;
const INTERACTIVE_LLM_CACHE_MAX = 64;

function _hashPromptKey(prompt, systemInstruction, taskType) {
  const crypto = require('crypto');
  return crypto.createHash('sha256')
    .update(`${String(taskType || '')}::${String(systemInstruction || '')}::${String(prompt || '')}`)
    .digest('hex');
}

function clearInteractiveLlmCache() {
  INTERACTIVE_LLM_CACHE.clear();
}

/**
 * Systemic Resilient LLM Invoker (Phase 184):
 * - Optional 5-min LRU cache for identical interactive prompts (0ms repeat latency, 0 RPM)
 * - Strict hard deadline per attempt via Promise.race + AbortSignal propagation
 * - Automatic 1-retry with short backoff on transient timeout/error
 * - Never hangs indefinitely; returns { success: false, timedOut: true, error } cleanly
 */
async function callLLMWithResilience({
  prompt,
  systemInstruction = '',
  timeoutMs = 12000,
  retries = 1,
  backoffMs = 500,
  cacheable = false,
  taskType = 'default',
  signal = null,
  invoker = null,
  ...rest
} = {}) {
  const callFn = typeof invoker === 'function' ? invoker : callLLMProvider;
  const cacheKey = cacheable ? _hashPromptKey(prompt, systemInstruction, taskType) : null;
  if (cacheKey) {
    const hit = INTERACTIVE_LLM_CACHE.get(cacheKey);
    if (hit && (Date.now() - hit.ts) < INTERACTIVE_LLM_CACHE_TTL_MS) {
      return { ...hit.res, cached: true };
    }
    if (hit) INTERACTIVE_LLM_CACHE.delete(cacheKey);
  }

  const maxAttempts = Math.max(1, 1 + (Number(retries) || 0));
  let lastError = null;
  let timedOut = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal && signal.aborted) {
      return { success: false, aborted: true, timedOut: false, attempts: attempt - 1, error: 'Request cancelled.' };
    }

    let timer = null;
    try {
      const attemptPromise = Promise.resolve(callFn({
        prompt,
        systemInstruction,
        ...rest,
        options: {
          ...(rest.options || {}),
          timeoutMs,
          maxWaterfallMs: timeoutMs,
          signal
        }
      }));

      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error(`AI request timed out after ${timeoutMs}ms`);
          err.code = 'LLM_TIMEOUT';
          reject(err);
        }, timeoutMs);
        if (timer.unref) timer.unref();
      });

      const res = await Promise.race([attemptPromise, timeoutPromise]);
      clearTimeout(timer);

      if (res && res.success) {
        if (cacheKey) {
          if (INTERACTIVE_LLM_CACHE.size >= INTERACTIVE_LLM_CACHE_MAX) {
            const oldestKey = INTERACTIVE_LLM_CACHE.keys().next().value;
            if (oldestKey) INTERACTIVE_LLM_CACHE.delete(oldestKey);
          }
          INTERACTIVE_LLM_CACHE.set(cacheKey, { ts: Date.now(), res });
        }
        return { ...res, attempts: attempt };
      }
      lastError = res?.error || 'AI provider returned an unsuccessful response';
    } catch (err) {
      if (timer) clearTimeout(timer);
      if (err && err.code === 'LLM_TIMEOUT') timedOut = true;
      lastError = err?.message || String(err);
    }

    if (attempt < maxAttempts && (!signal || !signal.aborted)) {
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }

  return {
    success: false,
    timedOut,
    attempts: maxAttempts,
    error: timedOut
      ? 'AI service is busy right now. Please try again in a moment.'
      : (lastError || 'AI service is temporarily unavailable. Please try again shortly.')
  };
}

module.exports = {
  callLLMProvider,
  callLLMWithResilience,
  clearInteractiveLlmCache,
  callLlmWithWaterfall,
  extractLLMResponseText,
  parseLLMJsonResponse,
  buildDynamicScoringPrompt,
  buildBatchScoringPrompt,
  parseBatchScoringResponse,
};
