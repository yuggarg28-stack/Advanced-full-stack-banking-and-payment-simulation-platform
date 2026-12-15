const test = require('node:test');
const assert = require('node:assert/strict');
const { HashChain, sha256 } = require('../dsa/hashChain');

test('append links each entry to the previous hash (genesis anchor)', () => {
  const chain = new HashChain();
  const e0 = chain.append({ type: 'loan', amount: 1000 });
  const e1 = chain.append({ type: 'emi', amount: 200 });

  assert.equal(e0.prevHash, HashChain.GENESIS);
  assert.equal(e1.prevHash, e0.hash);
  assert.notEqual(e0.hash, e1.hash);
  assert.equal(chain.length, 2);
});

test('hashOf is deterministic and depends on both inputs', () => {
  const a = HashChain.hashOf('prev-1', 'payload');
  assert.equal(a, HashChain.hashOf('prev-1', 'payload')); // same input -> same hash
  assert.notEqual(a, HashChain.hashOf('prev-2', 'payload')); // prevHash matters
  assert.notEqual(a, HashChain.hashOf('prev-1', 'payload2')); // payload matters
});

test('verify passes on an untouched chain', () => {
  const chain = new HashChain();
  for (let i = 0; i < 50; i++) chain.append({ i });
  const result = chain.verify();
  assert.equal(result.valid, true);
  assert.equal(result.checked, 50);
});

test('verify works on stored-style entries via getPayload', () => {
  const chain = new HashChain();
  const entries = [];
  for (let i = 0; i < 5; i++) entries.push(chain.append(`entry-${i}`));
  // Persist shape: { hash, prevHash, payload } read back from a store.
  const stored = entries.map((e) => ({ hash: e.hash, prevHash: e.prevHash, payload: e.payload }));
  assert.equal(HashChain.verify(stored, (e) => e.payload).valid, true);
});

test('tampering with a payload is detected at the exact entry', () => {
  const chain = new HashChain();
  for (let i = 0; i < 10; i++) chain.append({ amount: i * 10 });
  // An attacker edits the amount of entry #4.
  chain.entries[4] = { ...chain.entries[4], payload: JSON.stringify({ amount: 99999 }) };
  const result = chain.verify();
  assert.equal(result.valid, false);
  assert.equal(result.tamperedIndex, 4);
});

test('tampering with a stored hash is detected', () => {
  const chain = new HashChain();
  for (let i = 0; i < 10; i++) chain.append({ i });
  chain.entries[2].hash = sha256('not-the-real-hash');
  const result = chain.verify();
  assert.equal(result.valid, false);
  assert.equal(result.tamperedIndex, 2);
});

test('editing a prevHash link is detected', () => {
  const chain = new HashChain();
  for (let i = 0; i < 5; i++) chain.append({ i });
  chain.entries[3].prevHash = sha256('forged-link');
  const result = chain.verify();
  assert.equal(result.valid, false);
  assert.equal(result.tamperedIndex, 3);
});

test('deleting an entry breaks the chain at the following entry', () => {
  const chain = new HashChain();
  for (let i = 0; i < 10; i++) chain.append({ i });
  chain.entries.splice(5, 1); // entry #5 removed
  const result = chain.verify();
  assert.equal(result.valid, false);
  assert.equal(result.tamperedIndex, 5); // entry that used to be #6 no longer matches
});

test('inserting a forged entry breaks the chain', () => {
  const chain = new HashChain();
  for (let i = 0; i < 10; i++) chain.append({ i });
  const forged = { index: 5, prevHash: chain.entries[4].hash, hash: sha256('forged'), payload: 'forged' };
  chain.entries.splice(5, 0, forged);
  const result = chain.verify();
  assert.equal(result.valid, false);
  assert.equal(result.tamperedIndex, 5);
});

test('empty chain verifies as valid', () => {
  const chain = new HashChain();
  assert.deepEqual(chain.verify(), { valid: true, checked: 0 });
});

test('re-verifying after appending still passes', () => {
  const chain = new HashChain();
  chain.append('a');
  chain.append('b');
  assert.equal(chain.verify().valid, true);
  chain.append('c');
  assert.equal(chain.verify().valid, true);
  assert.equal(chain.verify().checked, 3);
});
