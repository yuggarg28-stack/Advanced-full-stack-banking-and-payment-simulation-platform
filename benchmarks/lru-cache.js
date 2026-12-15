#!/usr/bin/env node
/**
 * Benchmark: LRU cache vs no cache on account balance reads.
 *
 * Simulates a realistic "hot" read workload against a collection of accounts:
 *   - no cache: every read pays a database fetch;
 *   - LRU:      hot accounts stay resident (O(1) per hit); only misses pay a
 *               database fetch, which then populates the cache.
 *
 * Workload: 90% of reads hit a 1,000-key hot set with Zipf skew (a few
 * accounts dominate — the real shape of hot data); 10% hit cold keys. Cache
 * capacity (2,000) holds the hot set plus headroom, as caches are sized in
 * practice. All randomness is seeded, so numbers are reproducible.
 *
 * A "database fetch" is simulated as a fixed-cost scan (constant window,
 * modelling an indexed query / network round trip, whose cost is dominated by
 * the trip, not the scan). That keeps per-fetch cost identical in both runs,
 * so the wall-clock ratio is exactly the ratio of fetches performed.
 *
 * Usage: node benchmarks/lru-cache.js   (or `npm run bench:lru`)
 */

const { LRUCache } = require('../server/dsa/lruCache');

const DB_SIZE = 100_000; // "accounts" in the simulated database
const HOT_SIZE = 1_000; // the hot working set
const CAPACITY = 2_000; // cache size = hot set + headroom
const READS = 100_000; // lookups performed
const HOT_RATIO = 0.9; // share of reads hitting the hot set
const FETCH_SCAN = 5_000; // fixed cost of one simulated DB fetch

// Deterministic PRNG (mulberry32) so runs are reproducible.
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Zipf sampler over [0, n): rank i has weight (i+1)^-alpha — skewed access,
// where a handful of keys receive most of the traffic.
function makeZipf(n, alpha, rand) {
  const weights = [];
  let total = 0;
  for (let i = 1; i <= n; i++) {
    const w = Math.pow(i, -alpha);
    weights.push(w);
    total += w;
  }
  const cdf = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += weights[i] / total;
    cdf.push(acc);
  }
  return () => {
    const u = rand();
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] < u) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
}

// 1. Build the simulated "database": an array of account records.
const db = [];
for (let i = 0; i < DB_SIZE; i++) {
  db.push({ id: `acc-${i}`, balance: 1000 + i });
}

// 2. Build the read workload: 90% hot (Zipf-skewed), 10% cold.
const rand = mulberry32(42);
const hotSampler = makeZipf(HOT_SIZE, 1.0, rand);
const workload = [];
for (let i = 0; i < READS; i++) {
  if (rand() < HOT_RATIO) {
    workload.push(`acc-${hotSampler()}`); // hot key, skewed
  } else {
    workload.push(`acc-${HOT_SIZE + Math.floor(rand() * (DB_SIZE - HOT_SIZE))}`); // cold key
  }
}

// 3. A simulated DB fetch: constant cost per call, whichever row you ask
//    for — like an indexed query / network round trip, whose cost is
//    dominated by the trip, not by where the row happens to sit.
function dbFetch(db, id) {
  let found = db[0];
  for (let i = 0; i < FETCH_SCAN; i++) {
    const rec = db[i];
    if (rec.id === id) found = rec;
  }
  return found;
}

// 4. Baseline: no cache — every read is a DB fetch.
function runNaive() {
  const t0 = performance.now();
  for (const id of workload) {
    dbFetch(db, id);
  }
  return { ms: performance.now() - t0, fetches: workload.length };
}

// 5. LRU: cache in front of the same fetch.
function runLRU() {
  const cache = new LRUCache({ capacity: CAPACITY });
  let hits = 0;
  let misses = 0;
  const t0 = performance.now();
  for (const id of workload) {
    const account = cache.get(id);
    if (account === undefined) {
      misses++;
      cache.put(id, dbFetch(db, id));
    } else {
      hits++;
    }
  }
  return { ms: performance.now() - t0, hits, misses };
}

// Warm up both paths once so JIT state is comparable, then measure.
runNaive();
const naive = runNaive();
runLRU();
const lru = runLRU();

const total = lru.hits + lru.misses;
const hitRate = (lru.hits / total) * 100;
const fetchesAvoided = naive.fetches - lru.misses;
const speedup = naive.ms / lru.ms;

console.log('Benchmark: LRU cache vs no cache (account balance reads)');
console.log('---------------------------------------------------------');
console.log(`  database size : ${DB_SIZE.toLocaleString()} accounts`);
console.log(`  hot set       : ${HOT_SIZE.toLocaleString()} accounts (Zipf-skewed)`);
console.log(`  cache size    : ${CAPACITY.toLocaleString()} entries`);
console.log(`  reads         : ${READS.toLocaleString()} (${(HOT_RATIO * 100).toFixed(0)}% hot / ${((1 - HOT_RATIO) * 100).toFixed(0)}% cold)`);
console.log('');
console.log('  no cache : every read pays a DB fetch');
console.log(`             ${naive.fetches.toLocaleString()} fetches -> ${naive.ms.toFixed(1)} ms`);
console.log('  LRU cache: hot reads served in O(1) from memory');
console.log(
  `             ${lru.hits.toLocaleString()} hits (${hitRate.toFixed(1)}%) + ${lru.misses.toLocaleString()} fetches -> ${lru.ms.toFixed(1)} ms`
);
console.log('');
console.log(`  DB fetches avoided: ${fetchesAvoided.toLocaleString()} of ${naive.fetches.toLocaleString()} (${((fetchesAvoided / naive.fetches) * 100).toFixed(1)}%)`);
console.log(`  speedup: ${speedup.toFixed(1)}x faster with the LRU cache`);
