# Sliding Window Log Rate Limiter (from scratch) — `server/dsa/slidingWindowRateLimiter.js`

A rate limiter built on a hand-written **deque** (`server/dsa/deque.js`), used
by the Express middleware in `server/middleware/rateLimit.js`. No
`express-rate-limit`, no Redis.

## How it works

For every key (an IP, a user id, ...) it keeps the timestamps of recent
requests **in arrival order** in a deque. On each request:

1. **Prune the front**: any timestamp older than `now - windowMs` is popped.
   Because timestamps are pushed in order, everything expired is at the front
   — no scanning.
2. **Decide**: if the deque still holds `limit` entries, deny (with a
   `Retry-After`); otherwise push the new timestamp at the back and allow.

This is a **sliding window log**: the window is exact, not bucketed, so there
are no boundary bursts — a request at 12:00:59.999 and one at 12:01:00.001
count together, which a fixed-window counter gets wrong.

## Why a deque (and why the naive approach loses)

| Approach | Check cost | Why |
| -------- | ---------- | --- |
| Array + `filter`/`shift` per request | O(n) per request | every check copies/removes from the front — O(n²) over a burst |
| **Deque (doubly linked list)** | **O(1) amortized** | `pushBack` on allow, `popFront` on expiry — each timestamp is pushed once and popped at most once |

A singly linked list would also fail: `popFront` needs to update the head,
which is fine — but the deque here only ever needs front-pop/back-push, and a
doubly linked list gives both ends in O(1) with no resize cost (a circular
buffer array would too; the linked list keeps it allocation-light and the
code obvious).

| Operation | Complexity |
| --------- | ---------- |
| `hit(key)` (allow/deny) | O(1) amortized |
| expiry pruning | O(1) per timestamp, each timestamp pruned at most once |
| space | O(number of in-window requests across live keys) |

Buckets are reclaimed: a key's deque is dropped when it empties, and an
amortized sweep (every ~1024 requests) deletes keys whose windows have fully
elapsed, so the map doesn't grow without bound as keys rotate.

## Why implement it instead of `express-rate-limit` or Redis?

- Sliding-window rate limiting is one of the most commonly asked backend
  interview topics, and implementing the data structure yourself shows you
  understand the *why* (the deque, the amortized O(1) argument), not just how
  to call a library.
- In production you'd use Redis for multi-instance correctness — the in-memory
  limiter here is per-process and resets on restart, which is fine for this
  app's scale. The point is the structure and the reasoning, and the wiring
  into real endpoints.

## How it's wired into the running system

Each `rateLimit({ limit, windowMs, keyFn })` call owns its own budget:

| Endpoint | Key | Limit |
| -------- | --- | ----- |
| `POST /api/login` | client IP | 20 per 15 min |
| `POST /api/pay-loan` | authenticated user id | 60 per 60 s |
| `POST /api/pay-lumpsum` | authenticated user id | 60 per 60 s |

Denied requests get `429` with a `Retry-After` header and the same message
shape as before, so clients see no change. Payment limits sit after
`validateToken`, so they're keyed by the real user even behind a shared IP.

## Benchmark — real numbers

`npm run bench:ratelimit` sends 1,000-request bursts from 1,000 keys inside a
60s window (1M requests total, deterministic timestamps). A parity check first
proves both implementations make identical allow/deny decisions; then it times
them. Latest run:

```text
Benchmark: sliding window log rate limiter (deque) vs naive array
-----------------------------------------------------------------
  keys      : 1,000
  requests  : 1,000,000 (1,000-request burst per key, 60s window)
  parity    : both implementations agree on 999,000 allowed requests ✓

  naive (array + filter per request) : 3,497.0 ms
  deque (sliding window log)         :   215.2 ms

  speedup: 16.3x faster with the deque-based limiter
```

The naive version degrades quadratically as bursts grow (each request copies
its key's whole timestamp list); the deque stays linear. In an API the O(1)
check also means the limiter itself never becomes the bottleneck under load.

## Tests

```bash
cd server && npm test        # includes tests/slidingWindowRateLimiter.test.js
```

Covers deque ordering/both-ends semantics, allow/deny boundaries, window
sliding, retry-after math, per-key isolation, the amortized sweep, invalid
options, and middleware behavior (429 + `Retry-After`, `keyFn` bucketing) via
mock req/res.
