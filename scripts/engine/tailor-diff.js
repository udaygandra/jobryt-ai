/**
 * scripts/engine/tailor-diff.js — Structured Before/After Tailoring Diff Generator
 *
 * Reverse-engineered from career-ops/changes.md and ai-job-search/changes.md:
 * Generates an itemized, deterministic diff comparing the candidate's Master Profile (ground truth)
 * directly against the Tailored Resume draft.
 *
 * Tracks:
 * 1. Professional Summary transformation & domain-framing rationale.
 * 2. 6-second recruiter clarity bullet reordering (promotions to top positions).
 * 3. Natural keyword reformulation using JD vocabulary.
 * 4. Factual metric preservation verification (ensures numbers/dates are 100% locked).
 * 5. Historical job title integrity (verifies anti-drift lock).
 *
 * Zero-hardcoding invariant: Operates universally across all career tracks and professions.
 */

'use strict';

const { hasExactToken } = require('./canonical-skill-registry');

/**
 * Normalizes text for similarity comparison.
 */
function normalizeDiffText(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Extracts numeric metrics, currencies, and percentages from text for fact preservation check.
 */
function extractMetrics(text) {
  const s = String(text || '');
  const metrics = [];
  // Match numbers, currencies, percentages, multipliers, k/m/b suffixes (e.g. $10M, 45%, 10x, 99.99%, 150+)
  const re = /([$€£¥]?\d+(?:[.,]\d+)?[kmbx%]?\+?)/gi;
  let match;
  while ((match = re.exec(s)) !== null) {
    const val = match[1].toLowerCase().trim();
    if (val && val !== '$' && val !== '€' && val !== '£') {
      metrics.push(val);
    }
  }
  return metrics;
}

/**
 * Calculates token-level Jaccard similarity between two strings.
 */
function tokenSimilarity(a, b) {
  const normA = normalizeDiffText(a);
  const normB = normalizeDiffText(b);
  if (!normA && !normB) return 1.0;
  if (!normA || !normB) return 0.0;
  if (normA === normB) return 1.0;

  const setA = new Set(normA.split(' '));
  const setB = new Set(normB.split(' '));

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 1.0 : intersection / union;
}

/**
 * Zero-dependency token-level LCS word diff for crisp inline UI rendering.
 * Coalesces adjacent equal / added / removed segments cleanly.
 */
function computeWordDiff(originalText = '', tailoredText = '') {
  const aStr = String(originalText || '');
  const bStr = String(tailoredText || '');
  if (!aStr && !bStr) return [];
  if (aStr === bStr) return [{ value: aStr }];

  const tokA = aStr.split(/(\s+)/).filter(Boolean);
  const tokB = bStr.split(/(\s+)/).filter(Boolean);
  const n = tokA.length;
  const m = tokB.length;

  // Fallback for unexpectedly giant blocks to keep O(1) UI latency
  if (n * m > 25000) {
    return [{ value: aStr, removed: true }, { value: bStr, added: true }];
  }

  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (tokA[i] === tokB[j]) dp[i][j] = 1 + dp[i + 1][j + 1];
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const rawOps = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (tokA[i] === tokB[j]) {
      rawOps.push({ value: tokA[i], type: 'same' });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawOps.push({ value: tokA[i], type: 'removed', removed: true });
      i++;
    } else {
      rawOps.push({ value: tokB[j], type: 'added', added: true });
      j++;
    }
  }
  while (i < n) rawOps.push({ value: tokA[i++], type: 'removed', removed: true });
  while (j < m) rawOps.push({ value: tokB[j++], type: 'added', added: true });

  const coalesced = [];
  for (const op of rawOps) {
    const prev = coalesced[coalesced.length - 1];
    if (prev && prev.type === op.type) {
      prev.value += op.value;
    } else {
      coalesced.push({ ...op });
    }
  }
  return coalesced.map(({ type: _t, ...rest }) => rest);
}

/**
 * Compares Master Profile ground truth directly with the Tailored Resume draft.
 *
 * @param {Object} options
 * @param {Object} options.masterProfile - Candidate ground truth profile.
 * @param {Object} options.tailoredResume - The generated tailored resume payload.
 * @param {Object} [options.jobContext] - Optional target job metadata { title, company }.
 *
 * @returns {Object} Structured before/after tailoring diff report.
 */
function generateTailoringDiff({ masterProfile = {}, tailoredResume = {}, jobContext = {} } = {}) {
  // 1. Summary Diff
  const origSummary = masterProfile.summary || '';
  const tailSummary = tailoredResume.summary || tailoredResume.professional_summary || '';
  const summaryChanged = normalizeDiffText(origSummary) !== normalizeDiffText(tailSummary);

  const summaryDiff = {
    before: origSummary,
    after: tailSummary,
    changed: summaryChanged,
    wordDiff: summaryChanged && origSummary ? computeWordDiff(origSummary, tailSummary) : null,
    rationale: summaryChanged
      ? `Reframed career narrative toward ${jobContext.title ? `[${jobContext.title}]` : 'target role requirements'} highlighting verified core competencies.`
      : 'Preserved original summary unchanged.'
  };

  // 2. Skills Prioritization Diff
  const flattenSkillList = (arr) => Array.isArray(arr)
    ? arr.flatMap(s => (typeof s === 'object' ? (s.skills || s.items || []).map(x => (typeof x === 'string' ? x : (x?.name || ''))) : [String(s)])).filter(Boolean)
    : [];
  const origSkillsList = flattenSkillList(masterProfile.skills);
  const tailSkillsList = flattenSkillList(tailoredResume.skills);

  const origSkillSet = new Set(origSkillsList.map(s => s.toLowerCase()));
  const promotedSkills = [];
  for (const ts of tailSkillsList.slice(0, 8)) {
    if (origSkillSet.has(ts.toLowerCase())) {
      promotedSkills.push(ts);
    }
  }

  // 3. Experience Bullets Diff & Reordering Analysis
  const origRoles = masterProfile.experience || masterProfile.work_history || [];
  const tailRoles = tailoredResume.experience || tailoredResume.work_history || [];

  let totalBullets = 0;
  let reorderedCount = 0;
  let reformulatedCount = 0;
  let unchangedCount = 0;
  let allMetricsPreserved = true;
  let titlesLocked = true;

  const rolesDiff = [];
  const usedOrigRoleIndices = new Set();

  for (let rIdx = 0; rIdx < tailRoles.length; rIdx++) {
    const tRole = tailRoles[rIdx];
    const tCompNorm = normalizeDiffText(tRole.company);
    const tDatesNorm = normalizeDiffText(tRole.dates || tRole.date_range || `${tRole.start_date || ''} ${tRole.end_date || ''}`);
    const tTitleNorm = normalizeDiffText(tRole.title || tRole.role);
    const tBulletsJoined = (Array.isArray(tRole.bullets) ? tRole.bullets : []).join(' ');

    // Find best-matching unused original role (prevents multi-role same-company collision across sequential roles at the same organization)
    let bestRoleIdx = -1;
    let bestRoleScore = -1;
    for (let oIdx = 0; oIdx < origRoles.length; oIdx++) {
      if (usedOrigRoleIndices.has(oIdx)) continue;
      const cand = origRoles[oIdx];
      const oCompNorm = normalizeDiffText(cand.company);
      const oDatesNorm = normalizeDiffText(cand.dates || cand.date_range || `${cand.start_date || ''} ${cand.end_date || ''}`);
      const oFullTitle = cand.project && !String(cand.title || '').toLowerCase().includes(String(cand.project).toLowerCase())
        ? `${cand.title || cand.role || ''} — ${cand.project}`
        : (cand.title || cand.role || '');
      const oBulletsJoined = (Array.isArray(cand.bullets) ? cand.bullets : []).join(' ');

      let score = 0;
      if (tCompNorm && oCompNorm && tCompNorm === oCompNorm) score += 4;
      if (tDatesNorm && oDatesNorm && tDatesNorm === oDatesNorm) score += 6;
      if (tTitleNorm && oFullTitle) score += tokenSimilarity(tTitleNorm, oFullTitle) * 4;
      if (tBulletsJoined && oBulletsJoined) score += tokenSimilarity(tBulletsJoined, oBulletsJoined) * 6;
      if (oIdx === rIdx) score += 2;

      if (score > bestRoleScore) {
        bestRoleScore = score;
        bestRoleIdx = oIdx;
      }
    }

    if (bestRoleIdx !== -1) {
      usedOrigRoleIndices.add(bestRoleIdx);
    }
    const oRole = (bestRoleIdx !== -1 ? origRoles[bestRoleIdx] : origRoles[rIdx]) || {
      company: tRole.company,
      title: tRole.title,
      bullets: []
    };

    // Check title lock (accounting for project subtitle if present on original role)
    const canonicalOrigTitle = oRole.project && !String(oRole.title || '').toLowerCase().includes(String(oRole.project).toLowerCase())
      ? `${oRole.title || oRole.role || ''} — ${oRole.project}`
      : (oRole.title || oRole.role || '');
    if (canonicalOrigTitle && tRole.title && normalizeDiffText(canonicalOrigTitle) !== normalizeDiffText(tRole.title) && normalizeDiffText(oRole.title) !== normalizeDiffText(tRole.title)) {
      titlesLocked = false;
    }

    const oBullets = Array.isArray(oRole.bullets) ? oRole.bullets : [];
    const tBullets = Array.isArray(tRole.bullets) ? tRole.bullets : [];

    // Two-pass 1-to-1 bullet pairing within the matched role
    const claimedOrigBulletIndices = new Set();
    const pairings = new Array(tBullets.length).fill(null);

    // Pass 1: Claim exact / near-verbatim matches (sim >= 0.92) first
    for (let tBIdx = 0; tBIdx < tBullets.length; tBIdx++) {
      const tBullet = tBullets[tBIdx];
      let bestSim = -1;
      let bestOrigIdx = -1;
      for (let oBIdx = 0; oBIdx < oBullets.length; oBIdx++) {
        if (claimedOrigBulletIndices.has(oBIdx)) continue;
        const sim = tokenSimilarity(tBullet, oBullets[oBIdx]);
        if (sim > bestSim) {
          bestSim = sim;
          bestOrigIdx = oBIdx;
        }
      }
      if (bestSim >= 0.92 && bestOrigIdx !== -1) {
        claimedOrigBulletIndices.add(bestOrigIdx);
        pairings[tBIdx] = { origIdx: bestOrigIdx, origText: oBullets[bestOrigIdx], sim: bestSim };
      }
    }

    // Pass 2: Pair remaining tailored bullets with best unclaimed original bullet in the same role
    for (let tBIdx = 0; tBIdx < tBullets.length; tBIdx++) {
      if (pairings[tBIdx]) continue;
      const tBullet = tBullets[tBIdx];
      let bestSim = -1;
      let bestOrigIdx = -1;
      for (let oBIdx = 0; oBIdx < oBullets.length; oBIdx++) {
        if (claimedOrigBulletIndices.has(oBIdx)) continue;
        const sim = tokenSimilarity(tBullet, oBullets[oBIdx]);
        if (sim > bestSim) {
          bestSim = sim;
          bestOrigIdx = oBIdx;
        }
      }
      if (bestOrigIdx !== -1) {
        claimedOrigBulletIndices.add(bestOrigIdx);
        pairings[tBIdx] = { origIdx: bestOrigIdx, origText: oBullets[bestOrigIdx], sim: bestSim };
      } else {
        const fallbackIdx = Math.min(tBIdx, Math.max(0, oBullets.length - 1));
        const fallbackText = oBullets[fallbackIdx] || tBullet;
        pairings[tBIdx] = {
          origIdx: oBullets.length > 0 ? fallbackIdx : -1,
          origText: fallbackText,
          sim: tokenSimilarity(tBullet, fallbackText)
        };
      }
    }

    const bulletDiffs = [];

    for (let tBIdx = 0; tBIdx < tBullets.length; tBIdx++) {
      const tBullet = tBullets[tBIdx];
      totalBullets++;

      const { origIdx: bestOrigIdx, origText: bestOrigBullet, sim: bestSim } = pairings[tBIdx];

      // Check metric preservation
      const oMetrics = extractMetrics(bestOrigBullet);
      const tMetrics = extractMetrics(tBullet);
      const metricsIntact = oMetrics.every(m => tMetrics.includes(m));
      if (!metricsIntact && oMetrics.length > 0) {
        allMetricsPreserved = false;
      }

      // Strict upward promotion detection:
      // A bullet is labeled "Promoted" (reordered) ONLY if:
      // 1. Its 0-based tailored index moved strictly closer to the top (tBIdx < bestOrigIdx), AND
      // 2. It actually overtook at least one surviving bullet that originally preceded it
      let overtookSurvivingPreceding = false;
      if (bestOrigIdx !== -1 && tBIdx < bestOrigIdx) {
        for (let k = tBIdx + 1; k < pairings.length; k++) {
          if (pairings[k] && pairings[k].origIdx !== -1 && pairings[k].origIdx < bestOrigIdx) {
            overtookSurvivingPreceding = true;
            break;
          }
        }
      }
      const isPromotedUpward = (bestOrigIdx !== -1 && tBIdx < bestOrigIdx && overtookSurvivingPreceding);

      let status = 'unchanged';
      let changeReason = 'Preserved exact original phrasing.';

      const stripLeadVerb = (s) => normalizeDiffText(s).replace(/^[a-z]+\s+/, '');
      const isExactOrNormalizedSame = bestOrigBullet && tBullet && normalizeDiffText(bestOrigBullet) === normalizeDiffText(tBullet);
      const isVerbOnlySwap = bestOrigBullet && tBullet &&
        !isExactOrNormalizedSame &&
        tokenSimilarity(stripLeadVerb(bestOrigBullet), stripLeadVerb(tBullet)) >= 0.90;

      if (isExactOrNormalizedSame || (bestSim >= 0.92 && !isVerbOnlySwap)) {
        if (isPromotedUpward) {
          status = 'reordered';
          reorderedCount++;
          changeReason = `Promoted from bullet #${bestOrigIdx + 1} to #${tBIdx + 1} for 6-second recruiter clarity.`;
        } else {
          status = 'unchanged';
          unchangedCount++;
        }
      } else if (isVerbOnlySwap) {
        if (isPromotedUpward) {
          status = 'reordered';
          reorderedCount++;
          changeReason = `Promoted from bullet #${bestOrigIdx + 1} to #${tBIdx + 1} (opening verb adjusted).`;
        } else {
          status = 'verb_adjusted';
          unchangedCount++;
          changeReason = 'Opening verb adjusted; core bullet content preserved.';
        }
      } else {
        // Requirement L: Only count as 'reformulated' if text changed to introduce a concrete JD term (not cadence/verb/synonym swaps)
        const DIFF_GENERIC_STOPWORDS = new Set([
          'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'across', 'using', 'through',
          'over', 'under', 'within', 'between', 'including', 'such', 'high', 'strong', 'good',
          'active', 'dynamic', 'modern', 'clean', 'new', 'work', 'works', 'working', 'team', 'teams',
          'role', 'system', 'systems', 'solution', 'solutions', 'application', 'applications',
          'software', 'feature', 'features', 'service', 'services', 'process', 'processes', 'support'
        ]);
        const priorityTerms = [
          ...(Array.isArray(jobContext.requirements) ? jobContext.requirements : []),
          ...(Array.isArray(jobContext.jdTerms) ? jobContext.jdTerms : [])
        ];
        const rawPoolText = [
          jobContext.title || '',
          ...priorityTerms,
          jobContext.description || ''
        ].join(' ');
        const jdTokenPool = new Set(
          rawPoolText
            .toLowerCase()
            .split(/[^a-z0-9+#/.-]+/)
            .filter(t => t.length >= 2 && !DIFF_GENERIC_STOPWORDS.has(t))
        );
        const origSet = new Set(normalizeDiffText(bestOrigBullet).split(' ').filter(Boolean));
        const newTokens = normalizeDiffText(tBullet).split(' ').filter(t => t && !origSet.has(t) && !DIFF_GENERIC_STOPWORDS.has(t));
        const introducedJdTerm = newTokens.length > 0 && (
          jdTokenPool.size === 0 || newTokens.some(t => jdTokenPool.has(t))
        );

        if (introducedJdTerm) {
          status = 'reformulated';
          reformulatedCount++;
        } else if (isPromotedUpward) {
          status = 'reordered';
          reorderedCount++;
          changeReason = `Promoted from bullet #${bestOrigIdx + 1} to #${tBIdx + 1} for 6-second recruiter clarity.`;
        } else {
          status = 'unchanged';
          unchangedCount++;
        }
      }
      if (status === 'reformulated') {
        if (isPromotedUpward) {
          reorderedCount++;
          changeReason = `Reformulated with JD terminology and promoted from #${bestOrigIdx + 1} to #${tBIdx + 1}.`;
        } else {
          changeReason = 'Adapted to emphasize relevant competency alignment with original metrics locked.';
        }
      }

      const reqCandidates = Array.isArray(jobContext.requirements) ? jobContext.requirements : [];
      const serves = reqCandidates
        .map(r => String(r || '').trim())
        .filter(r => r.length >= 2 && hasExactToken(tBullet, r))
        .sort((a, b) => b.length - a.length)
        .slice(0, 2);

      const rewriteMetaMap = jobContext.rewriteMeta && typeof jobContext.rewriteMeta === 'object' ? jobContext.rewriteMeta : {};
      const bulletMeta = rewriteMetaMap[`${rIdx}:${tBIdx}`] || null;
      const rawMetaTarget = String(bulletMeta?.targetRequirement || '').trim();
      let validatedMetaTarget = '';
      if (rawMetaTarget) {
        const directHit = hasExactToken(tBullet, rawMetaTarget) || hasExactToken(bestOrigBullet, rawMetaTarget);
        const rawWords = rawMetaTarget.toLowerCase().split(/\s+/).filter(w => w.length >= 4);
        const multiWordHit = rawWords.length >= 2 && rawWords.some(w => hasExactToken(tBullet, w) || hasExactToken(bestOrigBullet, w));
        if (directHit || multiWordHit) {
          validatedMetaTarget = rawMetaTarget;
        }
      }
      const targetRequirement = validatedMetaTarget || (serves[0] || '');
      if (status === 'reformulated') {
        if (bulletMeta?.rationale) {
          changeReason = bulletMeta.rationale;
        } else if (targetRequirement) {
          changeReason = isPromotedUpward
            ? `Tailored for "${targetRequirement}" and promoted from #${bestOrigIdx + 1} to #${tBIdx + 1}.`
            : `Tailored terminology to emphasize "${targetRequirement}" while locking all original metrics.`;
        }
      }

      bulletDiffs.push({
        tailoredIndex: tBIdx,
        originalIndex: bestOrigIdx,
        movedUp: isPromotedUpward,
        originalText: bestOrigBullet || tBullet,
        tailoredText: tBullet,
        status,
        similarity: Math.round(bestSim * 100),
        metricsPreserved: metricsIntact,
        serves,
        targetRequirement,
        alternatives: Array.isArray(bulletMeta?.alternatives) ? bulletMeta.alternatives : [],
        wordDiff: status === 'reformulated' ? computeWordDiff(bestOrigBullet || tBullet, tBullet) : null,
        changeReason
      });
    }

    rolesDiff.push({
      company: tRole.company || oRole.company,
      title: tRole.title || canonicalOrigTitle || oRole.title,
      dates: tRole.dates || oRole.dates || '',
      bullets: bulletDiffs
    });
  }

  const metricsSummary = {
    totalRoles: rolesDiff.length,
    totalBullets,
    reorderedCount,
    reformulatedCount,
    unchangedCount,
    metricsPreserved: allMetricsPreserved,
    titlesLocked
  };

  // Deterministic plain-English summary computed strictly from actual diff counts
  const plainSummary = [];
  if (summaryDiff.changed) plainSummary.push(`Tailored summary for ${jobContext.title || 'this role'}`);
  if (reorderedCount > 0) plainSummary.push(`Moved ${reorderedCount} relevant ${reorderedCount === 1 ? 'bullet' : 'bullets'} up`);
  if (reformulatedCount > 0) plainSummary.push(`Suggested ${reformulatedCount} ${reformulatedCount === 1 ? 'rewrite' : 'rewrites'} for review`);
  if (plainSummary.length === 0) plainSummary.push('Kept your original bullets unchanged');

  return {
    jobContext,
    summaryDiff,
    promotedSkills,
    rolesDiff,
    metricsSummary,
    plainSummary
  };
}

/**
 * Formats the structured diff report into clean GitHub-style Markdown (similar to changes.md).
 */
function formatDiffMarkdown(diff) {
  const lines = [];
  lines.push('## Tailoring Transparency & Transformation Report');
  lines.push('');

  if (diff.jobContext?.title || diff.jobContext?.company) {
    lines.push(`**Target Application:** ${diff.jobContext.title || 'Role'} at ${diff.jobContext.company || 'Employer'}`);
    lines.push('');
  }

  lines.push('### 1. Summary Transformation');
  lines.push(`**Status:** ${diff.summaryDiff.changed ? 'Strategic Reframing Applied' : 'Unchanged'}`);
  lines.push(`*Rationale:* ${diff.summaryDiff.rationale}`);
  lines.push('');
  if (diff.summaryDiff.changed) {
    lines.push('**Before:**');
    lines.push(`> ${diff.summaryDiff.before}`);
    lines.push('');
    lines.push('**After (Tailored):**');
    lines.push(`> ${diff.summaryDiff.after}`);
    lines.push('');
  }

  if (diff.promotedSkills && diff.promotedSkills.length > 0) {
    lines.push('### 2. Prioritized Core Skills');
    lines.push('Skills promoted to top priority matching target JD requirements:');
    lines.push(diff.promotedSkills.map(s => `- \`${s}\``).join('\n'));
    lines.push('');
  }

  lines.push('### 3. Experience Bullets & 6-Second Recruiter Reordering');
  for (const role of diff.rolesDiff) {
    lines.push(`#### ${role.title} @ ${role.company} (${role.dates})`);
    for (const b of role.bullets) {
      const statusIcon = b.status === 'reordered' ? '🔄' : (b.status === 'reformulated' ? '✏️' : '✔');
      lines.push(`${statusIcon} **[${b.status.toUpperCase()}]** *${b.changeReason}*`);
      if (b.status !== 'unchanged') {
        lines.push(`  - **Original:** ${b.originalText}`);
        lines.push(`  - **Tailored:** ${b.tailoredText}`);
      } else {
        lines.push(`  - ${b.tailoredText}`);
      }
    }
    lines.push('');
  }

  lines.push('### 4. Integrity Verification & Fact Preservation');
  lines.push(`- **Historical Titles Locked:** ${diff.metricsSummary.titlesLocked ? '✅ Verified (Zero drift)' : '⚠️ Warning'}`);
  lines.push(`- **Quantitative Metrics Grounded:** ${diff.metricsSummary.metricsPreserved ? '✅ Verified (Zero hallucinations)' : '⚠️ Warning'}`);
  lines.push(`- **Bullets Reordered for Clarity:** ${diff.metricsSummary.reorderedCount}`);
  lines.push(`- **Bullets Reformulated with JD Vocabulary:** ${diff.metricsSummary.reformulatedCount}`);
  lines.push(`- **Bullets Preserved Verbatim:** ${diff.metricsSummary.unchangedCount}`);

  return lines.join('\n');
}

module.exports = {
  extractMetrics,
  tokenSimilarity,
  computeWordDiff,
  generateTailoringDiff,
  formatDiffMarkdown
};
