'use strict';

/**
 * evidence-selector.js
 * Universal Evidence Selector for Resume Tailoring Engine v3.
 * Selects and orders the most relevant evidence bullets per role based on:
 * - Verified keyword relevance and hits
 * - Metric/quantification presence
 * - Role recency weighting
 *
 * Guarantees that every verified must-have requirement is evidenced in the output
 * whenever the candidate has supporting history. Assigns a strict must_surface list
 * to each selected bullet to keep rewrites truth-locked.
 *
 * ZERO hardcoded role or domain dictionaries.
 */

const { canonicalStem } = require('./jd-analyzer');

// Regex for spotting concrete quantifiable metrics (numbers, percentages, currencies)
const METRIC_RE = /\b(?:\$\d+(?:[.,]\d+)?(?:[kmbt])?|\d+(?:[.,]\d+)?%|\d+(?:[.,]\d+)?\s*(?:x|times|hours?|days?|users?|events?|req\/sec|qps|tb|gb|mb|k|m|b))\b/i;

/**
 * Selects top evidence bullets per role with coverage guarantee.
 */
function selectEvidence(profile = {}, brief = {}, matchReport = {}) {
  const verifiedTerms = matchReport.verified || [];
  const mustHaveTerms = new Set((brief.mustHave || []).map(t => canonicalStem(t)));

  // Map of canonical term -> weight and term string
  const termWeightMap = new Map();
  for (const v of verifiedTerms) {
    termWeightMap.set(v.canonical, {
      term: v.term,
      weight: v.weight || 1.0,
      isMustHave: mustHaveTerms.has(v.canonical)
    });
  }

  const expList = Array.isArray(profile.experience) ? profile.experience : [];
  const candidateSelections = [];
  const termToSelectedBullets = new Map(); // canonical -> array of { roleId, ref }
  const termToAllBullets = new Map(); // canonical -> array of { roleId, ref, score }

  // 1. Score every bullet in every role
  expList.forEach((role, rIdx) => {
    const roleId = role.id || `pos-${rIdx}`;
    const roleTitle = role.title || '';
    const company = role.company || '';
    const period = role.period || '';
    const sourceBullets = Array.isArray(role.bullets) ? role.bullets : [];

    // Recency multiplier: most recent role gets 1.35x, second gets 1.15x, older gets 1.0x
    let recencyMultiplier = 1.0;
    if (rIdx === 0) recencyMultiplier = 1.35;
    else if (rIdx === 1) recencyMultiplier = 1.15;

    const scoredBullets = [];

    sourceBullets.forEach((bulletItem, bIdx) => {
      const text = typeof bulletItem === 'string' ? bulletItem : (bulletItem.text || '');
      if (!text) return;

      let score = 0;
      const mustSurface = [];
      const lowerText = text.toLowerCase();

      // Check verified keyword matches in this bullet
      for (const [canon, info] of termWeightMap.entries()) {
        const termRegex = new RegExp(`\\b${info.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (termRegex.test(text) || lowerText.includes(canon)) {
          // Add keyword score
          score += (info.weight * (info.isMustHave ? 1.5 : 1.0));
          mustSurface.push(info.term);

          // Record mapping of term to this bullet
          if (!termToAllBullets.has(canon)) termToAllBullets.set(canon, []);
          termToAllBullets.get(canon).push({ roleId, ref: bIdx, score });
        }
      }

      // Metric bonus (+2.0 points if quantifiable metric exists in source bullet)
      const hasMetric = METRIC_RE.test(text);
      if (hasMetric) {
        score += 2.0;
      }

      // Apply recency multiplier
      const finalScore = Math.round(score * recencyMultiplier * 10) / 10;

      scoredBullets.push({
        ref: bIdx,
        sourceText: text,
        score: finalScore,
        hasMetric,
        must_surface: Array.from(new Set(mustSurface))
      });
    });

    // 2. Select initial top N bullets for this role
    // Recent roles get up to 4-5 slots, older roles get 2-3 slots, never exceeding sourceCount
    const maxSlots = rIdx === 0 ? 5 : (rIdx === 1 ? 4 : 3);
    const targetSlotCount = Math.min(sourceBullets.length, maxSlots);

    // Sort descending by score, maintaining original index for ties
    const sorted = [...scoredBullets].sort((a, b) => b.score - a.score || a.ref - b.ref);
    const selected = sorted.slice(0, targetSlotCount);
    const unselected = sorted.slice(targetSlotCount);

    // Record selected bullets in term-to-selected map
    for (const b of selected) {
      for (const term of b.must_surface) {
        const canon = canonicalStem(term);
        if (!termToSelectedBullets.has(canon)) termToSelectedBullets.set(canon, []);
        termToSelectedBullets.get(canon).push({ roleId, ref: b.ref });
      }
    }

    candidateSelections.push({
      roleId,
      roleTitle,
      company,
      period,
      selected,
      unselected,
      sourceBullets
    });
  });

  // 3. Coverage-guarantee pass:
  // For every verified must-have keyword, ensure at least one selected bullet contains evidence for it.
  const coveredMustHaves = new Set();
  const uncoveredMustHaves = [];

  for (const [canon, info] of termWeightMap.entries()) {
    if (!info.isMustHave) continue;

    const selectedHits = termToSelectedBullets.get(canon) || [];
    if (selectedHits.length > 0) {
      coveredMustHaves.add(info.term);
    } else {
      // Find highest-scoring unselected bullet across any role that carries this term
      let bestCandidate = null;
      let targetRoleEntry = null;

      for (const roleEntry of candidateSelections) {
        for (const unsel of roleEntry.unselected) {
          if (unsel.must_surface.includes(info.term) || canonicalStem(unsel.sourceText).includes(canon)) {
            if (!bestCandidate || unsel.score > bestCandidate.score) {
              bestCandidate = unsel;
              targetRoleEntry = roleEntry;
            }
          }
        }
      }

      if (bestCandidate && targetRoleEntry && targetRoleEntry.selected.length > 0) {
        // Swap with the lowest-scoring selected bullet in that role
        targetRoleEntry.selected.sort((a, b) => a.score - b.score);
        const swappedOut = targetRoleEntry.selected.shift(); // remove lowest
        targetRoleEntry.selected.push(bestCandidate); // add candidate
        targetRoleEntry.unselected = targetRoleEntry.unselected.filter(b => b.ref !== bestCandidate.ref);
        targetRoleEntry.unselected.push(swappedOut);

        coveredMustHaves.add(info.term);
      } else {
        uncoveredMustHaves.push(info.term);
      }
    }
  }

  // 4. Format final output selection ordered by relevance (score descending)
  const finalSelection = candidateSelections.map(entry => {
    // Sort selected bullets by score descending (relevance ordering)
    const orderedBullets = [...entry.selected].sort((a, b) => b.score - a.score);
    return {
      roleId: entry.roleId,
      roleTitle: entry.roleTitle,
      company: entry.company,
      period: entry.period,
      bullets: orderedBullets.map(b => ({
        ref: b.ref,
        sourceText: b.sourceText,
        score: b.score,
        must_surface: b.must_surface
      }))
    };
  });

  return {
    selection: finalSelection,
    coverageReport: {
      mustHavesCovered: Array.from(coveredMustHaves),
      mustHavesUncovered: uncoveredMustHaves,
      totalVerifiedMustHaves: termWeightMap.size
    }
  };
}

module.exports = {
  selectEvidence,
  METRIC_RE
};
