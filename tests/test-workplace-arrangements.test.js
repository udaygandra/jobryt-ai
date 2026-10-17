const { describe, it } = require('node:test');
const assert = require('node:assert');

const { isJobWorkplaceEligible, calculateLocationFitScore } = require('../scripts/core/geo-helper');
const { parseWorkModes, isRemoteOnly, acceptsLocalPresence, classifyWorkMode } = require('../scripts/engine/board-requests');

describe('Global Multi-Country Workplace Arrangement Matrix Tests (Phase 37)', () => {

  describe('1. Workplace Mode Parser & Helper Predicates', () => {
    it('should parse "Remote Only" accurately without hybrid or onsite flags', () => {
      const modes = parseWorkModes('Remote Only');
      assert.strictEqual(modes.remote, true);
      assert.strictEqual(modes.hybrid, false);
      assert.strictEqual(modes.onsite, false);
      assert.strictEqual(isRemoteOnly(modes), true);
      assert.strictEqual(acceptsLocalPresence(modes), false);
    });

    it('should parse "Hybrid Only" accurately without remote or onsite flags', () => {
      const modes = parseWorkModes('Hybrid Only');
      assert.strictEqual(modes.remote, false);
      assert.strictEqual(modes.hybrid, true);
      assert.strictEqual(modes.onsite, false);
      assert.strictEqual(isRemoteOnly(modes), false);
      assert.strictEqual(acceptsLocalPresence(modes), true);
    });

    it('should parse "Hybrid & Remote" distinctly enabling both remote and hybrid, but rejecting onsite', () => {
      const modes = parseWorkModes('Hybrid & Remote');
      assert.strictEqual(modes.remote, true);
      assert.strictEqual(modes.hybrid, true);
      assert.strictEqual(modes.onsite, false);
      assert.strictEqual(isRemoteOnly(modes), false);
      assert.strictEqual(acceptsLocalPresence(modes), true);
    });

    it('should parse "Onsite Only" rejecting remote and hybrid', () => {
      const modes = parseWorkModes('Onsite Only');
      assert.strictEqual(modes.remote, false);
      assert.strictEqual(modes.hybrid, false);
      assert.strictEqual(modes.onsite, true);
      assert.strictEqual(isRemoteOnly(modes), false);
      assert.strictEqual(acceptsLocalPresence(modes), true);
    });

    it('should parse "Open to All" accepting all modes', () => {
      const modes = parseWorkModes('Open to All');
      assert.strictEqual(modes.remote, true);
      assert.strictEqual(modes.hybrid, true);
      assert.strictEqual(modes.onsite, true);
      assert.strictEqual(modes.any, true);
      assert.strictEqual(isRemoteOnly(modes), false);
      assert.strictEqual(acceptsLocalPresence(modes), true);
    });
  });

  describe('2. Global Classification & Eligibility Across All Workplace Arrangements', () => {
    const remoteJob = {
      loc: 'London, UK',
      desc: '100% remote across the UK. Work from home full-time with modern cloud stack.',
      title: 'Senior Software Engineer (Remote)'
    };

    const hybridJob = {
      loc: 'London, UK',
      desc: 'Hybrid role: 2 days in our central London office and 3 days remote from home.',
      title: 'Senior Software Engineer (Hybrid)'
    };

    const onsiteJob = {
      loc: 'London, UK',
      desc: '100% on-site role in downtown office. Must be in office 5 days a week.',
      title: 'Senior Software Engineer'
    };

    it('Remote Only candidate MUST accept remote jobs and REJECT hybrid and onsite jobs', () => {
      assert.strictEqual(isJobWorkplaceEligible(remoteJob.loc, remoteJob.desc, remoteJob.title, 'Remote Only'), true);
      assert.strictEqual(isJobWorkplaceEligible(hybridJob.loc, hybridJob.desc, hybridJob.title, 'Remote Only'), false);
      assert.strictEqual(isJobWorkplaceEligible(onsiteJob.loc, onsiteJob.desc, onsiteJob.title, 'Remote Only'), false);
    });

    it('Hybrid Only candidate MUST accept hybrid jobs and REJECT pure remote and pure onsite jobs', () => {
      assert.strictEqual(isJobWorkplaceEligible(hybridJob.loc, hybridJob.desc, hybridJob.title, 'Hybrid Only'), true);
      assert.strictEqual(isJobWorkplaceEligible(remoteJob.loc, remoteJob.desc, remoteJob.title, 'Hybrid Only'), false);
      assert.strictEqual(isJobWorkplaceEligible(onsiteJob.loc, onsiteJob.desc, onsiteJob.title, 'Hybrid Only'), false);
    });

    it('Hybrid & Remote candidate MUST accept remote and hybrid jobs, but STRICTLY REJECT onsite jobs', () => {
      assert.strictEqual(isJobWorkplaceEligible(remoteJob.loc, remoteJob.desc, remoteJob.title, 'Hybrid & Remote'), true);
      assert.strictEqual(isJobWorkplaceEligible(hybridJob.loc, hybridJob.desc, hybridJob.title, 'Hybrid & Remote'), true);
      assert.strictEqual(isJobWorkplaceEligible(onsiteJob.loc, onsiteJob.desc, onsiteJob.title, 'Hybrid & Remote'), false);
    });

    it('Onsite Only candidate MUST accept onsite jobs and REJECT remote and hybrid jobs', () => {
      assert.strictEqual(isJobWorkplaceEligible(onsiteJob.loc, onsiteJob.desc, onsiteJob.title, 'Onsite Only'), true);
      assert.strictEqual(isJobWorkplaceEligible(remoteJob.loc, remoteJob.desc, remoteJob.title, 'Onsite Only'), false);
      assert.strictEqual(isJobWorkplaceEligible(hybridJob.loc, hybridJob.desc, hybridJob.title, 'Onsite Only'), false);
    });

    it('Open to All candidate MUST accept remote, hybrid, and onsite jobs', () => {
      assert.strictEqual(isJobWorkplaceEligible(remoteJob.loc, remoteJob.desc, remoteJob.title, 'Open to All'), true);
      assert.strictEqual(isJobWorkplaceEligible(hybridJob.loc, hybridJob.desc, hybridJob.title, 'Open to All'), true);
      assert.strictEqual(isJobWorkplaceEligible(onsiteJob.loc, onsiteJob.desc, onsiteJob.title, 'Open to All'), true);
    });
  });

  describe('3. Multi-Country Job Board Simulation (US, CA, UK, DE, FR, AU, SG, IN, JP, BR)', () => {
    const internationalJobs = [
      // Germany (DE)
      { country: 'DE', title: 'Data Scientist', loc: 'Berlin, Germany', desc: 'Hybrid Modell mit 2 Tagen im Büro und 3 Tagen Home Office.', expected: 'hybrid' },
      { country: 'DE', title: 'Data Scientist (Remote)', loc: 'Deutschlandweit', desc: '100% Remote / Telearbeit in ganz Deutschland.', expected: 'remote' },
      // France (FR)
      { country: 'FR', title: 'Développeur Fullstack', loc: 'Paris, France', desc: 'Poste hybride avec télétravail partiel.', expected: 'hybrid' },
      { country: 'FR', title: 'Développeur Fullstack', loc: 'Paris, France', desc: 'Présentiel obligatoire au bureau 5 jours par semaine.', expected: 'onsite' },
      // Australia (AU)
      { country: 'AU', title: 'Cloud Architect', loc: 'Sydney, NSW', desc: 'Hybrid working environment, 1-2 days in Sydney CBD office.', expected: 'hybrid' },
      // Singapore (SG)
      { country: 'SG', title: 'Product Manager', loc: 'Singapore', desc: 'Fully remote position for Singapore citizens and PRs.', expected: 'remote' },
      // India (IN)
      { country: 'IN', title: 'DevOps Engineer', loc: 'Bangalore, India', desc: 'Hybrid role - 2 days work from office in Bangalore.', expected: 'hybrid' },
      // Japan (JP)
      { country: 'JP', title: 'Bilingual Engineer', loc: 'Tokyo, Japan', desc: 'Work from home anywhere in Japan. 100% remote.', expected: 'remote' },
      // Brazil (BR)
      { country: 'BR', title: 'Analista de Dados', loc: 'São Paulo, Brasil', desc: 'Modelo híbrido com flexibilidade de home office.', expected: 'hybrid' },
      // Canada (CA)
      { country: 'CA', title: 'Solutions Architect', loc: 'Toronto, ON', desc: 'Hybrid role: 3 days in office and 2 days remote.', expected: 'hybrid' },
      // United States (US)
      { country: 'US', title: 'Staff Engineer', loc: 'Austin, TX', desc: '100% remote anywhere in the United States.', expected: 'remote' }
    ];

    it('should classify workplace mode accurately across international job listings', () => {
      for (const j of internationalJobs) {
        const mode = classifyWorkMode(j.title, j.loc, j.desc);
        assert.strictEqual(mode, j.expected, `Job in ${j.country} (${j.title}) should classify as ${j.expected}, got ${mode}`);
      }
    });

    it('should prove "Remote Only" and "Hybrid & Remote" produce distinct results across global batch', () => {
      const candidateLoc = ['London, UK', 'Toronto, ON', 'Berlin, Germany'];
      
      const remoteResults = internationalJobs.filter(j => 
        isJobWorkplaceEligible(j.loc, j.desc, j.title, 'Remote Only')
      );
      
      const hybridAndRemoteResults = internationalJobs.filter(j => 
        isJobWorkplaceEligible(j.loc, j.desc, j.title, 'Hybrid & Remote')
      );

      // Distinct counts guarantee no result collapse
      assert.ok(remoteResults.length > 0, 'Remote results must have matching jobs');
      assert.ok(hybridAndRemoteResults.length > remoteResults.length, 
        `Hybrid & Remote (${hybridAndRemoteResults.length}) MUST yield more jobs than Remote Only (${remoteResults.length}) by including local hybrid roles`);
      
      // Ensure all jobs in remoteResults are 100% remote
      for (const r of remoteResults) {
        const mode = classifyWorkMode(r.title, r.loc, r.desc);
        assert.strictEqual(mode, 'remote', `Job ${r.title} in Remote Only must be strictly remote`);
      }

      // Ensure no onsite jobs leaked into Hybrid & Remote
      for (const hr of hybridAndRemoteResults) {
        const mode = classifyWorkMode(hr.title, hr.loc, hr.desc);
        assert.notStrictEqual(mode, 'onsite', `Job ${hr.title} in Hybrid & Remote must never be onsite`);
      }
    });
  });

});
