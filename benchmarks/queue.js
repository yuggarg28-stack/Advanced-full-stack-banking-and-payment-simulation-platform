#!/usr/bin/env node
/**
 * Benchmark: ring-buffer queue vs the naive Array.push/shift, plus the
 * per-key SerialQueue used to serialize loan payments.
 *
 *   1. enqueue/dequeue 50,000 items — the ring buffer is O(1) both ends;
 *      Array.shift is O(n) (it moves every remaining element), so the naive
 *      queue degrades quadratically.
 *   2. SerialQueue throughput — 10,000 micro-tasks on one key (strictly
 *      serial) and across 100 keys (parallel).
 *   3. lost-update demo — 2,000 concurrent read-modify-writes: without the
 *      queue most updates are lost; with it, exactly 2,000 land.
 *
 * Usage: node benchmarks/queue.js   (or `npm run bench:queue`)
 */

const { Queue } = require('../server/dsa/queue');
const { SerialQueue } = require('../server/dsa/serialQueue');

const N = 50_000; // items pushed and shifted
const TASKS = 10_000;

// 1. Ring buffer vs Array.push/shift.
function ringBuffer() {
  const q = new Queue();
  const t0 = performance.now();
  for (let i = 0; i < N; i++) q.push(i);
  for (let i = 0; i < N; i++) q.shift();
  return performance.now() - t0;
}

function arrayShift() {
  const arr = [];
  const t0 = performance.now();
  for (let i = 0; i < N; i++) arr.push(i);
  for (let i = 0; i < N; i++) arr.shift();
  return performance.now() - t0;
}

// 2. SerialQueue throughput.
async function throughputOneKey() {
  const sq = new SerialQueue();
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: TASKS }, (_, i) => sq.enqueue('loan-1', async () => i))
  );
  return performance.now() - t0;
}

async function throughputManyKeys() {
  const sq = new SerialQueue();
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: TASKS }, (_, i) => sq.enqueue(`loan-${i % 100}`, async () => i))
  );
  return performance.now() - t0;
}

// 3. Lost-update demo.
async function lostUpdateDemo() {
  const concurrent = async (useQueue) => {
    const sq = new SerialQueue();
    let counter = 0;
    await Promise.all(
      Array.from({ length: 2000 }, () =>
        useQueue
          ? sq.enqueue('account-1', async () => {
              const v = counter;
              await Promise.resolve();
              counter = v + 1;
            })
          : (async () => {
              const v = counter;
              await Promise.resolve();
              counter = v + 1;
            })()
      )
    );
    return counter;
  };
  const naive = await concurrent(false);
  const queued = await concurrent(true);
  return { naive, queued };
}

async function main() {
  ringBuffer();
  const ringMs = ringBuffer();
  arrayShift();
  const shiftMs = arrayShift();
  const t1 = await throughputOneKey();
  const t100 = await throughputManyKeys();
  const { naive, queued } = await lostUpdateDemo();

  console.log('Benchmark: ring-buffer queue + per-key serialization');
  console.log('------------------------------------------------------');
  console.log(`  enqueue+dequeue ${N.toLocaleString()} items`);
  console.log(`    ring buffer (O(1)) : ${ringMs.toFixed(1)} ms`);
  console.log(`    Array.shift (O(n)) : ${shiftMs.toFixed(1)} ms`);
  console.log(`    speedup            : ${(shiftMs / ringMs).toFixed(0)}x`);
  console.log('');
  console.log(`  SerialQueue, ${TASKS.toLocaleString()} micro-tasks:`);
  console.log(`    1 key (serial)     : ${t1.toFixed(1)} ms`);
  console.log(`    100 keys (parallel): ${t100.toFixed(1)} ms`);
  console.log('');
  console.log(`  lost-update demo, 2,000 concurrent increments:`);
  console.log(`    no queue : ${naive} landed (${2000 - naive} updates lost)`);
  console.log(`    queued   : ${queued} landed (every update applied)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
