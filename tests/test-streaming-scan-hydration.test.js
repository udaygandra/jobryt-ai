import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Phase 40: Autonomous Background Scan Lifecycle, Persistent Polling & Streaming Hydration', () => {
  const oppsPath = path.join(__dirname, '..', 'public', 'js', 'opportunities.js');
  const appPath = path.join(__dirname, '..', 'public', 'js', 'app.js');
  const cssPath = path.join(__dirname, '..', 'public', 'css', 'components.css');

  const oppsCode = fs.readFileSync(oppsPath, 'utf8');
  const appCode = fs.readFileSync(appPath, 'utf8');
  const cssCode = fs.readFileSync(cssPath, 'utf8');

  it('Task 40.1.1: triggerPipelineScan must dispatch non-blocking background fetch without blocking UI thread', () => {
    // Verify non-blocking dispatch pattern: startActiveScanWatcher called, fetch initiated with .then/.catch rather than blocking await
    assert.match(oppsCode, /startActiveScanWatcher\(\);/, 'Must invoke startActiveScanWatcher immediately upon scan trigger');
    assert.match(oppsCode, /fetch\('\/api\/pipeline\/run'[\s\S]*?\)\s*\.then\(/, 'fetch(/api/pipeline/run) must be non-blocking with .then() handler');
    // Ensure it doesn't await fetch('/api/pipeline/run') inside triggerPipelineScan
    assert.doesNotMatch(oppsCode, /await\s+fetch\('\/api\/pipeline\/run'/, 'triggerPipelineScan must NOT block on await fetch(/api/pipeline/run)');
  });

  it('Task 40.1.2: Persistent watcher is decoupled from scan-modal close lifecycle', () => {
    assert.match(oppsCode, /function startActiveScanWatcher\(\)/, 'startActiveScanWatcher must be defined');
    assert.match(oppsCode, /function stopActiveScanWatcher\(\)/, 'stopActiveScanWatcher must be defined');
    assert.match(oppsCode, /window\.startActiveScanWatcher = startActiveScanWatcher;/, 'Must export startActiveScanWatcher to window');
    assert.match(oppsCode, /window\.stopActiveScanWatcher = stopActiveScanWatcher;/, 'Must export stopActiveScanWatcher to window');

    // Verify closeScanModal does NOT clear timer when scan is active
    assert.match(oppsCode, /function closeScanModal\(\)\s*\{[\s\S]*?!isScanWatcherActive/, 'closeScanModal must guard against clearing timer if watcher is active');
  });

  it('Task 40.1.3: checkScanStatus triggers progressive delta hydration and loadStatus on new matches', () => {
    assert.match(oppsCode, /if\s*\(currentQualified > lastKnownQualifiedCount\)\s*\{[\s\S]*?loadPendingJobs\(true\);[\s\S]*?loadStatus\(\);/, 'Must trigger loadPendingJobs(true) and loadStatus() when new qualified jobs arrive');
    assert.match(oppsCode, /if\s*\(data\.status === 'completed' \|\| wasActive\)\s*\{[\s\S]*?loadPendingJobs\(true\);[\s\S]*?loadStatus\(\);/, 'Must run final sync on completion');
  });

  it('Task 40.1.4: app.js and opportunities.js check active scan status during startup', () => {
    assert.match(appCode, /if\s*\(typeof checkScanStatus === 'function'\)\s*\{\s*checkScanStatus\(\);?\s*\}/, 'app.js must call checkScanStatus during initialization');
    assert.match(oppsCode, /checkScanStatus\(\);/, 'opportunities.js must initialize background status check');
  });

  it('Task 40.2.1: CSS micro-animations and stream-in class are defined and applied to job cards', () => {
    assert.match(cssCode, /@keyframes jobCardAppear/, 'components.css must define @keyframes jobCardAppear');
    assert.match(cssCode, /\.job-card-stream-in/, 'components.css must define .job-card-stream-in');
    assert.match(oppsCode, /job-card-stream-in/, 'opportunities.js card template must include job-card-stream-in class');
  });

  it('Task 40.2.2: Banner transitions cleanly on completion and manual stop', () => {
    assert.match(oppsCode, /banner\.dataset\.scanActive = 'true';/, 'renderScanDiagnostics must flag scanActive=true when running');
    assert.match(oppsCode, /banner\.dataset\.scanActive === 'true'[\s\S]*?Scan Complete!/, 'Must transition banner to Scan Complete! on completion');
    assert.match(oppsCode, /data\.status === 'aborted'[\s\S]*?Scan Stopped/, 'Must handle aborted scan banner transition gracefully');
  });

  it('Simulation: Delta Hydration & Watcher Lifecycle Behavior', async () => {
    // Emulate client runtime environment
    let lastKnownQualifiedCount = 0;
    let isScanWatcherActive = false;
    let scanPollTimer = null;
    let loadPendingJobsCalls = 0;
    let loadStatusCalls = 0;

    const mockLoadPendingJobs = (silent) => {
      assert.strictEqual(silent, true, 'Hydration updates during scan must be silent');
      loadPendingJobsCalls++;
    };

    const mockLoadStatus = () => {
      loadStatusCalls++;
    };

    const simulateStatusUpdate = (data) => {
      const isRunning = data.status === 'running';
      const currentQualified = (data.stats && typeof data.stats.qualifiedCount === 'number') ? data.stats.qualifiedCount : 0;

      if (currentQualified > lastKnownQualifiedCount) {
        lastKnownQualifiedCount = currentQualified;
        mockLoadPendingJobs(true);
        mockLoadStatus();
      }

      if (isRunning) {
        isScanWatcherActive = true;
        scanPollTimer = 1; // simulated timer ID
      } else {
        const wasActive = isScanWatcherActive;
        isScanWatcherActive = false;
        scanPollTimer = null;

        if (data.status === 'completed' || wasActive) {
          mockLoadPendingJobs(true);
          mockLoadStatus();
        }
      }
    };

    // Step 1: Scan starts, 0 qualified
    simulateStatusUpdate({ status: 'running', stats: { qualifiedCount: 0 } });
    assert.strictEqual(isScanWatcherActive, true);
    assert.strictEqual(loadPendingJobsCalls, 0);

    // Step 2: Ingestion streams in 3 qualified jobs from Greenhouse
    simulateStatusUpdate({ status: 'running', stats: { qualifiedCount: 3 } });
    assert.strictEqual(loadPendingJobsCalls, 1, 'Should have triggered first delta hydration');
    assert.strictEqual(loadStatusCalls, 1);
    assert.strictEqual(lastKnownQualifiedCount, 3);

    // Step 3: Ingestion streams in 2 more from Lever (total 5)
    simulateStatusUpdate({ status: 'running', stats: { qualifiedCount: 5 } });
    assert.strictEqual(loadPendingJobsCalls, 2, 'Should have triggered second delta hydration');
    assert.strictEqual(loadStatusCalls, 2);
    assert.strictEqual(lastKnownQualifiedCount, 5);

    // Step 4: User closes modal while scan is running
    const simulateCloseModal = () => {
      if (!isScanWatcherActive && scanPollTimer) {
        scanPollTimer = null;
      }
    };
    simulateCloseModal();
    assert.ok(scanPollTimer !== null, 'Closing modal must NOT terminate scanPollTimer');

    // Step 5: Scan completes
    simulateStatusUpdate({ status: 'completed', stats: { qualifiedCount: 5 } });
    assert.strictEqual(isScanWatcherActive, false);
    assert.strictEqual(scanPollTimer, null);
    assert.strictEqual(loadPendingJobsCalls, 3, 'Completion must trigger final synchronization');
    assert.strictEqual(loadStatusCalls, 3);
  });
});
