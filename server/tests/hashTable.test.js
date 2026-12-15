const test = require('node:test');
const assert = require('node:assert/strict');
const { HashTable, fnv1a } = require('../dsa/hashTable');

test('put then get returns the value', () => {
  const t = new HashTable();
  t.put('alice@bank.com', { name: 'Alice' });
  t.put('bob@bank.com', { name: 'Bob' });
  assert.deepEqual(t.get('alice@bank.com'), { name: 'Alice' });
  assert.deepEqual(t.get('bob@bank.com'), { name: 'Bob' });
  assert.equal(t.size, 2);
});

test('get on a missing key returns undefined', () => {
  const t = new HashTable();
  t.put('a@x.com', 1);
  assert.equal(t.get('nope@x.com'), undefined);
});

test('put overwrites an existing key without growing', () => {
  const t = new HashTable();
  t.put('a@x.com', 1);
  t.put('a@x.com', 2);
  assert.equal(t.get('a@x.com'), 2);
  assert.equal(t.size, 1);
});

test('fnv1a is deterministic', () => {
  assert.equal(fnv1a('hello@bank.com'), fnv1a('hello@bank.com'));
  assert.notEqual(fnv1a('hello@bank.com'), fnv1a('world@bank.com'));
});

test('del removes entries and reports existence', () => {
  const t = new HashTable();
  t.put('a@x.com', 1);
  t.put('b@x.com', 2);
  assert.equal(t.del('a@x.com'), true);
  assert.equal(t.del('a@x.com'), false);
  assert.equal(t.get('a@x.com'), undefined);
  assert.equal(t.size, 1);
});

test('has distinguishes present from missing', () => {
  const t = new HashTable();
  t.put('a@x.com', 1);
  assert.equal(t.has('a@x.com'), true);
  assert.equal(t.has('b@x.com'), false);
});

test('stays correct through collisions and resizes', () => {
  const t = new HashTable({ capacity: 8 }); // small start -> forces resizes
  const n = 10_000;
  for (let i = 0; i < n; i++) t.put(`user-${i}@bank.com`, i);
  assert.equal(t.size, n);
  assert.ok(t.capacity > 8, 'table resized');
  assert.ok(t.load <= 0.75, `load ${t.load} should be bounded by the load factor`);
  // Every key is still there after all the rehashing.
  for (let i = 0; i < n; i += 97) {
    assert.equal(t.get(`user-${i}@bank.com`), i);
  }
});

test('collisions are chained, not lost', () => {
  // Two keys that collide in a tiny table (capacity 1 forces everything into
  // one bucket until the resize triggers).
  const t = new HashTable({ capacity: 1 });
  t.put('alpha', 'a');
  t.put('beta', 'b');
  assert.equal(t.get('alpha'), 'a');
  assert.equal(t.get('beta'), 'b');
  assert.equal(t.size, 2);
});

test('entries() returns every key/value pair', () => {
  const t = new HashTable();
  t.put('a@x.com', 1);
  t.put('b@x.com', 2);
  const entries = t.entries();
  assert.equal(entries.length, 2);
  assert.ok(entries.some(([k, v]) => k === 'a@x.com' && v === 1));
  assert.ok(entries.some(([k, v]) => k === 'b@x.com' && v === 2));
});

test('distribution stays even after resize', () => {
  const t = new HashTable({ capacity: 16 });
  for (let i = 0; i < 5_000; i++) t.put(`key-${i}`, i);
  const longest = Math.max(...t.buckets.map((b) => b.length));
  // Average bucket length after resize is ~0.75; a good hash keeps the max
  // a small multiple of that. Generous bound to avoid flakiness.
  assert.ok(longest < 30, `longest bucket is ${longest}`);
});
