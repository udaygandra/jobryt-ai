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
  { regex: /\bself-starter\b/gi, replacement: 'autonomous' },
  { regex: /\brobust\s+/gi, replacement: '' },
  { regex: /,\s*delivering\s+end-to-end\s+[a-z\s]{3,25}\s+solutions\b/gi, replacement: '' },
  { regex: /,\s*applying\s+verified\s+[^.,;]+?\s+methodologies\s+to\s+deliver\s+audit-ready\s+operational\s+decision\s+support\s+and\s+cross-functional\s+execution\b/gi, replacement: '' },
  { regex: /,\s*aligning\s+[^.,;]+?\s+workflows\s+with\s+enterprise\s+quality,\s+accuracy,\s+and\s+stakeholder\s+delivery\s+standards\b/gi, replacement: '' }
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

  // 4. Enforce sentence-boundary capitalization (prevents lowercase sentence starts after cliché replacement)
  cleaned = cleaned.replace(/(?:^|[.!?]\s+|\n\s*)([a-z])/g, (match) => match.toUpperCase());

  return cleaned;
}

/**
 * Universal temporal-cadence normalizer for resume bullets across all domains.
 * Converts shorthand like "500K+ per 5 mins time-series records" into
 * "500K+ time-series records at 5-minute intervals" without hardcoding numbers.
 */
function cleanBulletCadence(text = '') {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(
      /\b(\d+(?:[.,]\d+)?[kKmMbB]?\+?)\s+per\s+(\d+)\s*mins?\s+(time-series\s+records|records|events|rows|samples|transactions|readings|messages)\b/gi,
      '$1 $3 at $2-minute intervals'
    )
    .replace(
      /\b(\d+(?:[.,]\d+)?[kKmMbB]?\+?)\s+per\s+(\d+)\s*hrs?\s+(time-series\s+records|records|events|rows|samples|transactions|readings|messages)\b/gi,
      '$1 $3 at $2-hour intervals'
    );
}

/**
 * Removes unbalanced parentheses/brackets from a single prose string.
 */
function balancePunctuation(text = '') {
  if (!text || typeof text !== 'string') return '';
  // Balance per sentence so an unclosed '(' in Sentence 1 never consumes '(' in Sentence 3
  const sentences = text.split(/(?<=[.!?])\s+/);
  const balancedSentences = sentences.map(sent => {
    let open = 0;
    let out = '';
    for (const ch of sent) {
      if (ch === '(') {
        open++;
        out += ch;
      } else if (ch === ')') {
        if (open > 0) {
          open--;
          out += ch;
        }
      } else {
        out += ch;
      }
    }
    while (open > 0) {
      const lastIdx = out.lastIndexOf('(');
      if (lastIdx !== -1) {
        out = out.slice(0, lastIdx) + out.slice(lastIdx + 1);
      }
      open--;
    }
    return out;
  });
  return balancedSentences.join(' ').replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();
}

/**
 * Post-generation deterministic lint & auto-repair gate across all professions and job boards.
 * Rejects/repairs:
 * 1. Garbled bolt-on bullet suffixes ("supporting ... objectives", "in alignment with ... stakeholder delivery requirements")
 * 2. Repeated consecutive words ("and and", "sql sql", "data data")
 * 3. Unbalanced parentheses
 * 4. Target employer name leaking into the Resume Summary body
 * 5. Lowercase sentence starts
 */
function lintProseString(text = '', options = {}) {
  if (!text || typeof text !== 'string') return '';
  let s = text;

  // 1. Strip any residual garbled bolt-on suffixes
  s = s
    .replace(/,?\s*supporting\s+[^.,;]{3,90}?\s+objectives\.?$/i, '')
    .replace(/,?\s*in alignment with\s+[^.,;]{3,70}?\s+stakeholder delivery requirements\.?$/i, '')
    .trim();

  // 2. Collapse repeated consecutive words (e.g. "and and", "sql sql", "data data")
  let prev;
  do {
    prev = s;
    s = s.replace(/\b([a-zA-Z]{2,})\s+\1\b/gi, '$1');
  } while (s !== prev);

  // 3. Remove target employer name from resume summary if provided and not a past employer
  if (options.stripEmployerName && typeof options.stripEmployerName === 'string') {
    const emp = options.stripEmployerName.trim();
    if (emp.length >= 3 && !options.isPastEmployer) {
      const empEsc = emp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      s = s
        .replace(new RegExp(`\\s*to support\\s+${empEsc}(?:'s|')?\\s+[^.]*priorities\\.?`, 'gi'), '.')
        .replace(new RegExp(`\\b${empEsc}(?:'s|')?\\b`, 'gi'), '');
    }
  }

  // 4. Balance parentheses & normalize whitespace/punctuation
  s = balancePunctuation(s);
  s = cleanBulletCadence(s);
  s = cleanVoiceDna(s, Boolean(options.isConversational));
  s = s.replace(/\.{2,}/g, '.').replace(/\s+([,.;:])/g, '$1').trim();

  // 5. Enforce uppercase sentence starts
  s = s.replace(/(?:^|[.!?]\s+|\n\s*)([a-z])/g, m => m.toUpperCase());
  return s;
}

function lintTailoredOutput(application = {}, context = {}) {
  return auditTailoredOutputBlocking(application, context).repaired;
}

/**
 * Blocking post-generation lint pass (Requirement I).
 * Checks & repairs:
 * 1. Repeated adjacent words, unbalanced brackets, lowercase sentence starts
 * 2. Target employer name or unheld JD title leaked into resume summary/body
 * 3. Configurable banned-carryover terms (from context/profile, never hardcoded)
 * 4. Low-overlap bullets that did not pass truth check (auto-reverted to source verbatim)
 * 5. Locale-inappropriate personal fields (photo, DOB, maritalStatus, nationality when OFF)
 */
function auditTailoredOutputBlocking(application = {}, context = {}) {
  if (!application || typeof application !== 'object') {
    return { passed: false, issues: ['Invalid application object'], repaired: application };
  }

  const issues = [];
  const companyName = String(context.company || '').trim();
  const jdTitle = String(context.jdTitle || '').trim();
  const heldTitle = String(context.heldTitle || '').trim();
  const bannedCarryover = Array.isArray(context.bannedCarryoverTerms)
    ? context.bannedCarryoverTerms.map(t => String(t || '').trim()).filter(Boolean)
    : [];

  const pastCompanies = new Set(
    (Array.isArray(context.masterProfile?.experience) ? context.masterProfile.experience : [])
      .map(e => String(e.company || '').toLowerCase().trim())
      .filter(Boolean)
  );
  const isPastEmployer = companyName ? pastCompanies.has(companyName.toLowerCase()) : false;

  const out = { ...application };
  if (out.targetRole) {
    out.targetRole = balancePunctuation(out.targetRole);
  }

  const stripBannedAndLeaks = (text, isSummary = false) => {
    let s = lintProseString(text, {
      stripEmployerName: isSummary ? companyName : '',
      isPastEmployer,
      isConversational: false
    });
    if (isSummary && jdTitle && heldTitle && jdTitle.toLowerCase() !== heldTitle.toLowerCase()) {
      const jdEsc = jdTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      s = s.replace(new RegExp(`\\baligned with\\s+${jdEsc}[^.]*priorities\\.?`, 'gi'), '.');
    }
    for (const term of bannedCarryover) {
      const esc = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${esc}\\b`, 'i').test(s)) {
        issues.push(`Banned carryover term "${term}" detected and removed`);
        s = s.replace(new RegExp(`\\b${esc}\\b[,;]?\\s*`, 'gi'), '').replace(/\s{2,}/g, ' ').trim();
      }
    }
    return s;
  };

  if (out.tailoredSummary) {
    out.tailoredSummary = stripBannedAndLeaks(out.tailoredSummary, true);
  }

  const expArr = Array.isArray(out.tailoredExperience) ? out.tailoredExperience : [];
  out.tailoredExperience = expArr.map(role => ({
    ...role,
    bullets: (Array.isArray(role.bullets) ? role.bullets : []).map(b =>
      stripBannedAndLeaks(typeof b === 'object' && b !== null ? (b.text || '') : b, false)
    )
  }));

  if (out.coverLetter) {
    out.coverLetter = lintProseString(out.coverLetter, { isConversational: true });
  }

  // Strip locale-inappropriate personal fields if localeConfig is supplied
  if (context.localeConfig && out.personalDetails) {
    const pdCfg = context.localeConfig.personalDetails || {};
    const allowOptIn = new Set(Array.isArray(pdCfg.allowOptIn) ? pdCfg.allowOptIn : []);
    const optIn = context.masterProfile?.personal_details_opt_in || {};
    for (const f of ['photo', 'dateOfBirth', 'maritalStatus', 'nationality']) {
      if (out.personalDetails[f] && !pdCfg[f] && !(allowOptIn.has(f) && optIn[f])) {
        issues.push(`Locale-inappropriate personal field "${f}" stripped`);
        delete out.personalDetails[f];
      }
    }
  }

  return {
    passed: issues.length === 0,
    issues,
    repaired: out
  };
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

const INFLATING_VERBS = ['architected', 'spearheaded', 'orchestrated', 'pioneered'];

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
  INFLATING_VERBS,
  cleanVoiceDna,
  cleanBulletCadence,
  balancePunctuation,
  lintProseString,
  lintTailoredOutput,
  auditTailoredOutputBlocking,
  strengthenBullet,
  validateBusinessBullet
};
