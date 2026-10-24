/**
 * validate-tailored.js — Post-Parse Truth-Lock Validator
 *
 * PURPOSE:
 *   Validates that tailored resume and cover letter packages adhere to strict
 *   truth-locking invariants against the candidate's master profile and confirmed additions.
 *   Zero external dependencies (Node built-in only). Stable error codes.
 */

const SENIORITY_TIERS = {
  EXECUTIVE: /\b(director|vp|vice president|chief|head\s+of)\b/i,
  SENIOR: /\b(senior|sr\.?|principal|staff(?!\s+nurse\b|\s+accountant\b)|lead(?!\s+generation\b)|architect)\b/i
};

function hasSeniority(titles = [], pattern) {
  return titles.some(t => {
    if (!t || typeof t !== 'string') return false;
    const cleaned = t
      .replace(/\blead\s+generation\b/gi, '')
      .replace(/\bahead\b/gi, '')
      .replace(/\bstaff\s+(?:nurse|accountant)\b/gi, '');
    return pattern.test(cleaned);
  });
}

function hasFirstPerson(text) {
  if (!text || typeof text !== 'string') return false;
  if (/\b(me|my|myself|we|our|ours)\b/i.test(text)) return true;
  if (/\b(us)\b/.test(text) && !/\b(U\.S\.|US)\b/.test(text)) return true;
  // Handle roman numerals like "Algebra I", "Tier I", "Level I", "Phase I", "Part I", etc.
  const cleaned = text.replace(/\b(Algebra|Level|Phase|Tier|Part|Volume|Class|Type|Section|Stage|Grade|Step|Schedule|Form|Mark|Block|Unit|Table|Item|Title|War|Series|Category|Division|Zone|Cohort|Generation)\s+I\b/gi, 'ROMAN_NUM');
  return /(?:^|\s)I(?=[.,;!?\s]|$)/.test(cleaned);
}

function extractNumbers(str) {
  if (!str || typeof str !== 'string') return [];
  // Matches integers, decimals, percentages, currency, e.g., 15, 112K, 20-30%, $5M, 8, 112,000
  const matches = str.match(/\b(?:\$|€|£)?\d+(?:,\d+)*(?:\.\d+)?(?:k|m|b|%)?\b/gi);
  return matches ? matches.map(m => m.replace(/,/g, '').toLowerCase().trim()) : [];
}

/**
 * Validates a tailored package against the candidate profile and context.
 * Supports dual signatures:
 *   validateTailored(tailoredPackage, context)
 *   validateTailored(profile, tailoredPackage, opts)
 *
 * @returns {{ ok: boolean, valid: boolean, isValid: boolean, errors: Array<{code: string, message: string}>, warnings: Array<{code: string, message: string}> }}
 */
function validateTailored(arg1, arg2, arg3) {
  const errors = [];
  const warnings = [];

  // Check invalid/null package immediately
  if (arg1 === null || arg1 === undefined || typeof arg1 !== 'object') {
    errors.push({ code: 'INVALID_PACKAGE', message: 'Tailored package is null, undefined, or not an object.' });
    return { ok: false, valid: false, isValid: false, errors, warnings };
  }

  let tailoredPackage = {};
  let contextArg = {};
  let confirmedAdditionsArg = [];

  // Detect dual signature: validateTailored(profile, tailoredPackage, opts)
  // Profile has name/profession/target_titles and does NOT have tailored_summary/cover_letter/fit_level
  const isArg1Tailored = Boolean(arg1.tailored_summary || arg1.cover_letter || arg1.fit_level || arg1.tailored_role_title || arg1.core_competencies);
  const isArg2Tailored = Boolean(arg2 && (arg2.tailored_summary || arg2.cover_letter || arg2.fit_level || arg2.tailored_role_title || arg2.core_competencies));

  if (!isArg1Tailored && isArg2Tailored) {
    // Signature: validateTailored(profile, tailoredPackage, opts)
    tailoredPackage = arg2;
    contextArg = {
      profile: arg1,
      ...(typeof arg3 === 'object' && arg3 !== null ? arg3 : {})
    };
  } else {
    // Standard signature: validateTailored(tailoredPackage, context, confirmedAdditions)
    tailoredPackage = arg1;
    contextArg = typeof arg2 === 'object' && arg2 !== null ? arg2 : {};
    confirmedAdditionsArg = Array.isArray(arg3) ? arg3 : [];
  }

  let profile = {};
  let company = '';
  let targetRole = '';
  let confirmedAdditions = [];

  if (contextArg && (contextArg.profile || contextArg.confirmedAdditions || contextArg.jobDescription)) {
    profile = contextArg.profile || {};
    company = (contextArg.company || contextArg.companyName || '').trim();
    targetRole = (contextArg.targetRole || contextArg.jobTitle || '').trim();
    confirmedAdditions = Array.isArray(contextArg.confirmedAdditions) ? contextArg.confirmedAdditions : [];
  } else {
    profile = contextArg || {};
    confirmedAdditions = Array.isArray(confirmedAdditionsArg) ? confirmedAdditionsArg : [];
  }

  if (!tailoredPackage || typeof tailoredPackage !== 'object') {
    errors.push({ code: 'INVALID_PACKAGE', message: 'Tailored package is null, undefined, or not an object.' });
    return { ok: false, valid: false, isValid: false, errors, warnings };
  }

  // Normalize field names if slim schema was used directly
  if (!tailoredPackage.tailored_summary && tailoredPackage.summary) {
    tailoredPackage.tailored_summary = tailoredPackage.summary;
  }
  if (!tailoredPackage.tailored_role_title && tailoredPackage.role_title) {
    tailoredPackage.tailored_role_title = tailoredPackage.role_title;
  }
  if (!tailoredPackage.tailored_experience && tailoredPackage.experience) {
    tailoredPackage.tailored_experience = tailoredPackage.experience;
  }


  // ── 1. Template Placeholders Leak Check ─────────────────────────────────────
  const placeholderRegex = /(?:\b(?:target\s+role|the\s+target\s+role|target\s+company|the\s+target\s+company)\b|\{\{[A-Z0-9_]+\}\})/i;

  const checkPlaceholders = (val, path) => {
    if (typeof val === 'string' && placeholderRegex.test(val)) {
      errors.push({
        code: 'TEMPLATE_PLACEHOLDER_LEAK',
        message: `Template placeholder leaked at ${path}: "${val.slice(0, 60)}..."`
      });
    } else if (Array.isArray(val)) {
      val.forEach((item, idx) => checkPlaceholders(item, `${path}[${idx}]`));
    } else if (val && typeof val === 'object') {
      for (const [k, v] of Object.entries(val)) {
        checkPlaceholders(v, `${path}.${k}`);
      }
    }
  };
  checkPlaceholders(tailoredPackage, 'root');


  // ── 2. Employer Name Isolation Check ───────────────────────────────────────
  // Target employer name must never appear in resume headline, summary, skills, or bullets (only in cover letter).
  if (company && company.length > 2 && !/^(inc|llc|corp|ltd|company|client|employer|hospital|bank|group)$/i.test(company)) {
    const escapedCompany = company.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const companyRegex = new RegExp(`\\b${escapedCompany}\\b`, 'i');

    if (tailoredPackage.tailored_role_title && companyRegex.test(tailoredPackage.tailored_role_title)) {
      errors.push({ code: 'EMPLOYER_NAME_LEAK', message: `Target employer "${company}" found in headline title.` });
    }
    if (tailoredPackage.tailored_summary && companyRegex.test(tailoredPackage.tailored_summary)) {
      errors.push({ code: 'EMPLOYER_NAME_LEAK', message: `Target employer "${company}" found in tailored summary.` });
    }
    if (Array.isArray(tailoredPackage.tailored_experience)) {
      tailoredPackage.tailored_experience.forEach((exp, idx) => {
        if (Array.isArray(exp.bullets)) {
          exp.bullets.forEach((b, bIdx) => {
            const text = typeof b === 'object' && b !== null ? b.text : b;
            if (typeof text === 'string' && companyRegex.test(text)) {
              errors.push({
                code: 'EMPLOYER_NAME_LEAK',
                message: `Target employer "${company}" found in experience[${idx}].bullets[${bIdx}].`
              });
            }
          });
        }
      });
    }
  }

  // ── 3. Seniority & Function Inflation Check ────────────────────────────────
  const verifiedTitles = Array.isArray(profile.verified_titles) && profile.verified_titles.length > 0
    ? profile.verified_titles
    : (profile.experience || []).map(e => e.role).filter(Boolean);

  const candidateHasExecutive = hasSeniority(verifiedTitles, SENIORITY_TIERS.EXECUTIVE);
  const candidateHasSenior = candidateHasExecutive || hasSeniority(verifiedTitles, SENIORITY_TIERS.SENIOR);

  const headline = String(tailoredPackage.tailored_role_title || '').trim();
  const headlineRolePart = headline.split('|')[0].trim();
  const headlineHasSenior = SENIORITY_TIERS.SENIOR.test(headlineRolePart.replace(/\blead\s+generation\b/gi, ''));
  const headlineHasExecutive = SENIORITY_TIERS.EXECUTIVE.test(headlineRolePart);

  if (headlineHasSenior && !candidateHasSenior) {
    errors.push({
      code: 'SENIORITY_INFLATION',
      message: `Headline claims senior level ("${headline}") not evidenced in candidate's verified history.`
    });
  }
  if (headlineHasExecutive && !candidateHasExecutive) {
    errors.push({
      code: 'SENIORITY_INFLATION',
      message: `Headline claims executive level ("${headline}") not evidenced in candidate's verified history.`
    });
  }

  // ── 4. Verbatim Skills & Qualifiers Check ──────────────────────────────────
  const rawSkillsList = [
    ...(profile.skills || []),
    ...(profile.all_skills || []),
    ...confirmedAdditions
  ];
  if (Array.isArray(profile.skills_categorized)) {
    for (const cat of profile.skills_categorized) {
      if (Array.isArray(cat.items)) rawSkillsList.push(...cat.items);
      if (Array.isArray(cat.skills)) rawSkillsList.push(...cat.skills);
    }
  }

  const verifiedSkillsList = rawSkillsList.map(s => {
    if (typeof s === 'string') return s.trim();
    if (s && typeof s === 'object' && s.name) return String(s.name).trim();
    return String(s || '').trim();
  }).filter(Boolean);

  // Build verified skill dictionaries
  const verifiedExactSet = new Set(verifiedSkillsList.map(s => s.toLowerCase()));
  const verifiedBaseMap = new Map(); // base lower -> full verbatim with qualifier
  for (const str of verifiedSkillsList) {
    const match = str.match(/^(.+?)\s*\((.+?)\)$/);
    if (match) {
      const base = match[1].toLowerCase().trim();
      verifiedBaseMap.set(base, str);
    }
  }


  // Helper to validate a skill string
  const validateSkillItem = (skillStr, sourceLocation) => {
    if (!skillStr || typeof skillStr !== 'string') return;
    const trimmed = skillStr.trim();
    const lower = trimmed.toLowerCase();

    // Check if skill has a qualifier in profile that was dropped
    const base = lower.replace(/\s*\(.*?\)$/, '').trim();
    if (verifiedBaseMap.has(base)) {
      const expectedVerbatim = verifiedBaseMap.get(base);
      if (trimmed.toLowerCase() !== expectedVerbatim.toLowerCase()) {
        errors.push({
          code: 'QUALIFIER_ALTERED',
          message: `Skill "${trimmed}" at ${sourceLocation} stripped or altered required qualifier. Expected verbatim "${expectedVerbatim}".`
        });
        return;
      }
    }

    // Check if skill is recognized at all
    if (!verifiedExactSet.has(lower) && !verifiedBaseMap.has(base)) {
      errors.push({
        code: 'UNVERIFIED_SKILL',
        message: `Skill "${trimmed}" at ${sourceLocation} does not trace to candidate profile or confirmed additions.`
      });
    }
  };

  // Check categorized_skills
  if (tailoredPackage.categorized_skills && typeof tailoredPackage.categorized_skills === 'object') {
    for (const [category, skills] of Object.entries(tailoredPackage.categorized_skills)) {
      if (Array.isArray(skills)) {
        skills.forEach(s => validateSkillItem(s, `categorized_skills["${category}"]`));
      }
    }
  }

  // Check core_competencies
  if (Array.isArray(tailoredPackage.core_competencies)) {
    tailoredPackage.core_competencies.forEach(c => validateSkillItem(c, 'core_competencies'));
  }

  // ── 5. Locked Employment Facts & Non-Duplicate Bullets Check ───────────────
  const masterExpList = profile.experience || [];
  const masterExpMap = new Map();
  for (let i = 0; i < masterExpList.length; i++) {
    const e = masterExpList[i];
    if (e.id) masterExpMap.set(e.id, e);
    // Also index by role+company key
    masterExpMap.set(`${(e.role||'').toLowerCase()}::${(e.company||'').toLowerCase()}`, e);
  }

  const seenBulletTexts = new Set();

  if (Array.isArray(tailoredPackage.tailored_experience)) {
    tailoredPackage.tailored_experience.forEach((exp, expIdx) => {
      // Find matching master position
      const masterPos = (exp.source_id && masterExpMap.get(exp.source_id)) ||
        (masterExpList[expIdx] && (
          !exp.company ||
          (masterExpList[expIdx].company && exp.company.toLowerCase().trim() === masterExpList[expIdx].company.toLowerCase().trim())
        ) ? masterExpList[expIdx] : null) ||
        masterExpMap.get(`${(exp.role||'').toLowerCase()}::${(exp.company||'').toLowerCase()}`) ||
        masterExpList[expIdx];

      if (!masterPos) {
        errors.push({
          code: 'UNVERIFIED_POSITION',
          message: `Experience at index ${expIdx} (${exp.role} at ${exp.company}) does not match any position in master profile.`
        });
        return;
      }

      // Check role and company match master
      if (exp.role && masterPos.role && exp.role.toLowerCase().trim() !== masterPos.role.toLowerCase().trim()) {
        errors.push({
          code: 'EMPLOYMENT_FACT_ALTERED',
          message: `Position role "${exp.role}" altered from master profile role "${masterPos.role}".`
        });
      }
      if (exp.company && masterPos.company && exp.company.toLowerCase().trim() !== masterPos.company.toLowerCase().trim()) {
        errors.push({
          code: 'EMPLOYMENT_FACT_ALTERED',
          message: `Position company "${exp.company}" altered from master profile company "${masterPos.company}".`
        });
      }

      // Check bullets
      const masterBullets = masterPos.bullets || [];
      const masterBulletsText = masterBullets.map(b => (typeof b === 'object' && b !== null ? b.text : b) || '');

      if (Array.isArray(exp.bullets)) {
        exp.bullets.forEach((b, bIdx) => {
          const bulletText = (typeof b === 'object' && b !== null ? b.text : b) || '';
          const trimmedBullet = bulletText.trim();
          if (!trimmedBullet) return;

          // Duplicate bullet check across positions
          const bulletNorm = trimmedBullet.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (seenBulletTexts.has(bulletNorm)) {
            errors.push({
              code: 'DUPLICATE_BULLET',
              message: `Duplicate bullet detected under position ${expIdx} ("${trimmedBullet.slice(0, 50)}...").`
            });
          } else {
            seenBulletTexts.add(bulletNorm);
          }

          // Sentence fragment / text hygiene check
          if (!/^[A-Z0-9]/.test(trimmedBullet)) {
            warnings.push({
              code: 'BULLET_FRAGMENT',
              message: `Bullet does not begin with a capitalized character: "${trimmedBullet.slice(0, 40)}..."`
            });
          }
          if (!/[.!?]$/.test(trimmedBullet)) {
            warnings.push({
              code: 'BULLET_PUNCTUATION_MISSING',
              message: `Bullet does not end with terminal punctuation: "${trimmedBullet.slice(0, 40)}..."`
            });
          }

          // Metric traceability check
          const outputNumbers = extractNumbers(trimmedBullet);
          if (outputNumbers.length > 0) {
            let referencedSourceText = '';
            if (typeof b === 'object' && b !== null && Array.isArray(b.source_refs) && b.source_refs.length > 0) {
              referencedSourceText = b.source_refs
                .map(refIdx => masterBulletsText[refIdx] || '')
                .join(' ');
            } else {
              referencedSourceText = masterBulletsText.join(' ');
            }
            const sourceNumbers = new Set(extractNumbers(referencedSourceText));

            for (const num of outputNumbers) {
              // Ignore small ordinals or single digits 1-5 if used in generic phrasing
              if (['1', '2', '3', '4', '5'].includes(num)) continue;
              if (!sourceNumbers.has(num)) {
                errors.push({
                  code: 'UNVERIFIED_METRIC',
                  message: `Metric "${num}" in bullet "${trimmedBullet.slice(0, 50)}..." does not trace to candidate profile experience.`
                });
              }
            }
          }

          // Unearned intensifier check
          const INTENSIFIER_RE = /\b(single[- ]handedly|revolutionized|transformed|exponentially|massively|spearheaded|orchestrated)\b/i;
          const intensifierMatch = trimmedBullet.match(INTENSIFIER_RE);
          if (intensifierMatch) {
            let referencedSourceText = '';
            if (typeof b === 'object' && b !== null && Array.isArray(b.source_refs) && b.source_refs.length > 0) {
              referencedSourceText = b.source_refs.map(refIdx => masterBulletsText[refIdx] || '').join(' ');
            } else {
              referencedSourceText = masterBulletsText.join(' ');
            }
            if (!new RegExp(`\\b${intensifierMatch[1]}\\b`, 'i').test(referencedSourceText)) {
              errors.push({
                code: 'INTENSIFIER_NOT_IN_SOURCE',
                message: `Unearned intensifier "${intensifierMatch[1]}" in bullet does not trace to source experience.`
              });
            }
          }

          // Bullet length checks
          const bulletWords = trimmedBullet.split(/\s+/).length;
          if (bulletWords > 45) {
            warnings.push({
              code: 'BULLET_TOO_LONG',
              message: `Bullet exceeds 45 words (${bulletWords} words): "${trimmedBullet.slice(0, 40)}..."`
            });
          }

          // First-person check in resume body
          if (hasFirstPerson(trimmedBullet)) {
            errors.push({
              code: 'FIRST_PERSON',
              message: `First-person pronoun detected in bullet: "${trimmedBullet.slice(0, 40)}..."`
            });
          }

          // Style banned cliché check in bullets
          const BANNED_CLICHES = /\b(proven\s+track\s+record|results[- ]driven|dynamic\s+professional|seasoned\s+professional|expert\s+in|self[- ]starter|hard[- ]working|go[- ]getter|thought\s+leader|rockstar|ninja)\b/i;
          const clicheMatch = trimmedBullet.match(BANNED_CLICHES);
          if (clicheMatch) {
            errors.push({
              code: 'STYLE_BANNED',
              message: `Banned cliché "${clicheMatch[1]}" found in bullet: "${trimmedBullet.slice(0, 40)}..."`
            });
          }
        });
      }
    });
  }

  // ── 6. Summary Style, First-Person & Text Hygiene Checks ────────────────────
  if (tailoredPackage.tailored_summary && typeof tailoredPackage.tailored_summary === 'string') {
    const sum = tailoredPackage.tailored_summary;
    if (hasFirstPerson(sum)) {
      errors.push({
        code: 'FIRST_PERSON',
        message: 'First-person pronouns are forbidden in the resume professional summary.'
      });
    }

    const BANNED_CLICHES = /\b(proven\s+track\s+record|results[- ]driven|dynamic\s+professional|seasoned\s+professional|expert\s+in|self[- ]starter|hard[- ]working|go[- ]getter|thought\s+leader|rockstar|ninja)\b/i;
    const sumCliche = sum.match(BANNED_CLICHES);
    if (sumCliche) {
      errors.push({
        code: 'STYLE_BANNED',
        message: `Banned cliché "${sumCliche[1]}" found in tailored summary.`
      });
    }

    if (/```|<html>|<br\s*\/?>|\b(?:undefined|null|NaN|\[object Object\])\b/i.test(sum)) {
      errors.push({
        code: 'TEXT_HYGIENE',
        message: 'Raw markdown fences, HTML tags, or code artifacts found in tailored summary.'
      });
    }
  }

  // ── 7. Required Fields Completeness ─────────────────────────────────────────
  const requiredFields = ['fit_level', 'tailored_role_title', 'tailored_summary', 'cover_letter'];
  for (const field of requiredFields) {
    if (!tailoredPackage[field] || typeof tailoredPackage[field] !== 'string' || !tailoredPackage[field].trim()) {
      errors.push({ code: 'MISSING_REQUIRED_FIELD', message: `Required field "${field}" is missing or empty.` });
    }
  }

  return {
    ok: errors.length === 0,
    valid: errors.length === 0,
    isValid: errors.length === 0,
    errors,
    warnings
  };
}

module.exports = {
  validateTailored
};
