'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const {
  CANONICAL_ALIASES,
  STANDALONE_GLOBAL_TOOLS,
  SKILL_REGISTRY_FAMILY_STATS
} = require('../scripts/engine/canonical-skill-registry');
const { isStructurallyValidAiSkill } = require('../scripts/engine/term-matcher');
const { extractRoleRequirements } = require('../scripts/engine/requirement-extractor');
const { runParseScore } = require('../scripts/engine/node-logic');
const { reconcileJobSkills } = require('../scripts/engine/tailor-gap-classifier');

function sha256File(p) {
  if (!fs.existsSync(p)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

async function run() {
  console.log('=== Phase 154: AI-First Authoritative Skill Engine & 15-Industry Data-Driven Taxonomy Suite ===');

  const realDbPath = path.join(__dirname, '..', 'data', 'tracking', 'jobs.db');
  const realDbBefore = sha256File(realDbPath);

  // 1. Verify External 15-Industry JSON Registry Balance (>= 65% non-tech!)
  {
    const families = Object.keys(SKILL_REGISTRY_FAMILY_STATS);
    assert.ok(families.length >= 15, `Expected >= 15 global occupation families, got ${families.length}`);
    const totalEntries = Object.values(SKILL_REGISTRY_FAMILY_STATS).reduce((a, b) => a + b, 0);
    const techEntries = SKILL_REGISTRY_FAMILY_STATS.software_cloud_data_security || 0;
    const nonTechRatio = (totalEntries - techEntries) / Math.max(1, totalEntries);
    assert.ok(nonTechRatio >= 0.65, `Expected >= 65% non-tech balance in skill-aliases.json, got ${(nonTechRatio * 100).toFixed(1)}%`);
    assert.ok(Object.keys(CANONICAL_ALIASES).length >= 180, 'CANONICAL_ALIASES must load cleanly from JSON');
    assert.ok(STANDALONE_GLOBAL_TOOLS.length >= 150, 'STANDALONE_GLOBAL_TOOLS must load cleanly from JSON');
    console.log(`  ✓ 1. External 15-industry JSON registry verified (${families.length} families, ${totalEntries} entries, ${(nonTechRatio * 100).toFixed(1)}% non-tech)`);
  }

  // 2. Verify Layer 1 AI-First Authoritative Lock & Profession-Neutral Structural Guard (Zero Tech Bias)
  {
    const unseenGlobalNicheSkills = [
      'Phacoemulsification',
      'Optical Coherence Tomography',
      'Mise en Place',
      'Sourdough Fermentation',
      'EPA 608',
      'Arc Flash NFPA 70E',
      'TIG Welding',
      'Sterile Compounding',
      'Montessori Method',
      'Bluebeam Revu',
      'Opera PMS',
      'OBD-II Diagnostics',
      'Vessel Chartering',
      'Precision Agriculture',
      'ZBrush'
    ];
    for (const s of unseenGlobalNicheSkills) {
      assert.equal(
        isStructurallyValidAiSkill(s, { company: 'Global Health Group', location: 'Vienna, Austria' }, {}),
        true,
        `AI-first structural guard must preserve unseen global skill "${s}"`
      );
    }

    const structuralJunk = [
      'Global Health Group',
      'Vienna',
      'Austria',
      'University degree',
      'Analytical Skills 30%',
      '$95,000',
      '· Manage daily tasks',
      'Continuously monitor',
      'Commitment to continuously evolve',
      'January'
    ];
    for (const j of structuralJunk) {
      assert.equal(
        isStructurallyValidAiSkill(j, { company: 'Global Health Group', location: 'Vienna, Austria' }, {}),
        false,
        `AI-first structural guard must reject structural noise "${j}"`
      );
    }

    // Verify runParseScore marks _skill_source = 'llm_v1' and does NOT pollute with regex prose guesses
    const chefLlmJson = JSON.stringify({
      required_skills: ['HACCP', 'Mise en Place', 'Menu Costing', 'Banquet Operations', 'ServSafe'],
      preferred_skills: ['Opera PMS', 'Sourdough Fermentation'],
      key_matched_skills: ['HACCP', 'Mise en Place', 'Menu Costing'],
      missing_skills: ['Banquet Operations', 'ServSafe'],
      disqualification_reasons: [],
      why_this_fits: 'Strong culinary leadership and food safety compliance.',
      notes_concerns: 'Confirm ServSafe renewal.',
      reasoning: 'Direct culinary match.',
      company_tier: 'TOP_ENTERPRISE',
      work_type: 'Onsite',
      breakdown: { skills_fit_score: 86, seniority_fit_score: 90, function_fit_score: 95 }
    });
    const chefScored = runParseScore(chefLlmJson, {
      id: 'chef_live_1',
      title: 'Executive Sous Chef',
      company: 'Alpine Grand Hotel',
      location: 'Graz, Austria',
      jd_completeness: 'full',
      description: 'We are looking for a passionate Executive Sous Chef who will continuously monitor kitchen operations, collaborate with hotel guests in January, and hold HACCP, Mise en Place, Menu Costing, Banquet Operations, and ServSafe. '.repeat(6)
    }, { skills: ['HACCP', 'Mise en Place', 'Menu Costing'], locations: ['Graz, Austria'] }, { score_threshold: 60 });

    assert.equal(chefScored._skill_source, 'llm_v1', 'Authoritative AI extraction must stamp _skill_source = llm_v1');
    assert.ok(chefScored.required_skills.includes('Mise en Place'), 'Must preserve culinary skill Mise en Place');
    assert.ok(chefScored.preferred_skills.includes('Sourdough Fermentation'), 'Must preserve unseen culinary skill Sourdough Fermentation');
    assert.ok(!chefScored.requirements.some(r => /january|continuously monitor/i.test(r)), 'Must never pollute AI skills with regex noise');
    console.log('  ✓ 2. Layer 1 AI-first authoritative lock (_skill_source=llm_v1) & profession-neutral guard passed');
  }

  // 3. Verify Layer 2 Offline Fallback Across Diverse Non-Tech Industries + Dynamic Profile Vocab
  {
    const offlineFixtures = [
      {
        name: 'Hospitality (Austria)',
        jd: 'Requirements:\n- Experience with Opera PMS, Revenue Management, HACCP, and Banquet Operations.',
        mustHave: ['opera pms', 'revenue management', 'haccp', 'banquet operations']
      },
      {
        name: 'Pharma QA (France)',
        jd: 'Qualifications:\n- Hands-on experience with cGMP, CAPA, Veeva Vault, HPLC, and Batch Record Review.',
        mustHave: ['cgmp', 'capa', 'veeva vault', 'hplc', 'batch record review']
      },
      {
        name: 'Maritime Supply Chain (Netherlands)',
        jd: 'Requirements:\n- Strong knowledge of Incoterms, Bill of Lading, Customs Clearance, and SAP MM.',
        mustHave: ['incoterms', 'bill of lading', 'customs clearance', 'sap mm']
      },
      {
        name: 'Skilled Trades HVAC (USA)',
        jd: 'Qualifications:\n- Valid EPA 608 certification, HVAC diagnostics, LOTO, and OSHA 30.',
        mustHave: ['epa 608', 'hvac', 'loto', 'osha 30']
      },
      {
        name: 'Dynamic Niche Profile Vocab (Agronomy)',
        profile: { skills: ['NDVI Satellite Imagery', 'Variable Rate Seeding', 'Soil Sampling'] },
        jd: 'Requirements:\n- Proven experience with NDVI Satellite Imagery, Variable Rate Seeding, and Soil Sampling.',
        mustHave: ['ndvi satellite imagery', 'variable rate seeding', 'soil sampling']
      }
    ];

    for (const fx of offlineFixtures) {
      const ext = extractRoleRequirements(fx.jd, fx.profile || {}, { targetRole: fx.name });
      const rec = reconcileJobSkills(ext.allCandidates, fx.profile || {}, { targetRole: fx.name });
      const got = new Set(rec.requirements.map(s => s.toLowerCase()));
      let hits = 0;
      for (const m of fx.mustHave) {
        if (got.has(m) || [...got].some(g => g.includes(m))) hits++;
      }
      const recall = hits / fx.mustHave.length;
      assert.ok(recall >= 0.85, `[${fx.name}] offline recall ${hits}/${fx.mustHave.length} too low. Got: ${JSON.stringify(rec.requirements)}`);
    }
    console.log('  ✓ 3. Layer 2 data-driven 15-industry offline extraction & dynamic profile vocabulary passed');
  }

  // 4. Zero-byte real data integrity check
  assert.equal(sha256File(realDbPath), realDbBefore, 'Real user jobs.db must remain 100% untouched');
  console.log('✅ Phase 154 AI-First & 15-Industry Data-Driven Taxonomy Suite PASSED!');
}

run().catch(err => {
  console.error('❌ Phase 154 test failed:', err);
  process.exit(1);
});
