const test = require('node:test');
const assert = require('node:assert/strict');
const { Deque } = require('../dsa/deque');
const { SlidingWindowRateLimiter } = require('../dsa/slidingWindowRateLimiter');
const rateLimit = require('../middleware/rateLimit');

/* ------------------------------- Deque -------------------------------- */

test('Deque pushBack/popFront is FIFO', () => {
  const dq = new Deque();
  [1, 2, 3].forEach((v) => dq.pushBack(v));
  assert.equal(dq.size, 3);
  assert.deepEqual(dq.toArray(), [1, 2, 3]);
  assert.equal(dq.popFront(), 1);
  assert.equal(dq.popFront(), 2);
  assert.equal(dq.popFront(), 3);
  assert.equal(dq.isEmpty(), true);
});

test('Deque popFront/popBack on empty returns undefined', () => {
  const dq = new Deque();
  assert.equal(dq.popFront(), undefined);
  assert.equal(dq.popBack(), undefined);
  assert.equal(dq.peekFront(), undefined);
  assert.equal(dq.peekBack(), undefined);
});

test('Deque supports both ends', () => {
  const dq = new Deque();
  dq.pushBack(1);
  dq.pushBack(2);
  assert.equal(dq.peekFront(), 1);
  assert.equal(dq.peekBack(), 2);
  assert.equal(dq.popBack(), 2); // LIFO from the back
  assert.equal(dq.popBack(), 1);
  assert.equal(dq.size, 0);
});

test('Deque clear empties it', () => {
  const dq = new Deque();
  dq.pushBack(1);
  dq.pushBack(2);
  dq.clear();
  assert.equal(dq.size, 0);
  assert.equal(dq.toArray().length, 0);
});

/* ------------------------- Rate limiter logic -------------------------- */

function makeClock() {
  let now = 0;
  return { clock: () => now, advance: (ms) => (now += ms), set: (t) => (now = t) };
}

test('allows up to limit requests, denies the next', () => {
  const { clock } = makeClock();
  const rl = new SlidingWindowRateLimiter({ limit: 3, windowMs: 1000, now: clock });
  assert.equal(rl.hit('ip:1').allowed, true);
  assert.equal(rl.hit('ip:1').allowed, true);
  assert.equal(rl.hit('ip:1').allowed, true);
  const denied = rl.hit('ip:1');
  assert.equal(denied.allowed, false);
  assert.equal(denied.remaining, 0);
});

test('remaining counts down as requests are used', () => {
  const { clock } = makeClock();
  const rl = new SlidingWindowRateLimiter({ limit: 5, windowMs: 1000, now: clock });
  assert.equal(rl.hit('k').remaining, 4);
  assert.equal(rl.hit('k').remaining, 3);
  assert.equal(rl.hit('k').remaining, 2);
});

test('window slides: old requests expire and free up the limit', () => {
  const { clock, advance } = makeClock();
  const rl = new SlidingWindowRateLimiter({ limit: 2, windowMs: 1000, now: clock });
  rl.hit('k'); // t=0
  rl.hit('k'); // t=0
  assert.equal(rl.hit('k').allowed, false);
  advance(1001); // both t=0 requests are now outside the window
  assert.equal(rl.hit('k').allowed, true);
});

test('boundary: a timestamp exactly at the cutoff is expired', () => {
  const { clock, set } = makeClock();
  const rl = new SlidingWindowRateLimiter({ limit: 1, windowMs: 1000, now: clock });
  rl.hit('k'); // t=0
  set(1000); // cutoff = 0, the t=0 entry is <= cutoff -> expired
  assert.equal(rl.hit('k').allowed, true);
});

test('retryAfterSec reflects when the oldest request leaves the window', () => {
  const { clock, advance } = makeClock();
  const rl = new SlidingWindowRateLimiter({ limit: 1, windowMs: 5000, now: clock });
  rl.hit('k'); // t=0, leaves window at t=5000
  advance(2000);
  const denied = rl.hit('k');
  assert.equal(denied.allowed, false);
  assert.equal(denied.retryAfterSec, 3); // 5000-2000 = 3000ms
});

test('buckets are isolated per key', () => {
  const { clock } = makeClock();
  const rl = new SlidingWindowRateLimiter({ limit: 2, windowMs: 1000, now: clock });
  rl.hit('a');
  rl.hit('a');
  assert.equal(rl.hit('a').allowed, false);
  assert.equal(rl.hit('b').allowed, true); // different key, fresh budget
});

test('periodic sweep removes buckets whose window fully elapsed', () => {
  const { clock, advance } = makeClock();
  const rl = new SlidingWindowRateLimiter({ limit: 5, windowMs: 1000, now: clock });
  rl.hit('old-key'); // will expire
  advance(5000); // 'old-key' window fully elapsed
  // Drive 1024+ hits on other keys to trigger the amortized sweep.
  for (let i = 0; i < 1100; i++) rl.hit(`other-${i}`);
  assert.equal(rl.keyCount, 1100); // old-key swept away, only the 1100 new keys remain
});

test('rejects invalid options', () => {
  assert.throws(() => new SlidingWindowRateLimiter({ limit: 0, windowMs: 1000 }), /limit/);
  assert.throws(() => new SlidingWindowRateLimiter({ limit: 1.5, windowMs: 1000 }), /limit/);
  assert.throws(() => new SlidingWindowRateLimiter({ limit: 1, windowMs: -5 }), /windowMs/);
});

/* ----------------------------- Middleware ------------------------------ */

function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    set(k, v) {
      this.headers[k] = v;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  return res;
}

test('middleware calls next() until the limit, then returns 429', () => {
  const mw = rateLimit({ limit: 2, windowMs: 60 * 1000 });
  const req = { headers: {}, socket: { remoteAddress: '1.2.3.4' } };
  const res = mockRes();
  let nextCalls = 0;

  mw(req, res, () => nextCalls++);
  mw(req, res, () => nextCalls++);
  assert.equal(nextCalls, 2);

  mw(req, res, () => nextCalls++);
  assert.equal(nextCalls, 2); // third request blocked
  assert.equal(res.statusCode, 429);
  assert.ok(res.headers['Retry-After']);
  assert.match(res.body.msg, /Too many attempts/);
});

test('middleware keyFn selects the bucket (per-user payment limit)', () => {
  const mw = rateLimit({ limit: 1, windowMs: 60 * 1000, keyFn: (req) => req.user.user.id });
  const reqA = { user: { user: { id: 'user-a' } } };
  const reqB = { user: { user: { id: 'user-b' } } };
  const resA = mockRes();
  const resB = mockRes();
  let nextCalls = 0;

  mw(reqA, resA, () => nextCalls++);
  mw(reqA, resA, () => nextCalls++);
  assert.equal(nextCalls, 1); // user-a blocked on second request
  assert.equal(resA.statusCode, 429);

  mw(reqB, resB, () => nextCalls++);
  assert.equal(nextCalls, 2); // user-b has its own budget
  assert.equal(resB.statusCode, 200);
});
