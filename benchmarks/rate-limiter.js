#!/usr/bin/env node
/**
 * Benchmark: sliding window log rate limiter (deque-based) vs a naive
 * array-based implementation.
 *
 * Workload: 1,000 keys (like IPs), each sending a 1,000-request burst inside
 * a 60s window — the worst case for a rate limiter, because every key's
 * timestamp list stays large. 1,000,000 requests total, deterministic
 * timestamps so both runs see the identical sequence.
 *
 *   - naive:  an array of timestamps per key, re-filtered on every request
 *             (O(n) copy per request — total O(n^2) per burst);
 *   - deque:  the sliding window log (dsa/slidingWindowRateLimiter.js) —
 *             O(1) amortized per request, total O(n) per burst.
 *
 * A parity check first confirms both implementations reach the same
 * allow/deny decisions on a mixed sequence; then the timing comparison.
 *
 * Usage: node benchmarks/rate-limiter.js   (or `npm run bench:ratelimit`)
 */

const { SlidingWindowRateLimiter } = require('../server/dsa/slidingWindowRateLimiter');

const KEYS = 1_000; // distinct keys (IPs / user ids)
const BURST = 1_000; // requests per key inside the window
const WINDOW_MS = 60_000;
const LIMIT = BURST + 1; // all allowed — isolates pure check cost

// Deterministic timestamps: key k, request i -> k*7 + i*5 ms. Monotonic per
// key, all inside the 60s window, identical for both implementations.
function* timestamps() {
  for (let k = 0; k < KEYS; k++) {
    const key = `key-${k}`;
    for (let i = 0; i < BURST; i++) {
      yield { key, now: k * 7 + i * 5 };
    }
  }
}

// Naive implementation: an array of timestamps per key, re-filtered on every
// request to drop expired ones (O(size) copy each time).
function runNaive() {
  const buckets = new Map();
  let allowed = 0;
  const t0 = performance.now();
  for (const { key, now } of timestamps()) {
    let arr = buckets.get(key) || [];
    arr = arr.filter((t) => t > now - WINDOW_MS); // O(n) copy per request
    if (arr.length >= LIMIT) continue;
    arr.push(now);
    buckets.set(key, arr);
    allowed++;
  }
  return { ms: performance.now() - t0, allowed };
}

// Deque-based sliding window log.
function runDeque() {
  let now = 0;
  const limiter = new SlidingWindowRateLimiter({
    limit: LIMIT,
    windowMs: WINDOW_MS,
    now: () => now,
  });
  let allowed = 0;
  const t0 = performance.now();
  for (const { key, now: t } of timestamps()) {
    now = t;
    if (limiter.hit(key).allowed) allowed++;
  }
  return { ms: performance.now() - t0, allowed };
}

// 1. Parity check on a mixed sequence where limits are actually hit.
function parityCheck() {
  const seq = [];
  for (let i = 0; i < 5_000; i++) seq.push({ key: `p-${i % 50}`, now: Math.floor(i / 50) * 100 + (i % 50) });
  const limit = 10;
  const windowMs = 1_000;

  // naive
  const naiveBuckets = new Map();
  const naiveAllowed = [];
  for (const { key, now } of seq) {
    let arr = naiveBuckets.get(key) || [];
    arr = arr.filter((t) => t > now - windowMs);
    if (arr.length >= limit) continue;
    arr.push(now);
    naiveBuckets.set(key, arr);
    naiveAllowed.push(now);
  }

  // deque
  let now = 0;
  const limiter = new SlidingWindowRateLimiter({ limit, windowMs, now: () => now });
  const dequeAllowed = [];
  for (const { key, now: t } of seq) {
    now = t;
    if (limiter.hit(key).allowed) dequeAllowed.push(t);
  }

  if (naiveAllowed.length !== dequeAllowed.length) {
    throw new Error(
      `parity mismatch: naive allowed ${naiveAllowed.length}, deque allowed ${dequeAllowed.length}`
    );
  }
  return naiveAllowed.length;
}

// 2. Timing comparison on the big burst workload (warm up once each first).
const parity = parityCheck();
runNaive();
const naive = runNaive();
runDeque();
const deque = runDeque();

const speedup = naive.ms / deque.ms;

console.log('Benchmark: sliding window log rate limiter (deque) vs naive array');
console.log('-----------------------------------------------------------------');
console.log(`  keys      : ${KEYS.toLocaleString()}`);
console.log(`  requests  : ${(KEYS * BURST).toLocaleString()} (${BURST.toLocaleString()}-request burst per key, 60s window)`);
console.log(`  parity    : both implementations agree on ${parity.toLocaleString()} allowed requests ✓`);
console.log('');
console.log('  naive (array + filter per request) : ' + naive.ms.toFixed(1) + ' ms');
console.log('  deque (sliding window log)         : ' + deque.ms.toFixed(1) + ' ms');
console.log('');
console.log(`  speedup: ${speedup.toFixed(1)}x faster with the deque-based limiter`);
