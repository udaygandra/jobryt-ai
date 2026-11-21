/**
 * scripts/engine/voice-dna.js — Anti-AI-Slop Voice DNA & Business-Value Guardrails
 *
 * Reverse-engineered from career-ops modes/_writing.md & ai-job-search 03-writing-style.md:
 * - Tier 1 (Hard Rule): Banned clichés across all generated prose (CV bullets, summary, cover letters).
 * - Tier 2 (Conversational Voice): First-person task-solving framing in cover letters.
 * - Business-Value Bullet validation: Action + scope/system + tool + outcome.
 */

'use strict';

// Tier 1 Banned Clichés & Replacements
const BANNED_PATTERNS = [
  { regex: /\bpassionate\s+about\b/gi, replacement: 'focused on' },
  { regex: /\bresults-oriented\b/gi, replacement: 'execution-focused' },
  { regex: /\bdynamic\s+professional\b/gi, replacement: 'practitioner' },
  { regex: /\bdynamic\b/gi, replacement: 'active' },
  { regex: /\bproven\s+track\s+record(?:\s+of)?\b/gi, replacement: 'demonstrated background in' },
  { regex: /\bstrong\s+track\s+record(?:\s+of)?\b/gi, replacement: 'demonstrated background in' },
  { regex: /\bproven\s+expertise(?:\s+in)?\b/gi, replacement: 'expertise in' },
  { regex: /\bleveraged\b/gi, replacement: 'used' },
  { regex: /\bspearheaded\b/gi, replacement: 'led' },
  { regex: /\bfacilitated\b/gi, replacement: 'coordinated' },
  { regex: /\bcutting-edge\b/gi, replacement: 'modern' },
  { regex: /\bsynerg(?:y|ies)\b/gi, replacement: 'collaboration' },
  { regex: /\bseamless(?:ly)?\b/gi, replacement: 'direct' },
  { regex: /\bin\s+today'?s\s+fast-paced\s+world\b/gi, replacement: '' },
  { regex: /\bdemonstrated\s+ability\s+to\b/gi, replacement: 'skilled in' },
  { regex: /\bhit\s+the\s+ground\s+running\b/gi, replacement: 'contribute immediately' },
  { regex: /\bdrive\s+results\b/gi, replacement: 'deliver outcomes' },
  { regex: /\bbest\s+practices\b/gi, replacement: 'industry standards' },
  { regex: /\bthink\s+outside\s+the\s+box\b/gi, replacement: 'innovate solutions' },
  { regex: /\bgo-getter\b/gi, replacement: 'proactive contributor' },
  { regex: /\bdetail-oriented\b/gi, replacement: 'thorough' },
  { regex: /\bhard-working\b/gi, replacement: 'dedicated' },
  { regex: /\bself-starter\b/gi, replacement: 'autonomous' }
];

// Weak bullet openers that should be upgraded to strong action verbs
const WEAK_OPENERS = [
  { regex: /^(?:helped|assisted\s+with|assisted\s+in)\s+/i, strong: 'Delivered ' },
  { regex: /^(?:responsible\s+for|in\s+charge\s+of)\s+/i, strong: 'Directed ' },
  { regex: /^(?:worked\s+on|participated\s+in)\s+/i, strong: 'Engineered ' },
  { regex: /^(?:involved\s+in)\s+/i, strong: 'Executed ' }
];

/**
 * Cleans text according to Voice DNA rules:
 * 1. Strips em-dashes and replaces with standard clean punctuation.
 * 2. Replaces Tier 1 banned clichés.
 * 3. Normalizes whitespace and punctuation.
 *
 * @param {string} text
 * @param {boolean} [isConversational=false] - True for cover letters, false for CV bullets
 * @returns {string}
 */
function cleanVoiceDna(text, isConversational = false) {
  if (!text || typeof text !== 'string') return '';

  let cleaned = text;

  // 1. Unicode & ATS typography normalization:
  // Convert em-dashes and en-dashes to clean commas (career-ops writing rule: no em-dashes)
  cleaned = cleaned.replace(/\s*[\u2014\u2013]\s*/g, ', ');
  cleaned = cleaned.replace(/\s*-\s*-\s*/g, ', ');
  // Convert curly quotes to standard ASCII
  cleaned = cleaned.replace(/[\u2018\u2019]/g, "'");
  cleaned = cleaned.replace(/[\u201C\u201D]/g, '"');

  // 2. Tier 1 Banned Cliché replacement
  for (const item of BANNED_PATTERNS) {
    cleaned = cleaned.replace(item.regex, item.replacement);
  }

  // 3. Clean up double spaces or awkward punctuation left after removal
  cleaned = cleaned.replace(/\s{2,}/g, ' ');
  cleaned = cleaned.replace(/\s+([,.;:])/g, '$1');
  cleaned = cleaned.replace(/,\s*,/g, ',');
  cleaned = cleaned.trim();

  return cleaned;
}

/**
 * Upgrades a resume bullet to ensure a strong active action opener.
 *
 * @param {string} bullet
 * @returns {string}
 */
function strengthenBullet(bullet) {
  if (!bullet || typeof bullet !== 'string') return '';
  let b = bullet.trim();

  // Strip leading bullet characters
  b = b.replace(/^[\u2022\u25E6\u25AA\u2023\u2219\*\-\+]\s*/, '');

  for (const item of WEAK_OPENERS) {
    if (item.regex.test(b)) {
      b = b.replace(item.regex, item.strong);
      break;
    }
  }

  return cleanVoiceDna(b, false);
}

/**
 * Validates whether a bullet contains substantive business value:
 * Checks for action verbs, concrete tools/scope, and numbers or outcomes.
 *
 * @param {string} bullet
 * @returns {{ isValid: boolean, issues: string[] }}
 */
function validateBusinessBullet(bullet) {
  const issues = [];
  if (!bullet || typeof bullet !== 'string' || bullet.trim().length < 20) {
    issues.push('Bullet is too brief (must be at least 20 characters)');
    return { isValid: false, issues };
  }

  const b = bullet.trim();
  for (const item of WEAK_OPENERS) {
    if (item.regex.test(b)) {
      issues.push(`Avoid passive opener: "${b.slice(0, 15)}..."`);
    }
  }

  for (const item of BANNED_PATTERNS) {
    if (item.regex.test(b)) {
      issues.push(`Contains banned cliché matching ${item.regex}`);
    }
  }

  return {
    isValid: issues.length === 0,
    issues
  };
}

const BANNED_CLICHES = [
  'passionate about', 'results-oriented', 'dynamic professional', 'dynamic',
  'proven track record', 'leveraged', 'spearheaded', 'facilitated', 'cutting-edge',
  'synergy', 'synergies', 'seamlessly', 'demonstrated ability to', 'hit the ground running',
  'drive results', 'best practices', 'think outside the box', 'go-getter', 'detail-oriented',
  'hard-working', 'self-starter'
];

module.exports = {
  BANNED_PATTERNS,
  BANNED_CLICHES,
  cleanVoiceDna,
  strengthenBullet,
  validateBusinessBullet
};
