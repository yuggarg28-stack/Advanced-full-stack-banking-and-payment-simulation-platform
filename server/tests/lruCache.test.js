const test = require('node:test');
const assert = require('node:assert/strict');
const { LRUCache } = require('../dsa/lruCache');

test('get on empty cache returns undefined', () => {
  const c = new LRUCache({ capacity: 2 });
  assert.equal(c.get('a'), undefined);
  assert.equal(c.size, 0);
});

test('put then get returns the value', () => {
  const c = new LRUCache({ capacity: 2 });
  c.put('a', 1);
  c.put('b', 2);
  assert.equal(c.get('a'), 1);
  assert.equal(c.get('b'), 2);
  assert.equal(c.size, 2);
});

test('put on an existing key updates in place without growing', () => {
  const c = new LRUCache({ capacity: 2 });
  c.put('a', 1);
  c.put('a', 42);
  assert.equal(c.get('a'), 42);
  assert.equal(c.size, 1);
});

test('evicts the least-recently-used entry when over capacity', () => {
  const c = new LRUCache({ capacity: 2 });
  c.put('a', 1);
  c.put('b', 2);
  c.put('c', 3); // evicts 'a'
  assert.equal(c.get('a'), undefined);
  assert.equal(c.get('b'), 2);
  assert.equal(c.get('c'), 3);
  assert.equal(c.size, 2);
});

test('get refreshes recency (LRU becomes MRU)', () => {
  const c = new LRUCache({ capacity: 2 });
  c.put('a', 1);
  c.put('b', 2);
  c.get('a'); // 'a' is now MRU, 'b' is LRU
  c.put('c', 3); // evicts 'b'
  assert.equal(c.get('b'), undefined);
  assert.equal(c.get('a'), 1);
  assert.equal(c.get('c'), 3);
});

test('eviction order follows strict LRU across many puts', () => {
  const c = new LRUCache({ capacity: 3 });
  for (let i = 0; i < 10; i++) c.put(`k${i}`, i);
  // Only the last 3 survive: k7, k8, k9
  assert.equal(c.size, 3);
  assert.equal(c.get('k6'), undefined);
  assert.equal(c.get('k7'), 7);
  assert.equal(c.get('k8'), 8);
  assert.equal(c.get('k9'), 9);
});

test('del removes the entry', () => {
  const c = new LRUCache({ capacity: 3 });
  c.put('a', 1);
  c.put('b', 2);
  assert.equal(c.del('a'), true);
  assert.equal(c.del('a'), false);
  assert.equal(c.get('a'), undefined);
  assert.equal(c.size, 1);
});

test('has distinguishes present from missing', () => {
  const c = new LRUCache({ capacity: 2 });
  c.put('a', 1);
  assert.equal(c.has('a'), true);
  assert.equal(c.has('b'), false);
});

test('clear empties the cache', () => {
  const c = new LRUCache({ capacity: 3 });
  c.put('a', 1);
  c.put('b', 2);
  c.clear();
  assert.equal(c.size, 0);
  assert.equal(c.get('a'), undefined);
});

test('ttlMs expires entries lazily (real clock)', async () => {
  const c = new LRUCache({ capacity: 3, ttlMs: 10 });
  c.put('a', 1);
  assert.equal(c.get('a'), 1);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(c.get('a'), undefined); // expired -> treated as miss
  assert.equal(c.size, 0); // and physically removed
});

test('ttlMs with injectable clock is deterministic', () => {
  let now = 1_000;
  const c = new LRUCache({ capacity: 3, ttlMs: 100, now: () => now });
  c.put('a', 1);
  now += 50;
  assert.equal(c.get('a'), 1); // still fresh
  now += 60; // past expiry (150 > 100)
  assert.equal(c.get('a'), undefined);
});

test('over-capacity eviction drops the LRU tail (an expired entry here)', () => {
  let now = 0;
  const c = new LRUCache({ capacity: 2, ttlMs: 100, now: () => now });
  c.put('a', 1); // expires at 100
  now += 150; // 'a' is now expired
  c.put('b', 2); // fresh (expires at 250)
  c.put('c', 3); // over capacity -> evicts the tail, which is the expired 'a'
  assert.equal(c.get('a'), undefined);
  assert.equal(c.get('b'), 2); // 'b' was never the tail, so it survives
  assert.equal(c.get('c'), 3);
  assert.equal(c.size, 2);
});

test('expired entry is dropped lazily on access even when not at the tail', () => {
  let now = 0;
  const c = new LRUCache({ capacity: 3, ttlMs: 100, now: () => now });
  c.put('a', 1); // will expire
  now += 150;
  c.put('b', 2); // fresh
  c.put('c', 3); // fresh
  assert.equal(c.get('a'), undefined); // expired -> miss, physically removed
  assert.equal(c.size, 2);
  assert.equal(c.get('b'), 2);
  assert.equal(c.get('c'), 3);
});

test('keys() returns MRU-first order', () => {
  const c = new LRUCache({ capacity: 3 });
  c.put('a', 1);
  c.put('b', 2);
  c.put('c', 3);
  c.get('a'); // a -> MRU
  assert.deepEqual(c.keys(), ['a', 'c', 'b']);
});

test('rejects invalid capacity', () => {
  assert.throws(() => new LRUCache({ capacity: 0 }), /positive integer/);
  assert.throws(() => new LRUCache({ capacity: -1 }), /positive integer/);
  assert.throws(() => new LRUCache({ capacity: 2.5 }), /positive integer/);
});

test('handles undefined and null values without confusing them with a miss', () => {
  const c = new LRUCache({ capacity: 2 });
  c.put('u', undefined);
  c.put('n', null);
  assert.equal(c.get('u'), undefined); // value is undefined, but key EXISTS
  assert.equal(c.get('n'), null);
  assert.equal(c.has('u'), true);
  assert.equal(c.size, 2);
});

test('capacity 1 evicts on every put', () => {
  const c = new LRUCache({ capacity: 1 });
  c.put('a', 1);
  c.put('b', 2);
  assert.equal(c.get('a'), undefined);
  assert.equal(c.get('b'), 2);
});
