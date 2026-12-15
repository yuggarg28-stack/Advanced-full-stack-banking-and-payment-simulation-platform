const { Deque } = require('./deque');

/**
 * SlidingWindowRateLimiter — sliding window log, from scratch.
 *
 * For each key (an IP, a user id, ...) it keeps a deque of request timestamps
 * in arrival order. A request is allowed iff fewer than `limit` timestamps
 * fall inside the last `windowMs`:
 *
 *   1. drop the front entries that fell out of the window (they are in order,
 *      so they can only be at the front) — O(1) each;
 *   2. if `size >= limit` deny, else push the new timestamp at the back.
 *
 * Amortized O(1) per request: every timestamp is pushed once (pushBack) and
 * popped at most once (popFront) when it ages out, so the total work over a
 * request stream is linear in the number of requests.
 *
 * Why a deque and not an array? Expiring old timestamps means removing from
 * the FRONT; an array shift/filter is O(n) per request and defeats the whole
 * point at scale. See dsa/RATE_LIMITER.md.
 *
 * Memory: buckets are dropped lazily (an empty bucket is deleted), plus a
 * periodic amortized sweep deletes keys whose windows have fully elapsed, so
 * the map does not grow without bound as keys rotate (e.g. many IPs).
 */
class SlidingWindowRateLimiter {
  /**
   * @param {object} opts
   * @param {number} opts.limit     Max requests allowed inside the window.
   * @param {number} opts.windowMs  Window length in milliseconds.
   * @param {() => number} [opts.now]  Clock (injectable for deterministic tests).
   */
  constructor({ limit, windowMs, now = Date.now } = {}) {
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new Error('limit must be a positive integer');
    }
    if (!Number.isInteger(windowMs) || windowMs <= 0) {
      throw new Error('windowMs must be a positive integer');
    }
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
    this.buckets = new Map(); // key -> Deque<timestamp>
    this._hitsSinceSweep = 0;
  }

  /** Number of distinct keys currently tracked (tests/debugging). */
  get keyCount() {
    return this.buckets.size;
  }

  /**
   * Record a request for `key` and decide whether it is allowed.
   * @returns {{ allowed: boolean, remaining: number, retryAfterSec: number }}
   *   remaining = requests still available in this window (0 when denied);
   *   retryAfterSec = seconds until the oldest surviving request leaves the
   *   window (0 when allowed).
   */
  hit(key) {
    const now = this.now();
    let dq = this.buckets.get(key);
    if (!dq) {
      dq = new Deque();
      this.buckets.set(key, dq);
    }

    // 1. Age out timestamps that fell outside the window (front only, O(1) each).
    const cutoff = now - this.windowMs;
    while (dq.size > 0 && dq.peekFront() <= cutoff) dq.popFront();

    // 2. Decide.
    if (dq.size >= this.limit) {
      const retryAfterMs = dq.peekFront() + this.windowMs - now;
      this._maybeSweep(now, cutoff);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      };
    }
    dq.pushBack(now);

    // Amortized housekeeping, AFTER the timestamp is pushed: the sweep drops
    // empty/expired buckets, and the bucket we just wrote into must not be
    // one of them (it is non-empty and its front is fresh).
    this._maybeSweep(now, cutoff);
    return { allowed: true, remaining: this.limit - dq.size, retryAfterSec: 0 };
  }

  _maybeSweep(now, cutoff) {
    this._hitsSinceSweep++;
    if (this._hitsSinceSweep >= 1024) this._sweep(now, cutoff);
  }

  /**
   * Drop buckets whose windows have fully elapsed. O(number of live keys),
   * amortized over the requests between sweeps.
   */
  _sweep(now, cutoff) {
    this._hitsSinceSweep = 0;
    for (const [key, dq] of this.buckets) {
      while (dq.size > 0 && dq.peekFront() <= cutoff) dq.popFront();
      if (dq.size === 0) this.buckets.delete(key);
    }
  }
}

module.exports = { SlidingWindowRateLimiter };
