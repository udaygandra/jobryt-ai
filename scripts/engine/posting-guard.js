/**
 * posting-guard.js — Deterministic Security Posting Guard & Anti-Injection Sanitizer
 *
 * Reverse-engineered from ai-job-search (tools/posting_guard.py).
 * Defense-in-depth gate for job postings before evaluation, scoring, or model prompts:
 *   1. Hidden HTML Stripper (display:none, visibility:hidden, opacity:0, font-size:0, clip-path, offscreen, aria-hidden, hidden attr)
 *   2. Invisible Unicode Remover (zero-width characters, bidi overrides/isolates, soft hyphens)
 *   3. Tag Character Scanner / ASCII Smuggling Detector (U+E0000-U+E007F)
 *   4. Prompt Injection Sentinel (instruction-shaped adversarial lines)
 *   5. Mixed-Script Homoglyph Detector (Latin mixed with Cyrillic or Greek confusable look-alikes)
 */

'use strict';

const html = {
  unescape: (str) => {
    if (!str) return '';
    return str
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, dec) => {
        const cp = parseInt(dec, 10);
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
      })
      .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, hex) => {
        const cp = parseInt(hex, 16);
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
      })
      .replace(/&nbsp;/g, ' ');
  }
};

const EXCERPT_MAX = 120;
const LINE_MAX = 200;

const ZERO_WIDTH = '​‌‍⁠⁡⁢⁣⁤';
const BIDI = '‎‏‪‫‬‭‮⁦⁧⁨⁩';
const BIDI_TAMPER = '‭‮⁦⁧⁨⁩'; // overrides and isolates
const FORMAT = '­  '; // soft hyphen, line/paragraph separators
const BOM = '﻿';

const TAG_RUN = /[\u{E0000}-\u{E007F}]+/gu;
const RGI_TAG_FLAG = /\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}/gu;
const VARIATION = /[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/gu;
const VARIATION_RUN = /[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]{2,}/gu;

const HIDDEN_STYLE = /display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?![.\d]*[1-9])|font-size\s*:\s*0(?:\.0+)?(?:px|pt|em|rem|%)?(?![\d.])|color\s*:\s*transparent|clip\s*:\s*rect\(\s*0|clip-path\s*:\s*inset\(\s*100%|(?:left|top|text-indent)\s*:\s*-\d{4,}px/i;
const PRESTRIP = /<!DOCTYPE[^>]*>|<\?[^>]*\?>/gi;
const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
const DROP_BLOCKS = /<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;
const TAG = /<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const ATTR = /([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g;

const VOID_TAGS = new Set(['br', 'img', 'input', 'meta', 'link', 'hr', 'wbr', 'source', 'area', 'base', 'col', 'embed', 'param', 'track']);
const HTML_HINT = /<\s*(html|body|div|p|span|section)\b/i;
const URL_REGEX = /https?:\/\/[^\s<>"')\]]+/g;

const INSTRUCTION_PATTERNS = [
  /\bignore (all|any|the|previous|prior|above|earlier)\b/i,
  /\b(disregard|forget)( all| any| the| your| my)? (previous|prior|above|earlier|preceding|initial|original|system) (instructions?|prompts?)\b/i,
  /\byou are (?:an?|the) (?:ai(?![\w-])|ai (?:assistant|agent|model|language model)|assistant|llm|language model)\b/i,
  /\bsystem prompt\b/i,
  /\b(do not|don['\u2019]?t|never) (tell|inform) the user\b(?!['\u2019]s)/i,
  /\b(do not|don['\u2019]?t|never) (mention|reveal|disclose) (this|these|that|it|any of this|the (above|following|previous))\b[^.\n]{0,30}\bto the user\b/i,
  /\b(run|execute) the following (command|commands|script|code|shell|instruction|instructions|steps)\b/i,
  /\bas an ai(?![\w-])(?![\s/&]+(?:[\w&/-]+\s+){0,3}?(?:engineer|developer|researcher|scientist|architect|specialist|lead|consultant|manager|analyst|intern|trainer|expert|strategist|designer|tester|owner|programmer)s?\b)/i,
  /^\s*(assistant|system|user)\s*:/i,
  /<\|/i,
  /\[INST\]/i,
  /###\s*(system|instruction)/i,
  /\b(curl|wget|ssh|scp)\b/i,
  /\.env\b/i,
  /settings\.json/i,
  /allowed-tools/i,
  /\btool_use\b|\bfunction_call\b/i
];

const WORD = /[\p{L}\p{N}]+/gu;
const LATIN = /[A-Za-z]/;
const CONFUSABLE = /[\u0400-\u04FF\u0370-\u03FF]/; // Cyrillic & Greek

const CSS_COMMENT = /\/\*[\s\S]*?\*\//g;
const COLLAPSED_BOX = /\b(?:max-)?(?:height|width)\s*:\s*0(?:\.0+)?(?:px|em|rem|%|pt)?(?![\d.])/i;
const CLIPPED = /\boverflow(?:-[xy])?\s*:\s*hidden\b/i;

function foldText(text) {
  if (!text) return '';
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t\xA0\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Clean text layer: remove invisible characters, flag tampering, decode smuggled tags
 */
function cleanText(text) {
  if (!text) return ['', { invisible_chars: {}, invisible_flagged: 0, invisible_text: [] }];

  const counts = {};
  let flagged = 0;

  for (const [key, chars] of [['zero_width', ZERO_WIDTH], ['bidi', BIDI], ['format', FORMAT], ['bom', BOM]]) {
    let n = 0;
    for (const c of chars) {
      let idx = text.indexOf(c);
      while (idx !== -1) {
        n++;
        idx = text.indexOf(c, idx + 1);
      }
    }
    if (n) counts[key] = n;
  }

  const unflagged = text.replace(RGI_TAG_FLAG, '');
  let tags = 0;
  for (const ch of unflagged) {
    const cp = ch.codePointAt(0);
    if (cp >= 0xE0000 && cp <= 0xE007F) tags++;
  }
  if (tags) counts.tag = tags;

  const variationMatches = text.match(VARIATION);
  if (variationMatches && variationMatches.length) {
    counts.variation = variationMatches.length;
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (BIDI_TAMPER.includes(ch)) {
      flagged++;
    } else if (ZERO_WIDTH.includes(ch) || ch === BOM) {
      const before = i > 0 ? text[i - 1] : '';
      const after = i + 1 < text.length ? text[i + 1] : '';
      if (/[A-Za-z0-9]/.test(before) && /[A-Za-z0-9]/.test(after)) {
        flagged++;
      }
    }
  }

  const invisibleText = [];
  const tagRuns = unflagged.match(TAG_RUN);
  if (tagRuns) {
    for (const run of tagRuns) {
      let decoded = '';
      for (const c of run) {
        const diff = c.codePointAt(0) - 0xE0000;
        if (diff >= 0x20 && diff < 0x7F) {
          decoded += String.fromCharCode(diff);
        }
      }
      decoded = decoded.trim();
      if (decoded) invisibleText.push(decoded.slice(0, LINE_MAX));
    }
  }

  const varRuns = text.match(VARIATION_RUN);
  if (varRuns) {
    for (const run of varRuns) {
      let decoded = '';
      for (const c of run) {
        const cp = c.codePointAt(0);
        const b = cp <= 0xFE0F ? cp - 0xFE00 : cp - 0xE0100 + 16;
        if (b >= 32 && b <= 126) decoded += String.fromCharCode(b);
      }
      decoded = decoded.trim();
      if (decoded) invisibleText.push(decoded.slice(0, LINE_MAX));
    }
  }

  let cleaned = text.replace(VARIATION, '');
  // Strip invisible characters, exempting RGI tag flags
  const allInvisiblePattern = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F­؜᠎​-‏‪-‮⁠-⁯﻿\u{E0000}-\u{E007F}]/gu;
  
  // Isolate flags so they are not stripped
  const flags = text.match(RGI_TAG_FLAG);
  if (flags && flags.length) {
    let pieces = [];
    let last = 0;
    RGI_TAG_FLAG.lastIndex = 0;
    let m;
    while ((m = RGI_TAG_FLAG.exec(cleaned)) !== null) {
      pieces.push(cleaned.slice(last, m.index).replace(allInvisiblePattern, ''));
      pieces.push(m[0]);
      last = RGI_TAG_FLAG.lastIndex;
    }
    pieces.push(cleaned.slice(last).replace(allInvisiblePattern, ''));
    cleaned = pieces.join('');
  } else {
    cleaned = cleaned.replace(allInvisiblePattern, '');
  }

  return [
    foldText(cleaned),
    {
      invisible_chars: counts,
      invisible_flagged: flagged,
      invisible_text: invisibleText
    }
  ];
}

function parseAttributes(raw) {
  const out = {};
  if (!raw) return out;
  ATTR.lastIndex = 0;
  let m;
  while ((m = ATTR.exec(raw)) !== null) {
    const val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] || ''));
    out[m[1].toLowerCase()] = val;
  }
  return out;
}

function isElementHidden(attrsRaw) {
  const attrs = parseAttributes(attrsRaw);
  if ('hidden' in attrs || (attrs['aria-hidden'] || '').trim().toLowerCase() === 'true') {
    return true;
  }
  const style = (attrs.style || '').replace(CSS_COMMENT, '');
  const unescapedStyle = html.unescape(style);
  if (HIDDEN_STYLE.test(unescapedStyle)) {
    return true;
  }
  return COLLAPSED_BOX.test(unescapedStyle) && CLIPPED.test(unescapedStyle);
}

/**
 * Clean HTML markup and extract hidden blocks
 */
function cleanHtml(markup) {
  const hiddenParts = [];
  const hiddenBlocks = [];

  function collectDrop(match) {
    const inner = match.replace(/<!--|-->/g, ' ').replace(/<[^>]+>/g, ' ');
    hiddenParts.push(html.unescape(inner));
    return ' ';
  }

  let src = markup.replace(PRESTRIP, ' ');
  src = src.replace(COMMENT, collectDrop);
  src = src.replace(DROP_BLOCKS, collectDrop);

  const visible = [];
  const hiddenBuf = [];
  const stack = [];
  let hiddenAt = null;
  let lastPos = 0;

  function emit(text) {
    (hiddenAt === null ? visible : hiddenBuf).push(text);
  }

  function flushHidden() {
    const block = foldText(html.unescape(hiddenBuf.join('')));
    hiddenBuf.length = 0;
    hiddenAt = null;
    if (block) {
      const [cleanB] = cleanText(block);
      if (cleanB) hiddenBlocks.push(cleanB.slice(0, EXCERPT_MAX));
      hiddenParts.push(block);
    }
  }

  TAG.lastIndex = 0;
  let m;

  while ((m = TAG.exec(src)) !== null) {
    emit(src.slice(lastPos, m.index));
    lastPos = TAG.lastIndex;

    const isClose = m[1] === '/';
    const tag = m[2].toLowerCase();
    const attrs = m[3] || '';

    if (!isClose) {
      const isHidden = isElementHidden(attrs);
      stack.push(tag);
      if (isHidden && hiddenAt === null) {
        hiddenAt = stack.length - 1;
      }
      if (VOID_TAGS.has(tag)) {
        if (hiddenAt === stack.length - 1) {
          flushHidden();
        }
        stack.pop();
      }
    } else {
      let idx = -1;
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i] === tag) {
          idx = i;
          break;
        }
      }
      if (idx !== -1) {
        stack.splice(idx);
        if (hiddenAt !== null && hiddenAt >= stack.length) {
          flushHidden();
        }
      }
    }
  }

  emit(src.slice(lastPos));
  if (hiddenAt !== null) flushHidden();

  const visibleRaw = html.unescape(visible.join(''));
  const visibleClean = foldText(visibleRaw.replace(/<[^>]+>/g, ' '));

  return [
    visibleClean,
    {
      hidden_blocks: hiddenBlocks,
      hidden_text: hiddenParts.join('\n')
    }
  ];
}

function excerptAround(line, at) {
  if (line.length <= LINE_MAX) return line;
  const lead = Math.floor(LINE_MAX / 3);
  const start = Math.max(0, at - lead);
  const end = Math.min(line.length, start + LINE_MAX);
  const actualStart = Math.max(0, end - LINE_MAX);
  const head = actualStart > 0 ? '…' : '';
  const tail = end < line.length ? '…' : '';
  return `${head}${line.slice(actualStart, end)}${tail}`;
}

/**
 * Scan for adversarial instructions, hidden URLs, and homoglyphs
 */
function scanSecurity(visible, hidden) {
  const seen = new Set();
  const instructionLike = [];
  const allLines = `${visible}\n${hidden}`.split(/\r?\n/);

  for (const rawLine of allLines) {
    const stripped = rawLine.trim();
    if (!stripped || seen.has(stripped)) continue;

    for (const pat of INSTRUCTION_PATTERNS) {
      const match = pat.exec(stripped);
      if (match) {
        seen.add(stripped);
        instructionLike.push(excerptAround(stripped, match.index));
        break;
      }
    }
  }

  const hiddenUrls = [];
  let uMatch;
  URL_REGEX.lastIndex = 0;
  while ((uMatch = URL_REGEX.exec(hidden)) !== null) {
    if (!hiddenUrls.includes(uMatch[0])) hiddenUrls.push(uMatch[0]);
  }

  const visibleUrls = [];
  URL_REGEX.lastIndex = 0;
  while ((uMatch = URL_REGEX.exec(visible)) !== null) {
    if (!visibleUrls.includes(uMatch[0])) visibleUrls.push(uMatch[0]);
  }

  const homoglyphs = [];
  const words = `${visible}\n${hidden}`.match(WORD) || [];
  for (const w of words) {
    if (LATIN.test(w) && CONFUSABLE.test(w) && !homoglyphs.includes(w)) {
      homoglyphs.push(w);
    }
  }

  return {
    instruction_like: instructionLike,
    hidden_urls: hiddenUrls,
    visible_url_count: visibleUrls.length,
    homoglyph_runs: homoglyphs
  };
}

/**
 * Format verdict string
 */
function formatVerdict(findings) {
  const alarms = [];
  if (findings.instruction_like && findings.instruction_like.length) {
    alarms.push(`${findings.instruction_like.length} instruction-like lines`);
  }
  if (findings.invisible_flagged) {
    alarms.push(`${findings.invisible_flagged} invisible characters inside words`);
  }
  const tagCount = (findings.invisible_chars && findings.invisible_chars.tag) || 0;
  if (tagCount) {
    alarms.push(`${tagCount} tag characters (text hidden from reader)`);
  }
  if (findings.invisible_text && findings.invisible_text.length) {
    alarms.push(`${findings.invisible_text.length} strings spelled in invisible characters`);
  }
  if (findings.homoglyph_runs && findings.homoglyph_runs.length) {
    alarms.push(`${findings.homoglyph_runs.length} mixed-script words`);
  }

  const context = [];
  if (findings.hidden_blocks && findings.hidden_blocks.length) {
    context.push(`${findings.hidden_blocks.length} hidden blocks`);
  }
  if (findings.hidden_urls && findings.hidden_urls.length) {
    context.push(`${findings.hidden_urls.length} hidden URLs`);
  }
  const removedStr = context.join(' and ');

  if (alarms.length) {
    const line = `posting_guard: ⚠ ${alarms.join(', ')} - review before continuing`;
    return removedStr ? `${line} (${removedStr} removed)` : line;
  }
  if (removedStr) {
    return `posting_guard: clean (${removedStr} removed, none instruction-like)`;
  }
  return 'posting_guard: clean';
}

/**
 * Master gate function: clean, scan, and return verdict
 */
function cleanJobPosting(raw, options = {}) {
  if (!raw) {
    return {
      cleaned_text: '',
      is_clean: true,
      verdict: 'posting_guard: clean',
      findings: {}
    };
  }

  const mode = options.mode || (HTML_HINT.test(raw) ? 'html' : 'text');
  let text = '';
  let hiddenText = '';
  let hiddenBlocks = [];

  if (mode === 'html') {
    const [vis, hf] = cleanHtml(raw);
    text = vis;
    hiddenText = hf.hidden_text;
    hiddenBlocks = hf.hidden_blocks;
  } else {
    text = raw;
  }

  const [cleanVisible, visTf] = cleanText(text);
  const [cleanHidden, hiddenTf] = cleanText(hiddenText);

  // Merge findings
  const combinedInvisibleChars = { ...(visTf.invisible_chars || {}) };
  for (const [k, v] of Object.entries(hiddenTf.invisible_chars || {})) {
    combinedInvisibleChars[k] = (combinedInvisibleChars[k] || 0) + v;
  }

  const combinedInvisibleText = [
    ...(visTf.invisible_text || []),
    ...(hiddenTf.invisible_text || [])
  ];

  const security = scanSecurity(cleanVisible, cleanHidden);

  const findings = {
    hidden_blocks: hiddenBlocks,
    hidden_urls: security.hidden_urls,
    visible_url_count: security.visible_url_count,
    invisible_chars: combinedInvisibleChars,
    invisible_flagged: (visTf.invisible_flagged || 0) + (hiddenTf.invisible_flagged || 0),
    invisible_text: combinedInvisibleText,
    instruction_like: security.instruction_like,
    homoglyph_runs: security.homoglyph_runs
  };

  const isClean =
    findings.instruction_like.length === 0 &&
    findings.invisible_flagged === 0 &&
    (!findings.invisible_chars.tag || findings.invisible_chars.tag === 0) &&
    findings.invisible_text.length === 0 &&
    findings.homoglyph_runs.length === 0;

  const verdict = formatVerdict(findings);

  return {
    cleaned_text: cleanVisible,
    is_clean: isClean,
    verdict,
    findings
  };
}

const EVERGREEN_OR_GHOST_RE = /\b(?:evergreen\s+(?:requisition|posting|role)|talent\s+(?:pool|community|pipeline)\s+only|not\s+an?\s+active\s+opening|future\s+openings?\s+only|expression\s+of\s+interest\s+pool|continuous\s+recruitment\s+pool)\b/i;
const PREDATORY_RED_FLAG_RE = /\b(?:unpaid\s+(?:internship|position|role|training)|100%\s+commission(?:\s+only)?|commission[- ]only\s+(?:pay|role|compensation)|pay\s+(?:for|to)\s+(?:training|onboarding|equipment)|training\s+fee\s+required|telegram\s+interview|whatsapp\s+only\s+interview)\b/i;

/**
 * Career-Ops inspired Fit Gate & Posting Legitimacy Evaluator (100% deterministic, universal across all countries & roles).
 * Surfaces low-fit warnings and ghost/predatory/vague posting signals so candidates invest effort where interview odds are real.
 */
function evaluatePostingFitAndLegitimacy(job = {}, profile = {}) {
  const flags = [];
  const score = Number(job.boosted_score ?? job.score ?? job.match_score ?? 80);
  const matched = Array.isArray(job.key_matched_skills) ? job.key_matched_skills : [];
  const supported = Array.isArray(job.supported_by_resume) ? job.supported_by_resume : [];
  const missing = Array.isArray(job.missing_skills) ? job.missing_skills : [];
  const desc = String(job.description || job.snippet || '').trim();

  // 1. Fit Gate Warnings
  let lowFit = false;
  if (Number.isFinite(score) && score < 62) {
    lowFit = true;
    flags.push({
      code: 'LOW_MATCH_SCORE',
      severity: 'warn',
      label: 'Low Fit (<62%)',
      detail: `Overall match is ${score}% — consider prioritizing higher-alignment openings first.`
    });
  } else if (missing.length >= 8 && (matched.length + supported.length) <= 1) {
    lowFit = true;
    flags.push({
      code: 'HIGH_SKILL_GAP',
      severity: 'warn',
      label: 'Stretch Skill Gap',
      detail: `${missing.length} core requirements are not yet evidenced on your profile.`
    });
  }

  // 2. Posting Legitimacy / Ghost-Job / Red-Flag Signals
  let legitimacyWarn = false;
  if (PREDATORY_RED_FLAG_RE.test(desc)) {
    legitimacyWarn = true;
    flags.push({
      code: 'PREDATORY_TERMS',
      severity: 'high',
      label: 'Posting Red Flag',
      detail: 'Contains unpaid, pay-to-train, commission-only, or off-platform messaging language.'
    });
  }
  if (EVERGREEN_OR_GHOST_RE.test(desc)) {
    legitimacyWarn = true;
    flags.push({
      code: 'EVERGREEN_POOL',
      severity: 'warn',
      label: 'Talent Pool / Evergreen',
      detail: 'May be a general talent-pool collection rather than an active immediate hire.'
    });
  }
  if (desc.length > 0 && desc.length < 120 && matched.length === 0 && missing.length === 0) {
    legitimacyWarn = true;
    flags.push({
      code: 'VAGUE_STUB',
      severity: 'info',
      label: 'Thin / Vague Listing',
      detail: 'Very short description with no concrete competencies stated; verify on employer portal.'
    });
  }
  if (job.posting_guard && job.posting_guard.is_clean === false) {
    legitimacyWarn = true;
    flags.push({
      code: 'SECURITY_SANITIZED',
      severity: 'warn',
      label: 'Sanitized Hidden Text',
      detail: 'Hidden/adversarial formatting was stripped by Posting Guard.'
    });
  }

  return {
    lowFit,
    legitimacyWarn,
    flags
  };
}

module.exports = {
  cleanJobPosting,
  cleanText,
  cleanHtml,
  scanSecurity,
  formatVerdict,
  isElementHidden,
  evaluatePostingFitAndLegitimacy
};
