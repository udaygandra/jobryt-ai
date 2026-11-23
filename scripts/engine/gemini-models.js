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
    modelId: 'gemini-3.8-flash',
    rpm: 10,
    rpd: 20,
    tpm: 1000000,
    contextWindow: 1048576,
    description: 'Current Flagship — frontier reasoning, agentic workflows & ATS critique'
  },
  {
    modelId: 'gemini-3.6-flash',
    rpm: 10,
    rpd: 1500,
    tpm: 1000000,
    contextWindow: 1048576,
    description: 'High-intelligence Flash — resume tailoring & cover letter synthesis'
  },
  {
    modelId: 'gemini-3-flash-preview',
    rpm: 10,
    rpd: 20,
    tpm: 1000000,
    contextWindow: 1048576,
    description: 'Preview 3.x Flash channel — isolated quota pool for complex tasks'
  },
  {
    modelId: 'gemini-2.5-pro',
    rpm: 5,
    rpd: 20,
    tpm: 500000,
    contextWindow: 1048576,
    description: 'Deep reasoning fallback for complex multi-page JD decomposition'
  },
  {
    modelId: 'gemini-2.5-flash',
    rpm: 10,
    rpd: 20,
    tpm: 1000000,
    contextWindow: 1048576,
    description: 'High-speed stable production workhorse for bulk extraction'
  },
  {
    modelId: 'gemma-4-31b-it',
    rpm: 10,
    rpd: 50,
    tpm: 500000,
    contextWindow: 262144,
    description: 'Gemma 4 open frontier model on AI Studio free tier'
  },
  {
    modelId: 'gemma-4-26b-a4b-it',
    rpm: 10,
    rpd: 50,
    tpm: 500000,
    contextWindow: 262144,
    description: 'Fast Gemma 4 architecture tier for JD parsing & keyword extraction'
  },
  {
    modelId: 'gemini-3.5-flash-lite',
    rpm: 15,
    rpd: 1500,
    tpm: 1000000,
    contextWindow: 1048576,
    description: 'High-quota Flash-Lite — 1,500 RPD workhorse for continuous background scans'
  },
  {
    modelId: 'gemini-3.1-flash-lite',
    rpm: 15,
    rpd: 1500,
    tpm: 1000000,
    contextWindow: 1048576,
    description: 'High-volume lightweight processing & schema formatting'
  },
  {
    modelId: 'gemini-2.5-flash-lite',
    rpm: 15,
    rpd: 1500,
    tpm: 1000000,
    contextWindow: 1048576,
    description: 'Ultra-high-volume fallback workhorse ensuring 0% scan stalls'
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

module.exports = {
  GEMINI_WATERFALL: NORMALIZED_WATERFALL,
  RAW_GEMINI_WATERFALL: GEMINI_WATERFALL,
  getActiveWaterfall
};
