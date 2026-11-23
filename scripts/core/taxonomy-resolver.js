/**
 * scripts/core/taxonomy-resolver.js
 * Pluggable Concept-Level Taxonomy Resolver (NOC, ONET, ESCO + algorithmic & LLM fallback).
 * Maps generic national-taxonomy terms to canonical concept IDs and checks profile evidence.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const taxonomyCache = new Map();

function normalizeTerm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[._/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholeTerm(haystackLower, needleLower) {
  if (!haystackLower || !needleLower) return false;
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(needleLower)}(?:$|[^a-z0-9])`, 'i');
  return re.test(haystackLower);
}

function loadTaxonomy(taxonomyName = 'NOC') {
  const key = String(taxonomyName || 'NOC').toUpperCase();
  if (taxonomyCache.has(key)) return taxonomyCache.get(key);
  const filePath = path.join(__dirname, '..', '..', 'data', 'taxonomies', `${key.toLowerCase()}.json`);
  if (!fs.existsSync(filePath)) {
    const fallbackPath = path.join(__dirname, '..', '..', 'data', 'taxonomies', 'noc.json');
    const data = fs.existsSync(fallbackPath) ? JSON.parse(fs.readFileSync(fallbackPath, 'utf8')) : { concepts: {} };
    taxonomyCache.set(key, data);
    return data;
  }
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  taxonomyCache.set(key, data);
  return data;
}

function getAllTaxonomiesOrdered(preferred = 'NOC') {
  const order = [...new Set([String(preferred || 'NOC').toUpperCase(), 'NOC', 'ONET', 'ESCO'])];
  return order.map(name => ({ name, data: loadTaxonomy(name) }));
}

/**
 * Resolves a JD term to a canonical conceptId + evidence/partial lists.
 * Checks preferred taxonomy first, then falls back across other loaded taxonomies,
 * then algorithmic token-overlap against concepts, then optional async LLM fallback.
 */
function resolveTermToConcept(term, taxonomyName = 'NOC') {
  const norm = normalizeTerm(term);
  if (!norm) return null;

  const taxonomies = getAllTaxonomiesOrdered(taxonomyName);
  // Pass 1: exact generic taxonomy label match (never expand a specific tool to sibling tools)
  for (const { name, data } of taxonomies) {
    for (const [conceptId, entry] of Object.entries(data.concepts || {})) {
      const labels = (entry.labels || []).map(normalizeTerm);
      const partial = (entry.partial || []).map(normalizeTerm);

      if (labels.includes(norm)) {
        return { conceptId, taxonomy: name, entry, matchKind: 'exact' };
      }
      if (partial.includes(norm)) {
        return { conceptId, taxonomy: name, entry, matchKind: 'partial_label' };
      }
    }
  }

  // Pass 2: algorithmic token-overlap against concept labels (require >=2 non-generic token overlap, or 1-to-1 single-token match)
  const GENERIC_VENDOR_OR_MODIFIER = new Set([
    'microsoft', 'azure', 'aws', 'google', 'oracle', 'sap', 'ibm', 'adobe',
    'management', 'analytics', 'analysis', 'data', 'enterprise', 'system', 'systems',
    'service', 'services', 'business', 'cloud', 'software', 'platform', 'platforms',
    'tool', 'tools', 'engineering', 'clinical', 'financial', 'marketing', 'security', 'reporting'
  ]);
  const termTokens = norm.split(' ').filter(t => t.length >= 3 && !GENERIC_VENDOR_OR_MODIFIER.has(t));
  if (termTokens.length > 0) {
    let best = null;
    let bestScore = 0;
    for (const { name, data } of taxonomies) {
      for (const [conceptId, entry] of Object.entries(data.concepts || {})) {
        for (const lbl of (entry.labels || [])) {
          const lblTokens = normalizeTerm(lbl).split(' ').filter(t => t.length >= 3 && !GENERIC_VENDOR_OR_MODIFIER.has(t));
          const overlap = termTokens.filter(t => lblTokens.includes(t)).length;
          const score = lblTokens.length > 0 ? overlap / Math.max(termTokens.length, lblTokens.length) : 0;
          const minOverlap = termTokens.length === 1 && lblTokens.length === 1 ? 1 : 2;
          if (overlap >= minOverlap && score >= 0.6 && score > bestScore) {
            bestScore = score;
            best = { conceptId, taxonomy: name, entry, matchKind: 'token_affinity' };
          }
        }
      }
    }
    if (best) return best;
  }

  return null;
}

/**
 * Collects all searchable profile evidence strings (skills, bullets, certs, approved claims).
 */
function collectProfileEvidenceStrings(profile = {}, confirmedSkills = []) {
  const directSkills = [
    ...(Array.isArray(profile.skills) ? profile.skills : []),
    ...(Array.isArray(profile.all_skills) ? profile.all_skills : []),
    ...(Array.isArray(confirmedSkills) ? confirmedSkills : []),
    ...(Array.isArray(profile.approved_extra_claims)
      ? profile.approved_extra_claims.filter(c => c && c.approved === true).map(c => c.claim)
      : [])
  ].map(s => (typeof s === 'string' ? s : (s?.name || '')).trim()).filter(Boolean);

  if (Array.isArray(profile.skills_categorized)) {
    for (const cat of profile.skills_categorized) {
      for (const s of (cat.skills || cat.items || [])) {
        const sName = (typeof s === 'string' ? s : (s?.name || '')).trim();
        if (sName) directSkills.push(sName);
      }
    }
  }

  const bulletTexts = [];
  for (const exp of (Array.isArray(profile.experience) ? profile.experience : [])) {
    if (exp.title) bulletTexts.push(exp.title);
    for (const b of (Array.isArray(exp.bullets) ? exp.bullets : [])) {
      const txt = typeof b === 'object' && b !== null ? (b.text || '') : String(b || '');
      if (txt) bulletTexts.push(txt);
    }
  }
  for (const cert of (Array.isArray(profile.certifications) ? profile.certifications : [])) {
    const c = typeof cert === 'string' ? cert : (cert?.name || cert?.title || '');
    if (c) bulletTexts.push(c);
  }

  return {
    directSkills: [...new Set(directSkills)],
    bulletTexts,
    fullCorpusLower: [...directSkills, ...bulletTexts].join(' \n ').toLowerCase(),
    bulletCorpusLower: bulletTexts.join(' \n ').toLowerCase()
  };
}

/**
 * Matches a JD term against profile evidence at the concept level.
 * Returns { term, conceptId, status: 'matched' | 'partial' | 'gap', evidencedBy: string[] }.
 */
function matchConceptToProfileEvidence(term, profile = {}, options = {}) {
  const taxonomyName = options.taxonomy || 'NOC';
  const confirmedSkills = options.confirmedSkills || [];
  const bulletsOnly = Boolean(options.bulletsOnly);
  const ev = collectProfileEvidenceStrings(profile, confirmedSkills);
  const corpus = bulletsOnly ? ev.bulletCorpusLower : ev.fullCorpusLower;

  const normTerm = normalizeTerm(term);
  const concept = resolveTermToConcept(term, taxonomyName);

  // 1. Direct literal check first
  if (normTerm && hasWholeTerm(corpus, normTerm)) {
    return {
      term,
      conceptId: concept ? concept.conceptId : `literal:${normTerm}`,
      status: 'matched',
      evidencedBy: [term]
    };
  }

  // 2. Concept expansion check
  if (concept) {
    const matchedEv = [];
    for (const evTerm of (concept.entry.evidence || [])) {
      if (hasWholeTerm(corpus, normalizeTerm(evTerm))) {
        matchedEv.push(evTerm);
      }
    }
    if (matchedEv.length > 0) {
      return {
        term,
        conceptId: concept.conceptId,
        status: 'matched',
        evidencedBy: [...new Set(matchedEv)]
      };
    }

    const partialEv = [];
    for (const pTerm of (concept.entry.partial || [])) {
      if (hasWholeTerm(corpus, normalizeTerm(pTerm))) {
        partialEv.push(pTerm);
      }
    }
    if (partialEv.length > 0) {
      return {
        term,
        conceptId: concept.conceptId,
        status: 'partial',
        evidencedBy: [...new Set(partialEv)]
      };
    }

    // Also check if term itself is a partial_label match for something in profile
    if (concept.matchKind === 'partial_label') {
      const anyEv = (concept.entry.evidence || []).filter(e => hasWholeTerm(corpus, normalizeTerm(e)));
      if (anyEv.length > 0) {
        return { term, conceptId: concept.conceptId, status: 'partial', evidencedBy: anyEv };
      }
    }
  }

  // 3. Optional synchronous/pre-resolved LLM map fallback
  if (options.llmConceptMatches && options.llmConceptMatches[normTerm]) {
    const llmHit = options.llmConceptMatches[normTerm];
    return {
      term,
      conceptId: llmHit.conceptId || `llm:${normTerm}`,
      status: llmHit.status || 'partial',
      evidencedBy: llmHit.evidencedBy || []
    };
  }

  return {
    term,
    conceptId: concept ? concept.conceptId : `literal:${normTerm}`,
    status: 'gap',
    evidencedBy: []
  };
}

module.exports = {
  loadTaxonomy,
  resolveTermToConcept,
  matchConceptToProfileEvidence,
  collectProfileEvidenceStrings,
  normalizeTerm
};
