import { describe, it } from 'node:test';
import assert from 'node:assert';
import { detectContractType } from '../scripts/engine/node-logic.js';

describe('Phase 39: Contract Type Detection, Workplace Filter Recall & Optimistic Streaming', () => {

  describe('1. Global Contract Type Detection Engine', () => {
    it('should detect Contract from raw upstream properties across boards', () => {
      assert.strictEqual(detectContractType({ contractType: 'Contract' }), 'Contract');
      assert.strictEqual(detectContractType({ contract_type: 'contract' }), 'Contract');
      assert.strictEqual(detectContractType({ contract_time: 'contract' }), 'Contract');
      assert.strictEqual(detectContractType({ job_type: 'Contractor' }), 'Contract');
      assert.strictEqual(detectContractType({ tipo_contrato: 'PJ' }), 'Contract');
    });

    it('should detect Internship / Co-op across multiple global languages', () => {
      assert.strictEqual(detectContractType({ title: 'Software Engineering Intern' }), 'Internship');
      assert.strictEqual(detectContractType({ title: 'Summer Co-op Developer' }), 'Internship');
      assert.strictEqual(detectContractType({ title: 'Praktikum Softwareentwicklung', source: 'bundesagentur' }), 'Internship');
      assert.strictEqual(detectContractType({ title: 'Stage Développeur Web', source: 'wttj' }), 'Internship');
      assert.strictEqual(detectContractType({ title: 'Estágio em TI', source: 'vagas' }), 'Internship');
    });

    it('should detect Part-time across global languages', () => {
      assert.strictEqual(detectContractType({ title: 'Part-time QA Analyst' }), 'Part-time');
      assert.strictEqual(detectContractType({ contract_time: 'part_time' }), 'Part-time');
      assert.strictEqual(detectContractType({ title: 'Frontend Entwickler (Teilzeit)' }), 'Part-time');
      assert.strictEqual(detectContractType({ title: 'Développeur Temps Partiel' }), 'Part-time');
    });

    it('should detect Full-time and Permanent from title or metadata', () => {
      assert.strictEqual(detectContractType({ contract_time: 'full_time' }), 'Full-time');
      assert.strictEqual(detectContractType({ title: 'Full Time Senior Engineer' }), 'Full-time');
      assert.strictEqual(detectContractType({ title: 'Software Architect (CDI)' }), 'Full-time');
      assert.strictEqual(detectContractType({ title: 'Engenheiro de Software (CLT)' }), 'Full-time');
    });

    it('should return empty string (unstated) when no contract type is mentioned (no false assumptions)', () => {
      const unstatedJob = {
        title: 'Account Executive - Enterprise Grower (DACH Market)',
        company: 'Stripe',
        location: 'Remote',
        description: 'About Stripe. Stripe is a financial infrastructure platform for businesses.'
      };
      assert.strictEqual(detectContractType(unstatedJob), '', 'Should not assume Full-time when unstated');
    });
  });

  describe('2. Client-Side Holistic Workplace Filter Recall', () => {
    // Replicating the client-side workplace classification logic
    function matchWorkplace(job, worktype) {
      if (worktype === 'all') return true;

      const loc = (job.location || '').toLowerCase();
      const title = (job.title || '').toLowerCase();
      const mode = (job.workplace_type || job.remote_status || '').toLowerCase();

      const isNegRemote = /\b(no remote|not remote|non-remote|not a remote|remote:\s*no|100%\s*on-site|100%\s*in-office|strictly in-office|strictly on-site|on-site only|in-person only|présentiel|presential|vor ort|presencial)\b/i.test(`${loc} ${title} ${mode}`);

      const isHybrid = !isNegRemote && (
        mode.includes('hybrid') ||
        loc.includes('hybrid') ||
        loc.includes('hybride') ||
        loc.includes('híbrido') ||
        loc.includes('hibrido') ||
        title.includes('hybrid') ||
        title.includes('hybride') ||
        title.includes('híbrido') ||
        title.includes('hibrido')
      );

      const isRemote = !isNegRemote && (
        job.is_remote === true ||
        mode.includes('remote') ||
        loc.includes('remote') ||
        loc.includes('telecommute') ||
        loc.includes('anywhere') ||
        loc.includes('virtual') ||
        loc.includes('work from home') ||
        loc.includes('wfh') ||
        loc.includes('homeoffice') ||
        loc.includes('télétravail') ||
        loc.includes('remoto') ||
        title.includes('remote') ||
        title.includes('remoto') ||
        title.includes('homeoffice') ||
        title.includes('télétravail') ||
        title.includes('wfh')
      );

      if (worktype === 'remote') return isRemote;
      if (worktype === 'hybrid') return isHybrid;
      return true;
    }

    it('should correctly match Remote jobs with various location and title formats', () => {
      const stripeJob = { title: 'Account Executive', location: 'Remote', source: 'ArbeitNow' };
      const himalayasJob = { title: 'Lead Engineer', location: 'Worldwide (Remote)', source: 'Himalayas' };
      const usaJob = { title: 'IT Specialist', location: 'Washington, DC (Telework/Remote)', source: 'USAJOBS' };
      const wttjJob = { title: 'Développeur Full Stack', location: 'Paris (Télétravail total)', source: 'Welcome to the Jungle' };
      const vagasJob = { title: 'Analista de Sistemas - Remoto', location: 'São Paulo', source: 'Vagas' };

      assert.strictEqual(matchWorkplace(stripeJob, 'remote'), true, 'Stripe Remote should pass Remote filter');
      assert.strictEqual(matchWorkplace(himalayasJob, 'remote'), true, 'Himalayas Worldwide (Remote) should pass Remote filter');
      assert.strictEqual(matchWorkplace(usaJob, 'remote'), true, 'USAJOBS Telework/Remote should pass Remote filter');
      assert.strictEqual(matchWorkplace(wttjJob, 'remote'), true, 'WTTJ Télétravail total should pass Remote filter');
      assert.strictEqual(matchWorkplace(vagasJob, 'remote'), true, 'Vagas Remoto in title should pass Remote filter');
    });

    it('should correctly match Hybrid jobs across countries and languages', () => {
      const hybridJob1 = { title: 'Product Manager - Hybrid', location: 'Toronto, ON' };
      const hybridJob2 = { title: 'Senior Developer', location: 'Berlin (Hybrid)' };
      const hybridJob3 = { title: 'Ingénieur DevOps', location: 'Lyon (Hybride)' };

      assert.strictEqual(matchWorkplace(hybridJob1, 'hybrid'), true);
      assert.strictEqual(matchWorkplace(hybridJob2, 'hybrid'), true);
      assert.strictEqual(matchWorkplace(hybridJob3, 'hybrid'), true);
    });

    it('should preserve unclassified jobs under "all" / "any"', () => {
      const plainJob = { title: 'Database Administrator', location: 'Calgary, AB' };
      assert.strictEqual(matchWorkplace(plainJob, 'all'), true);
      assert.strictEqual(matchWorkplace(plainJob, 'remote'), false);
      assert.strictEqual(matchWorkplace(plainJob, 'hybrid'), false);
    });
  });

});
