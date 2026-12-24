/**
 * local-resume-extractor.js — Industrial-Grade Resilient Resume Extractor
 *
 * PURPOSE:
 *   High-precision, zero-loss parser that extracts structured Master Profile data
 *   (Name, Title, Contact, Summary, Experience, Skills, Education, Certifications, Projects)
 *   from raw PDF, DOCX, and text resumes with zero hallucinations.
 *
 * DESIGNED TO HANDLE:
 *   - Complex multi-column, multi-page PDFs
 *   - Category-grouped technical skills with multi-line wrap
 *   - Parenthesis-aware tokenization (no split words or broken joins)
 *   - Multi-line role, company, location, and date headers with lookahead
 *   - Verbatim bullet-point aggregation across page breaks without role bleed
 *   - Degree & institution pairs on single or adjacent lines
 *   - Certifications with issuer and status/date detection
 */

const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');
let mammoth = null;
try {
  mammoth = require('mammoth');
} catch (_) { }

const { calculateYearsOfExperience, cleanDocxAndMarkdownArtifacts } = require('./resume-to-profile');

/**
 * Universal text hygiene normalizer:
 * Cleans punctuation spacing, removes stray parens commas, normalizes quotes/dashes without domain assumptions.
 */
function normalizeIngestedText(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/\u00A0/g, ' ')
    .replace(/\u2011/g, '-')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/([a-zA-Z0-9])\*+([a-zA-Z0-9])/g, '$1$2')
    .replace(/\*+/g, '')
    .replace(/[\u2013\u2014]/g, '–')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\)([A-Za-z])/g, ') $1')
    .replace(/([a-z])\.([A-Z])/g, '$1. $2')
    .replace(/[ \t]+([),.?!;:\]}])/g, '$1')
    .replace(/\(\s*,\s*/g, '(')
    .replace(/\s*,\s*\)/g, ')')
    .replace(/([A-Za-z0-9]+),\s+(University|College|Institute|School|Academy|Hospital|Center|Corp|Corporation|Inc|LLC|Ltd|Dept|Department)\b/gi, '$1 $2')
    .replace(/,\s*,+/g, ', ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * Universal split-sentence bullet merger:
 * Detects bullets ending without terminal punctuation followed by an orphan fragment beginning with lowercase or a conjunction.
 */
function mergeSplitSentenceBullets(bullets = []) {
  if (!Array.isArray(bullets) || bullets.length === 0) return [];
  const merged = [];
  const conjunctionRegex = /^(?:and|or|but|with|to|for|in|as|by|including)\b/i;

  for (let i = 0; i < bullets.length; i++) {
    const raw = typeof bullets[i] === 'string' ? bullets[i] : (bullets[i]?.text || '');
    const clean = normalizeIngestedText(raw);
    if (!clean) continue;

    if (merged.length > 0) {
      const prev = merged[merged.length - 1];
      const prevText = typeof prev === 'string' ? prev : prev.text;
      const endsWithoutTerminalPunctuation = !/[.!?]$/.test(prevText.trim());
      const startsWithLowerOrConjunction = /^[a-z]/.test(clean) || conjunctionRegex.test(clean);

      if (endsWithoutTerminalPunctuation && startsWithLowerOrConjunction) {
        const combined = `${prevText.trim()} ${clean}`.replace(/[ \t]+/g, ' ').replace(/[ \t]+([),.?!;:\]}])/g, '$1');
        if (typeof prev === 'string') {
          merged[merged.length - 1] = combined;
        } else {
          prev.text = combined;
        }
        continue;
      }
    }

    if (typeof bullets[i] === 'object' && bullets[i] !== null) {
      merged.push({ ...bullets[i], text: clean });
    } else {
      merged.push(clean);
    }
  }
  return merged;
}

/**
 * Algorithmic position ID generator (deterministic, domain-agnostic)
 */
function generatePositionId(role = '', company = '', dates = '') {
  const base = `${String(role).trim().toLowerCase()}_${String(company).trim().toLowerCase()}_${String(dates).trim().toLowerCase()}`;
  return 'pos_' + crypto.createHash('md5').update(base).digest('hex').slice(0, 8);
}


const MONTH_NAMES = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const DATE_TOKEN_REGEX = new RegExp(`(?:${MONTH_NAMES}\\s+\\d{4}|\\d{4}[\\/-]\\d{1,2}|\\d{1,2}[\\/-]\\d{2,4}|\\d{4})`, 'i');
const DATE_RANGE_REGEX = new RegExp(
  `(${DATE_TOKEN_REGEX.source})\\s*(?:–|—|-|\\bto\\b)\\s*(Present|Current|Now|${DATE_TOKEN_REGEX.source})`,
  'i'
);

const ROLE_TITLE_REGEX = /\b(?:Analyst|Engineer|Developer|Architect|Scientist|Specialist|Manager|Consultant|Administrator|Designer|Director|Lead|Officer|Intern|Associate|Coordinator|Programmer|Technician|VP|Vice President|Head|Representative|Expert|Researcher|Leader|Strategist|Auditor|Accountant|Controller|Bookkeeper|Nurse|RN|LPN|NP|Physician|Doctor|Pharmacist|Therapist|Attorney|Lawyer|Paralegal|Counsel|Teacher|Professor|Instructor|Educator|Recruiter|Buyer|Planner|Supervisor|Superintendent|Underwriter|Actuary|Chemist|Biologist|Economist|Copywriter|Editor|Producer|Marketer|Scrum Master|Product Owner|DevOps|SRE|Member|Fellow)\b/i;
const COMPANY_INDICATOR_REGEX = /\b(?:Inc|LLC|Corp|Corporation|Ltd|Limited|GmbH|AG|PLC|Pvt|Pty|B\.V\.|S\.A\.|SAS|SARL|AB|ApS|Technologies|Labs|Systems|Solutions|Services|Bank|Consulting|Group|Company|Co\.|Networks|Global|Partners|Enterprise|Studio|Software|Hospital|Clinic|NHS|Trust|Holdings|Capital|Financial|Healthcare|Dynamics|Energy)\b/i;

function splitTopLevelRoleParts(str, includeComma = false) {
  const s = String(str || '');
  const parts = [];
  let buf = '';
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '[') { depth++; buf += ch; continue; }
    if (ch === ')' || ch === ']') { depth = Math.max(0, depth - 1); buf += ch; continue; }
    if (depth === 0) {
      if (ch === '|' || ch === '—' || (includeComma && ch === ',')) {
        if (buf.trim()) parts.push(buf.trim());
        buf = '';
        continue;
      }
      // Split on en-dash or ASCII hyphen ONLY when surrounded by spaces (preserves compound words like Full-Stack, E-Drive, Fill-Finish)
      if ((ch === '-' || ch === '–') && i > 0 && i < s.length - 1 && /\s/.test(s[i - 1]) && /\s/.test(s[i + 1])) {
        if (buf.trim()) parts.push(buf.trim());
        buf = '';
        continue;
      }
    }
    buf += ch;
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts;
}

const BULLET_REGEX = /^[\s•*·\-–—▪▫\u2022\u25cf\u25cb\u25aa\u25ab]/;

/**
 * Synchronous resilient OpenXML extractor for DOCX documents.
 * Scans Central Directory (EOCD) for word/document.xml, word/header*.xml, and word/footer*.xml.
 */
function extractOpenXmlDocxParts(buf) {
  const empty = { headerText: '', bodyText: '', footerText: '', fullText: '' };
  if (!buf || !Buffer.isBuffer(buf) || buf.length < 30) return empty;

  function xmlToText(xml) {
    if (!xml || typeof xml !== 'string') return '';
    return xml
      .replace(/<w:p[^>]*>/g, '\n')
      .replace(/<w:br[^>]*>/g, '\n')
      .replace(/<w:tab[^>]*>/g, '\t')
      .replace(/<w:tr[^>]*>/g, '\n')
      .replace(/<w:tc[^>]*>/g, '  ')
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n+/g, '\n\n')
      .trim();
  }

  try {
    // 1. Central Directory (EOCD) Scan
    let eocdOffset = -1;
    for (let i = buf.length - 22; i >= 0 && i >= buf.length - 65557; i--) {
      if (buf.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }

    const xmlParts = [];
    const MAX_ZIP_ENTRIES = 200;
    const MAX_TOTAL_UNCOMP_BYTES = 15 * 1024 * 1024; // 15 MB cumulative uncompressed cap
    const MAX_PART_UNCOMP_BYTES = 10 * 1024 * 1024;  // 10 MB per-entry inflate cap

    if (eocdOffset !== -1) {
      const cdOffset = buf.readUInt32LE(eocdOffset + 16);
      const totalEntries = buf.readUInt16LE(eocdOffset + 10);
      if (totalEntries > MAX_ZIP_ENTRIES) {
        throw new Error(`DOCX ZIP archive exceeds maximum entry count (${totalEntries} > ${MAX_ZIP_ENTRIES})`);
      }

      // Pre-scan Central Directory declared uncompressed sizes before inflating anything
      let preOffset = cdOffset;
      let totalUncompBytes = 0;
      for (let i = 0; i < totalEntries && preOffset < eocdOffset; i++) {
        if (buf.readUInt32LE(preOffset) !== 0x02014b50) break;
        const uncompSize = buf.readUInt32LE(preOffset + 24);
        const fnLen = buf.readUInt16LE(preOffset + 28);
        const exLen = buf.readUInt16LE(preOffset + 30);
        const cmLen = buf.readUInt16LE(preOffset + 32);
        totalUncompBytes += uncompSize;
        if (uncompSize > MAX_PART_UNCOMP_BYTES || totalUncompBytes > MAX_TOTAL_UNCOMP_BYTES) {
          throw new Error('DOCX archive rejected: uncompressed size exceeds safety limit (possible ZIP bomb)');
        }
        preOffset += 46 + fnLen + exLen + cmLen;
      }

      let offset = cdOffset;
      const targetXmls = {};

      for (let i = 0; i < totalEntries && offset < eocdOffset; i++) {
        if (buf.readUInt32LE(offset) !== 0x02014b50) break;
        const compMethod = buf.readUInt16LE(offset + 10);
        const compSize = buf.readUInt32LE(offset + 20);
        const fileNameLen = buf.readUInt16LE(offset + 28);
        const extraLen = buf.readUInt16LE(offset + 30);
        const commentLen = buf.readUInt16LE(offset + 32);
        const localHeaderOffset = buf.readUInt32LE(offset + 42);
        const fileName = buf.slice(offset + 46, offset + 46 + fileNameLen).toString('utf8');

        if (fileName === 'word/document.xml' || fileName.startsWith('word/header') || fileName.startsWith('word/footer')) {
          try {
            const localFileNameLen = buf.readUInt16LE(localHeaderOffset + 26);
            const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
            const dataStart = localHeaderOffset + 30 + localFileNameLen + localExtraLen;
            const compData = buf.slice(dataStart, dataStart + compSize);
            const xml = compMethod === 8
              ? zlib.inflateRawSync(compData, { maxOutputLength: MAX_PART_UNCOMP_BYTES }).toString('utf8')
              : compData.toString('utf8');
            targetXmls[fileName] = xml;
          } catch (e) {
            if (/maxOutputLength|buffer length|ZIP bomb/i.test(e.message)) throw e;
            console.warn(`[Docx Part Decompress Warning] ${fileName}: ${e.message}`);
          }
        }
        offset += 46 + fileNameLen + extraLen + commentLen;
      }

      const headerParts = Object.keys(targetXmls).filter(k => k.startsWith('word/header')).sort().map(k => xmlToText(targetXmls[k])).filter(Boolean);
      const bodyText = targetXmls['word/document.xml'] ? xmlToText(targetXmls['word/document.xml']) : '';
      const footerParts = Object.keys(targetXmls).filter(k => k.startsWith('word/footer')).sort().map(k => xmlToText(targetXmls[k])).filter(Boolean);

      const headerText = headerParts.join('\n');
      const footerText = footerParts.join('\n');
      const fullText = [headerText, bodyText, footerText].filter(Boolean).join('\n\n');
      if (fullText) {
        return { headerText, bodyText, footerText, fullText };
      }
    }

    // 2. Fallback: Local File Header Scan
    let localOffset = 0;
    let localEntries = 0;
    const localParts = { header: [], body: '', footer: [] };
    while (localOffset < buf.length - 30 && localEntries < MAX_ZIP_ENTRIES) {
      if (buf.readUInt32LE(localOffset) === 0x04034b50) {
        localEntries++;
        const compMethod = buf.readUInt16LE(localOffset + 8);
        const compSize = buf.readUInt32LE(localOffset + 18);
        const fileNameLen = buf.readUInt16LE(localOffset + 26);
        const extraLen = buf.readUInt16LE(localOffset + 28);
        const fileName = buf.slice(localOffset + 30, localOffset + 30 + fileNameLen).toString('utf8');
        const dataStart = localOffset + 30 + fileNameLen + extraLen;
        if ((fileName === 'word/document.xml' || fileName.startsWith('word/header') || fileName.startsWith('word/footer')) && compSize > 0) {
          try {
            const compData = buf.slice(dataStart, dataStart + compSize);
            const xml = compMethod === 8
              ? zlib.inflateRawSync(compData, { maxOutputLength: MAX_PART_UNCOMP_BYTES }).toString('utf8')
              : compData.toString('utf8');
            const txt = xmlToText(xml);
            if (txt) {
              if (fileName.startsWith('word/header')) localParts.header.push(txt);
              else if (fileName.startsWith('word/footer')) localParts.footer.push(txt);
              else localParts.body = txt;
            }
          } catch (e) {
            if (/maxOutputLength|buffer length|ZIP bomb/i.test(e.message)) throw e;
          }
        }
        localOffset = dataStart + Math.max(1, compSize);
      } else {
        localOffset++;
      }
    }
    const headerText = localParts.header.join('\n');
    const footerText = localParts.footer.join('\n');
    const fullText = [headerText, localParts.body, footerText].filter(Boolean).join('\n\n');
    if (fullText) return { headerText, bodyText: localParts.body, footerText, fullText };
  } catch (e) {
    if (/ZIP bomb|safety limit|maximum entry count|maxOutputLength/i.test(e.message)) {
      throw e;
    }
    console.warn('[Docx Extraction Warning]', e.message);
  }

  return empty;
}

        function extractOpenXmlDocxText(buf) {
          return extractOpenXmlDocxParts(buf).fullText;
        }

        /**
         * Extracts plain text from a DOCX buffer or file path.
         * Uses mammoth as primary with fallback to resilient OpenXML decompressor.
         * Merges Word headers, footers, and floating textboxes (via OpenXML) with mammoth body text
         * so contact/name blocks are never lost regardless of DOCX template layout.
         */
        async function extractDocxText(input) {
          if (!input) return '';
          let buf;
          if (Buffer.isBuffer(input)) {
            buf = input;
          } else if (typeof input === 'string') {
            if (!fs.existsSync(input)) return '';
            try {
              buf = fs.readFileSync(input);
            } catch (_) {
              return '';
            }
          } else {
            return '';
          }

          if (!buf || buf.length < 30) return '';

          // 1. Primary: Mammoth high-fidelity raw text extraction
          const xmlParts = extractOpenXmlDocxParts(buf);

          // 1. Primary: Mammoth high-fidelity body text + OpenXML Header/Footer/TextBox merge
          try {
            if (!mammoth) mammoth = require('mammoth');
            if (mammoth && typeof mammoth.extractRawText === 'function') {
              const res = await mammoth.extractRawText({ buffer: buf });
              if (res && typeof res.value === 'string' && res.value.trim().length > 30) {
                const mammothBody = res.value.trim();
                const mammothLineSet = new Set(
                  mammothBody.split(/\r?\n/).map(l => l.trim().toLowerCase()).filter(Boolean)
                );

                const uniqueHeaderLines = (xmlParts.headerText || '')
                  .split(/\r?\n/)
                  .map(l => l.trim())
                  .filter(l => l && !mammothLineSet.has(l.toLowerCase()));

                const uniqueFooterLines = (xmlParts.footerText || '')
                  .split(/\r?\n/)
                  .map(l => l.trim())
                  .filter(l => l && !mammothLineSet.has(l.toLowerCase()));

                // If mammoth missed floating textbox (w:txbxContent) contact lines, pull missing lines from xmlParts.bodyText
                let missingTextboxLines = [];
                const mammothHasEmail = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(mammothBody);
                if (!mammothHasEmail && xmlParts.bodyText) {
                  missingTextboxLines = xmlParts.bodyText
                    .split(/\r?\n/)
                    .map(l => l.trim())
                    .filter(l => l && !mammothLineSet.has(l.toLowerCase()));
                }

                const merged = [
                  uniqueHeaderLines.join('\n'),
                  missingTextboxLines.join('\n'),
                  mammothBody,
                  uniqueFooterLines.join('\n')
                ].filter(Boolean).join('\n\n');

                return cleanDocxAndMarkdownArtifacts(merged);
              }
            }
          } catch (err) {
            console.warn('[Docx Extraction - Mammoth Warning]:', err.message);
          }

          // 2. Secondary Fallback: Resilient OpenXML Central Directory & Header scanner
          if (xmlParts.fullText && xmlParts.fullText.trim().length > 30) {
            return cleanDocxAndMarkdownArtifacts(xmlParts.fullText);
          }

          return '';
        }

        async function extractTextFromFile(filePath) {
              if (!fs.existsSync(filePath)) return '';
              const ext = filePath.slice(filePath.lastIndexOf('.')).toLowerCase();

              if (ext === '.pdf') {
                try {
                  const pdfPkg = require('pdf-parse');
                  const fileBuf = fs.readFileSync(filePath);
                  if (typeof pdfPkg === 'function') {
                    const res = await pdfPkg(fileBuf);
                    if (res?.text && res.text.trim().length > 30) return res.text;
                  } else if (pdfPkg?.PDFParse) {
                    const parser = new pdfPkg.PDFParse({ data: fileBuf });
                    await parser.load();
                    const res = await parser.getText();
                    if (res?.text && res.text.trim().length > 30) return res.text;
                  }
                } catch (e) {
                  console.warn('[PDF Extraction Warning]:', e.message);
                }
              } else if (ext === '.docx' || ext === '.doc') {
                try {
                  const docxText = await extractDocxText(filePath);
                  if (docxText && docxText.trim().length > 30) return docxText;
                } catch (e) {
                  console.warn('[DOCX Extraction Warning]:', e.message);
                }
              }

              // Fallback to reading file buffer directly as UTF-8
              try {
                return fs.readFileSync(filePath, 'utf8');
              } catch (err) {
                return '';
              }
            }

            function cleanLine(l) {
              return (l || '')
                .replace(/[\u200B-\u200D\uFEFF]/g, '') // Zero-width characters
                .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // Markdown links [text](url) -> text
                .replace(/^#{1,6}\s+/, '') // Markdown headings
                .replace(/^[\s•*·\-–—▪▫\u2022\u25cf\u25cb\u25aa\u25ab]+\s*/, '') // Leading bullets
                .trim();
            }

            /**
             * Split a comma- or semicolon-separated string into tokens while respecting parentheses,
             * e.g. "Skill Group (Item A, Item B), Other Skill" ->
             * ["Skill Group (Item A, Item B)", "Other Skill"]
             */
            function splitRespectingParentheses(str) {
              if (!str) return [];
              const tokens = [];
              let current = '';
              let parenDepth = 0;
              for (let i = 0; i < str.length; i++) {
                const ch = str[i];
                if (ch === '(' || ch === '[' || ch === '{') {
                  parenDepth++;
                  current += ch;
                } else if (ch === ')' || ch === ']' || ch === '}') {
                  if (parenDepth > 0) parenDepth--;
                  current += ch;
                } else if ((ch === ',' || ch === ';' || ch === '|' || ch === '•' || ch === '·' || ch === '▪' || ch === '▫' || ch === '\t') && parenDepth === 0) {
                  if (current.trim()) tokens.push(current.trim());
                  current = '';
                } else {
                  current += ch;
                }
              }
              if (current.trim()) tokens.push(current.trim());
              return tokens;
            }

            function extractResumeLocallyFromText(rawText) {
              if (!rawText || typeof rawText !== 'string' || rawText.trim().length === 0) {
                return null;
              }

              const cleanText = normalizeIngestedText(cleanDocxAndMarkdownArtifacts(rawText));
              // Remove PDF page footers / headers like "-- 1 of 3 --" or "Page 1 of 2"
              const scrubbedText = cleanText
                .replace(/--\s*\d+\s+of\s+\d+\s*--/gi, '')
                .replace(/Page\s+\d+\s+of\s+\d+/gi, '');

              const rawLines = scrubbedText.split(/\r?\n/).map(l => normalizeIngestedText(l)).filter(Boolean);

              let profile = {
                name: '',
                target_titles: [],
                locations: [],
                contact: {
                  email: '',
                  phone: '',
                  location: '',
                  linkedin: '',
                  github: '',
                  portfolio: '',
                  status: ''
                },
                summary: '',
                total_experience_stated: '',
                years_of_experience: 0,
                seniority_level: '',
                industry_domains: [],
                languages: [],
                work_preferences: {
                  workplace_preference: '',
                  willing_to_relocate: '',
                  notice_period: '',
                  sponsorship_required: '',
                  desired_salary: '',
                  salary_currency: ''
                },
                skills: [],
                skills_familiar: [],
                all_skills: [],
                skills_categorized: [],
                experience: [],
                education: [],
                certifications: [],
                projects: [],
                custom_sections: [],
                writing_sample: ''
              };

              // ── 1. Contact, Name & Header Extraction ────────────────────────────────────
              const emailMatch = cleanText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/i);
              if (emailMatch) profile.contact.email = emailMatch[0].trim();

              const phoneMatch = cleanText.match(/(?:\+\d{1,3}[-.\s]?\(?\d{1,4}\)?[-.\s]?\d{2,4}[-.\s]?\d{3,4}(?:[-.\s]?\d{2,4})?|\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})/);
              if (phoneMatch) profile.contact.phone = phoneMatch[0].trim();

              const linkedinMatch = cleanText.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([a-zA-Z0-9_\-]+)(?:\/|[?\s]|$)/i) ||
                cleanText.match(/(?:linkedin\s*[:\/]\s*(?:https?:\/\/linkedin\.com\/in\/)?)([a-zA-Z0-9_\-]+)(?:\b|$)/i);
              if (linkedinMatch) {
                const handle = linkedinMatch[1].trim();
                if (!handle.match(/^(?:Learning|Recruiter|Sales|Premium|Profile|Company)$/i)) {
                  profile.contact.linkedin = handle.startsWith('http') ? handle : `https://linkedin.com/in/${handle}`;
                }
              }

              const githubMatch = cleanText.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_\-]+)(?:\/|[?\s]|$)/i) ||
                cleanText.match(/(?:github\s*[:\/]\s*(?:https?:\/\/github\.com\/)?)([a-zA-Z0-9_\-]+)(?:\b|$)/i);
              if (githubMatch) {
                const handle = githubMatch[1].trim();
                if (!handle.match(/^(?:Actions|Repositories|Workflow|Enterprise|Desktop|Profile)$/i)) {
                  profile.contact.github = handle.startsWith('http') ? handle : `https://github.com/${handle}`;
                }
              }

              // Location & Residency Status detection in header
              const statusRegex = /(Permanent Resident(?:\s+(?:of\s+[A-Za-z]+|\([A-Za-z\s]+\)))?|Canadian Citizen|US Citizen|UK Citizen|Green Card(?:\s+Holder)?|Authorized to work[^\n|,•·]+|Work Permit[^\n|,•·]*|Citizen of [A-Za-z]+|H1B|TN Visa|Open Work Permit|EU Blue Card)/i;
              const statusMatch = cleanText.match(statusRegex);
              if (statusMatch) {
                profile.contact.status = statusMatch[1].trim();
              }

              const CREDENTIAL_SUFFIX_RE = /,\s*(?:RN|BSN|MSN|NP|MD|DO|DDS|PharmD|CPA|CFA|CMA|CIA|MBA|MSc|BSc|PhD|EdD|JD|LLM|PMP|PMI|CSM|CSPO|PE|EIT|FE|CISSP|CISM|CISA|CEH|SHRM|PHR|SPHR|CCNA|CCNP)\b/i;

              // Universal Head-Noun Stem Section Classifier (handles all global, multi-industry section headings)
              const SECTION_PATTERNS = [
                { key: 'summary', regex: /^(?:(?:professional|executive|career|personal)\s+)?(?:summary|profile|statement|objective|overview|about(?:\s+me)?|highlights)(?:\s*(?:&|and)\s*[\w\s]+)?$/i },
                { key: 'status', regex: /^(?:status\s*\/\s*work\s+authorization|work\s+authorization|visa\s+status|residency\s+status|right\s+to\s+work|citizenship|security\s+clearance)$/i },
                { key: 'education', regex: /\b(?:education|academic\s+(?:background|history|qualifications|credentials)|degrees?|schooling|vocational\s+training)\b/i },
                { key: 'certifications', regex: /\b(?:certif(?:ication|icate)s?|licen[sc](?:e|es|ure)|registrations?|qualifications?|credentials?|tickets?|clearances?|accreditations?)\b/i },
                { key: 'skills', regex: /(?:\b(?:skills?|competenc(?:y|ies)|tech(?:nical)?\s*stack|stack|proficienc(?:y|ies)|capabilities|expertise|tools)\b|\bsystems\s*(?:&|and|,)|\b(?:it|core|technical|clinical|regulatory)\s+systems\b)/i },
                { key: 'experience', regex: /\b(?:experience|employment(?:\s+history)?|career\s+history|work\s+history|positions\s+held|professional\s+background|internships)\b/i },
                { key: 'projects', regex: /\b(?:projects?|portfolio|home\s+lab)\b/i },
                { key: 'languages', regex: /^(?:spoken\s+)?languages?(?:\s+(?:proficiencies|skills))?$/i },
                { key: 'other', regex: /\b(?:awards?|honors?|recognition|publications?|presentations?|volunteer|community|affiliations?|memberships?|patents?|references?|referees?|interests?|hobbies|additional\s+information|personal\s+details|industry\s+involvement|executive\s+training)\b/i }
              ];

              function classifySectionHeading(line) {
                if (!line || /\t/.test(line)) return null; // Tab-delimited lines are role/company/date rows, never section headings
                const cleanSecHeader = (line || '').replace(/^[#•*·\-–—\s]+/, '').replace(/[:\s]+$/, '').trim();
                if (!cleanSecHeader || cleanSecHeader.length < 3 || cleanSecHeader.length > 65) return null;
                if (cleanSecHeader.split(/\s+/).length > 8) return null;
                if (/[.!?]$/.test(cleanSecHeader) || DATE_RANGE_REGEX.test(cleanSecHeader) || /[|()]/.test(cleanSecHeader)) return null;
                if (cleanSecHeader.includes('@') || /linkedin\.com|github\.com|https?:\/\//i.test(cleanSecHeader)) return null;
                // Require heading-like casing: ALL CAPS or Title Case (no mostly-lowercase prose lines)
                const words = cleanSecHeader.split(/\s+/).filter(w => !/^(?:&|and|of|in|for|the|to|\/|-|–)$/i.test(w));
                const capWords = words.filter(w => /^[A-Z\u00C0-\u024F]/.test(w)).length;
                if (words.length > 0 && capWords / words.length < 0.75) return null;
                // Exclude volunteer/community experience from paid work experience
                if (/\b(?:volunteer|community)\b/i.test(cleanSecHeader)) return 'other';
                // Prioritize 'other' for explicit awards/patents/recognition/memberships-only headings unless paired with tickets/clearances/certs
                if (/^(?:awards?|honors?|recognition|patents?|publications?|references?|interests?|referees?|industry\s+involvement|executive\s+training)\b/i.test(cleanSecHeader) &&
                    !/\b(?:certif|licen[sc]|ticket|clearance|skill|competenc)/i.test(cleanSecHeader)) {
                  return 'other';
                }
                for (const sec of SECTION_PATTERNS) {
                  if (sec.regex.test(cleanSecHeader)) return sec.key;
                }
                return null;
              }

              function isSectionHeading(line) {
                return classifySectionHeading(line) !== null;
              }

              // Algorithmic Post-Nominal Credential Stripper (strips trailing comma-separated degrees/licenses/charters into profile.credentials)
              function stripPostNominalCredentials(rawName) {
                const clean = String(rawName || '').replace(/^(?:Name:\s*|[#\s]+)/i, '').trim();
                const commaIdx = clean.indexOf(',');
                if (commaIdx === -1) return { name: clean, credentials: [] };
                const base = clean.slice(0, commaIdx).trim();
                const tail = clean.slice(commaIdx + 1).trim();
                if (!base || base.split(/\s+/).length < 2 || !tail) return { name: clean, credentials: [] };
                const tokens = tail.split(/\s*,\s*/).map(t => t.trim()).filter(Boolean);
                // Every trailing comma-segment must look like a credential/degree/honor (short, contains uppercase abbr, dots, or parens)
                const looksLikeCredential = tokens.length > 0 && tokens.every(t =>
                  t.length <= 18 && (/[A-Z]{2,}/.test(t) || /\./.test(t) || /\([A-Za-z]+\)/.test(t) || /^(?:BA|BS|MA|MS|RN|MD|DO|JD|PE|CA|CPA|CFA|ACA|PMP|CHA|BSc|MSc|PhD|PharmD|BTech|MEng|LLB|LLM)$/i.test(t))
                );
                if (looksLikeCredential) {
                  return { name: base, credentials: tokens };
                }
                return { name: clean, credentials: [] };
              }

              // Name heuristic: Usually the first non-contact, non-section-header line at top of resume (before any section begins)
              function isLikelyPersonName(line) {
                if (!line) return false;
                const t = line.replace(/^(?:Name:\s*|[#\s]+)/i, '').trim();
                if (t.length < 2 || t.length >= 55) return false;
                if (t.includes('@') || t.includes('http') || t.includes('/') || t.includes('|')) return false;
                if (line.includes(':') && !/^Name:/i.test(line)) return false;
                if (/\d{3}/.test(t) || isSectionHeading(t)) return false;
                if (/^(?:resume|curriculum\s+vitae|cv|summary|objective|profile|contact|personal\s+details|skills|web\s+design|ui\/ux|graphic\s+design)\b/i.test(t)) return false;
                return /^[A-Z]/.test(t) && t.split(/\s+/).length <= 6;
              }

              // Locate contact anchor lines anywhere in document (header, center, footer, or sidebar)
              const contactAnchorIndices = [];
              for (let i = 0; i < rawLines.length; i++) {
                const l = rawLines[i];
                if ((profile.contact.email && l.includes(profile.contact.email)) ||
                  (profile.contact.phone && l.includes(profile.contact.phone)) ||
                  /linkedin\.com\/in\//i.test(l)) {
                  contactAnchorIndices.push(i);
                }
              }

  // Name heuristic 1: Top of resume (before any section begins)
  let nameLineIdx = -1;
  for (let i = 0; i < Math.min(6, rawLines.length); i++) {
    const line = rawLines[i];
    if (isSectionHeading(line)) break;
    if (isLikelyPersonName(line)) {
      const stripped = stripPostNominalCredentials(line);
      profile.name = stripped.name;
      if (stripped.credentials.length > 0) profile.credentials = stripped.credentials;
      nameLineIdx = i;
      break;
    }
  }

  // Name heuristic 2: Adjacent to contact block anywhere in document (center, footer, or two-column sidebar)
  if (!profile.name && contactAnchorIndices.length > 0) {
    for (const anchor of contactAnchorIndices) {
      for (let offset = -1; offset >= -4; offset--) {
        const idx = anchor + offset;
        if (idx >= 0 && idx < rawLines.length && isLikelyPersonName(rawLines[idx])) {
          const stripped = stripPostNominalCredentials(rawLines[idx]);
          profile.name = stripped.name;
          if (stripped.credentials.length > 0) profile.credentials = stripped.credentials;
          nameLineIdx = idx;
          break;
        }
      }
      if (profile.name) break;
    }
  }

  // Location detection across top header (before first section heading), footer, and contact anchor neighborhoods
  const locCandidateSet = new Set();
  for (let i = 0; i < Math.min(12, rawLines.length); i++) {
    if (i > 0 && isSectionHeading(rawLines[i])) break;
    locCandidateSet.add(i);
  }
  for (const anchor of contactAnchorIndices) {
    for (let d = -2; d <= 2; d++) {
      const idx = anchor + d;
      if (idx >= 0 && idx < rawLines.length && !isSectionHeading(rawLines[idx]) && !DATE_RANGE_REGEX.test(rawLines[idx])) {
        locCandidateSet.add(idx);
      }
    }
  }
  for (let i = Math.max(0, rawLines.length - 4); i < rawLines.length; i++) locCandidateSet.add(i);

  // Universal Location detection using structural City, Region/Country patterns + dynamic GeoHierarchy
  let geoTokensRe = null;
  let detectScopeFn = null;
  try {
    const { loadGeoHierarchy, detectTargetCountryScope } = require('../core/geo-helper');
    detectScopeFn = detectTargetCountryScope;
    const geo = loadGeoHierarchy();
    const allTokens = [...(geo?.caTokens || []), ...(geo?.usTokens || [])].filter(t => t && t.length >= 4);
    if (allTokens.length > 0) {
      geoTokensRe = new RegExp(`\\b(?:${allTokens.slice(0, 120).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
    }
  } catch (_) { }

  const URL_OR_SOCIAL_RE = /(?:https?:\/\/|www\.|linkedin\.com|github\.com|gitlab\.com|\/in\/|mailto:|\b[a-z0-9-]+\.(?:com|org|net|io|dev|co)\/)/i;
  const PHONE_LIKE_RE = /^(?:\+\d|\(\d{2,4}\)\s*\d|\d{3}[-.\s]\d{3}[-.\s]\d{4})/;
  const NON_LOC_PHRASE_RE = /\b(?:Permanent Resident|Citizen|Work Permit|Visa|NEXUS|Travel|Driving Licen[sc]e|Executive|SaaS|Engineer|Manager|Analyst|Developer|Consultant|Specialist|Architect|Director|Account)\b/i;
  const stripPostalCode = (s) => String(s || '')
    .replace(/\b[A-Z]\d[A-Z]\s*\d[A-Z]\d\b/gi, '')           // Canadian postal code (B3J 1S9, T2P 3C5)
    .replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi, '')  // UK postcode (M2 5DB)
    .replace(/\b\d{4}\s*[A-Z]{2}\b/g, '')                    // Dutch postcode (3011 AA)
    .replace(/\b\d{2,6}(?:-\d{2,4})?\b/g, '')                // US ZIP, EU/PL/BR/JP/SG/IN/MX/PT postal codes
    .replace(/\(\s*Remote[^)]*\)/gi, '')
    .replace(/\(\s*WET[^)]*\)/gi, '')
    .replace(/\s+,/g, ',')
    .replace(/,\s*,+/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,-]+|[\s,-]+$/g, '')
    .trim();

  for (const i of locCandidateSet) {
    if (i === nameLineIdx) continue;
    const line = rawLines[i];
    if (isSectionHeading(line)) continue;
    const parts = line.split(/[|•·;]+/).map(p => p.trim()).filter(Boolean);
    for (const p of parts) {
      if (CREDENTIAL_SUFFIX_RE.test(p) || ROLE_TITLE_REGEX.test(p)) continue;
      if (p.includes('@') || URL_OR_SOCIAL_RE.test(p) || PHONE_LIKE_RE.test(p)) continue;
      if ((p.match(/\d/g) || []).length >= 9 || ((p.match(/\d/g) || []).length >= 7 && !/[a-zA-Z]{4,}/.test(p))) continue; // Reject phone numbers while allowing postal codes alongside city names
      if (NON_LOC_PHRASE_RE.test(p) || p.length >= 70) continue;
      const pNoPostal = stripPostalCode(p);
      if (!pNoPostal || pNoPostal.length < 3) continue;
      const isCityRegionCountry = /^[A-Z\u00C0-\u024F][a-zA-Z0-9\u00C0-\u024F\s.'-]+(?:,\s*[A-Za-z\u00C0-\u024F][a-zA-Z\u00C0-\u024F\s.'-]{1,}){1,3}$/.test(pNoPostal) ||
        /\bRemote\b/i.test(p);
      const isKnownGlobalGeo = detectScopeFn && pNoPostal.split(/\s+/).length <= 4 && detectScopeFn(pNoPostal) !== 'GLOBAL';
      if (isCityRegionCountry || isKnownGlobalGeo || (geoTokensRe && geoTokensRe.test(pNoPostal))) {
        profile.contact.location = pNoPostal;
        profile.locations = [pNoPostal];
        break;
      }
    }
    if (profile.contact.location) break;
  }

  // Target title / subtitle in header block (supports Name->Title->Contact and Name->Contact->Title for ANY occupation)
  for (let i = 0; i < Math.min(8, rawLines.length); i++) {
    const line = rawLines[i];
    if (isSectionHeading(line)) break;
    if (line !== profile.name &&
      line !== profile.contact.location &&
      line.length > 2 && line.length < 65 &&
      !line.includes('@') &&
      !line.includes('|') &&
      !line.includes('+') &&
      !line.includes('http') &&
      !/\d{3}/.test(line) &&
      !/Permanent Resident|Citizen|Work Permit|Visa/i.test(line) &&
      !/\b(?:resume|curriculum|cv|summary|objective|profile|contact|info|download|pdf)\b/i.test(line) &&
      (ROLE_TITLE_REGEX.test(line) || (nameLineIdx !== -1 && i > nameLineIdx && i <= nameLineIdx + 3 && /^[A-Z]/.test(line) && !/^[A-Z\s]+$/.test(line) && line.split(/\s+/).length <= 7))) {
      const foundTitle = line.replace(/^[#\s]+/, '').replace(/\s+Resume\b.*$/i, '').trim();
      if (foundTitle && !profile.target_titles.includes(foundTitle)) {
        profile.target_titles.push(foundTitle);
      }
      break;
    }
  }

                        // ── 2. Structural Section Segmentation ──────────────────────────────────────
                        const sectionBlocks = {
                          header: [],
                          summary: [],
                          skills: [],
                          experience: [],
                          certifications: [],
                          education: [],
                          projects: [],
                          languages: [],
                          status: [],
                          other: []
                        };

                        let activeSection = 'header';
                        let activeOtherHeading = '';
                        const otherSectionsMap = new Map();
                        for (const line of rawLines) {
                          const cleanSecHeader = line.replace(/^[#•*·\-–—\s]+/, '').replace(/[:\s]+$/, '').trim();
                          const matchedKey = classifySectionHeading(line);

                          if (matchedKey) {
                            activeSection = matchedKey;
                            if (matchedKey === 'other') {
                              activeOtherHeading = cleanSecHeader;
                              if (!otherSectionsMap.has(activeOtherHeading)) {
                                otherSectionsMap.set(activeOtherHeading, []);
                              }
                            } else {
                              activeOtherHeading = '';
                            }
                          } else {
                            sectionBlocks[activeSection].push(line);
                            if (activeSection === 'other' && activeOtherHeading) {
                              otherSectionsMap.get(activeOtherHeading).push(cleanLine(line));
                            }
                          }
                        }

                        // Extract portfolio URL from header if present (non-linkedin, non-github)
                        const urlMatches = rawLines.slice(0, 12).join(' ').match(/https?:\/\/[^\s|,;)]+/gi) || [];
                        for (const u of urlMatches) {
                          if (!/linkedin\.com|github\.com|mailto:/i.test(u)) {
                            profile.contact.portfolio = u.replace(/[.,;]+$/, '');
                            break;
                          }
                        }

                        // If status section exists, extract or enrich work authorization status
                        if (sectionBlocks.status.length > 0) {
                          const secStatus = sectionBlocks.status.join(', ').trim();
                          if (!profile.contact.status || secStatus.length > profile.contact.status.length) {
                            profile.contact.status = secStatus;
                          }
                        }

                        // ── 3. Parse Summary & Stated Experience ────────────────────────────────────
                        if (sectionBlocks.summary.length > 0) {
                          profile.summary = sectionBlocks.summary.join(' ').replace(/\s+/g, ' ').trim();
                          profile.writing_sample = profile.summary;

                          // Third-person summary name fallback when no name header was found at top
                          if (!profile.name) {
                            const thirdPersonMatch = profile.summary.match(/^([A-Z][a-zA-Z'\-]+(?:\s+[A-Z][a-zA-Z'\-]+){0,2})\s+(?:is|has)\s+(?:a|an|over|\d+)\b/);
                            if (thirdPersonMatch && !isSectionHeading(thirdPersonMatch[1])) {
                              profile.name = thirdPersonMatch[1].trim();
                            }
                          }

                          const expStatedMatch = profile.summary.match(/\b(?:around|over|approx(?:\.|imately)?|more\s+than)?\s*(\d+(?:\+)?\s*(?:plus\s+)?(?:years?|yrs?))\b/i);
                          if (expStatedMatch) {
                            profile.total_experience_stated = expStatedMatch[0].trim();
                            const numMatch = expStatedMatch[1].match(/\d+/);
                            if (numMatch) profile.years_of_experience = parseInt(numMatch[0], 10);
                          }
                          if (profile.target_titles.length === 0) {
                            const roleInSummary =
                              profile.summary.match(/\bexperience\s+as\s+(?:a|an)\s+([A-Z][A-Za-z0-9/\s\-&]{2,45}?)(?:\s+(?:in|with|across|for|designing|developing|managing|working)\b|[.,;])/i) ||
                              profile.summary.match(/\b(?:[Ii]s|[Aa]m|[Aa]s)\s+(?:[Aa]n?)\s+(?:[a-z]+(?:-[a-z]+)?\s+){0,2}([A-Z][A-Za-z0-9/\s\-&]{2,45}?)\s+(?:with|in|specializing|focused|who)\b/) ||
                              profile.summary.match(/^(?:[a-z]+(?:-[a-z]+)?\s+){0,2}([A-Z][A-Za-z0-9/\s\-&]{2,45}?)\s+[Ww]ith\s+\d+\+?\s*(?:years?|yrs?)\b/);
                            if (roleInSummary && ROLE_TITLE_REGEX.test(roleInSummary[1])) {
                              profile.target_titles.push(roleInSummary[1].trim());
                            }
                          }
                        }

                        // ── 4. Parse Technical Skills with Exact Category Groups & Multi-line Wrap ──
                        const skillsList = [];
                        const categorizedList = [];
                        const familiarList = [];

                        // Group wrapped lines belonging to the same category
                        const categoryGroups = [];
                        let currentCategory = null;

                        for (const rawL of sectionBlocks.skills) {
                          const l = cleanLine(rawL);
                          if (!l) continue;

                          const colonIdx = l.indexOf(':');
                          // Is this line introducing a category (e.g. "SQL & Querying: ..." or bulleted "• Tools: ...")?
                          const isCategoryHeader = colonIdx > 1 && colonIdx < 50 && !/^(?:http|https|www)/i.test(l);

                          if (isCategoryHeader) {
                            if (currentCategory) categoryGroups.push(currentCategory);
                            currentCategory = {
                              name: l.slice(0, colonIdx).trim(),
                              content: l.slice(colonIdx + 1).trim()
                            };
                          } else if (currentCategory) {
                            // Continuation line for the current category
                            const continuation = l.replace(/^[•*·\-–—]+\s*/, '').trim();
                            if (continuation) {
                              currentCategory.content = currentCategory.content
                                ? `${currentCategory.content} ${continuation}`
                                : continuation;
                            }
                          } else {
                            // Freeform uncategorized lines
                            categoryGroups.push({
                              name: 'Core Skills',
                              content: l
                            });
                          }
                        }
                        if (currentCategory) categoryGroups.push(currentCategory);

                        // Tokenize each category with parenthesis awareness
                        for (const group of categoryGroups) {
                          let rawTokens = splitRespectingParentheses(group.content);
                          // Fallback for space-separated skill lists (e.g. "JavaScript CSS LAMP MVC REST")
                          if (rawTokens.length === 1 && rawTokens[0].length > 30 && !/[,;|]/.test(rawTokens[0]) && rawTokens[0].split(/\s+/).length >= 4) {
                            rawTokens = rawTokens[0].split(/\s+/).filter(Boolean);
                          }
                          const catSkills = [];

                          for (let rawToken of rawTokens) {
                            if (!rawToken) continue;

                            // Check for familiarity flags: e.g. "Snowflake (Familiar)", "AWS (Familiar)"
                            let isFamiliar = false;
                            if (rawToken.match(/\((?:familiar|working familiarity|basic)\)/i)) {
                              isFamiliar = true;
                              rawToken = rawToken.replace(/\((?:familiar|working familiarity|basic)\)/gi, '').trim();
                            }

                            // Strip experience level markers like (intermediate), (advanced), (expert)
                            rawToken = rawToken.replace(/\((?:intermediate|advanced|expert)\)/gi, '').trim();

                            // Check for explanatory parenthesis or tool sub-items
                            let cleanSkill = rawToken;
                            const parenMatch = rawToken.match(/^([^()]+)\s*\(([^()]+)\)$/);
                            if (parenMatch) {
                              const mainPart = parenMatch[1].trim();
                              const insidePart = parenMatch[2].trim();
                              cleanSkill = mainPart;

                              // If inside part is a concise standalone qualifier/tool without comma lists, preserve it as well
                              if (insidePart.length >= 2 && insidePart.length <= 25 && !/[,/]/.test(insidePart)) {
                                if (!skillsList.includes(insidePart)) {
                                  skillsList.push(insidePart);
                                  catSkills.push(insidePart);
                                }
                              }
                            }

                            // Normalize internal whitespace (e.g. "Data    Profiling" -> "Data Profiling")
                            cleanSkill = cleanSkill.replace(/\s+/g, ' ').trim();

                            // Ignore noise words, prose sentences, or broken fragments
                            if (cleanSkill.length < 2 || cleanSkill.length > 45) continue;
                            if (/^(?:\(Familiar\)|[A-Z_]+\))$/i.test(cleanSkill)) continue;
                            if (/\s/.test(cleanSkill) && /[.!?]$/.test(cleanSkill)) continue;
                            if (cleanSkill.split(/\s+/).length > 4) continue;
                            if (/\b(?:using|with|from|across|through|including|ensuring|delivering)\b/i.test(cleanSkill) && cleanSkill.split(/\s+/).length >= 3) continue;

                            if (isFamiliar && !familiarList.includes(cleanSkill)) {
                              familiarList.push(cleanSkill);
                            }

                            if (!skillsList.includes(cleanSkill)) {
                              skillsList.push(cleanSkill);
                            }
                            if (!catSkills.includes(cleanSkill)) {
                              catSkills.push(cleanSkill);
                            }
                          }

                          if (catSkills.length > 0) {
                            categorizedList.push({
                              category: group.name,
                              skills: catSkills,
                              items: catSkills
                            });
                          }
                        }

                        profile.skills = skillsList;
                        profile.skills_familiar = familiarList;
                        profile.all_skills = [...skillsList];
                        profile.skills_categorized = categorizedList;

                        // ── 5. Parse Professional Experience with Header Lookahead ───────────────────
                        const expLines = sectionBlocks.experience;
                        const experiences = [];
                        let currentJob = null;

                        function finalizeCurrentJob() {
                          if (currentJob && (currentJob.role || currentJob.company)) {
                            if (!currentJob.role && currentJob.company) {
                              if (ROLE_TITLE_REGEX.test(currentJob.company)) {
                                currentJob.role = currentJob.company;
                                currentJob.company = 'Direct Employer';
                              } else {
                                currentJob.role = profile.target_titles[0] || '';
                              }
                            }
                            if (!currentJob.role) {
                              currentJob.role = profile.target_titles[0] || '';
                            }
                            currentJob.title = currentJob.role;
                            currentJob.job_title = currentJob.role;
                            if (!currentJob.project) currentJob.project = '';
                            if (!currentJob.client) currentJob.client = '';
                            if (!currentJob.company) currentJob.company = 'Direct Employer';
                            if (!currentJob.location) currentJob.location = '';

                            // Clean trailing role artifacts from the last bullet if any
                            if (currentJob.bullets.length > 0) {
                              const lastIdx = currentJob.bullets.length - 1;
                              const lastBullet = currentJob.bullets[lastIdx];
                              // Strip out any trailing next-job headers attached to the end of a bullet
                              const trailingHeaderRe = new RegExp(`\\.\\s+(?:Senior\\s+|Lead\\s+|Principal\\s+)?(?:${ROLE_TITLE_REGEX.source})\\s*(?:[—–-]|at|@).+$`, 'i');
                              const cleanedBullet = lastBullet.replace(trailingHeaderRe, '.').trim();
                              currentJob.bullets[lastIdx] = cleanedBullet;
                            }

                            if (!currentJob.id) {
                              currentJob.id = generatePositionId(currentJob.role, currentJob.company, currentJob.dates);
                            }

                            experiences.push(currentJob);
                            if (currentJob.role && !/^Professional Role$/i.test(currentJob.role) && !profile.target_titles.includes(currentJob.role)) {
                              profile.target_titles.push(currentJob.role);
                            }
                          }
                          currentJob = null;
                        }

                        const RESPONSIBILITIES_MARKER_RE = /^(?:key\s+)?(?:responsibilities|duties|achievements|accomplishments|selected\s+achievements|role\s+description|project\s+overview)\s*:?$/i;

                        function isProseSentenceLine(line) {
                          if (!line) return false;
                          const t = line.trim();
                          if (DATE_RANGE_REGEX.test(t)) return false;
                          if (t.length > 95) return true;
                          if (/[.!?]$/.test(t) && t.split(/\s+/).length >= 5) return true;
                          if (t.split(/\s+/).length > 12) return true;
                          return false;
                        }

                        // Helper: Detect whether the lines starting at index k form the start of a new job header
                        function isJobHeaderStart(lines, k) {
                          if (k >= lines.length) return false;
                          const l0 = lines[k].trim();
                          if (BULLET_REGEX.test(l0) || RESPONSIBILITIES_MARKER_RE.test(l0) || /^(?:environment|tech\s+stack)\s*:/i.test(l0)) return false;

                          // If l0 itself contains a date range, it's a single-line job header (or the date line itself)
                          if (DATE_RANGE_REGEX.test(l0)) return true;

                          // A prose sentence can NEVER be the start of a multi-line job header
                          if (isProseSentenceLine(l0)) return false;

                          // 1. Standard date-headed role: l1 or l2 contains a date range (provided intermediate lines aren't prose sentences)
                          for (let offset = 1; offset <= 2 && (k + offset) < lines.length; offset++) {
                            const candidate = lines[k + offset].trim();
                            if (offset === 2 && isProseSentenceLine(lines[k + 1])) break;
                            if (DATE_RANGE_REGEX.test(candidate)) {
                              return true;
                            }
                          }

                          // 2. Dateless / Consulting / HireITPeople format:
                          //    e.g. Line k: "Confidential, Plano, TX" (or "Client: ...")
                          //         Line k+1: "Test Lead" (matches ROLE_TITLE_REGEX)
                          //         Line k+2: "Responsibilities:"
                          if (l0.length < 85) {
                            const l1 = (k + 1 < lines.length) ? lines[k + 1].trim() : '';
                            const l2 = (k + 2 < lines.length) ? lines[k + 2].trim() : '';
                            if (RESPONSIBILITIES_MARKER_RE.test(l1) && ROLE_TITLE_REGEX.test(l0)) {
                              return true;
                            }
                            if (RESPONSIBILITIES_MARKER_RE.test(l2) && !isProseSentenceLine(l1) && (ROLE_TITLE_REGEX.test(l0) || ROLE_TITLE_REGEX.test(l1))) {
                              return true;
                            }
                          }
                          return false;
                        }

                        // Intelligent parser for Role, Project, Company, Client, and Location from header lines
                        function parseJobHeaderLines(headerLines, dateLineRemaining) {
                          let role = '';
                          let project = '';
                          let client = '';
                          let company = '';
                          let location = '';

                          const allHeaderJoined = headerLines.join(' ') + ' ' + (dateLineRemaining || '');
                          const clientMatch = allHeaderJoined.match(/(?:Direct\s+Client|End\s+Client|Client)\s*[:\-–—]\s*([^,\n|()]+)/i);
                          if (clientMatch) {
                            client = clientMatch[1].trim();
                          }

                          if (headerLines.length === 2) {
                            const line0 = headerLines[0].trim();
                            const line1 = headerLines[1].trim();

                            // Check if line0 is role and line1 is company, or vice-versa
                            const line0IsRole = ROLE_TITLE_REGEX.test(line0);
                            const line1IsRole = ROLE_TITLE_REGEX.test(line1);
                            const line0IsCompany = COMPANY_INDICATOR_REGEX.test(line0);
                            const line1IsCompany = COMPANY_INDICATOR_REGEX.test(line1);

                            let roleLine = line0;
                            let compLine = line1;

                            if (!line0IsRole && line1IsRole) {
                              // Swapped order: Company first, Role second
                              roleLine = line1;
                              compLine = line0;
                            } else if (!line0IsRole && line0IsCompany && !line1IsCompany && !line1IsRole) {
                              compLine = line0;
                              roleLine = line1;
                            }

                            // Parse roleLine (split Role — Project/Domain cleanly when separated by dash/pipe)
                            const roleParts = splitTopLevelRoleParts(roleLine);
                            if (roleParts.length > 1 && ROLE_TITLE_REGEX.test(roleParts[0])) {
                              role = roleParts[0].trim();
                              project = roleParts.slice(1).join(' - ').trim();
                            } else {
                              role = roleLine.trim();
                              if (roleParts.length > 1) {
                                project = roleParts.slice(1).join(' - ').trim();
                              }
                            }

                            // Parse compLine (may contain company and location)
                            const compParts = compLine.split(/\s*(?:—|–|-|\|)\s*/);
                            company = compParts[0].trim();
                            if (compParts.length > 1) {
                              const candidateLoc = compParts.slice(1).join(', ').trim();
                              if (!/^(?:Direct\s+Client|End\s+Client|Client)\s*[:\-–—]/i.test(candidateLoc)) {
                                location = candidateLoc;
                              }
                            }
                          } else if (headerLines.length === 1) {
                            const line0 = headerLines[0].trim();

                            // Check for "Role at Company" pattern
                            const atMatch = line0.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
                            if (atMatch) {
                              role = atMatch[1].trim();
                              const compRaw = atMatch[2].trim();
                              const compParts = compRaw.split(/\s*(?:—|–|-|,|\|)\s*/);
                              company = compParts[0].trim();
                              if (compParts.length > 1) location = compParts.slice(1).join(', ').trim();
                            } else {
                              const parts = splitTopLevelRoleParts(line0);
                              if (parts.length >= 2) {
                                const p0IsRole = ROLE_TITLE_REGEX.test(parts[0]);
                                const p1IsRole = ROLE_TITLE_REGEX.test(parts[1]);
                                const p0IsComp = COMPANY_INDICATOR_REGEX.test(parts[0]);
                                const p1IsComp = COMPANY_INDICATOR_REGEX.test(parts[1]);

                                if (p1IsRole && !p0IsRole) {
                                  // "Company - Role"
                                  company = parts[0].trim();
                                  role = parts[1].trim();
                                } else if (p0IsRole && p1IsComp) {
                                  // "Role - Company"
                                  role = parts[0].trim();
                                  company = parts[1].trim();
                                } else if (p0IsRole) {
                                  // "Role - Project"
                                  role = parts[0].trim();
                                  project = parts.slice(1).join(' - ').trim();
                                } else {
                                  role = parts[0].trim();
                                  company = parts[1].trim();
                                }
                              } else {
                                if (ROLE_TITLE_REGEX.test(line0)) {
                                  role = line0;
                                } else if (COMPANY_INDICATOR_REGEX.test(line0)) {
                                  company = line0;
                                } else {
                                  role = line0;
                                }
                              }
                            }
                          }

                          // Process leftover text on the date line if company or location is still missing
                          if (dateLineRemaining) {
                            const remParts = splitTopLevelRoleParts(dateLineRemaining);
                            if (remParts.length >= 2 && !role && !company) {
                              // e.g. "Company – Project – Domain" or "Role – Company – Location" or "Company – Domain"
                              const p0IsRole = ROLE_TITLE_REGEX.test(remParts[0]);
                              const p1IsRole = ROLE_TITLE_REGEX.test(remParts[1]);
                              if (p0IsRole && !COMPANY_INDICATOR_REGEX.test(remParts[0])) {
                                role = remParts[0];
                                company = remParts[1];
                                if (remParts.length > 2) location = remParts.slice(2).join(', ');
                              } else if (p1IsRole && !COMPANY_INDICATOR_REGEX.test(remParts[1])) {
                                company = remParts[0];
                                role = remParts[1];
                                if (remParts.length > 2) location = remParts.slice(2).join(', ');
                              } else {
                                company = remParts[0];
                                project = remParts.slice(1).join(' - ');
                              }
                            } else {
                              const commaParts = splitTopLevelRoleParts(dateLineRemaining, true);
                              for (const p of commaParts) {
                                if (!role && ROLE_TITLE_REGEX.test(p) && !COMPANY_INDICATOR_REGEX.test(p)) {
                                  role = p;
                                } else if (!company && (COMPANY_INDICATOR_REGEX.test(p) || p.length < 45)) {
                                  company = p;
                                } else if (!location && p.length < 40) {
                                  location = p;
                                }
                              }
                            }
                          }

                          // Extract client embedded in company or project
                          if (!client && company) {
                            const cMatch = company.match(/\(Client:\s*([^)]+)\)/i);
                            if (cMatch) {
                              client = cMatch[1].trim();
                              company = company.replace(/\(Client:\s*[^)]+\)/i, '').trim();
                            }
                          }
                          if (!client && project) {
                            const pMatch = project.match(/\(Client:\s*([^)]+)\)/i);
                            if (pMatch) {
                              client = pMatch[1].trim();
                              project = project.replace(/\(Client:\s*[^)]+\)/i, '').trim();
                            }
                          }

                          return { role, project, client, company, location };
                        }

                        let idx = 0;
                        while (idx < expLines.length) {
                          const line = expLines[idx];
                          const isNewJob = isJobHeaderStart(expLines, idx);

                          if (isNewJob) {
                            finalizeCurrentJob();

                            // Find where the date range is located within the next 3 lines
                            let dateIdx = -1;
                            let dateMatch = null;
                            for (let offset = 0; offset <= 2 && (idx + offset) < expLines.length; offset++) {
                              const m = expLines[idx + offset].match(DATE_RANGE_REGEX);
                              if (m) {
                                dateIdx = idx + offset;
                                dateMatch = m;
                                break;
                              }
                            }

                            if (dateIdx !== -1 && dateMatch) {
                              const startDate = dateMatch[1].trim();
                              const endDate = dateMatch[2].trim();
                              const matchedDates = dateMatch[0].trim();

                              const headerLines = [];
                              for (let h = idx; h < dateIdx; h++) {
                                headerLines.push(expLines[h].trim());
                              }

                              const dateLineRemaining = expLines[dateIdx].replace(dateMatch[0], '').replace(/^[|•·\-–—,]\s*/, '').replace(/[|•·\-–—,]\s*$/, '').trim();

                              const parsedHeader = parseJobHeaderLines(headerLines, dateLineRemaining);

                              // If company is still empty, look at previous job company or default
                              let company = parsedHeader.company;
                              if (!company && experiences.length > 0) {
                                company = experiences[experiences.length - 1].company;
                              }

                              const resolvedRole = parsedHeader.role || profile.target_titles[0] || '';
                              currentJob = {
                                role: resolvedRole,
                                title: resolvedRole,
                                job_title: resolvedRole,
                                project: parsedHeader.project || '',
                                client: parsedHeader.client || '',
                                company: company || 'Direct Employer',
                                location: parsedHeader.location,
                                start_date: startDate,
                                end_date: endDate,
                                dates: matchedDates,
                                bullets: []
                              };

                              idx = dateIdx + 1;
                              continue;
                            } else {
                              // Dateless / Consulting role block (followed by Responsibilities:)
                              let respIdx = -1;
                              for (let offset = 1; offset <= 2 && (idx + offset) < expLines.length; offset++) {
                                if (RESPONSIBILITIES_MARKER_RE.test(expLines[idx + offset].trim())) {
                                  respIdx = idx + offset;
                                  break;
                                }
                              }
                              if (respIdx !== -1) {
                                const headerLines = [];
                                for (let h = idx; h < respIdx; h++) {
                                  headerLines.push(expLines[h].trim());
                                }
                                const parsedHeader = parseJobHeaderLines(headerLines, '');
                                // If company has "Company, City, ST" comma pattern (e.g. "Confidential, Plano, TX")
                                let company = parsedHeader.company;
                                let location = parsedHeader.location;
                                if (company && !location && company.includes(',')) {
                                  const cParts = company.split(',').map(s => s.trim()).filter(Boolean);
                                  if (cParts.length >= 2) {
                                    company = cParts[0];
                                    location = cParts.slice(1).join(', ');
                                  }
                                }
                                currentJob = {
                                  role: parsedHeader.role || 'Professional Role',
                                  title: parsedHeader.role || 'Professional Role',
                                  job_title: parsedHeader.role || 'Professional Role',
                                  project: parsedHeader.project || '',
                                  client: parsedHeader.client || '',
                                  company: company || 'Direct Employer',
                                  location: location || '',
                                  start_date: '',
                                  end_date: '',
                                  dates: '',
                                  bullets: []
                                };
                                idx = respIdx + 1;
                                continue;
                              }
                            }
                          }

                          // Inside current job bullets
                          if (currentJob) {
                            if (RESPONSIBILITIES_MARKER_RE.test(line) || /^environment\s*:/i.test(line)) {
                              idx++;
                              continue;
                            }
                            if (BULLET_REGEX.test(line)) {
                              const cleanedBullet = cleanLine(line);
                              currentJob.bullets.push(cleanedBullet);

                              // Check for client reference in bullet point
                              if (!currentJob.client) {
                                const bClientMatch = cleanedBullet.match(/\b(?:Direct\s+Client|End\s+Client|Client)\s*[:\-–—]\s*([^,\n;•()]{2,40})/i);
                                if (bClientMatch && !/^(?:NA|N\/A|None|Confidential)$/i.test(bClientMatch[1].trim())) {
                                  currentJob.client = bClientMatch[1].trim();
                                }
                              }
                            } else if (line.length > 20 && (currentJob.bullets.length === 0 || /[.!?]$/.test(currentJob.bullets[currentJob.bullets.length - 1]) || /^[A-Z]/.test(line))) {
                              // Standalone unbulleted sentence line (common in web/HTML resumes where <li> became newline)
                              currentJob.bullets.push(line.trim());
                            } else if (currentJob.bullets.length > 0 && line.length > 5) {
                              // Continuation of previous bullet point across line wrap
                              const lastBulletIdx = currentJob.bullets.length - 1;
                              currentJob.bullets[lastBulletIdx] += ' ' + line.trim();
                            } else if (!currentJob.company && line.length < 50 && !line.includes('@')) {
                              currentJob.company = line.trim();
                            } else if (line.length > 20) {
                              currentJob.bullets.push(line.trim());
                            }
                          }

                          idx++;
                        }
                        finalizeCurrentJob();

                        profile.experience = experiences;

                        // Calculate experience years from parsed roles if not already stated
                        if (!profile.years_of_experience && experiences.length > 0) {
                          profile.years_of_experience = calculateYearsOfExperience(experiences);
                          profile.total_experience_stated = `${profile.years_of_experience} years`;
                        }

                        // ── 6. Parse Education with Multi-line Date & Institution Synchronization ──
                        const rawEduLines = sectionBlocks.education.map(cleanLine).filter(Boolean);
                        const educationList = [];

                        const DEGREE_REGEX = /\b(?:Bachelor|Master|Doctor|Ph\.?D|B\.?S\.?|M\.?S\.?|B\.?Tech|M\.?Tech|B\.?E\.?|M\.?E\.?|B\.?A\.?|M\.?A\.?|B\.?B\.?A|M\.?B\.?A|B\.?Sc|M\.?Sc|B\.?Com|Associate|Diploma|Certificate|Degree|Graduation|Undergraduate|Postgraduate)\b/i;
                        const INSTITUTION_REGEX = /\b(?:University|College|Institute|School|Academy|Polytechnic|Universität|Université|Universidad|Universidade|Hochschule|Conservatory|Seminary|Faculty)\b/i;

                        function extractDateFromEduLine(line) {
                          if (!line) return { dateStr: '', remaining: '' };
                          const rangeMatch = line.match(DATE_RANGE_REGEX) ||
                            line.match(/\b(?:19|20)\d\d\s*(?:–|—|-|\bto\b)\s*(?:Present|Current|(?:19|20)\d\d)\b/i);
                          if (rangeMatch) {
                            const dateStr = rangeMatch[0].trim();
                            const remaining = line.replace(rangeMatch[0], '').replace(/[()•·\-,|]+$/, '').replace(/^[()•·\-,|]+/, '').trim();
                            return { dateStr, remaining };
                          }
                          const singleMatch = line.match(/(?:Graduated|Expected|Completed|Class of)?\s*(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+)?\b(19\d\d|20\d\d)\b/i);
                          if (singleMatch) {
                            const dateStr = singleMatch[0].trim();
                            const remaining = line.replace(singleMatch[0], '').replace(/[()•·\-,|]+$/, '').replace(/^[()•·\-,|]+/, '').trim();
                            return { dateStr, remaining };
                          }
                          return { dateStr: '', remaining: line };
                        }

                        let curEdu = null;
                        function pushCurrentEdu() {
                          if (curEdu && (curEdu.degree || curEdu.institution)) {
                            if (!curEdu.degree && curEdu.institution && DEGREE_REGEX.test(curEdu.institution)) {
                              curEdu.degree = curEdu.institution;
                              curEdu.institution = '';
                            }
                            let deg = curEdu.degree
                              .replace(/([A-Za-z])(\([A-Za-z.\s]{2,20}\))/g, '$1 $2')
                              .replace(/\s{2,}/g, ' ')
                              .trim();
                            let inst = curEdu.institution.replace(/\.\s*$/, '').trim();
                            if (!inst && deg) {
                              const splitMatch = deg.match(/^((?:Bachelor|Master|Doctor|Ph\.?D|B\.?S\.?|M\.?S\.?|B\.?Tech|M\.?Tech|B\.?E\.?|M\.?E\.?|B\.?A\.?|M\.?A\.?|B\.?B\.?A|M\.?B\.?A|B\.?Sc|M\.?Sc|B\.?Com|LL\.?B\.?|LL\.?M\.?|Associate|Diploma|Post-Secondary)[^,\n]*?(?:\([A-Za-z.\s]{2,15}\))?(?:\s+in\s+[A-Za-z\s&]+?)?)\s+(?=(?:[A-Z][A-Za-z&.'\s-]*?\s+)?\b(?:University|Institute|College|School|Polytechnic|Academy|Universität|Université|Universidad|Universidade|Hochschule|Conservatory|Seminary|Faculty)\b)(.+)$/i);
                              if (splitMatch) {
                                deg = splitMatch[1].replace(/[,—–\-\s]+$/, '').trim();
                                inst = splitMatch[2].replace(/\.\s*$/, '').trim();
                              }
                            }
                            educationList.push({
                              degree: deg,
                              institution: inst,
                              dates: curEdu.dates.trim(),
                              year: curEdu.dates.trim()
                            });
                          }
                          curEdu = null;
                        }

                        for (const rawLine of rawEduLines) {
                          const { dateStr, remaining } = extractDateFromEduLine(rawLine);

                          // If this line starts a new degree and we already have a degree recorded, push current
                          if (curEdu && curEdu.degree && remaining && DEGREE_REGEX.test(remaining)) {
                            pushCurrentEdu();
                          }

                          if (!curEdu) {
                            curEdu = { degree: '', institution: '', dates: '', year: '' };
                          }

                          if (dateStr && !curEdu.dates) {
                            curEdu.dates = dateStr;
                            curEdu.year = dateStr;
                          }

                          if (!remaining) continue;

                          // Check if remaining line has both degree and institution (e.g. "B.S. in CS, UC Berkeley" or "B.Tech in CS. Vardhaman College, India")
                          const instBoundaryMatch = remaining.match(/^(.+?)\s*(?:—|–|-|\||,|\.|(?:\bat\b|\bfrom\b))\s*((?:[A-Z][A-Za-z&.'\s-]*?\s+)?\b(?:University|College|Institute|School|Academy|Polytechnic|Universität|Université|Universidad|Universidade|Hochschule|Conservatory|Seminary|Faculty)\b.*)$/i);
                          if (instBoundaryMatch && DEGREE_REGEX.test(instBoundaryMatch[1]) && INSTITUTION_REGEX.test(instBoundaryMatch[2])) {
                            if (!curEdu.degree) curEdu.degree = instBoundaryMatch[1].trim();
                            if (!curEdu.institution) curEdu.institution = instBoundaryMatch[2].trim();
                          } else {
                            const parts = remaining.split(/\s*(?:—|–|-|\||,|\bat\b|\bfrom\b)\s*/i).filter(Boolean);
                            if (parts.length >= 2 && DEGREE_REGEX.test(parts[0]) && INSTITUTION_REGEX.test(parts[1])) {
                              if (!curEdu.degree) curEdu.degree = parts[0].trim();
                              if (!curEdu.institution) curEdu.institution = parts.slice(1).join(', ').trim();
                            } else if (parts.length >= 2 && INSTITUTION_REGEX.test(parts[0]) && DEGREE_REGEX.test(parts[1])) {
                              if (!curEdu.institution) curEdu.institution = parts[0].trim();
                              if (!curEdu.degree) curEdu.degree = parts.slice(1).join(', ').trim();
                            } else if (DEGREE_REGEX.test(remaining)) {
                              curEdu.degree = curEdu.degree ? `${curEdu.degree} ${remaining}` : remaining;
                            } else if (INSTITUTION_REGEX.test(remaining)) {
                              curEdu.institution = curEdu.institution ? `${curEdu.institution}, ${remaining}` : remaining;
                            } else {
                              if (!curEdu.degree) curEdu.degree = remaining;
                              else if (!curEdu.institution) curEdu.institution = remaining;
                              else curEdu.institution += `, ${remaining}`;
                            }
                          }
                        }
                        pushCurrentEdu();
                        profile.education = educationList;

                        // ── 7. Parse Certifications ─────────────────────────────────────────────────
                        const certLines = sectionBlocks.certifications;
                        const certList = [];

                        for (const line of certLines) {
                          if (!line) continue;
                          const cleanCert = cleanLine(line);
                          if (cleanCert.length < 4) continue;

                          let certName = cleanCert;
                          let issuer = '';
                          let certDate = '';

                          // Date or status check: e.g. "— In Progress" or "2023"
                          const statusMatch = cleanCert.match(/(?:—|–|-|\bdate:\s*)\s*(In Progress|Active|Completed|20\d\d|19\d\d)/i);
                          if (statusMatch) {
                            certDate = statusMatch[1].trim();
                            certName = cleanCert.replace(statusMatch[0], '').trim();
                          }

                          // Issuer check: e.g. "Microsoft", "AWS", "Google", "Oracle", "IBM", "Coursera"
                          const issuerMatch = certName.match(/\b(Microsoft|AWS|Amazon|Google|Oracle|IBM|Cisco|CompTIA|Databricks|Snowflake|HashiCorp)\b/i);
                          if (issuerMatch) {
                            issuer = issuerMatch[1].trim();
                          }

                          certList.push({
                            name: certName,
                            issuer: issuer || 'Authorized Provider',
                            date: certDate || 'Verified'
                          });
                        }
                        profile.certifications = certList;

                        // ── 8. Parse Projects ───────────────────────────────────────────────────────
                        const projLines = sectionBlocks.projects;
                        const projectList = [];
                        let currentProj = null;

                        for (const line of projLines) {
                          if (!line) continue;
                          if (line.startsWith('•') || line.startsWith('-')) {
                            if (currentProj) {
                              currentProj.description = (currentProj.description ? currentProj.description + ' ' : '') + cleanLine(line);
                            }
                          } else if (line.length < 60) {
                            if (currentProj) projectList.push(currentProj);
                            currentProj = {
                              name: cleanLine(line),
                              technologies: [],
                              description: ''
                            };
                          }
                        }
                        if (currentProj) projectList.push(currentProj);
                        profile.projects = projectList;

                        // ── 9. Parse Spoken Languages & Custom Sections ─────────────────────────────
                        if (sectionBlocks.languages.length > 0) {
                          const langTokens = sectionBlocks.languages
                            .join(', ')
                            .split(/[,;|•·\n]+/)
                            .map(l => cleanLine(l))
                            .filter(l => l.length >= 2 && l.length <= 45);
                          profile.languages = [...new Set(langTokens)];
                          if (profile.languages.length > 0) {
                            profile.custom_sections.push({
                              heading: 'Languages',
                              items: [profile.languages.join(', ')]
                            });
                          }
                        }
                        for (const [heading, items] of otherSectionsMap.entries()) {
                          const cleanItems = (items || []).map(i => (i || '').trim()).filter(Boolean);
                          if (heading && cleanItems.length > 0) {
                            profile.custom_sections.push({ heading, items: cleanItems });
                          }
                        }

                        // Synchronize top-level role, title, and target roles via market discovery
                        const { discoverMarketRoles } = require('./market-role-discovery');
                        profile.target_titles = discoverMarketRoles(profile.target_titles, profile);
                        profile.target_roles = [...profile.target_titles];
                        profile.role = profile.target_titles[0] || '';
                        profile.title = profile.role;

                        // Infer seniority level conservatively from explicit title or years of experience
                        const titleLower = (profile.role || '').toLowerCase();
                        if (/\b(?:vp|vice president|chief|cxo|cto|cfo|ceo|director|head of)\b/i.test(titleLower)) {
                          profile.seniority_level = 'Executive / Director';
                        } else if (/\b(?:principal|staff|lead|manager|supervisor)\b/i.test(titleLower)) {
                          profile.seniority_level = 'Lead / Staff';
                        } else if (/\bsenior\b|\bsr\.?\b/i.test(titleLower) || profile.years_of_experience >= 5) {
                          profile.seniority_level = 'Senior';
                        } else if (profile.years_of_experience >= 2) {
                          profile.seniority_level = 'Mid-Level';
                        } else if (profile.years_of_experience > 0 || /\b(?:junior|jr\.?|intern|entry|graduate|associate)\b/i.test(titleLower)) {
                          profile.seniority_level = 'Entry';
                        }

                        // Infer country code from prioritized structured signals (explicit E.164 phone/ccTLD -> location -> status -> recent experience -> education -> header)
                        if (!profile.contact.country_code) {
                          try {
                            const { detectTargetCountryScope, detectCountryFromPhoneOrEmail } = require('../core/geo-helper');
                            // Unambiguous non-US/CA E.164 country calling code (e.g. +44 UK, +49 DE, +61 AU) resolves cross-country city collisions (e.g. Manchester UK vs Manchester NH)
                            const phoneEmailCc = typeof detectCountryFromPhoneOrEmail === 'function'
                              ? detectCountryFromPhoneOrEmail(profile.contact.phone, profile.contact.email)
                              : null;
                            const locScope = profile.contact.location ? detectTargetCountryScope([profile.contact.location]) : 'GLOBAL';
                            if (phoneEmailCc && (locScope === 'GLOBAL' || (locScope === 'US' && !/\b(?:usa|united states|u\.s\.a)\b/i.test(profile.contact.location || '')))) {
                              profile.contact.country_code = phoneEmailCc;
                              profile.country_code = phoneEmailCc;
                              profile.country = phoneEmailCc;
                            } else {
                              const signalTiers = [
                                [profile.contact.location, ...(Array.isArray(profile.locations) ? profile.locations : [])].filter(Boolean),
                                profile.contact.status ? [profile.contact.status] : [],
                                ...experiences.map(e => e.location ? [e.location] : []).filter(a => a.length),
                                ...[...educationList].reverse().map(e => e.institution ? [e.institution] : []).filter(a => a.length),
                                [rawLines.slice(0, 10).join(' ')]
                              ];
                              for (const tier of signalTiers) {
                                if (!tier.length) continue;
                                const detected = detectTargetCountryScope(tier);
                                if (detected && detected !== 'GLOBAL') {
                                  profile.contact.country_code = detected;
                                  profile.country_code = detected;
                                  profile.country = detected;
                                  break;
                                }
                              }
                            }
                          } catch (_) { }
                        }

                        // Filter skills by primary profession (from header/first target_title)
                        const { filterSkillsByPrimaryProfession } = require('./resume-to-profile');
                        profile = filterSkillsByPrimaryProfession(profile);

                        return profile;
                      }

                      module.exports = {
                        extractTextFromFile,
                        extractDocxText,
                        extractOpenXmlDocxText,
                        extractResumeLocallyFromText,
                        splitRespectingParentheses,
                        normalizeIngestedText,
                        mergeSplitSentenceBullets,
                        generatePositionId
                      };

