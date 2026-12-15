#!/usr/bin/env node
/**
 * Benchmark: duplicate-customer clustering, union-find vs the naive scan.
 *
 * The admin endpoint /api/admin/duplicates groups customers that share a
 * phone number or email. The live implementation uses Union-Find with path
 * compression (near-O(1) unions, O(n α(n)) total). The naive approach is the
 * one people reach for first: check every pair of customers for a shared
 * attribute — O(n²) pairwise comparisons.
 *
 * Workload: 10,000 synthetic customers; phones drawn from a pool of 3,000
 * and emails from a pool of 4,000, so clusters form naturally. Parity check
 * first: both must produce identical clusters (same sorted cluster sizes),
 * then we time them.
 *
 * Usage: node benchmarks/union-find.js   (or `npm run bench:unionfind`)
 */

const { UnionFind } = require('../server/utils/dsa');

const N = 10_000;
const PHONE_POOL = 3_000;
const EMAIL_POOL = 4_000;

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- data: N customers, each with a phone and an email ---
const rng = mulberry32(99);
const customers = Array.from({ length: N }, () => ({
  phone: `9${String(Math.floor(rng() * PHONE_POOL)).padStart(9, '0')}`,
  email: `user${Math.floor(rng() * EMAIL_POOL)}@bank.com`,
}));

// --- implementations ---
// Union-find, mirroring the live endpoint: link each customer to the first
// owner of the same phone / email.
function unionFindClusters(customers) {
  const uf = new UnionFind(customers.length);
  const phoneOwner = new Map();
  const emailOwner = new Map();
  for (let i = 0; i < customers.length; i++) {
    const c = customers[i];
    if (phoneOwner.has(c.phone)) uf.union(phoneOwner.get(c.phone), i);
    else phoneOwner.set(c.phone, i);
    if (emailOwner.has(c.email)) uf.union(emailOwner.get(c.email), i);
    else emailOwner.set(c.email, i);
  }
  return uf.clusters(2).map((g) => g.length).sort((a, b) => a - b);
}

// Naive: every pair of customers compared for a shared attribute.
function naiveClusters(customers) {
  const uf = new UnionFind(customers.length);
  for (let i = 0; i < customers.length; i++) {
    for (let j = i + 1; j < customers.length; j++) {
      if (customers[i].phone === customers[j].phone || customers[i].email === customers[j].email) {
        uf.union(i, j);
      }
    }
  }
  return uf.clusters(2).map((g) => g.length).sort((a, b) => a - b);
}

function time(fn, warmup) {
  warmup();
  const t0 = performance.now();
  const result = fn();
  return { ms: performance.now() - t0, result };
}

function main() {
  // Parity — identical cluster size distribution on both paths.
  const ufResult = unionFindClusters(customers);
  const naiveResult = naiveClusters(customers);
  const parityOk = JSON.stringify(ufResult) === JSON.stringify(naiveResult);

  const ufRun = time(() => unionFindClusters(customers), () => unionFindClusters(customers.slice(0, 100)));
  const naiveRun = time(() => naiveClusters(customers), () => naiveClusters(customers.slice(0, 100)));

  const clusters = ufResult.length;
  const dupCustomers = ufResult.reduce((a, b) => a + b, 0);

  console.log('Benchmark: duplicate-customer clustering (union-find vs naive pair scan)');
  console.log('--------------------------------------------------------------------------');
  console.log(`  customers        : ${N.toLocaleString()}`);
  console.log(`  clusters (>= 2)  : ${clusters.toLocaleString()} (${dupCustomers.toLocaleString()} customers involved)`);
  console.log(`  parity           : ${parityOk ? 'identical clusters on both paths ✓' : 'MISMATCH ✗'}`);
  console.log('');
  console.log(`  union-find (O(n α(n))) : ${ufRun.ms.toFixed(1)} ms`);
  console.log(`  naive pair scan (O(n²)) : ${naiveRun.ms.toFixed(1)} ms`);
  console.log(`  speedup: ${(naiveRun.ms / ufRun.ms).toFixed(0)}x`);
}

main();
