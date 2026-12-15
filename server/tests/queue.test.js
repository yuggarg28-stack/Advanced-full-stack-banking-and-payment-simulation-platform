const test = require('node:test');
const assert = require('node:assert/strict');
const { Queue } = require('../dsa/queue');
const { SerialQueue } = require('../dsa/serialQueue');

/* -------------------------------- Queue -------------------------------- */

test('Queue push/shift is FIFO', () => {
  const q = new Queue();
  q.push(1);
  q.push(2);
  q.push(3);
  assert.equal(q.size, 3);
  assert.deepEqual(q.toArray(), [1, 2, 3]);
  assert.equal(q.shift(), 1);
  assert.equal(q.shift(), 2);
  assert.equal(q.shift(), 3);
  assert.equal(q.isEmpty(), true);
});

test('Queue shift on empty returns undefined', () => {
  const q = new Queue();
  assert.equal(q.shift(), undefined);
  assert.equal(q.peek(), undefined);
  assert.equal(q.peekBack(), undefined);
});

test('Queue wrap-around keeps order across many pushes and pops', () => {
  const q = new Queue(4); // small capacity forces wrap-around
  for (let i = 0; i < 10; i++) q.push(i);
  const out = [];
  while (!q.isEmpty()) out.push(q.shift());
  assert.deepEqual(out, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('Queue auto-grows past its initial capacity', () => {
  const q = new Queue(2);
  for (let i = 0; i < 100; i++) q.push(i);
  assert.equal(q.size, 100);
  assert.ok(q.capacity > 2);
  for (let i = 0; i < 100; i++) assert.equal(q.shift(), i);
});

test('Queue peek and peekBack', () => {
  const q = new Queue();
  q.push('a');
  q.push('b');
  assert.equal(q.peek(), 'a');
  assert.equal(q.peekBack(), 'b');
  q.shift();
  assert.equal(q.peek(), 'b');
});

test('Queue interleaved push/pop preserves order after grow', () => {
  const q = new Queue(2);
  q.push(1);
  q.push(2);
  assert.equal(q.shift(), 1); // head now at index 1
  q.push(3); // wraps around and triggers grow
  q.push(4);
  assert.deepEqual(q.toArray(), [2, 3, 4]);
  assert.equal(q.shift(), 2);
  assert.equal(q.shift(), 3);
  assert.equal(q.shift(), 4);
});

test('Queue rejects invalid capacity', () => {
  assert.throws(() => new Queue(0), /capacity/);
  assert.throws(() => new Queue(-1), /capacity/);
});

/* ----------------------------- SerialQueue ----------------------------- */

test('tasks for the same key run one at a time', async () => {
  const sq = new SerialQueue();
  let active = 0;
  let maxActive = 0;
  const order = [];

  const tasks = [];
  for (let i = 0; i < 20; i++) {
    tasks.push(
      sq.enqueue('loan-1', async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 2));
        order.push(i);
        active--;
      })
    );
  }
  await Promise.all(tasks);
  assert.equal(maxActive, 1, 'same-key tasks must never overlap');
  assert.deepEqual(order, [...Array(20).keys()], 'completion order = enqueue order');
});

test('different keys run in parallel', async () => {
  const sq = new SerialQueue();
  let active = 0;
  let maxActive = 0;

  const run = (key) =>
    sq.enqueue(key, async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
    });

  await Promise.all([run('a'), run('b'), run('c')]);
  assert.equal(maxActive, 3, 'independent keys should overlap');
});

test('a rejected task does not block the ones behind it', async () => {
  const sq = new SerialQueue();
  const results = [];
  sq.enqueue('k', async () => {
    throw new Error('boom');
  }).catch(() => {});
  await sq.enqueue('k', async () => results.push('second'));
  assert.deepEqual(results, ['second']);
});

test('enqueue resolves with the task result and rejects with its error', async () => {
  const sq = new SerialQueue();
  const value = await sq.enqueue('k', async () => 42);
  assert.equal(value, 42);
  await assert.rejects(sq.enqueue('k', async () => {
    throw new Error('nope');
  }), /nope/);
});

test('key is cleaned up after the queue drains', async () => {
  const sq = new SerialQueue();
  await sq.enqueue('k', async () => {});
  assert.equal(sq.keyCount, 0);
});

test('lost-update demo: concurrent increments without a queue lose updates', async () => {
  const N = 500;
  const naive = async () => {
    let counter = 0;
    await Promise.all(
      Array.from({ length: N }, () =>
        (async () => {
          const v = counter; // read
          await Promise.resolve(); // interleave point
          counter = v + 1; // write
        })()
      )
    );
    return counter;
  };

  const queued = async () => {
    const sq = new SerialQueue();
    let counter = 0;
    await Promise.all(
      Array.from({ length: N }, () =>
        sq.enqueue('account-1', async () => {
          const v = counter;
          await Promise.resolve();
          counter = v + 1;
        })
      )
    );
    return counter;
  };

  const lost = await naive();
  const exact = await queued();
  assert.ok(lost < N, `naive lost updates: got ${lost}/${N}`);
  assert.equal(exact, N, 'queue serializes every increment');
});
