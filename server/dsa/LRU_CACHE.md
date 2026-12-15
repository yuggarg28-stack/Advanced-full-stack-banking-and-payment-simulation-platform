# LRU Cache (from scratch) — `server/dsa/lruCache.js`

A Least-Recently-Used cache implemented by hand: **hash map + doubly linked list**.
It sits in front of MongoDB for the hot account/loan read path.

## Why this structure

A cache needs two things: O(1) key lookup and O(1) eviction of the least
recently used entry.

- The **Map** is the O(1) index: key → node. (A `Map` is a hash table under the
  hood; rolling a second custom hash table here would add no value.)
- The **doubly linked list** tracks recency in O(1): every `get`/`put` moves the
  touched node to the head, and when the cache is over capacity the tail
  (least recently used) is evicted. A singly linked list wouldn't work — you
  couldn't unlink the tail without walking the list, which would make eviction
  O(n).

| Operation | Complexity |
| --------- | ---------- |
| `get`     | O(1) amortized |
| `put`     | O(1) amortized |
| `del`     | O(1) |
| `has`     | O(1) |
| space     | O(capacity) |

Entries can carry a TTL; expired entries are evicted lazily on access so stale
values never leak out. The clock is injectable, which makes the expiry logic
deterministic in unit tests.

## Why implement it instead of `lru-cache` (npm) or Redis?

- It is one of the most commonly asked DSA interview problems, and the pattern
  — cache hot reads, invalidate on writes — is a real production technique.
  Implementing it yourself demonstrates you understand both the structure and
  its place in a system, which is the difference between "did a leetcode
  problem" and "applied DSA".
- The npm `lru-cache` package and Redis both do this (better) in production.
  The point here is not to replace Redis at scale; it's a dependency-free,
  unit-tested implementation used where a small in-process cache is the right
  tool — and a demonstrable piece of engineering for interviews.

## How it's wired into the running system

`GET /api/loan-data` is the hot read: the loan page refetches it on every
navigation. It now serves from the LRU cache:

- **Read path** (`server/controllers/bankController.js` → `loanData`):
  key = customer id, value = the customer's loans. Cache hit = O(1), no
  MongoDB round-trip. Miss = query MongoDB and populate the cache.
- **Invalidation on writes** — every endpoint that changes a customer's loans
  evicts that customer's entry, so the cache never serves stale balances:
  - `POST /api/submit-loan`
  - `POST /api/pay-loan`
  - `POST /api/pay-lumpsum`
- **TTL safety net**: entries expire after 30 s even if a write path is ever
  missed, so a bug can't serve stale data forever.

Cache config: capacity 500 customers, TTL 30 s. In production this would be
tuned to the active-customer working set (or replaced by Redis for
multi-instance deployments — see above).

## Benchmark — real numbers

`npm run bench:lru` replays a realistic hot workload: 100k reads over 100k
accounts, where 90% of traffic hits a 1,000-key hot set with Zipf skew (a few
accounts dominate, as in real systems) and 10% hits cold keys. Cache size is
2,000 (hot set + headroom). Each simulated DB fetch costs a constant amount,
so the timing ratio is exactly the ratio of fetches performed. Latest run
(seeded, reproducible):

```text
Benchmark: LRU cache vs no cache (account balance reads)
---------------------------------------------------------
  database size : 100,000 accounts
  hot set       : 1,000 accounts (Zipf-skewed)
  cache size    : 2,000 entries
  reads         : 100,000 (90% hot / 10% cold)

  no cache : every read pays a DB fetch
             100,000 fetches -> 1252.6 ms
  LRU cache: hot reads served in O(1) from memory
             87,739 hits (87.7%) + 12,261 fetches -> 165.0 ms

  DB fetches avoided: 87,739 of 100,000 (87.7%)
  speedup: 7.6x faster with the LRU cache
```

The headline number is the **87.7% of DB fetches avoided** — that is the
production impact (fewer round trips per request). The 7.6x wall-clock
speedup follows directly from the fetch ratio; with real MongoDB the per-miss
cost is different but the win — hot reads served in O(1) without touching the
database — is the same.

## Tests

```bash
cd server && npm test        # includes tests/lruCache.test.js
```

Covers get/put semantics, MRU/LRU recency, eviction under capacity, `del`,
TTL expiry (real clock + injectable clock), MRU-first `keys()` ordering, and
edge cases (undefined values, capacity 1, invalid capacity).
