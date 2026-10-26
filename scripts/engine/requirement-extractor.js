'use strict';

/**
 * requirement-extractor.js
 * Target-Role-Aligned Requirement Extractor & 3-Bucket Competency Classifier.
 *
 * Implements CareerOps-grade requirement section isolation:
 * - Scans exclusively within authentic requirement blocks (Qualifications, Requirements, Must-Have, Who You Are).
 * - Closes blocks when non-requirement sections begin (Benefits, Perks, About Us, How to Apply, Culture).
 * - Extracts bullet-level items and structured technical tokens instead of sliding n-grams across company marketing prose.
 * - Categorizes requirements into 3 unambiguous buckets:
 *     1. existing: Already declared in candidate skills list.
 *     2. supportedByResume: Evidenced in work experience prose or project bullets (safe for 1-click promotion).
 *     3. hardGap: Genuine technical tool or domain qualification not evidenced in candidate background.
 * - Filters out role titles, seniorities, and conversational fillers (e.g. 'provide advice', 'assist users').
 */

const {
  isLegitimateCompetency,
  isRoleTitle,
  tokenizeToSet
} = require('./term-matcher');

const {
  canonicalStem,
  normalizeTerm,
  cleanFormatting,
  segmentJobDescription,
  ACTION_VERBS,
  EVERYDAY_VOCABULARY_NOUNS,
  SENIORITY_MODIFIERS,
  GENERIC_FILLER_TERMS,
  ISOLATED_CATEGORY_NOUNS,
  DOMAIN_ACRONYMS
} = require('./jd-analyzer');

// Header regex matching start of qualifications/requirements sections
const REQUIREMENT_HEADER_RE = new RegExp(
  '^#{0,6}\\s*\\u3010?\\s*(?:(?:' + [
    'required', 'requirements', 'qualifications', 'must[- ]have', 'preferred', 'nice[- ]to[- ]have',
    "what\\s+we(?:(?:'|’)?\\s*re|\\s+are)\\s+looking\\s+for",
    "what\\s+you(?:(?:'|’)ll|\\s+will)?\\s+bring(?:\\s+to\\s+succeed)?",
    "what\\s+you(?:(?:'|’)ll|\\s+will)?\\s+need",
    'preferred\\s+(?:and|&)\\s+good\\s+to\\s+have',
    'good\\s+to\\s+have',
    'who\\s+you\\s+are',
    'about\\s+you',
    'your\\s+(?:background|experience|profile|qualifications)',
    'you\\s+(?:may|might|could)\\s+be\\s+a\\s+good\\s+fit',
    "you(?:(?:'|’)ll|\\s+will)?\\s+have",
    "it(?:'|’)?s\\s+important\\s+to\\s+us\\s+that\\s+you\\s+have",
    'it\\s+would\\s+be\\s+great\\s+if\\s+you\\s+ha(?:ve|d)',
    'ideal\\s+candidate',
    'skills\\s+(?:and|&)\\s+experience',
    'key\\s+skills',
    'technical\\s+skills',
    'minimum\\s+qualifications',
    'basic\\s+qualifications',
    'preferred\\s+qualifications'
  ].join('|') + ')s?\\b).*$',
  'im'
);

// Header regex that explicitly ends a requirement block
const NON_REQUIREMENT_HEADER_RE = new RegExp(
  '^#{0,6}\\s*\\u3010?\\s*(?:(?:' + [
    'you\\s+will(?!\\s+have)',
    'responsibilities', 'duties', 'what\\s+you(?:(?:\'|’)ll|\\s+will)?\\s+do',
    'what\\s+(?:will\\s+we|do\\s+we|we)\\s+expect',
    'the\\s+workplace', 'our\\s+workplace',
    'the\\s+team', 'the\\s+role', 'team', 'role', 'location(?:s)?',
    'benefits?', 'perks?', 'benefits\\s+and\\s+perks', 'compensation', 'salary', 'pay\\s+range',
    'what\\s+we\\s+offer', 'why\\s+(?:join|work|this\\s+role)',
    'about\\s+(?:us|the\\s+company|the\\s+team|the\\s+role)',
    'who\\s+we\\s+are',
    'how\\s+(?:and\\s+where\\s+)?we\\s+work',
    'equal\\s+opportunity', 'eeo', 'diversity', 'inclusion',
    'interview\\s+process', 'how\\s+to\\s+apply', 'to\\s+apply',
    'our\\s+(?:stack|process|values|mission|culture)',
    'additional\\s+(?:information|details|notes)',
    'ai\\s+use|use\\s+of\\s+ai|artificial\\s+intelligence',
    'salary\\s+transparency|pay\\s+transparency|compensation\\s+transparency',
    'accommodations?(?:\\s+are\\s+available)?',
    'great\\s+places\\s+to\\s+work', 'media\\s+agency\\s+of\\s+the\\s+year', 'work\\s+your\\s+world'
  ].join('|') + ')\\b).*$',
  'im'
);

// Bullet line regex (dash, asterisk, bullet point, or numbered list)
const BULLET_LINE_RE = /^\s*(?:[-*•]|\d{1,2}(?:[.)]\s|[、．）])|[(（]\d{1,2}[)）]|[\u2460-\u2473])\s*(.+)\r?$/;

// Conservative regex for technical tool / skill tokens
const SKILL_TOKEN_RE = /\b([A-Z][A-Za-z0-9+.#]{0,29}[A-Za-z0-9+#](?:\.[a-z]{2,4})?)(?!\w)/g;

// Stopwords that should never be treated as technical skills
const REQUIREMENT_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'you', 'your', 'our', 'this', 'that', 'these', 'those',
  'must', 'able', 'ability', 'strong', 'excellent', 'proven', 'a', 'an', 'or', 'in', 'of', 'to', 'as', 'is', 'are',
  'bachelor', 'bachelors', 'master', 'masters', 'degree', 'diploma', 'certification', 'certificate',
  'experience', 'years', 'year', 'senior', 'junior', 'entry', 'level', 'minimum', 'preferred', 'required',
  'candidates', 'candidate', 'applicants', 'applicant', 'ideal', 'successful', 'responsible', 'committed', 'inclusive',
  'knowledge', 'understanding', 'familiarity', 'exposure', 'background',
  'skills', 'skill', 'communication', 'team', 'teams', 'work', 'working',
  'deep', 'interest', 'genuine', 'solid', 'comfortable', 'passion', 'passionate',
  'track', 'record', 'real', 'bonus', 'plus', 'hands', 'proficiency', 'fluency',
  'expertise', 'demonstrated', 'extensive', 'practical', 'good', 'great', 'clear',
  'provide', 'advice', 'assist', 'user', 'users', 'inquiry', 'inquiries',
  'tools', 'tool', 'methods', 'methodology', 'requisition', 'results', 'result',
  'initiative', 'initiatives', 'bugs', 'bug', 'language', 'devise', 'expect', 'expectation',
  'design', 'problems', 'problem', 'architecture', 'infrastructure', 'responsiveness', 'culture',
  'registered', 'register', 'licensure', 'license',
  'query', 'queries', 'querying', 'database', 'databases', 'table', 'tables', 'transformation', 'transformations',
  'development', 'optimization', 'management', 'analysis', 'delivery', 'records', 'care', 'support', 'flow',
  'unit', 'chain', 'reporting', 'ledger', 'triage', 'treatment', 'coordination', 'workflow', 'drafting', 'inspection',
  'modeling', 'reconciliation', 'statement', 'statements'
]);

function stripBoldMarkers(line) {
  return String(line || '').replace(/\*\*|__/g, '');
}

/**
 * Isolates requirement lines from full JD text using authentic section boundaries.
 */
function isolateRequirementLines(jdText) {
  if (!jdText || typeof jdText !== 'string') return [];
  const lines = jdText.split(/\r?\n/);
  const requirementLines = [];
  let inRequirementsBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const headerLine = stripBoldMarkers(rawLine).trim();

    if (NON_REQUIREMENT_HEADER_RE.test(headerLine)) {
      inRequirementsBlock = false;
      continue;
    }

    if (REQUIREMENT_HEADER_RE.test(headerLine)) {
      inRequirementsBlock = true;
      const colon = headerLine.search(/[:：]/);
      const inline = colon === -1 ? '' : headerLine.slice(colon + 1).trim();
      if (inline && /[;,、，；]/.test(inline)) {
        requirementLines.push(inline);
      }
      continue;
    }

    if (inRequirementsBlock && rawLine.trim() === '') continue;
    if (inRequirementsBlock && /^#{1,6}\s/.test(rawLine) && !REQUIREMENT_HEADER_RE.test(headerLine)) {
      inRequirementsBlock = false;
      continue;
    }

    if (!inRequirementsBlock) continue;

    const bulletMatch = BULLET_LINE_RE.exec(rawLine);
    if (bulletMatch) {
      requirementLines.push(bulletMatch[1].trim());
      continue;
    }

    const isolated = (lines[i - 1] ?? '').trim() === '' && (lines[i + 1] ?? '').trim() === '';
    if (isolated) {
      inRequirementsBlock = false;
      continue;
    }

    requirementLines.push(rawLine.trim());
  }

  // Fallback if no explicit headers found: extract bullet lines across the entire JD
  if (requirementLines.length === 0) {
    for (const rawLine of lines) {
      const bulletMatch = BULLET_LINE_RE.exec(rawLine);
      if (bulletMatch) {
        requirementLines.push(bulletMatch[1].trim());
      }
    }
  }

  return requirementLines;
}

/**
 * Extracts candidate skill tokens and clean phrases from requirement lines.
 */
function extractSkillCandidatesFromLines(lines, options = {}, profile = {}) {
  const extracted = new Set();
  const targetRole = options.targetRole || options.jobTitle || '';

  for (const line of lines) {
    const cleanLine = line
      .replace(/\band\/or\b/gi, ' and ')
      .replace(/\beither\/or\b/gi, ' or ')
      .replace(/\bsuch as\b/gi, ',')
      .replace(/\bproprietary\s+[A-Z][A-Za-z0-9\s]+?\s+(?:platforms?|systems?|tools?|software|models?|dashboards?|databases?)\b/gi, '');

    // 1. Look for comma/semicolon/slash/and/or separated tokens in the line
    const segments = cleanLine.split(/[,;•|]\s*|\s+\/\s+|\s+(?:and\/or|either\/or|\/|or)\s+/);
    for (const seg of segments) {
      let trimmed = seg.replace(/^[•\-–—*#.,:;()&/+\\]+|[•\-–—*#.,:;()&/+\\]+$/g, '').trim();
      trimmed = trimmed.replace(/\s+(?:and|or|etc\.?)$/i, '').trim();
      if (!trimmed || trimmed.length < 2 || trimmed.length > 40) continue;

      if (isLegitimateCompetency(trimmed, { ...options, targetRole }, profile)) {
        extracted.add(trimmed);
      }
    }

    // 2. Extract multi-word compound technical/domain phrases (e.g. "Spring Boot", "Intensive Care Unit", "Power Query", "Financial Statement Analysis")
    const COMPOUND_PHRASE_RE = /\b([A-Z][A-Za-z0-9+#]*(?:[^\S\r\n]+[A-Z][A-Za-z0-9+#]*){1,3})\b/g;
    let cm;
    while ((cm = COMPOUND_PHRASE_RE.exec(cleanLine)) !== null) {
      const phrase = cm[1].trim();
      if (phrase.length > 3 && isLegitimateCompetency(phrase, { ...options, targetRole }, profile)) {
        extracted.add(phrase);
      }
    }

    // 3. Extract uppercase technical tokens (e.g. Python, AWS, Docker, GraphQL, CI/CD, SQL)
    let m;
    SKILL_TOKEN_RE.lastIndex = 0;
    while ((m = SKILL_TOKEN_RE.exec(cleanLine)) !== null) {
      const tok = m[1].trim();
      if (tok.length > 1 && !REQUIREMENT_STOPWORDS.has(tok.toLowerCase())) {
        if (isLegitimateCompetency(tok, { ...options, targetRole }, profile)) {
          extracted.add(tok);
        }
      }
    }
  }

  // Filter out single-word tokens that are constituents of multi-word competencies
  // (e.g. if 'Power Query' or 'AWS Glue' or 'SQL Server' is present, suppress isolated 'Query', 'Glue', 'Server')
  const rawList = Array.from(extracted);
  const multiWordPhrases = rawList.filter(t => t.includes(' ')).map(t => t.toLowerCase());
  return rawList.filter(tok => {
    if (tok.includes(' ')) return true;
    const lowerTok = tok.toLowerCase();
    const isSubToken = multiWordPhrases.some(phrase => {
      const words = phrase.split(/\s+/);
      return words.includes(lowerTok);
    });
    return !isSubToken;
  });
}

/**
 * Classifies extracted requirements into 3 buckets:
 * 1. existing: Already listed in profile.skills
 * 2. supportedByResume: Found in experience bullets/projects/certs
 * 3. hardGap: Genuine missing technical competency
 */
function classifyRequirementsIntoBuckets(candidates, profile = {}, options = {}) {
  const existing = [];
  const supportedByResume = [];
  const hardGap = [];

  // Index profile declared skills
  const declaredSkills = new Set();
  const allDeclaredSkillNames = [];
  const rawSkills = profile.skills || [];
  if (Array.isArray(rawSkills)) {
    for (const s of rawSkills) {
      const str = typeof s === 'string' ? s : (s && s.name ? s.name : '');
      if (str) {
        declaredSkills.add(canonicalStem(str));
        allDeclaredSkillNames.push(str.toLowerCase());
      }
    }
  } else if (typeof rawSkills === 'object') {
    for (const list of Object.values(rawSkills)) {
      if (Array.isArray(list)) {
        for (const s of list) {
          const str = typeof s === 'string' ? s : (s && s.name ? s.name : '');
          if (str) {
            declaredSkills.add(canonicalStem(str));
            allDeclaredSkillNames.push(str.toLowerCase());
          }
        }
      }
    }
  }

  // Include skills_categorized if available
  if (Array.isArray(profile.skills_categorized)) {
    for (const cat of profile.skills_categorized) {
      const items = cat.items || cat.skills || [];
      if (Array.isArray(items)) {
        for (const item of items) {
          if (typeof item === 'string' && item) {
            declaredSkills.add(canonicalStem(item));
            allDeclaredSkillNames.push(item.toLowerCase());
          }
        }
      }
    }
  }

  // Include confirmed additions as existing
  const confirmedAdditions = options.confirmedAdditions || profile.confirmed_additions || [];
  for (const ca of confirmedAdditions) {
    const sName = typeof ca === 'string' ? ca : (ca.name || ca.skill || '');
    if (sName) {
      declaredSkills.add(canonicalStem(sName));
      allDeclaredSkillNames.push(sName.toLowerCase());
    }
  }

  // Index experience bullets & project text for evidenced skills
  const experienceList = Array.isArray(profile.experience) ? profile.experience : [];
  const projectsList = Array.isArray(profile.projects) ? profile.projects : [];

  for (const term of candidates) {
    const stem = canonicalStem(term);
    const termRegex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const lowerTerm = term.toLowerCase();

    // Check if term is subsumed by an already declared compound competency or acronym
    const isSubsumedByDeclared = allDeclaredSkillNames.some(ds => {
      if (ds === lowerTerm) return true;
      if (canonicalStem(ds) === stem) return true;

      // Word boundary containment: requirement term exists as a distinct word or phrase within declared skill
      const escapedTerm = lowerTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|[^a-zA-Z0-9])${escapedTerm}(?:$|[^a-zA-Z0-9])`, 'i').test(ds)) {
        return true;
      }

      // Reverse check: declared skill is a compound term containing requirement
      const escapedDs = ds.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|[^a-zA-Z0-9])${escapedDs}(?:$|[^a-zA-Z0-9])`, 'i').test(lowerTerm)) {
        return true;
      }

      // All-words containment: e.g. term = "Pediatric Care", declared = "Pediatric Intensive Care Unit"
      const termWords = lowerTerm.split(/[\s/&,-]+/).filter(w => w.length > 2);
      if (termWords.length >= 2 && termWords.every(w => new RegExp(`(?:^|[^a-zA-Z0-9])${w}(?:$|[^a-zA-Z0-9])`, 'i').test(ds))) {
        return true;
      }

      // Check multi-domain acronyms (AWS, EHR, GAAP, PICU, ICU, etc.)
      const isAcronymMatch = DOMAIN_ACRONYMS.some(({ short, full }) => {
        const shortRe = new RegExp(`(?:^|[^a-zA-Z0-9])${short}(?:$|[^a-zA-Z0-9])`, 'i');
        const fullRe = new RegExp(`(?:^|[^a-zA-Z0-9])${full}(?:$|[^a-zA-Z0-9])`, 'i');
        const dsHasShort = shortRe.test(ds);
        const dsHasFull = fullRe.test(ds);
        const termHasShort = shortRe.test(lowerTerm);
        const termHasFull = fullRe.test(lowerTerm);

        return (termHasShort && dsHasFull) ||
               (termHasFull && dsHasShort) ||
               (termHasShort && dsHasShort) ||
               (termHasFull && dsHasFull);
      });
      return isAcronymMatch;
    });

    // 1. Is it already declared in skills or subsumed by a compound skill?
    if (declaredSkills.has(stem) || isSubsumedByDeclared) {
      existing.push({
        term,
        canonical: normalizeTerm(term),
        status: 'existing'
      });
      continue;
    }

    // 2. Is it supported by experience bullets or projects?
    let matchedEvidence = null;
    for (let rIdx = 0; rIdx < experienceList.length; rIdx++) {
      const role = experienceList[rIdx];
      const roleTitle = role.title || `Role ${rIdx + 1}`;
      const bullets = Array.isArray(role.bullets) ? role.bullets : [];
      for (let bIdx = 0; bIdx < bullets.length; bIdx++) {
        const rawBullet = typeof bullets[bIdx] === 'string' ? bullets[bIdx] : (bullets[bIdx].text || '');
        if (termRegex.test(rawBullet)) {
          matchedEvidence = {
            source: 'experience',
            roleTitle,
            bulletText: rawBullet,
            bulletIdx: bIdx
          };
          break;
        }
      }
      if (matchedEvidence) break;
    }

    if (!matchedEvidence) {
      for (const proj of projectsList) {
        const projName = proj.name || 'Project';
        const projDesc = proj.description || '';
        const projBullets = Array.isArray(proj.bullets) ? proj.bullets : [];
        if (termRegex.test(projDesc) || projBullets.some(b => termRegex.test(typeof b === 'string' ? b : b.text || ''))) {
          matchedEvidence = {
            source: 'project',
            roleTitle: projName,
            bulletText: projDesc || (projBullets[0] ? (typeof projBullets[0] === 'string' ? projBullets[0] : projBullets[0].text) : '')
          };
          break;
        }
      }
    }

    if (matchedEvidence) {
      supportedByResume.push({
        term,
        canonical: normalizeTerm(term),
        status: 'supportedByResume',
        evidence: matchedEvidence
      });
    } else {
      hardGap.push({
        term,
        canonical: normalizeTerm(term),
        status: 'hardGap'
      });
    }
  }

  return {
    existing,
    supportedByResume,
    hardGap
  };
}

/**
 * Main entry point: extracts role requirements from JD text and classifies into 3 buckets.
 */
function extractRoleRequirements(jdText, profileArg = {}, optionsArg = {}) {
  let profile = profileArg || {};
  let options = optionsArg || {};
  if (profileArg && (profileArg.targetRole || profileArg.jobTitle || profileArg.company) && !profileArg.skills && !profileArg.experience) {
    options = profileArg;
    profile = optionsArg || {};
  }
  const rawJd = String(jdText || '');
  const cleanedJd = cleanFormatting(rawJd);
  const { sections } = segmentJobDescription(cleanedJd);

  // Combine substantive lines: required, preferred, responsibilities
  const substantiveLines = [
    ...(sections.required || []),
    ...(sections.preferred || []),
    ...(sections.responsibilities || [])
  ];
  const scanLines = substantiveLines.length > 0 ? substantiveLines : (sections.other?.length > 0 ? sections.other : isolateRequirementLines(rawJd));

  let candidates = extractSkillCandidatesFromLines(scanLines, options, profile);

  // Also discover genuine technical tools/platforms mentioned across substantive lines
  const scanText = scanLines.join('\n')
    .replace(/\bproprietary\s+[A-Z][A-Za-z0-9\s]+?\s+(?:platforms?|systems?|tools?|software|models?|dashboards?|databases?)\b/gi, '');
  const allAcronyms = (scanText.match(/\b([A-Z0-9#+]{2,6})\b/g) || []);
  for (const ac of allAcronyms) {
    if (isLegitimateCompetency(ac, options, profile) && !candidates.some(c => c.toLowerCase() === ac.toLowerCase())) {
      candidates.push(ac);
    }
  }

  // Proper-noun technical tools (strictly on single lines with horizontal whitespace)
  const properMatches = (scanText.match(/\b([A-Z][a-z0-9+#]+(?:[^\S\r\n]+[A-Z][a-z0-9+#]+)?)\b/g) || []);
  for (const pm of properMatches) {
    const trimmed = pm.trim();
    if (trimmed.length >= 3 && isLegitimateCompetency(trimmed, options, profile) && !candidates.some(c => c.toLowerCase() === trimmed.toLowerCase())) {
      candidates.push(trimmed);
    }
  }

  // Universal Sub-Token and Super-String Suppression:
  // If 'Adobe Media Optimizer' is present, suppress 'Adobe Media' and 'Adobe'.
  // If 'Google Analytics' is present, suppress 'Google' and 'Analytics'.
  candidates = candidates.filter(cand => {
    const candLower = cand.toLowerCase();
    return !candidates.some(other => {
      const otherLower = other.toLowerCase();
      if (otherLower === candLower) return false;
      if (otherLower.length <= candLower.length) return false;
      const words = otherLower.split(/\s+/);
      const candWords = candLower.split(/\s+/);
      if (candWords.length === 1) return words.includes(candLower);
      return otherLower.includes(candLower);
    });
  });

  const buckets = classifyRequirementsIntoBuckets(candidates, profile, options);

  return {
    requirementLinesCount: scanLines.length,
    rawCandidatesCount: candidates.length,
    existing: buckets.existing,
    supportedByResume: buckets.supportedByResume,
    hardGap: buckets.hardGap,
    allCandidates: candidates
  };
}

module.exports = {
  extractRoleRequirements,
  isolateRequirementLines,
  extractSkillCandidatesFromLines,
  classifyRequirementsIntoBuckets,
  REQUIREMENT_HEADER_RE,
  NON_REQUIREMENT_HEADER_RE,
  BULLET_LINE_RE,
  SKILL_TOKEN_RE,
  REQUIREMENT_STOPWORDS
};
