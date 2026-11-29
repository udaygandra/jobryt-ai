/**
 * scripts/engine/gemini-models.js — Decoupled Google Gemini Free-Tier Model Waterfall Configuration
 *
 * PURPOSE:
 *   Centralized, easily updatable definition of the top 10 Google AI Studio Free-Tier models
 *   with exact production limits (RPM, RPD, TPM, and Context Windows).
 *   Decoupled from state management and network logic so models and limits can be upgraded
 *   at any time without editing engine code.
 */

const GEMINI_WATERFALL = [
  {
    modelId: 'gemini-4-hydrogen',
    rpm: 5,
    rpd: 20,
    tpm: 250000,
    contextWindow: 1048576,
    role: 'flagship',
    description: 'Gemini 4 Flagship — frontier reasoning & ATS tailoring (5 RPM, 20 RPD free)'
  },
  {
    modelId: 'gemini-3.8-flash',
    rpm: 5,
    rpd: 20,
    tpm: 250000,
    contextWindow: 1048576,
    role: 'flagship',
    description: 'High-reasoning 3.8 Flash — resume tailoring & cover letters (5 RPM, 20 RPD free)'
  },
  {
    modelId: 'gemini-3.6-flash',
    rpm: 5,
    rpd: 20,
    tpm: 250000,
    contextWindow: 1048576,
    role: 'flagship',
    description: 'High-reasoning 3.6 Flash — resume tailoring & ATS critique (5 RPM, 20 RPD free)'
  },
  {
    modelId: 'gemini-3-flash-preview',
    rpm: 5,
    rpd: 20,
    tpm: 250000,
    contextWindow: 1048576,
    role: 'flagship',
    description: 'Gemini 3 Flash channel — isolated flagship quota pool (5 RPM, 20 RPD free)'
  },
  {
    modelId: 'gemini-2.5-flash',
    rpm: 5,
    rpd: 20,
    tpm: 250000,
    contextWindow: 1048576,
    role: 'flagship',
    description: 'Proven 2.5 Flash workhorse — flagship tailoring fallback (5 RPM, 20 RPD free)'
  },
  {
    modelId: 'gemini-3.5-flash-lite',
    rpm: 15,
    rpd: 500,
    tpm: 250000,
    contextWindow: 1048576,
    role: 'workhorse',
    description: 'Primary high-volume Flash-Lite — 500 RPD for bulk job scoring'
  },
  {
    modelId: 'gemini-3.1-flash-lite',
    rpm: 15,
    rpd: 500,
    tpm: 250000,
    contextWindow: 1048576,
    role: 'workhorse',
    description: 'Secondary high-volume Flash-Lite — 500 RPD for bulk scoring & parsing'
  },
  {
    modelId: 'gemini-2.5-flash-lite',
    rpm: 10,
    rpd: 20,
    tpm: 250000,
    contextWindow: 1048576,
    role: 'workhorse',
    description: '2.5 Flash-Lite overflow safety net (10 RPM, 20 RPD free)'
  },
  {
    modelId: 'gemma-4-31b-it',
    rpm: 30,
    rpd: 14400,
    tpm: 16000,
    contextWindow: 262144,
    role: 'gemma',
    description: 'Open-weight Gemma 4 31B — 14.4K RPD with 16K TPM guard for compact scoring'
  },
  {
    modelId: 'gemma-4-26b-a4b-it',
    rpm: 30,
    rpd: 14400,
    tpm: 16000,
    contextWindow: 262144,
    role: 'gemma',
    description: 'Fast MoE Gemma 4 26B — 14.4K RPD with 16K TPM guard for compact scoring'
  }
];

const { getActiveWaterfall: _getActiveWaterfall } = require('./model-discovery');

// Dual-property normalizer ensuring both .modelId / .id and .contextWindow / .max_tokens are defined
const NORMALIZED_WATERFALL = GEMINI_WATERFALL.map(m => ({
  ...m,
  id: m.modelId,
  max_tokens: m.contextWindow || 1048576
}));

function getActiveWaterfall() {
  return _getActiveWaterfall(NORMALIZED_WATERFALL);
}

/**
 * Classifies a model entry dynamically into 'workhorse' (flash-lite), 'gemma', or 'flagship'
 * so live-discovered future models route to the right track without hardcoded model IDs.
 */
function classifyModelRole(m = {}) {
  if (m.role === 'workhorse' || m.role === 'gemma' || m.role === 'flagship') return m.role;
  const id = String(m.modelId || m.id || '').toLowerCase();
  if (id.startsWith('gemma')) return 'gemma';
  if (id.includes('flash-lite')) return 'workhorse';
  return 'flagship';
}

/**
 * Returns the waterfall ordered for a specific task type:
 * - 'score': high-RPD Flash-Lite workhorses first -> TPM-guarded Gemma -> flagship overflow last
 * - 'tailor': high-reasoning Flagship Gemini first -> Flash-Lite workhorses fallback -> excludes 16K-TPM Gemma
 * - 'default': active Top-10 waterfall in standard flagship-first order
 */
function getWaterfallForTask(taskType = 'default') {
  const base = getActiveWaterfall();
  const mode = String(taskType || 'default').toLowerCase().trim();

  if (mode === 'score' || mode === 'scoring' || mode === 'extract' || mode === 'extraction') {
    const workhorses = base.filter(m => classifyModelRole(m) === 'workhorse');
    const gemmas = base.filter(m => classifyModelRole(m) === 'gemma');
    const flagships = base.filter(m => classifyModelRole(m) === 'flagship');
    return [...workhorses, ...gemmas, ...flagships];
  }

  if (mode === 'tailor' || mode === 'tailoring' || mode === 'cover_letter' || mode === 'parse_resume') {
    const flagships = base.filter(m => classifyModelRole(m) === 'flagship');
    const workhorses = base.filter(m => classifyModelRole(m) === 'workhorse');
    // Exclude low-TPM (16K) Gemma tiers from heavy multi-KB resume tailoring prompts
    return [...flagships, ...workhorses];
  }

  return base;
}

module.exports = {
  GEMINI_WATERFALL: NORMALIZED_WATERFALL,
  RAW_GEMINI_WATERFALL: GEMINI_WATERFALL,
  getActiveWaterfall,
  getWaterfallForTask,
  classifyModelRole
};
