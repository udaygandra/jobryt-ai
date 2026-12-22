/**
 * src/routes/profile.js — Master Profile & Resume Ingestion Routes
 * Handles profile retrieval, updating, resume uploading and ATS parsing.
 */

const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { getDataDir, readJsonFile, invalidateJsonFileCache } = require('../../scripts/core/common-utils');
let _atomizeExperienceBullets = null;
function getAtomizeExperienceBullets() {
  if (!_atomizeExperienceBullets) {
    _atomizeExperienceBullets = require('../../scripts/engine/resume-to-profile').atomizeExperienceBullets;
  }
  return _atomizeExperienceBullets;
}
const { resolveLocaleConfig, detectMissingProfileInputs } = require('../../scripts/core/locale-config');

const dataDir = getDataDir();
const profilesDir = path.join(dataDir, 'profiles');

function getMasterProfile() {
  const profilePath = path.join(profilesDir, 'master-profile.json');
  const examplePath = path.join(profilesDir, 'master-profile.example.json');
  let profileData = null;
  if (fs.existsSync(profilePath)) {
    profileData = readJsonFile(profilePath, {});
  } else if (fs.existsSync(examplePath)) {
    const defaultData = readJsonFile(examplePath, {});
    fs.writeFileSync(profilePath, JSON.stringify(defaultData, null, 2), 'utf8');
    profileData = defaultData;
  } else {
    profileData = {
      name: 'Your Name',
      target_titles: [],
      locations: [],
      skills: [],
      experience: [],
      writing_sample: ''
    };
  }

  if (profileData && !profileData.country_code) {
    try {
      const { detectTargetCountryScope } = require('../../scripts/core/geo-helper');
      const detected = detectTargetCountryScope([profileData.contact?.location, ...(Array.isArray(profileData.locations) ? profileData.locations : [])]);
      if (detected && detected !== 'GLOBAL') {
        profileData.country_code = detected;
      }
    } catch (_) { }
  }

  if (profileData && Array.isArray(profileData.experience)) {
    profileData.experience.forEach(exp => {
      if (exp && exp.bullets) {
        exp.bullets = getAtomizeExperienceBullets()(exp.bullets);
      }
    });
  }

  if (profileData) {
    const localeCfg = resolveLocaleConfig({}, profileData);
    profileData.missing_inputs = detectMissingProfileInputs(profileData, localeCfg);
  }

  return profileData;
}

// GET /api/profile
router.get('/', (req, res) => {
  try {
    const profile = getMasterProfile();
    res.json(profile);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/profile
router.post('/', (req, res) => {
  try {
    const profileData = req.body;
    if (!profileData || typeof profileData !== 'object') {
      return res.status(400).json({ error: 'Invalid profile data provided' });
    }

    if (!profileData.country_code) {
      try {
        const { detectTargetCountryScope } = require('../../scripts/core/geo-helper');
        const detected = detectTargetCountryScope([profileData.contact?.location, ...(Array.isArray(profileData.locations) ? profileData.locations : [])]);
        if (detected && detected !== 'GLOBAL') {
          profileData.country_code = detected;
        }
      } catch (_) { }
    }

    const profilePath = path.join(profilesDir, 'master-profile.json');
    const backupPath = path.join(profilesDir, 'master-profile.backup.json');

    // Create backup of previous profile
    if (fs.existsSync(profilePath)) {
      try { fs.copyFileSync(profilePath, backupPath); } catch (_) { }
    }

    fs.writeFileSync(profilePath, JSON.stringify(profileData, null, 2), 'utf8');
    invalidateJsonFileCache(profilePath);
    res.json({ success: true, message: 'Master profile updated successfully', profile: profileData });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const confirmedAdditionsPath = path.join(profilesDir, 'confirmed-additions.json');

function getConfirmedAdditionsStore() {
  if (fs.existsSync(confirmedAdditionsPath)) {
    try {
      return readJsonFile(confirmedAdditionsPath, {
        candidate_id: 'master-profile',
        version: 1,
        confirmed_skills: [],
        confirmed_metrics: [],
        denied_additions: []
      });
    } catch (_) { }
  }
  return {
    candidate_id: 'master-profile',
    version: 1,
    confirmed_skills: [],
    confirmed_metrics: [],
    denied_additions: []
  };
}

function saveConfirmedAdditionsStore(data) {
  fs.writeFileSync(confirmedAdditionsPath, JSON.stringify(data, null, 2), 'utf8');
  invalidateJsonFileCache(confirmedAdditionsPath);
}

// GET /api/profile/confirmed-additions
router.get('/confirmed-additions', (req, res) => {
  try {
    const store = getConfirmedAdditionsStore();
    res.json(store);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/profile/confirmed-additions
router.post('/confirmed-additions', (req, res) => {
  try {
    const store = getConfirmedAdditionsStore();
    const { type, skill, metric, denial, item } = req.body || {};
    const now = new Date().toISOString();

    if (type === 'skill' || skill || item?.name || (type === 'skill' && req.body.value)) {
      const targetSkill = typeof skill === 'string'
        ? { name: skill }
        : (skill || item || { name: req.body.name || req.body.value, category: req.body.category, evidence: req.body.evidence });
      if (!targetSkill.name) return res.status(400).json({ error: 'Skill name required' });
      const name = String(targetSkill.name).trim();
      const existing = store.confirmed_skills.find(s => (s.name || s).toLowerCase() === name.toLowerCase());
      const rawCategory = targetSkill.category;
      let availableCategories = [];
      try {
        const mp = getMasterProfile();
        if (Array.isArray(mp.skills_categorized)) {
          availableCategories = mp.skills_categorized.map(c => c.category || c.name).filter(Boolean);
        } else if (mp.skills && typeof mp.skills === 'object' && !Array.isArray(mp.skills)) {
          availableCategories = Object.keys(mp.skills);
        }
      } catch (_) { }

      const cleanCategory = (!rawCategory || rawCategory === 'Confirmed Additions' || rawCategory === 'Confirmed Competencies')
        ? (availableCategories[0] || 'Core Skills & Competencies')
        : rawCategory;

      if (!existing) {
        store.confirmed_skills.push({
          name,
          category: cleanCategory,
          evidence: targetSkill.evidence || 'User confirmed during tailoring review',
          confirmed_at: now
        });
      }
    } else if (type === 'metric' || metric || item?.metric) {
      const targetMetric = metric || item || { position_id: req.body.position_id, metric: req.body.metric, notes: req.body.notes };
      if (!targetMetric.metric) return res.status(400).json({ error: 'Metric text required' });
      store.confirmed_metrics.push({
        position_id: targetMetric.position_id || null,
        metric: String(targetMetric.metric).trim(),
        notes: targetMetric.notes || '',
        confirmed_at: now
      });
    } else if (type === 'denied' || denial || req.body.denied_type) {
      const val = denial?.value || req.body.value || req.body.name;
      if (!val) return res.status(400).json({ error: 'Value required for denial' });
      store.denied_additions.push({
        type: denial?.type || req.body.denied_type || 'skill',
        value: String(val).trim(),
        denied_at: now
      });
    } else if (Array.isArray(req.body.confirmed_skills) || Array.isArray(req.body.confirmed_metrics)) {
      if (Array.isArray(req.body.confirmed_skills)) {
        store.confirmed_skills = req.body.confirmed_skills;
      }
      if (Array.isArray(req.body.confirmed_metrics)) {
        store.confirmed_metrics = req.body.confirmed_metrics;
      }
      if (Array.isArray(req.body.denied_additions)) {
        store.denied_additions = req.body.denied_additions;
      }
    } else {
      return res.status(400).json({ error: 'Invalid payload: must provide skill, metric, or denied addition' });
    }

    saveConfirmedAdditionsStore(store);
    res.json({ success: true, message: 'Confirmed additions updated', store });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/profile/confirmed-additions
router.delete('/confirmed-additions', (req, res) => {
  try {
    const store = getConfirmedAdditionsStore();
    const type = req.query.type || req.body?.type;
    const value = req.query.value || req.body?.value || req.query.name || req.body?.name;

    if (!value) {
      return res.status(400).json({ error: 'Value or name required for removal' });
    }

    const valLower = String(value).trim().toLowerCase();

    if (type === 'metric') {
      store.confirmed_metrics = store.confirmed_metrics.filter(m => (m.metric || '').toLowerCase() !== valLower);
    } else if (type === 'denied') {
      store.denied_additions = store.denied_additions.filter(d => (d.value || '').toLowerCase() !== valLower);
    } else {
      store.confirmed_skills = store.confirmed_skills.filter(s => (s.name || s).toLowerCase() !== valLower);
    }

    saveConfirmedAdditionsStore(store);
    res.json({ success: true, message: 'Item removed from confirmed additions', store });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// POST /api/profile/upload-resume
const ALLOWED_UPLOAD_EXTS = new Set(['.pdf', '.docx', '.txt', '.md']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB binary cap

router.post('/upload-resume', async (req, res) => {
  const { filename, fileBase64, fileText } = req.body || {};
  if (!fileBase64 && !fileText) {
    return res.status(400).json({ error: 'No resume file content provided' });
  }

  // Enforce size limit BEFORE decoding base64 or writing to disk
  if (typeof fileBase64 === 'string' && fileBase64.length > 7_000_000) {
    return res.status(413).json({ success: false, error: 'Resume file exceeds the 5 MB size limit.' });
  }
  if (typeof fileText === 'string' && Buffer.byteLength(fileText, 'utf8') > MAX_UPLOAD_BYTES) {
    return res.status(413).json({ success: false, error: 'Resume text exceeds the 5 MB size limit.' });
  }

  let ext = '';
  if (filename && typeof filename === 'string') {
    const lastDot = filename.lastIndexOf('.');
    if (lastDot !== -1) {
      ext = filename.slice(lastDot).toLowerCase();
    }
  }

  let decodedBuf = null;
  if (fileBase64) {
    try {
      decodedBuf = Buffer.from(fileBase64, 'base64');
    } catch (_) {
      return res.status(400).json({ success: false, error: 'Invalid base64 resume payload.' });
    }
    if (decodedBuf.length > MAX_UPLOAD_BYTES) {
      return res.status(413).json({ success: false, error: 'Resume file exceeds the 5 MB size limit.' });
    }
    // Always inspect magic bytes to prevent extension spoofing
    const isZipMagic = decodedBuf.length >= 4 && decodedBuf[0] === 0x50 && decodedBuf[1] === 0x4B && decodedBuf[2] === 0x03 && decodedBuf[3] === 0x04;
    const isPdfMagic = decodedBuf.length >= 4 && decodedBuf.toString('ascii', 0, 4) === '%PDF';
    if (!ext) {
      ext = isZipMagic ? '.docx' : (isPdfMagic ? '.pdf' : '.txt');
    }
    if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
      return res.status(400).json({ success: false, error: `Unsupported file type "${ext}". Allowed: .pdf, .docx, .txt, .md.` });
    }
    if (ext === '.pdf' && !isPdfMagic) {
      return res.status(400).json({ success: false, error: 'Invalid PDF file signature.' });
    }
    if (ext === '.docx' && !isZipMagic) {
      return res.status(400).json({ success: false, error: 'Invalid DOCX file signature.' });
    }
    if ((ext === '.txt' || ext === '.md') && decodedBuf.includes(0x00)) {
      return res.status(400).json({ success: false, error: 'Binary content is not allowed in text resume uploads.' });
    }
  } else {
    if (!ext) ext = '.txt';
    if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
      return res.status(400).json({ success: false, error: `Unsupported file type "${ext}". Allowed: .pdf, .docx, .txt, .md.` });
    }
  }

  const cleanBaseName = filename ? path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_') : `resume${ext}`;
  const safeName = cleanBaseName.toLowerCase().endsWith(ext) ? cleanBaseName : `${cleanBaseName}${ext}`;
  const tempName = `upload-${Date.now()}-${safeName}`;
  const tempPath = path.join(profilesDir, tempName);

  try {
    if (decodedBuf) {
      fs.writeFileSync(tempPath, decodedBuf);
    } else {
      fs.writeFileSync(tempPath, fileText, 'utf8');
    }

    let parsed = null;
    let rawText = fileText || '';
    if (!rawText && fs.existsSync(tempPath)) {
      try {
        const { extractTextFromFile } = require('../../scripts/engine/local-resume-extractor');
        rawText = await extractTextFromFile(tempPath);
      } catch (_) { }
    }

    // Early validation on raw text
    const { validateResumeDocument } = require('../../scripts/engine/resume-validator');
    const earlyValidation = validateResumeDocument(null, rawText, filename);
    if (!earlyValidation.isValid && earlyValidation.reason !== 'missing_work_experience' && earlyValidation.reason !== 'insufficient_resume_data') {
      if (fs.existsSync(tempPath)) {
        try { fs.unlinkSync(tempPath); } catch (_) { }
      }
      return res.status(422).json({
        success: false,
        error: earlyValidation.message,
        reason: earlyValidation.reason,
        message: 'Format or resume is not correct please fill the below master profile from UI.'
      });
    }

    // 1. Waterfall LLM Parser if configured
    try {
      const { parseResume } = require('../../scripts/engine/resume-to-profile');
      parsed = await Promise.race([
        parseResume(tempPath, { dryRun: true, deleteAfterParsing: false }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('LLM parse timeout (25s)')), 25000))
      ]);
    } catch (llmErr) {
      console.warn('⚠️ Waterfall LLM resume parser skipped or failed, using local resilient parser:', llmErr.message);
    }

    // 2. Fallback to Local Text & PDF parser
    if (!parsed) {
      const { extractResumeLocallyFromText } = require('../../scripts/engine/local-resume-extractor');
      parsed = extractResumeLocallyFromText(rawText || '');
    }

    if (parsed) {
      if (!Array.isArray(parsed.skills_familiar)) {
        parsed.skills_familiar = [];
      }
      const familiarMatches = (rawText || '').matchAll(/(?:,\s*|\b)([A-Za-z0-9\s/._-]+?)\s*\((?:familiar|working familiarity|basic)\)/gi);
      for (const fm of familiarMatches) {
        const fSkill = (fm[1] || '').trim();
        if (fSkill && fSkill.length > 1 && !parsed.skills_familiar.includes(fSkill)) {
          parsed.skills_familiar.push(fSkill);
        }
      }
      const { normalizeProfileFields } = require('../../scripts/engine/resume-to-profile');
      parsed = normalizeProfileFields(parsed);

      // Auto-detect candidate country code from prioritized structured signals first, then raw text
      if (!parsed.country_code) {
        try {
          const { detectTargetCountryScope } = require('../../scripts/core/geo-helper');
          const signalTiers = [
            [parsed.country, parsed.contact?.location, ...(Array.isArray(parsed.locations) ? parsed.locations : [])].filter(Boolean),
            parsed.contact?.status ? [parsed.contact.status] : [],
            ...(Array.isArray(parsed.experience) ? parsed.experience.map(e => e?.location ? [e.location] : []).filter(a => a.length) : []),
            ...(Array.isArray(parsed.education) ? [...parsed.education].reverse().map(e => e?.institution ? [e.institution] : []).filter(a => a.length) : []),
            rawText ? [(rawText || '').slice(0, 600)] : []
          ];
          for (const tier of signalTiers) {
            if (!tier.length) continue;
            const detected = detectTargetCountryScope(tier);
            if (detected && detected !== 'GLOBAL') {
              parsed.country_code = detected;
              if (parsed.contact && !parsed.contact.country_code) {
                parsed.contact.country_code = detected;
              }
              break;
            }
          }
        } catch (_) { }
      }
    }

    // Clean up temporary file
    if (fs.existsSync(tempPath)) {
      try { fs.unlinkSync(tempPath); } catch (_) { }
    }

    // 3. Strict Validation: Ensure valid CV/Resume with verifiable work experience
    const validation = validateResumeDocument(parsed, rawText, filename);

    if (!validation.isValid) {
      return res.status(422).json({
        success: false,
        error: validation.message,
        reason: validation.reason,
        message: 'Format or resume is not correct please fill the below master profile from UI.'
      });
    }

    // Detect profile identity transition (same person vs career pivot vs different person)
    const { classifyProfileTransition } = require('../../scripts/core/profile-identity');
    const jobsDb = require('../../scripts/core/jobs-db');
    const previousProfile = getMasterProfile();
    const transition = classifyProfileTransition(previousProfile, parsed);
    parsed.profile_fingerprint = transition.newIdentity.fingerprint || '';
    parsed.profile_owner_name = transition.newIdentity.ownerName || '';

    // Backfill any untagged existing applied_jobs with the outgoing profile's fingerprint before switching
    if (transition.oldIdentity && transition.oldIdentity.fingerprint) {
      try {
        jobsDb.backfillAppliedJobsProfile(transition.oldIdentity.fingerprint, transition.oldIdentity.ownerName);
      } catch (bfErr) {
        console.warn('⚠️ Failed to backfill applied_jobs profile fingerprint:', bfErr.message);
      }
    }

    let resetSummary = null;
    if (transition.type === 'different_person' || transition.type === 'same_person_career_pivot') {
      try {
        resetSummary = jobsDb.resetScanStateForProfileSwitch();
      } catch (resetErr) {
        console.warn('⚠️ Failed to reset stale scan queues on profile switch:', resetErr.message);
      }
    }

    // Automatically synchronize parsed target titles, location, and country to settings
    let syncedSettings = null;
    try {
      const { syncProfileToSettings } = require('../../scripts/core/settings-helper');
      syncedSettings = syncProfileToSettings(parsed);
      // Persist to master-profile.json as candidate credential baseline
      const masterProfilePath = path.join(profilesDir, 'master-profile.json');
      fs.writeFileSync(masterProfilePath, JSON.stringify(parsed, null, 2), 'utf8');
      invalidateJsonFileCache(masterProfilePath);
    } catch (syncErr) {
      console.warn('⚠️ Failed to sync profile to settings:', syncErr.message);
    }

    res.json({
      success: true,
      message: 'Resume parsed into detailed master profile successfully.',
      profile: parsed,
      profile_transition: {
        type: transition.type,
        previous_owner: transition.oldIdentity?.ownerName || '',
        new_owner: transition.newIdentity?.ownerName || '',
        fingerprint: parsed.profile_fingerprint,
        ...(resetSummary || { clearedPending: 0, clearedRejected: 0, clearedSeen: 0, preservedApplied: 0 })
      },
      synced_settings: syncedSettings ? {
        target_roles: syncedSettings.target_roles || [],
        target_titles: syncedSettings.target_titles || [],
        target_locations: syncedSettings.target_locations || [],
        locations: syncedSettings.locations || [],
        country_scope: syncedSettings.country_scope || 'AUTO'
      } : null
    });
  } catch (err) {
    if (fs.existsSync(tempPath)) {
      try { fs.unlinkSync(tempPath); } catch (_) { }
    }
    console.error('Resume upload error:', err);
    res.status(500).json({ error: 'Failed to process resume: ' + err.message });
  }
});
module.exports = { router, getMasterProfile };

