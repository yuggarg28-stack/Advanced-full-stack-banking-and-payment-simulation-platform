/**
 * Express rate-limit middleware backed by the from-scratch sliding window log
 * (dsa/slidingWindowRateLimiter.js). No third-party library.
 *
 * Each rateLimit(...) call owns its own budget (per route), keyed by IP by
 * default, or by `keyFn` when a better key exists (e.g. the authenticated
 * user id for payment endpoints).
 *
 * Usage:
 *   router.post('/login', rateLimit({ limit: 20, windowMs: 15 * 60 * 1000 }), login);
 *   router.post('/pay-loan', validateToken,
 *     rateLimit({ limit: 60, windowMs: 60 * 1000, keyFn: (req) => String(req.user.user.id) }),
 *     payEmi);
 */

const { SlidingWindowRateLimiter } = require('../dsa/slidingWindowRateLimiter');

const DEFAULT_LIMIT = 20;
const DEFAULT_WINDOW_MS = 15 * 60 * 1000;

const clientIp = (req) =>
  req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';

function rateLimit({ limit = DEFAULT_LIMIT, windowMs = DEFAULT_WINDOW_MS, keyFn } = {}) {
  const limiter = new SlidingWindowRateLimiter({ limit, windowMs });
  return (req, res, next) => {
    const key = keyFn ? keyFn(req) : clientIp(req);
    const { allowed, retryAfterSec } = limiter.hit(key);
    if (!allowed) {
      return res
        .status(429)
        .set('Retry-After', String(retryAfterSec))
        .json({ msg: `Too many attempts. Try again in ${retryAfterSec}s.` });
    }
    next();
  };
}

module.exports = rateLimit;
