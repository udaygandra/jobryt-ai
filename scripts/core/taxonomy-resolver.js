/**
 * scripts/core/taxonomy-resolver.js
 * Pluggable Concept-Level Taxonomy Resolver (NOC, ONET, ESCO + algorithmic & LLM fallback).
 * Maps generic national-taxonomy terms to canonical concept IDs and checks profile evidence.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { normalizeGlobalEnglishSpelling } = require('../engine/canonical-skill-registry');

const taxonomyCache = new Map();
const taxonomyIndexCache = new Map();
const resolveTermLru = new Map();
const RESOLVE_LRU_MAX = 4000;

const GENERIC_VENDOR_OR_MODIFIER = new Set([
  'microsoft', 'azure', 'aws', 'google', 'oracle', 'sap', 'ibm', 'adobe',
  'management', 'analytics', 'analysis', 'data', 'enterprise', 'system', 'systems',
  'service', 'services', 'business', 'cloud', 'software', 'platform', 'platforms',
  'tool', 'tools', 'engineering', 'clinical', 'financial', 'marketing', 'security', 'reporting'
]);

function singularizeTerm(s) {
  return s.replace(/\b([a-z]{4,})s\b/g, '$1');
}

function buildTokenAffinityKey(normStr) {
  const tokens = normStr.split(' ').filter(t => t.length >= 3 && !GENERIC_VENDOR_OR_MODIFIER.has(t));
  if (tokens.length === 0) return { key: '', count: 0 };
  const uniqueSorted = [...new Set(tokens)].sort();
  return { key: uniqueSorted.join('|'), count: uniqueSorted.length };
}

function normalizeTerm(s) {
  return normalizeGlobalEnglishSpelling(s)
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

function buildTaxonomyIndex(name, data) {
  const exactMap = new Map();
  const singularMap = new Map();
  const partialMap = new Map();
  const singularPartialMap = new Map();
  const tokenKeyMap = new Map();

  for (const [conceptId, entry] of Object.entries(data.concepts || {})) {
    const exactRec = { conceptId, taxonomy: name, entry, matchKind: 'exact' };
    const partialRec = { conceptId, taxonomy: name, entry, matchKind: 'partial_label' };
    const affinityRec = { conceptId, taxonomy: name, entry, matchKind: 'token_affinity' };

    for (const rawLbl of (entry.labels || [])) {
      const normLbl = normalizeTerm(rawLbl);
      if (!normLbl) continue;
      if (!exactMap.has(normLbl)) exactMap.set(normLbl, exactRec);
      const singLbl = singularizeTerm(normLbl);
      if (!singularMap.has(singLbl)) singularMap.set(singLbl, exactRec);

      const { key: tokKey, count } = buildTokenAffinityKey(normLbl);
      if (tokKey) {
        const existing = tokenKeyMap.get(tokKey);
        if (!existing || count > existing.count) {
          tokenKeyMap.set(tokKey, { rec: affinityRec, count });
        }
      }
    }

    for (const rawPart of (entry.partial || [])) {
      const normPart = normalizeTerm(rawPart);
      if (!normPart) continue;
      if (!partialMap.has(normPart)) partialMap.set(normPart, partialRec);
      const singPart = singularizeTerm(normPart);
      if (!singularPartialMap.has(singPart)) singularPartialMap.set(singPart, partialRec);
    }
  }

  return { exactMap, singularMap, partialMap, singularPartialMap, tokenKeyMap };
}

function loadTaxonomy(taxonomyName = 'NOC') {
  const key = String(taxonomyName || 'NOC').toUpperCase();
  if (taxonomyCache.has(key)) return taxonomyCache.get(key);
  const filePath = path.join(__dirname, '..', '..', 'data', 'taxonomies', `${key.toLowerCase()}.json`);
  let data;
  if (!fs.existsSync(filePath)) {
    const fallbackPath = path.join(__dirname, '..', '..', 'data', 'taxonomies', 'noc.json');
    data = fs.existsSync(fallbackPath) ? JSON.parse(fs.readFileSync(fallbackPath, 'utf8')) : { concepts: {} };
  } else {
    data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  }
  taxonomyCache.set(key, data);
  taxonomyIndexCache.set(key, buildTaxonomyIndex(key, data));
  return data;
}

  function getAllTaxonomyIndexesOrdered(preferred = 'NOC') {
    const order = [...new Set([String(preferred || 'NOC').toUpperCase(), 'NOC', 'ONET', 'ESCO'])];
    return order.map(name => {
      loadTaxonomy(name);
      return { name, idx: taxonomyIndexCache.get(name) };
    });
  }

  /**
   * Resolves a JD term to a canonical conceptId + evidence/partial lists in O(1) time.
   * Checks preferred taxonomy first, then falls back across other loaded taxonomies
   * via pre-built hash indexes (exact -> singular -> partial -> token_affinity).
   */
  function resolveTermToConcept(term, taxonomyName = 'NOC') {
    const norm = normalizeTerm(term);
    if (!norm) return null;

    const prefKey = String(taxonomyName || 'NOC').toUpperCase();
    const cacheKey = `${prefKey}::${norm}`;
    if (resolveTermLru.has(cacheKey)) {
      return resolveTermLru.get(cacheKey);
    }

        const normSingular = singularizeTerm(norm);
        const indexes = getAllTaxonomyIndexesOrdered(prefKey);
        let resolved = null;

        // Pass 1: O(1) exact / singular / partial_label lookup
        for (const { idx } of indexes) {
          if (!idx) continue;
          const hit = idx.exactMap.get(norm)
            || idx.singularMap.get(normSingular)
            || idx.partialMap.get(norm)
            || idx.singularPartialMap.get(normSingular);
          if (hit) {
            resolved = hit;
            break;
          }
        }

                // Pass 2: O(1) exact non-generic token-set affinity lookup
                if (!resolved) {
                  const { key: tokKey } = buildTokenAffinityKey(norm);
                  if (tokKey) {
                    let best = null;
                    let bestScore = 0;
                    for (const { idx } of indexes) {
                      if (!idx) continue;
                      const hit = idx.tokenKeyMap.get(tokKey);
                      if (hit && hit.count > bestScore) {
                        bestScore = hit.count;
                        best = hit.rec;
                      }
                    }
                    if (best) resolved = best;
                  }
                }

                if (resolveTermLru.size >= RESOLVE_LRU_MAX) {
                  const firstKey = resolveTermLru.keys().next().value;
                  resolveTermLru.delete(firstKey);
                }
                resolveTermLru.set(cacheKey, resolved);
                return resolved;
              }

              /**
               * Collects all searchable profile evidence strings (skills, bullets, certs, approved claims).
               */
              function collectProfileEvidenceStrings(profile = {}, confirmedSkills = []) {
                const flatProfileSkills = Array.isArray(profile.skills)
                  ? profile.skills
                  : (profile.skills && typeof profile.skills === 'object' ? Object.values(profile.skills).flat() : []);
                const directSkills = [
                  ...flatProfileSkills,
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

                // 2. Concept expansion check (ONLY for exact umbrella labels or token_affinity — never let a specific partial tool like Python/Linux claim umbrella status from sibling tools like Spring Boot/AWS)
                if (concept && concept.matchKind !== 'partial_label') {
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
