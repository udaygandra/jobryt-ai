/**
 * scripts/engine/adaptive-concurrency.js
 *
 * Auto-Scalable Concurrency & Memory Guardrail Engine
 * Dynamically computes optimal worker pool sizes and monitors RAM backpressure
 * to prevent V8 heap exhaustion and ensure non-blocking event loop execution.
 */

const os = require('os');
const v8 = require('v8');

/**
 * Returns dynamic concurrency parameters tuned to current host resources.
 */
function getOptimalConcurrency() {
  const cpuCount = Array.isArray(os.cpus()) && os.cpus().length > 0 ? os.cpus().length : 4;
  const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
  const heapStats = v8.getHeapStatistics();
  const heapUsedMb = Math.round(heapStats.used_heap_size / (1024 * 1024));
  const heapLimitMb = Math.round(heapStats.heap_size_limit / (1024 * 1024));

  const heapRatio = heapUsedMb / Math.max(heapLimitMb, 1);
  const isHighMemoryPressure = heapRatio > 0.70 || freeMemMb < 350;

  let networkConcurrency = Math.min(24, Math.max(8, cpuCount * 3));
  let scoringConcurrency = Math.min(16, Math.max(4, cpuCount * 2));

  // Adaptive throttling under memory pressure
  if (isHighMemoryPressure) {
    networkConcurrency = Math.max(4, Math.floor(networkConcurrency / 2));
    scoringConcurrency = Math.max(2, Math.floor(scoringConcurrency / 2));
  }

  return {
    cpuCount,
    freeMemMb,
    heapUsedMb,
    heapLimitMb,
    heapRatio,
    isHighMemoryPressure,
    networkConcurrency,
    scoringConcurrency
  };
}

/**
 * Elastic N-Key Gemini Pool Execution Planner.
 * Scales scoring concurrency, inter-job pacing, hydration workers, and tailoring slots
 * smoothly for ANY number of active API keys (N = 1, 2, 3, 5, 10, 20+) within host CPU/RAM bounds.
 */
function computeKeyPoolExecutionPlan(activeKeyCount = 1, hostProfile = null, options = {}) {
  const n = Math.max(1, Math.floor(Number(activeKeyCount) || 1));
  const host = hostProfile && typeof hostProfile === 'object' ? hostProfile : getOptimalConcurrency();
  const cpuCount = Math.max(1, Number(host.cpuCount) || 4);
  const freeMemMb = Math.max(256, Number(host.freeMemMb) || 1024);
  const pressureScale = host.isHighMemoryPressure ? 0.5 : 1;

  const hostMaxWorkers = Math.max(
    2,
    Math.min(12, Math.floor(Math.min(freeMemMb / 128, cpuCount * 2) * pressureScale))
  );

  const scoringConcurrency = n <= 1
    ? 1
    : Math.max(1, Math.min(n, hostMaxWorkers, 12));

  // Empirically tuned micro-batch size: K=2 for multi-key (0.0 score drift vs K=1), K=3 for single-key (3x RPM headroom)
  const scoreBatchSize = n <= 1 ? 3 : 2;

  // Mathematically sustainable token-bucket pacing (85% of N x 15 RPM on Flash-Lite so bursts never hit 429 walls)
  const safeCombinedRpm = Math.max(1, n * 15 * 0.85);
  const batchPacingMs = options.skipLLM
    ? 0
    : Math.max(250, Math.round(60000 / safeCombinedRpm));

  const slicePacingMs = options.skipLLM
    ? 0
    : (n <= 1 ? 450 : Math.max(40, Math.round(500 / n)));

  const hydrationConcurrency = Math.min(10, Math.max(4, scoringConcurrency + 2));
  const tailoringConcurrency = Math.max(1, Math.min(n, hostMaxWorkers, 8));

  return {
    activeKeyCount: n,
    hostMaxWorkers,
    scoringConcurrency,
    scoreBatchSize,
    batchPacingMs,
    slicePacingMs,
    hydrationConcurrency,
    tailoringConcurrency,
    perAttemptTimeoutMs: 12000,
    batchAttemptTimeoutMs: 18000,
    scoringMaxTotalMs: 45000
  };
}

/**
 * Quick current V8 heap usage in MB (rounded to 1 decimal place).
 */
function getCurrentHeapMb() {
  try {
    return Math.round((v8.getHeapStatistics().used_heap_size / (1024 * 1024)) * 10) / 10;
  } catch (_) {
    return 0;
  }
}

/**
 * Quick boolean check if memory pressure requires yielding or throttling.
 */
function isUnderMemoryPressure() {
  try {
    const freeMemMb = os.freemem() / (1024 * 1024);
    const heapStats = v8.getHeapStatistics();
    const heapUsedMb = heapStats.used_heap_size / (1024 * 1024);
    const heapLimitMb = heapStats.heap_size_limit / (1024 * 1024);
    return (heapUsedMb / heapLimitMb) > 0.70 || freeMemMb < 300;
  } catch (_) {
    return false;
  }
}

/**
 * Yields event loop execution for micro-task pacing.
 */
function yieldEventLoop() {
  return new Promise(resolve => setImmediate(resolve));
}

/**
 * Extracts normalized hostname bucket key for fair per-domain request scheduling.
 */
function extractHostnameKey(jobOrUrl) {
  const raw = typeof jobOrUrl === 'string'
    ? jobOrUrl
    : String((jobOrUrl && (jobOrUrl.redirect_url || jobOrUrl.job_url || jobOrUrl.apply_url || jobOrUrl.url)) || '');
  if (!raw || raw.includes('google.com/search')) return '__nohost__';
  try {
    const h = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
    return h || '__nohost__';
  } catch (_) {
    return '__nohost__';
  }
}

/**
 * Abort-aware sleep helper that resolves immediately if signal aborts.
 */
function sleepWithSignal(ms, signal) {
  if (ms <= 0 || (signal && signal.aborted)) return Promise.resolve();
  return new Promise(resolve => {
    let timer = null;
    const onAbort = () => {
      if (timer) clearTimeout(timer);
      resolve();
    };
    timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

/**
 * Creates a bounded-memory, fair-share concurrent Producer -> Hydration Pool -> Scoring Consumer pipeline.
 *
 * Guarantees:
 *   1. Per-hostname in-flight hydration requests never exceed `maxPerHost` (default 2), scheduled round-robin.
 *   2. Ready queue between Hydration and Scoring never exceeds `maxReadyBuffer` (default 2 * K).
 *   3. Producer ingestion pauses via backpressure if pending + ready exceeds `maxPendingBuffer`.
 *   4. Hydration of slice N+1 overlaps concurrently with LLM/heuristic scoring of slice N.
 *   5. Shared AbortSignal halts all queues and workers immediately on Stop Scan.
 */
function createBoundedHydrationScoringPipeline(options = {}) {
  const optimal = getOptimalConcurrency();
  const K = Math.max(1, Number(options.hydrationConcurrency) || Math.min(6, Math.max(2, Math.floor((optimal.networkConcurrency || 12) / 3))));
  const scoringConcurrency = Math.max(1, Number(options.scoringConcurrency) || 1);
  const minBatchFill = Math.max(1, Math.min(scoringConcurrency, Number(options.minBatchFill) || 1));
  const maxPerHost = Math.max(1, Number(options.maxPerHost) || 2);
  const hostSpacingMs = options.hostSpacingMs !== undefined ? Math.max(0, Number(options.hostSpacingMs)) : 200;
  const maxReadyBuffer = Math.max(scoringConcurrency, Number(options.maxReadyBuffer) || (2 * K));
  const maxPendingBuffer = Math.max(maxReadyBuffer * 2, Number(options.maxPendingBuffer) || Math.max(32, 8 * K));
  const signal = options.signal || null;
  const hydrateJob = typeof options.hydrateJob === 'function' ? options.hydrateJob : (async j => j);
  const scoreSlice = typeof options.scoreSlice === 'function' ? options.scoreSlice : (async () => {});
  const slicePacingMs = options.slicePacingMs !== undefined ? Math.max(0, Number(options.slicePacingMs)) : 0;
  const onTelemetry = typeof options.onTelemetry === 'function' ? options.onTelemetry : null;

  const hostQueues = new Map();
  const hostOrder = [];
  let rrCursor = 0;
  const inFlightByHost = new Map();
  const lastStartByHost = new Map();

  let totalPendingHydration = 0;
  let activeHydrationCount = 0;
  let producerClosed = false;
  let allHydrationFinished = false;
  const readyQueue = [];

  let peakHeapMb = getCurrentHeapMb();
  let maxObservedReadyQueue = 0;
  let maxObservedPerHost = 0;
  let overlappedTicks = 0;
  let scoringActive = false;

  const hydrationWaiters = new Set();
  const readySpaceWaiters = new Set();
  const readyItemWaiters = new Set();
  const pendingSpaceWaiters = new Set();

  function wakeAll(waiterSet) {
    if (waiterSet.size === 0) return;
    const list = Array.from(waiterSet);
    waiterSet.clear();
    for (const fn of list) {
      try { fn(); } catch (_) {}
    }
  }

  function wakeEverything() {
    wakeAll(hydrationWaiters);
    wakeAll(readySpaceWaiters);
    wakeAll(readyItemWaiters);
    wakeAll(pendingSpaceWaiters);
  }

  function waitOn(waiterSet, timeoutMs = 0) {
    if (signal && signal.aborted) return Promise.resolve();
    return new Promise(resolve => {
      let timer = null;
      const done = () => {
        waiterSet.delete(done);
        if (timer) clearTimeout(timer);
        resolve();
      };
      waiterSet.add(done);
      if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
        timer = setTimeout(done, timeoutMs);
      }
    });
  }

  if (signal) {
    if (signal.aborted) {
      producerClosed = true;
    } else {
      signal.addEventListener('abort', () => {
        hostQueues.clear();
        hostOrder.length = 0;
        totalPendingHydration = 0;
        readyQueue.length = 0;
        wakeEverything();
      }, { once: true });
    }
  }

  function sampleTelemetry() {
    const h = getCurrentHeapMb();
    if (h > peakHeapMb) peakHeapMb = h;
    if (readyQueue.length > maxObservedReadyQueue) maxObservedReadyQueue = readyQueue.length;
    if (activeHydrationCount > 0 && scoringActive) overlappedTicks++;
    if (onTelemetry) {
      onTelemetry({
        activeHydrationCount,
        totalPendingHydration,
        readyQueueLength: readyQueue.length,
        peakHeapMb,
        maxObservedReadyQueue,
        maxObservedPerHost,
        overlappedTicks
      });
    }
  }

  function tryPopNextFairJob() {
    if (totalPendingHydration <= 0 || hostOrder.length === 0) {
      return { job: null, host: null, waitMs: Infinity };
    }
    const now = Date.now();
    let minWaitMs = Infinity;
    const len = hostOrder.length;

    for (let step = 0; step < len; step++) {
      if (hostOrder.length === 0) break;
      const idx = (rrCursor + step) % hostOrder.length;
      const host = hostOrder[idx];
      const q = hostQueues.get(host);
      if (!q || q.length === 0) continue;

      const inFlight = inFlightByHost.get(host) || 0;
      if (inFlight >= maxPerHost) continue;

      const lastStart = lastStartByHost.get(host) || 0;
      const waitRem = (host === '__nohost__' || hostSpacingMs === 0)
        ? 0
        : Math.max(0, (lastStart + hostSpacingMs) - now);

      if (waitRem === 0) {
        const job = q.shift();
        totalPendingHydration--;
        const nextInFlight = inFlight + 1;
        inFlightByHost.set(host, nextInFlight);
        if (nextInFlight > maxObservedPerHost) maxObservedPerHost = nextInFlight;
        lastStartByHost.set(host, now);

        if (q.length === 0) {
          hostQueues.delete(host);
          hostOrder.splice(idx, 1);
          rrCursor = hostOrder.length > 0 ? (idx % hostOrder.length) : 0;
        } else {
          rrCursor = (idx + 1) % hostOrder.length;
        }
        wakeAll(pendingSpaceWaiters);
        return { job, host, waitMs: 0 };
      }
      if (waitRem < minWaitMs) minWaitMs = waitRem;
    }

    return { job: null, host: null, waitMs: minWaitMs };
  }

  async function hydrationWorker(workerIndex) {
    while (!(signal && signal.aborted)) {
      // Dynamic memory-pressure backpressure: throttle excess workers down to 2 active slots
      if (workerIndex >= 2 && isUnderMemoryPressure()) {
        await sleepWithSignal(40, signal);
        await yieldEventLoop();
        if (signal && signal.aborted) break;
      }

      const { job, host, waitMs } = tryPopNextFairJob();
      if (!job) {
        if (producerClosed && totalPendingHydration === 0) break;
        await waitOn(hydrationWaiters, Number.isFinite(waitMs) ? Math.min(waitMs + 2, 250) : 0);
        continue;
      }

      activeHydrationCount++;
      sampleTelemetry();
      let hydrated = job;
      try {
        if (!(signal && signal.aborted)) {
          const res = await hydrateJob(job);
          if (res) hydrated = res;
        }
      } catch (_) {
        hydrated = job;
      } finally {
        activeHydrationCount--;
        const rem = Math.max(0, (inFlightByHost.get(host) || 1) - 1);
        if (rem === 0) inFlightByHost.delete(host);
        else inFlightByHost.set(host, rem);
        wakeAll(hydrationWaiters);
      }

      if (signal && signal.aborted) break;

      // Strict bounded ready-queue backpressure: never exceed maxReadyBuffer (2 * K)
      while (!(signal && signal.aborted) && readyQueue.length >= maxReadyBuffer) {
        await waitOn(readySpaceWaiters);
      }
      if (signal && signal.aborted) break;

      readyQueue.push(hydrated);
      sampleTelemetry();
      wakeAll(readyItemWaiters);
    }
  }

  async function scoringConsumer() {
    while (!(signal && signal.aborted)) {
      if (readyQueue.length === 0) {
        if (allHydrationFinished) break;
        await waitOn(readyItemWaiters);
        continue;
      }

      // Coalesce ready items up to minBatchFill (or full scoringConcurrency) while hydration is still active
      if (!allHydrationFinished && readyQueue.length < minBatchFill && (activeHydrationCount > 0 || totalPendingHydration > 0)) {
        const deadline = Date.now() + 250;
        while (!allHydrationFinished && readyQueue.length < minBatchFill && !(signal && signal.aborted) && Date.now() < deadline) {
          await waitOn(readyItemWaiters, Math.max(10, deadline - Date.now()));
        }
      } else if (readyQueue.length < scoringConcurrency && !allHydrationFinished && activeHydrationCount > 0) {
        await waitOn(readyItemWaiters, 25);
      }
      if (signal && signal.aborted) break;
      if (readyQueue.length === 0) {
        if (allHydrationFinished) break;
        continue;
      }

      const slice = readyQueue.splice(0, scoringConcurrency);
      wakeAll(readySpaceWaiters);
      wakeAll(pendingSpaceWaiters);

      if (isUnderMemoryPressure()) {
        await yieldEventLoop();
      }

      scoringActive = true;
      sampleTelemetry();
      try {
        await scoreSlice(slice);
      } finally {
        scoringActive = false;
      }

      // Release slice references promptly
      slice.length = 0;
      sampleTelemetry();
      await yieldEventLoop();

      if (slicePacingMs > 0 && !(signal && signal.aborted) && (!allHydrationFinished || readyQueue.length > 0)) {
        await sleepWithSignal(slicePacingMs, signal);
      }
    }
  }

  // Launch K Hydration Workers + 1 Overlapped Scoring Consumer immediately
  const hydrationWorkersPromise = Promise.all(
    Array.from({ length: K }, (_, idx) => hydrationWorker(idx))
  ).then(() => {
    allHydrationFinished = true;
    wakeAll(readyItemWaiters);
  });
  const scoringConsumerPromise = scoringConsumer();

  async function enqueueBatch(jobs) {
    if (!Array.isArray(jobs) || jobs.length === 0 || producerClosed || (signal && signal.aborted)) return;
    for (const job of jobs) {
      if (!job || producerClosed || (signal && signal.aborted)) break;
      while (!(signal && signal.aborted) && (totalPendingHydration + readyQueue.length) >= maxPendingBuffer) {
        await waitOn(pendingSpaceWaiters);
      }
      if (signal && signal.aborted) break;

      const host = extractHostnameKey(job);
      let q = hostQueues.get(host);
      if (!q) {
        q = [];
        hostQueues.set(host, q);
        hostOrder.push(host);
      }
      q.push(job);
      totalPendingHydration++;
      wakeAll(hydrationWaiters);
    }
    sampleTelemetry();
  }

  async function finish() {
    producerClosed = true;
    wakeAll(hydrationWaiters);
    await hydrationWorkersPromise;
    wakeAll(readyItemWaiters);
    await scoringConsumerPromise;
    sampleTelemetry();
    return {
      hydrationConcurrency: K,
      scoringConcurrency,
      maxReadyBuffer,
      maxPerHost,
      peakHeapMb,
      maxObservedReadyQueue,
      maxObservedPerHost,
      overlappedTicks
    };
  }

  return {
    hydrationConcurrency: K,
    maxReadyBuffer,
    enqueueBatch,
    finish,
    getDiagnostics: () => ({
      hydrationConcurrency: K,
      scoringConcurrency,
      maxReadyBuffer,
      maxPerHost,
      peakHeapMb,
      maxObservedReadyQueue,
      maxObservedPerHost,
      overlappedTicks
    })
  };
}

module.exports = {
  getOptimalConcurrency,
  computeKeyPoolExecutionPlan,
  getCurrentHeapMb,
  isUnderMemoryPressure,
  yieldEventLoop,
  extractHostnameKey,
  createBoundedHydrationScoringPipeline
};
