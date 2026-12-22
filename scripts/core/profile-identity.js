/**
 * scripts/core/profile-identity.js — Deterministic Profile Identity & Transition Classifier
 *
 * Uniquely identifies a candidate profile by combining:
 *   - Person Identity: normalized full name (stripping academic/professional credentials) + email
 *   - Role Identity: normalized primary title + top target titles token cluster
 *
 * Enables safe multi-resume / career-pivot transitions:
 *   - same_profile_minor_update: same person + overlapping target role (no disruption)
 *   - same_person_career_pivot: same person + distinct target role cluster (clear stale queues, lock old-role tailoring)
 *   - different_person: different name & email (clear stale queues, lock old-person tailoring)
 */

const crypto = require('crypto');

const CREDENTIAL_STOPWORDS = new Set([
  'rn', 'bsn', 'msn', 'ccrn', 'md', 'do', 'pharmd', 'dds', 'dvm', 'np', 'pa',
  'phd', 'ph', 'd', 'msc', 'ms', 'ma', 'mba', 'bsc', 'bs', 'ba', 'beng', 'meng', 'btech', 'mtech',
  'peng', 'eng', 'pe', 'pmp', 'cpa', 'cfa', 'aca', 'acca', 'ca', 'cissp', 'ccnp', 'ccna',
  'aws', 'gcp', 'azure', 'hons', 'honours', 'honors', 'mausimm', 'soe', 'agr', 'jr', 'sr', 'ii', 'iii'
]);

const ROLE_STOPWORDS = new Set([
  'senior', 'sr', 'junior', 'jr', 'lead', 'staff', 'principal', 'associate', 'intern',
  'i', 'ii', 'iii', 'iv', 'and', 'or', 'of', 'in', 'to', 'the', 'a', 'for', 'with', 'specialist', 'manager'
]);

function normalizePersonName(rawName = '') {
  const tokens = String(rawName || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 2 && !CREDENTIAL_STOPWORDS.has(t));
  return tokens.join(' ').trim();
}

function normalizeEmail(rawEmail = '') {
  const e = String(rawEmail || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : '';
}

function extractRoleTokens(profile = {}) {
  const titles = [];
  if (Array.isArray(profile.target_titles)) titles.push(...profile.target_titles.slice(0, 4));
  if (Array.isArray(profile.target_roles)) titles.push(...profile.target_roles.slice(0, 4));
  if (profile.current_role) titles.push(profile.current_role);
  if (profile.title) titles.push(profile.title);
  if (Array.isArray(profile.experience) && profile.experience[0]?.title) {
    titles.push(profile.experience[0].title);
  }
  const tokens = new Set();
  for (const t of titles) {
    for (const w of String(t || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)) {
      if (w.length >= 2 && !ROLE_STOPWORDS.has(w)) tokens.add(w);
    }
  }
  return [...tokens].sort();
}

function tokenJaccard(a = [], b = []) {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const x of setA) {
    if (setB.has(x)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function computeProfileIdentity(profile = {}) {
  if (!profile || typeof profile !== 'object') {
    return {
      fingerprint: '',
      ownerName: '',
      personKey: '',
      email: '',
      primaryRole: '',
      roleTokens: [],
      isEmpty: true
    };
  }
  const rawName = String(profile.name || profile.full_name || profile.contact?.name || '').trim();
  const normName = normalizePersonName(rawName);
  const email = normalizeEmail(profile.email || profile.contact?.email || '');
  const primaryRole = String(
    (Array.isArray(profile.target_titles) && profile.target_titles[0]) ||
    (Array.isArray(profile.target_roles) && profile.target_roles[0]) ||
    profile.current_role ||
    profile.title ||
    (Array.isArray(profile.experience) && profile.experience[0]?.title) ||
    ''
  ).trim();
  const roleTokens = extractRoleTokens(profile);
  const personKey = normName || email;
  const isEmpty = !personKey && roleTokens.length === 0;
  const roleCluster = roleTokens.slice(0, 4).join(' ');
  const fingerprint = isEmpty
    ? ''
    : crypto.createHash('sha256').update(`${personKey}::${roleCluster}`).digest('hex').slice(0, 12);

  return {
    fingerprint,
    ownerName: rawName || normName || email || '',
    personKey,
    email,
    primaryRole,
    roleTokens,
    isEmpty
  };
}

function classifyProfileTransition(oldProfile, newProfile) {
  const oldId = computeProfileIdentity(oldProfile);
  const newId = computeProfileIdentity(newProfile);

  if (oldId.isEmpty || newId.isEmpty) {
    return { type: 'initial_setup', oldIdentity: oldId, newIdentity: newId };
  }

  // Determine whether it is the same person
  const emailMatch = Boolean(oldId.email && newId.email && oldId.email === newId.email);
  const nameTokensOld = oldId.personKey.split(/\s+/).filter(Boolean);
  const nameTokensNew = newId.personKey.split(/\s+/).filter(Boolean);
  const nameSim = tokenJaccard(nameTokensOld, nameTokensNew);
  const samePerson = emailMatch || (nameTokensOld.length > 0 && nameTokensNew.length > 0 && nameSim >= 0.6);

  if (!samePerson) {
    return { type: 'different_person', nameSimilarity: nameSim, oldIdentity: oldId, newIdentity: newId };
  }

  // Same person — check if target role / career track pivoted significantly
  const roleSim = tokenJaccard(oldId.roleTokens, newId.roleTokens);
  if (oldId.roleTokens.length > 0 && newId.roleTokens.length > 0 && roleSim < 0.35) {
    return { type: 'same_person_career_pivot', roleSimilarity: roleSim, oldIdentity: oldId, newIdentity: newId };
  }

  return { type: 'same_profile_minor_update', roleSimilarity: roleSim, oldIdentity: oldId, newIdentity: newId };
}

function inferLegacyOwnerFromFilename(filename = '') {
  const base = String(filename || '').split(/[\\/]/).pop() || '';
  const m = base.match(/^([A-Za-z][A-Za-z0-9_ -]{2,80}?)_Resume_/i);
  if (!m || !m[1]) return '';
  const raw = m[1].replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!raw || /^(candidate|resume|manual|job|custom|app|cv)$/i.test(raw)) return '';
  return raw
    .split(' ')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function resolveAppliedRowOwnerName(appliedRow = {}) {
  if (!appliedRow || typeof appliedRow !== 'object') return '';
  const explicit = String(appliedRow.profile_owner_name || '').trim();
  if (explicit) return explicit;
  return inferLegacyOwnerFromFilename(appliedRow.pdf_filename || appliedRow.docx_filename || '');
}

function isProfileMismatch(appliedRow, activeProfile) {
  if (!appliedRow) return false;
  const activeId = computeProfileIdentity(activeProfile);
  if (!activeId.fingerprint) return false;

  if (appliedRow.profile_fingerprint) {
    return String(appliedRow.profile_fingerprint) !== String(activeId.fingerprint);
  }

  // Legacy pre-Phase-195 rows without profile_fingerprint: infer owner from profile_owner_name or PDF/DOCX filename
  const legacyOwner = resolveAppliedRowOwnerName(appliedRow);
  if (!legacyOwner) return false;
  const legacyTokens = normalizePersonName(legacyOwner).split(/\s+/).filter(Boolean);
  const activeTokens = activeId.personKey.split(/\s+/).filter(Boolean);
  if (legacyTokens.length === 0 || activeTokens.length === 0) return false;
  return tokenJaccard(legacyTokens, activeTokens) < 0.6;
}

module.exports = {
  normalizePersonName,
  normalizeEmail,
  extractRoleTokens,
  tokenJaccard,
  computeProfileIdentity,
  classifyProfileTransition,
  inferLegacyOwnerFromFilename,
  resolveAppliedRowOwnerName,
  isProfileMismatch
};
