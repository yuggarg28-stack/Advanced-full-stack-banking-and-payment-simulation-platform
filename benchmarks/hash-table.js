#!/usr/bin/env node
/**
 * Benchmark: custom hash table vs linear scan vs MongoDB's own index.
 *
 * Same lookup workload (find a customer by email) three ways:
 *   1. linear scan  — O(n) per lookup, no index at all;
 *   2. custom hash table (dsa/hashTable.js) — O(1) average;
 *   3. MongoDB index — a real unique index on email, timed via findOne.
 *
 * Deterministic keys/emails. The MongoDB section uses a temporary collection
 * and drops it afterwards; it is skipped (with a note) if MongoDB is down.
 *
 * Usage: node benchmarks/hash-table.js   (or `npm run bench:hashtable`)
 */

const { HashTable } = require('../server/dsa/hashTable');

const DB_SIZE = 100_000;
const LOOKUPS = 100_000; // for scan + hash table
const MONGO_LOOKUPS = 5_000; // findOne is slower; fewer to keep runtime sane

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

// 1. Data: an array of "customers" (like a collection scan would see them).
const customers = [];
for (let i = 0; i < DB_SIZE; i++) {
  customers.push({ _id: `id-${i}`, email: `user-${i}@bank.com`, name: `User ${i}` });
}

// 2. Lookup workload: random emails that all exist.
const rand = mulberry32(7);
const emails = [];
for (let i = 0; i < LOOKUPS; i++) emails.push(`user-${Math.floor(rand() * DB_SIZE)}@bank.com`);

// 3. Linear scan.
function runScan() {
  const t0 = performance.now();
  let found = 0;
  for (const email of emails) {
    for (let i = 0; i < customers.length; i++) {
      if (customers[i].email === email) {
        found++;
        break;
      }
    }
  }
  return { ms: performance.now() - t0, found };
}

// 4. Custom hash table.
function runHashTable() {
  const table = new HashTable();
  for (const c of customers) table.put(c.email, c);
  let found = 0;
  const t0 = performance.now();
  for (const email of emails) {
    if (table.get(email)) found++;
  }
  return { ms: performance.now() - t0, found, size: table.size, load: table.load };
}

// 5. MongoDB's own index (real, on a temp collection).
async function runMongo() {
  const mongoose = require('mongoose');
  await mongoose.connect('mongodb://127.0.0.1:27017/bank-system', { serverSelectionTimeoutMS: 3000 });
  const coll = mongoose.connection.collection('bench_customers');
  await coll.drop().catch(() => {});
  await coll.createIndex({ email: 1 }, { unique: true });
  await coll.insertMany(customers.map((c) => ({ email: c.email, name: c.name })), { ordered: false });

  const sample = [];
  for (let i = 0; i < MONGO_LOOKUPS; i++) {
    sample.push(`user-${Math.floor(rand() * DB_SIZE)}@bank.com`);
  }
  const t0 = performance.now();
  for (const email of sample) await coll.findOne({ email });
  const ms = performance.now() - t0;

  await coll.drop();
  await mongoose.disconnect();
  return { ms, lookups: sample.length };
}

async function main() {
  runScan(); // warm up JIT
  const scan = runScan();
  runHashTable();
  const hash = runHashTable();

  console.log('Benchmark: custom hash table vs linear scan vs MongoDB index');
  console.log('----------------------------------------------------------------');
  console.log(`  records  : ${DB_SIZE.toLocaleString()} customers`);
  console.log(`  lookups  : ${LOOKUPS.toLocaleString()} by email (${MONGO_LOOKUPS.toLocaleString()} for MongoDB)`);
  console.log('');
  console.log(
    `  linear scan   : ${scan.ms.toFixed(1)} ms (${((scan.ms * 1e6) / LOOKUPS).toFixed(0)} ns/lookup)`
  );
  console.log(
    `  hash table    : ${hash.ms.toFixed(1)} ms (${((hash.ms * 1e6) / LOOKUPS).toFixed(0)} ns/lookup, size ${hash.size.toLocaleString()}, load ${hash.load.toFixed(2)})`
  );
  console.log(`  hash vs scan  : ${(scan.ms / hash.ms).toFixed(0)}x faster`);
  console.log('');

  try {
    const mongo = await runMongo();
    console.log(`  MongoDB index : ${mongo.ms.toFixed(1)} ms (${((mongo.ms * 1e6) / mongo.lookups).toFixed(0)} ns/lookup, ${mongo.lookups.toLocaleString()} findOne calls)`);
    console.log(`  hash vs mongo : ${(mongo.ms / (hash.ms * (mongo.lookups / LOOKUPS))).toFixed(1)}x faster per lookup (in-process vs network round trip)`);
  } catch (e) {
    console.log('  MongoDB index : skipped — MongoDB not reachable (' + e.message + ')');
  }
  console.log('');
  console.log('  takeaway: the custom table beats the O(n) scan outright; MongoDB\'s');
  console.log('  B-tree index is the same idea done properly (O(log n), durable,');
  console.log('  multi-process) — this structure exists to demonstrate the tradeoff.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
