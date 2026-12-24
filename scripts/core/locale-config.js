/**
 * scripts/core/locale-config.js
 * Declarative Locale & Master Profile Structuring Loader.
 * All country/region formatting, document type, personal-details gating,
 * section names/order, and work-authorization rules come from data/config/locales.json.
 */

'use strict';

const fs = require('fs');
const path = require('path');

let cachedConfig = null;

function getLocalesConfigPath() {
  return path.join(__dirname, '..', '..', 'data', 'config', 'locales.json');
}

function loadLocalesConfig(forceReload = false) {
  if (cachedConfig && !forceReload) return cachedConfig;
  const cfgPath = getLocalesConfigPath();
  if (!fs.existsSync(cfgPath)) {
    throw new Error(`Locale config file missing: ${cfgPath}`);
  }
  cachedConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  return cachedConfig;
}

/**
 * Resolves a 2-letter locale code (e.g., US, CA, GB, DE, FR, AU, SG, IN, DEFAULT)
 * from explicit options, job metadata, or candidate profile using data/config/locales.json.
 */
function resolveLocaleCode(job = {}, profile = {}, options = {}) {
  const cfg = loadLocalesConfig();
  const locales = cfg.locales || {};
  const aliases = cfg.aliases || {};
  const subnational = cfg.subnationalHints || {};

  const explicit = String(
    options.locale || options.country || job?.country_code || job?.country || profile?.locale || profile?.country_code || profile?.country || ''
  ).trim().toUpperCase();

  if (explicit) {
    if (locales[explicit]) return explicit;
    if (aliases[explicit] && locales[aliases[explicit]]) return aliases[explicit];
  }

  const rawSignals = [
    job?.location,
    job?.country,
    profile?.contact?.location,
    profile?.location
  ].filter(Boolean).join(' | ');

  if (rawSignals) {
    const upper = rawSignals.toUpperCase();
    for (const [alias, code] of Object.entries(aliases)) {
      const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|[^A-Z])${esc}(?:$|[^A-Z])`).test(upper)) {
        return code;
      }
    }
    for (const code of Object.keys(locales)) {
      if (code === 'DEFAULT') continue;
      if (new RegExp(`(?:^|[^A-Z])${code}(?:$|[^A-Z])`).test(upper)) {
        return code;
      }
    }
    for (const [code, abbrevs] of Object.entries(subnational)) {
      const pattern = abbrevs.join('|');
      if (new RegExp(`,\\s*(?:${pattern})\\b`).test(upper)) {
        return code;
      }
    }
  }

  return 'DEFAULT';
}

/**
 * Resolves the full locale configuration object for a tailoring/rendering run.
 * Supports optional outputLanguage override (defaults to locale's language or JD language).
 */
function resolveLocaleConfig(job = {}, profile = {}, options = {}) {
  const cfg = loadLocalesConfig();
  const code = resolveLocaleCode(job, profile, options);
  const base = cfg.locales[code] || cfg.locales.DEFAULT;
  const pagePref = String(options.pageFormat || profile?.page_format || '').trim().toUpperCase();
  const pageSize = (pagePref === 'A4' || pagePref === 'LETTER') ? pagePref : base.pageSize;

  const outputLanguage = String(options.outputLanguage || job?.language || base.language || 'en').toLowerCase().slice(0, 2);
  const langOverrides = (cfg.languageSectionOverrides && cfg.languageSectionOverrides[outputLanguage]) || {};

  return {
    code,
    ...base,
    pageSize,
    outputLanguage,
    sectionNames: {
      ...base.sectionNames,
      ...(options.outputLanguage ? langOverrides : {})
    }
  };
}

/**
 * Gates personal details (photo, dateOfBirth, maritalStatus, nationality).
 * Default is strictly OFF; only emits a field if BOTH the locale allows opt-in
 * AND the user explicitly opted in via profile.personal_details_opt_in.
 */
function filterPersonalDetails(profile = {}, localeConfig = {}) {
  const pdCfg = localeConfig.personalDetails || {};
  const allowOptIn = new Set(Array.isArray(pdCfg.allowOptIn) ? pdCfg.allowOptIn : []);
  const userOptIn = profile?.personal_details_opt_in || {};
  const result = {};

  for (const field of ['photo', 'dateOfBirth', 'maritalStatus', 'nationality']) {
    const enabledByDefault = Boolean(pdCfg[field]);
    const optedIn = Boolean(userOptIn[field]) && allowOptIn.has(field);
    if ((enabledByDefault || optedIn) && profile?.[field]) {
      result[field] = profile[field];
    }
  }
  return result;
}

/**
 * Formats work authorization strictly from user-provided facts, and only when
 * customary in the locale or explicitly requested by the JD.
 */
function formatWorkAuthorization(profile = {}, localeConfig = {}, jdMetadata = {}) {
  const rawAuth = String(profile?.work_authorization || profile?.contact?.status || '').trim();
  if (!rawAuth) return '';

  const includeByLocale = Boolean(localeConfig?.workAuthorization?.includeByDefault);
  const requestedByJd = Boolean(jdMetadata?.authorization_req);
  if (!includeByLocale && !requestedByJd) return '';

  const tpl = localeConfig?.workAuthorization?.phrasingTemplate || '{status}';
  return tpl.replace('{status}', rawAuth).trim();
}

/**
 * Detects missing master-profile inputs that should be surfaced to the user
 * instead of silently omitted or guessed.
 */
function detectMissingProfileInputs(profile = {}, localeConfig = {}, jdMetadata = {}) {
  const missing = [];
  const eduList = Array.isArray(profile?.education) ? profile.education : [];

  eduList.forEach((edu, idx) => {
    const degree = String(edu?.degree || edu?.credential || '').trim();
    const discipline = String(edu?.discipline || edu?.field || edu?.major || '').trim();
    const hasInlineIn = /\b(?:in|of)\s+[A-Za-z]{3,}/i.test(degree.replace(/\b(?:Bachelor|Master|Doctor|Associate|Diploma)\s+of\b/i, ''));
    if (degree && !discipline && !hasInlineIn) {
      missing.push({
        field: `education[${idx}].discipline`,
        severity: 'warning',
        message: `Education entry "${degree}" is missing a discipline/major. Add your field of study in your Master Profile.`
      });
    }
  });

  const rawAuth = String(profile?.work_authorization || profile?.contact?.status || '').trim();
  if (!rawAuth && (localeConfig?.workAuthorization?.includeByDefault || jdMetadata?.authorization_req)) {
    missing.push({
      field: 'work_authorization',
      severity: jdMetadata?.authorization_req ? 'action_required' : 'info',
      message: 'Work authorization status is missing from your Master Profile.'
    });
  }

  return missing;
}

/**
 * Normalizes a bullet item into a structured object { text, tools, metrics, skills, outcomes }.
 * Backward compatible with plain string bullets.
 */
function normalizeStructuredBullet(bullet) {
  if (bullet && typeof bullet === 'object' && typeof bullet.text === 'string') {
    return {
      text: bullet.text.trim(),
      tools: Array.isArray(bullet.tools) ? bullet.tools.map(String) : [],
      metrics: Array.isArray(bullet.metrics) ? bullet.metrics.map(String) : [],
      skills: Array.isArray(bullet.skills) ? bullet.skills.map(String) : [],
      outcomes: Array.isArray(bullet.outcomes) ? bullet.outcomes.map(String) : []
    };
  }
  const text = String(bullet || '').trim();
  const metrics = text.match(/(?:[$€£¥]?\d[\d,.]*\s*(?:%|x|k|m|b|\+|hrs?|hours?|mins?|minutes?|days?|weeks?|months?|years?)?)/gi) || [];
  return {
    text,
    tools: [],
    metrics: [...new Set(metrics.map(m => m.trim()).filter(m => /\d/.test(m)))],
    skills: [],
    outcomes: []
  };
}

/**
 * Returns approved extra claims from profile.approved_extra_claims (explicit approved === true flag only).
 */
function getApprovedExtraClaims(profile = {}) {
  const raw = Array.isArray(profile?.approved_extra_claims) ? profile.approved_extra_claims : [];
  return raw
    .filter(c => c && c.approved === true && String(c.claim || '').trim())
    .map(c => ({
      claim: String(c.claim).trim(),
      evidence_note: String(c.evidence_note || '').trim(),
      approved: true
    }));
}

module.exports = {
  loadLocalesConfig,
  resolveLocaleCode,
  resolveLocaleConfig,
  filterPersonalDetails,
  formatWorkAuthorization,
  detectMissingProfileInputs,
  normalizeStructuredBullet,
  getApprovedExtraClaims
};
