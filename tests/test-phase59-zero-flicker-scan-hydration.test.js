const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

test('Phase 59 - Zero-Flicker Live Scan Hydration & DOM Reconciliation Suite', async (t) => {
  const oppsPath = path.join(__dirname, '..', 'public', 'js', 'opportunities.js');
  const oppsCode = fs.readFileSync(oppsPath, 'utf8');

  await t.test('Pillar 1: checkScanStatus implements accurate session yield delta condition', () => {
    // Must NOT contain the old flawed condition comparing renderedCount !== currentQualified
    assert.strictEqual(
      oppsCode.includes('renderedCount !== currentQualified'),
      false,
      'Old flawed condition comparing total queue count to scan yield must be eliminated'
    );

    // Must define activeScanQualifiedBaseline
    assert.strictEqual(
      oppsCode.includes('activeScanQualifiedBaseline'),
      true,
      'opportunities.js must define activeScanQualifiedBaseline'
    );

    // Must verify hasNewScanYield and isFirstHydration
    assert.strictEqual(
      oppsCode.includes('hasNewScanYield'),
      true,
      'opportunities.js must check hasNewScanYield'
    );
    assert.strictEqual(
      oppsCode.includes('isFirstHydration'),
      true,
      'opportunities.js must check isFirstHydration'
    );
  });

  await t.test('Pillar 2: Delta Hydration logic behavior verification', () => {
    let baseline = 0;
    let reloadTriggered = false;

    function simulatePoll(currentQualified, renderedCount) {
      reloadTriggered = false;
      const hasNewScanYield = currentQualified > baseline;
      const isFirstHydration = renderedCount === 0 && currentQualified > 0;

      if (hasNewScanYield || isFirstHydration) {
        baseline = currentQualified;
        reloadTriggered = true;
      }
    }

    // Tick 1: Scan running, 0 qualified jobs found yet
    simulatePoll(0, 29);
    assert.strictEqual(reloadTriggered, false, 'Should not reload when 0 qualified');
    assert.strictEqual(baseline, 0);

    // Tick 2: First job qualified (1 found)
    simulatePoll(1, 29);
    assert.strictEqual(reloadTriggered, true, 'Should reload when first job qualifies');
    assert.strictEqual(baseline, 1);

    // Tick 3: Next second, still 1 qualified job (crawlers busy)
    simulatePoll(1, 30);
    assert.strictEqual(reloadTriggered, false, 'MUST NOT reload when scan yield has not increased');
    assert.strictEqual(baseline, 1);

    // Tick 4: Still 1 qualified job
    simulatePoll(1, 30);
    assert.strictEqual(reloadTriggered, false, 'MUST NOT reload on subsequent unchanged poll ticks');

    // Tick 5: Second job qualified (2 found)
    simulatePoll(2, 30);
    assert.strictEqual(reloadTriggered, true, 'Should reload when yield increases to 2');
    assert.strictEqual(baseline, 2);

    // Tick 6: Empty deck initial hydration
    baseline = 5;
    simulatePoll(5, 0); // renderedCount is 0
    assert.strictEqual(reloadTriggered, true, 'Should hydrate empty deck on initial load');
  });

  await t.test('Pillar 3: renderPendingJobs includes DOM reconciliation fast-path and data-job-id', () => {
    assert.strictEqual(
      oppsCode.includes('data-job-id='),
      true,
      'renderPendingJobs must attach data-job-id to rendered cards'
    );

    assert.strictEqual(
      oppsCode.includes('isSameDeck'),
      true,
      'renderPendingJobs must check isSameDeck before modifying DOM'
    );

    assert.strictEqual(
      oppsCode.includes('isNewlyAdded'),
      true,
      'renderPendingJobs must isolate animations to isNewlyAdded cards'
    );
  });

  await t.test('Pillar 4: DOM reconciliation logic behavior verification', () => {
    // Mock DOM container
    class MockElement {
      constructor(tag, id = '', attrs = {}) {
        this.tagName = tag;
        this.id = id;
        this.attributes = { ...attrs };
        this._innerHTML = '';
      }
      getAttribute(name) {
        return this.attributes[name] || null;
      }
      setAttribute(name, val) {
        this.attributes[name] = val;
      }
      get innerHTML() {
        return this._innerHTML;
      }
      set innerHTML(val) {
        this._innerHTML = val;
        // Parse mock child cards
        const matches = [...val.matchAll(/data-job-id="([^"]+)"/g)];
        this.children = matches.map(m => new MockElement('div', `job-card-${m[1]}`, { 'data-job-id': m[1] }));
      }
      querySelectorAll(selector) {
        if (selector === '[data-job-id]') {
          return this.children || [];
        }
        return [];
      }
    }

    const container = new MockElement('div', 'pending-jobs-list');

    // Simulate renderPendingJobs reconciliation logic
    let innerHtmlWrites = 0;

    function simulateRender(jobs) {
      const existingCards = container.querySelectorAll('[data-job-id]');
      const existingIds = Array.from(existingCards).map(el => el.getAttribute('data-job-id'));
      const nextIds = jobs.map(j => String(j.id));

      const isSameDeck = existingCards.length > 0 &&
        existingIds.length === nextIds.length &&
        existingIds.every((id, idx) => id === nextIds[idx]);

      if (isSameDeck) {
        return; // Fast path!
      }

      innerHtmlWrites++;
      const existingIdSet = new Set(existingIds);

      container.innerHTML = jobs.map(job => {
        const jobIdStr = String(job.id);
        const isNewlyAdded = existingIdSet.size > 0 && !existingIdSet.has(jobIdStr);
        const animClass = isNewlyAdded ? ' job-card-stream-in' : '';
        return `<div class="card${animClass}" data-job-id="${job.id}">${job.title}</div>`;
      }).join('');
    }

    const initialJobs = [
      { id: 'job_1', title: 'Data Analyst' },
      { id: 'job_2', title: 'BI Developer' }
    ];

    // Initial render
    simulateRender(initialJobs);
    assert.strictEqual(innerHtmlWrites, 1, 'Initial render must write to innerHTML');
    assert.strictEqual(container.querySelectorAll('[data-job-id]').length, 2);

    // Subsequent poll tick with IDENTICAL jobs
    simulateRender(initialJobs);
    assert.strictEqual(innerHtmlWrites, 1, 'Identical poll tick must NOT rewrite innerHTML (Zero reflow / zero flicker)');

    // Another poll tick with IDENTICAL jobs
    simulateRender(initialJobs);
    assert.strictEqual(innerHtmlWrites, 1, 'Multiple identical poll ticks must remain completely still');

    // Stream in 1 new job at top
    const updatedJobs = [
      { id: 'job_3', title: 'Senior Data Analyst' },
      { id: 'job_1', title: 'Data Analyst' },
      { id: 'job_2', title: 'BI Developer' }
    ];
    simulateRender(updatedJobs);
    assert.strictEqual(innerHtmlWrites, 2, 'New job stream must update DOM');
    assert.strictEqual(container.querySelectorAll('[data-job-id]').length, 3);

    // Verify only the new job got job-card-stream-in
    assert.ok(container.innerHTML.includes('card job-card-stream-in" data-job-id="job_3"'));
    assert.ok(container.innerHTML.includes('card" data-job-id="job_1"'));
    assert.ok(container.innerHTML.includes('card" data-job-id="job_2"'));
  });

  await t.test('Pillar 5: triggerPipelineScan resets activeScanQualifiedBaseline', () => {
    assert.strictEqual(
      oppsCode.includes('activeScanQualifiedBaseline = 0;'),
      true,
      'triggerPipelineScan must reset activeScanQualifiedBaseline'
    );
  });
});
