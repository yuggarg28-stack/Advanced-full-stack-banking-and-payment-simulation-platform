#!/usr/bin/env node
/**
 * Benchmark: top-K selection three ways.
 *
 * The admin endpoint /api/admin/top-loans answers "which loans have the
 * biggest outstanding balances" with a size-K min-heap (O(n log k)). The
 * obvious alternatives: sort everything then slice (O(n log n)) and the
 * most naive approach — scan-and-swap the max K times (O(n·k)).
 *
 * Workload: 100,000 values, k = 100. Parity check first: all three paths
 * must return the exact same sorted list, then we time them.
 *
 * Usage: node benchmarks/heap.js   (or `npm run bench:heap`)
 */

const { topK } = require('../server/utils/dsa');

const N = 100_000;
const K = 100;

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- data: 100k loan balances ---
const rng = mulberry32(7);
const balances = Array.from({ length: N }, () => Math.floor(rng() * 10_000_000));

// --- implementations ---
function sortSlice(arr, k) {
  return arr.slice().sort((a, b) => b - a).slice(0, k);
}

function scanSwap(arr, k) {
  const a = arr.slice();
  const out = [];
  for (let i = 0; i < k; i++) {
    let maxIdx = i;
    for (let j = i + 1; j < a.length; j++) {
      if (a[j] > a[maxIdx]) maxIdx = j;
    }
    [a[i], a[maxIdx]] = [a[maxIdx], a[i]];
    out.push(a[i]);
  }
  return out;
}

function time(fn, warmup) {
  warmup();
  const t0 = performance.now();
  const result = fn();
  return { ms: performance.now() - t0, result };
}

// Runs one workload at a given k: parity check, then timing on all three.
function workload(k) {
  const heapTop = topK(balances, k);
  const sortTop = sortSlice(balances, k);
  const naiveTop = scanSwap(balances, k);
  const parityOk =
    JSON.stringify(heapTop) === JSON.stringify(sortTop) &&
    JSON.stringify(heapTop) === JSON.stringify(naiveTop);

  const heapRun = time(() => topK(balances, k), () => topK(balances, 5));
  const sortRun = time(() => sortSlice(balances, k), () => sortSlice(balances, 5));
  const naiveRun = time(() => scanSwap(balances, k), () => scanSwap(balances, 5));

  return { parityOk, heapRun, sortRun, naiveRun };
}

function main() {
  // Small k — the everyday "top 10 loans" case.
  const small = workload(100);
  // Large k — where O(n·k) stops being a rounding error.
  const large = workload(5_000);

  console.log('Benchmark: top-K selection (min-heap vs sort vs naive scan)');
  console.log('------------------------------------------------------------');
  console.log(`  values: ${N.toLocaleString()} random balances`);
  console.log('');
  console.log(`  k = 100 (the everyday top-loans case)`);
  console.log(`    parity : ${small.parityOk ? 'identical top-K on all 3 paths ✓' : 'MISMATCH ✗'}`);
  console.log(`    heap   (O(n log k)) : ${small.heapRun.ms.toFixed(1)} ms`);
  console.log(`    sort   (O(n log n)) : ${small.sortRun.ms.toFixed(1)} ms`);
  console.log(`    naive  (O(n·k))     : ${small.naiveRun.ms.toFixed(1)} ms`);
  console.log(`    heap vs sort : ${(small.sortRun.ms / small.heapRun.ms).toFixed(1)}x faster`);
  console.log(`    heap vs naive: ${(small.naiveRun.ms / small.heapRun.ms).toFixed(1)}x faster`);
  console.log('');
  console.log(`  k = 5,000 (big K — naive degrades to O(n·k))`);
  console.log(`    parity : ${large.parityOk ? 'identical top-K on all 3 paths ✓' : 'MISMATCH ✗'}`);
  console.log(`    heap   (O(n log k)) : ${large.heapRun.ms.toFixed(1)} ms`);
  console.log(`    sort   (O(n log n)) : ${large.sortRun.ms.toFixed(1)} ms`);
  console.log(`    naive  (O(n·k))     : ${large.naiveRun.ms.toFixed(1)} ms`);
  console.log(`    heap vs sort : ${(large.sortRun.ms / large.heapRun.ms).toFixed(1)}x faster`);
  console.log(`    heap vs naive: ${(large.naiveRun.ms / large.heapRun.ms).toFixed(1)}x faster`);
}

main();
