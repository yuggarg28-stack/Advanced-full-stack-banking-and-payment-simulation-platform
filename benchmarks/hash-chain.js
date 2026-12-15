#!/usr/bin/env node
/**
 * Benchmark: hash-chained ledger (server/dsa/hashChain.js).
 *
 * Measures three things on a 100,000-entry chain:
 *   1. append cost   — SHA-256 chaining vs a plain array push (the array is
 *                      faster but has ZERO integrity guarantees);
 *   2. verify cost   — O(n) full-chain recomputation (one hash per entry);
 *   3. tamper demo   — edit one entry, verify flags exactly that index.
 *
 * Usage: node benchmarks/hash-chain.js   (or `npm run bench:hashchain`)
 */

const { HashChain } = require('../server/dsa/hashChain');

const N = 100_000; // entries in the chain
const TAMPER_AT = 50_000;

// 1. Append: hash chain vs plain array (no integrity).
const chain = new HashChain();
let t0 = performance.now();
for (let i = 0; i < N; i++) chain.append(JSON.stringify({ i, amount: i * 10 }));
const appendChainMs = performance.now() - t0;

const plain = [];
t0 = performance.now();
for (let i = 0; i < N; i++) plain.push({ i, amount: i * 10 });
const appendArrayMs = performance.now() - t0;

// 2. Verify the intact chain (O(n), one SHA-256 per entry).
t0 = performance.now();
const ok = chain.verify();
const verifyMs = performance.now() - t0;

// 3. Tamper with one entry and re-verify.
chain.entries[TAMPER_AT] = {
  ...chain.entries[TAMPER_AT],
  payload: JSON.stringify({ i: TAMPER_AT, amount: 999_999_999 }),
};
t0 = performance.now();
const bad = chain.verify();
const tamperMs = performance.now() - t0;

console.log('Benchmark: hash-chained ledger (append / verify / tamper detection)');
console.log('--------------------------------------------------------------------');
console.log(`  entries      : ${N.toLocaleString()}`);
console.log(`  append chain : ${appendChainMs.toFixed(1)} ms  (${((appendChainMs * 1e6) / N).toFixed(0)} ns/entry, with integrity)`);
console.log(`  append array : ${appendArrayMs.toFixed(1)} ms  (${((appendArrayMs * 1e6) / N).toFixed(0)} ns/entry, no integrity)`);
console.log(`  verify chain : ${verifyMs.toFixed(1)} ms  (intact chain, ${ok.checked.toLocaleString()} hashes recomputed, valid=${ok.valid})`);
console.log(`  tamper demo  : entry #${TAMPER_AT.toLocaleString()} edited -> verify flagged index ${bad.tamperedIndex} in ${tamperMs.toFixed(1)} ms (valid=${bad.valid})`);
console.log('');
console.log('  takeaway: hashing costs ~' + Math.round((appendChainMs / appendArrayMs) * 10) / 10 + 'x a bare array push,');
console.log('  and buys tamper-evidence a plain array cannot provide at all.');
