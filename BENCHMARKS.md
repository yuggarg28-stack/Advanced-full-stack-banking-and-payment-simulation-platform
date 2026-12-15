# Benchmarks

All data structures and algorithms in the DSA showcase are measured against
the obvious naive approach — same workload, same answers, then timed. Every
benchmark runs a **parity check first**: the optimized path must produce the
exact same results as the naive one, so the speedups below are honest
apples-to-apples numbers, not claims.

Numbers vary a little between runs (machine load, CPU frequency scaling) —
the figures here were captured on one machine in one pass. Run any benchmark
yourself with its `npm run bench:*` script; everything is seeded and
reproducible.

## Summary

| Benchmark | Script | Workload | Headline result |
| --------- | ------ | -------- | --------------- |
| LRU cache | `npm run bench:lru` | 100,000 account reads, Zipf-skewed | **87.7% of DB fetches avoided, 7.6x** |
| Rate limiter | `npm run bench:ratelimit` | 1,000,000 requests, 1,000 keys | deque beats naive array **15.7x** |
| Hash-chained ledger | `npm run bench:hashchain` | 100,000 entries | ~2.2 µs/append buys tamper-evidence |
| Hash table | `npm run bench:hashtable` | 100,000 customers, 100,000 lookups | **639x** vs linear scan |
| Fraud graphs | `npm run bench:graph` | 10,000-node graph | DFS cycle detection **4,448x** vs per-edge BFS |
| Queue | `npm run bench:queue` | 50,000 items + 2,000 concurrent writes | ring buffer **48x**; 0 lost updates |
| Trie | `npm run bench:trie` | 49,941 words, 1,000 queries | **95x** vs linear scan, **241x** vs regex |
| Min-heap top-K | `npm run bench:heap` | 100,000 balances | **14.6x** vs sort at k=100; **109x** vs naive at k=5,000 |
| Union-find | `npm run bench:unionfind` | 10,000 customers | **244x** vs naive pair scan |

## LRU cache — `npm run bench:lru`

Serves hot account-balance reads from memory instead of MongoDB. Capacity is
deliberately larger than the hot set so hot keys stay resident.

```text
Benchmark: LRU cache vs no cache (account balance reads)
---------------------------------------------------------
  database size : 100,000 accounts
  hot set       : 1,000 accounts (Zipf-skewed)
  cache size    : 2,000 entries
  reads         : 100,000 (90% hot / 10% cold)

  no cache : every read pays a DB fetch
             100,000 fetches -> 1230.6 ms
  LRU cache: hot reads served in O(1) from memory
             87,739 hits (87.7%) + 12,261 fetches -> 161.0 ms

  DB fetches avoided: 87,739 of 100,000 (87.7%)
  speedup: 7.6x faster with the LRU cache
```

## Sliding window log rate limiter — `npm run bench:ratelimit`

A deque of timestamps per key vs an array that gets filtered on every
request. Parity: both implementations allow the same 5,000 requests.

```text
Benchmark: sliding window log rate limiter (deque) vs naive array
-----------------------------------------------------------------
  keys      : 1,000
  requests  : 1,000,000 (1,000-request burst per key, 60s window)
  parity    : both implementations agree on 5,000 allowed requests ✓

  naive (array + filter per request) : 3253.1 ms
  deque (sliding window log)         : 207.1 ms

  speedup: 15.7x faster with the deque-based limiter
```

## Hash-chained ledger — `npm run bench:hashchain`

SHA-256 chaining per entry vs a bare array push — the cost of integrity.

```text
Benchmark: hash-chained ledger (append / verify / tamper detection)
--------------------------------------------------------------------
  entries      : 100,000
  append chain : 219.9 ms  (2199 ns/entry, with integrity)
  append array : 14.4 ms  (144 ns/entry, no integrity)
  verify chain : 147.5 ms  (intact chain, 100,000 hashes recomputed, valid=true)
  tamper demo  : entry #50,000 edited -> verify flagged index 50000 in 90.4 ms (valid=false)

  takeaway: hashing costs ~15.3x a bare array push,
  and buys tamper-evidence a plain array cannot provide at all.
```

## Hash table — `npm run bench:hashtable`

Same lookup three ways: the O(n) scan, the custom hash table, and MongoDB's
own B-tree index.

```text
Benchmark: custom hash table vs linear scan vs MongoDB index
----------------------------------------------------------------
  records  : 100,000 customers
  lookups  : 100,000 by email (5,000 for MongoDB)

  linear scan   : 41672.7 ms (416727 ns/lookup)
  hash table    : 65.2 ms (652 ns/lookup, size 100,000, load 0.38)
  hash vs scan  : 639x faster

  MongoDB index : 2275.7 ms (455139 ns/lookup, 5,000 findOne calls)
  hash vs mongo : 698.0x faster per lookup (in-process vs network round trip)

  takeaway: the custom table beats the O(n) scan outright; MongoDB's
  B-tree index is the same idea done properly (O(log n), durable,
  multi-process) — this structure exists to demonstrate the tradeoff.
```

## Fraud-detection graphs — `npm run bench:graph`

DFS cycle detection on an acyclic 10,000-node tree is the naive approach's
worst case — it must rule out every edge with a BFS, while the DFS proves
it in one pass.

```text
Benchmark: graph algorithms (DFS cycle detection, BFS shortest path)
------------------------------------------------------------------------
  cycle detection on a 10,000-node tree (acyclic — worst case for the naive)
    DFS (mine)         : 4.8 ms   O(V+E), no cycle
    naive per-edge BFS : 21295.9 ms   O(E·(V+E)), must rule out all 9,999 edges
    speedup            : 4448x

  parity: both detect the single cycle when one edge is added ✓

  shortest path, 8 queries on a random graph (found: 8/8)
    BFS (mine)         : 5.1 ms   O(V+E) per query
    naive matrix BFS   : 72.7 ms   O(V^2) per query
    speedup            : 14x

  takeaway: identical answers, but adjacency-list DFS/BFS stay linear
  while the naive alternatives degrade to O(E·(V+E)) or O(V^2).
```

## Ring-buffer queue + serialization — `npm run bench:queue`

Two things: O(1) both-ends queueing vs `Array.shift`'s O(n) move-everything,
and the money shot — the lost-update demo showing why per-key serialization
exists.

```text
Benchmark: ring-buffer queue + per-key serialization
------------------------------------------------------
  enqueue+dequeue 50,000 items
    ring buffer (O(1)) : 2.9 ms
    Array.shift (O(n)) : 141.7 ms
    speedup            : 48x

  SerialQueue, 10,000 micro-tasks:
    1 key (serial)     : 12.2 ms
    100 keys (parallel): 8.5 ms

  lost-update demo, 2,000 concurrent increments:
    no queue : 1 landed (1999 updates lost)
    queued   : 2000 landed (every update applied)
```

## Trie — `npm run bench:trie`

Autocomplete-style prefix search: O(prefix length + matches) vs O(n) per
query. Parity: identical matches on all three paths for every query.

```text
Benchmark: trie prefix search vs linear scan vs regex
------------------------------------------------------
  dictionary : 49,941 unique words
  queries    : 1,000 3-char prefixes, limit 10
  parity     : identical matches on all 3 paths ✓

  trie  (O(k + matches)) : 5.7 ms
  scan  (O(n) each)      : 538.4 ms
  regex (O(n) each)      : 1362.8 ms
  speedup vs scan  : 95.2x
  speedup vs regex : 241.0x
```

## Min-heap top-K — `npm run bench:heap`

Top-K three ways, at two K values. The naive scan looks fine at k=100 and
collapses at k=5,000 because it's O(n·k).

```text
Benchmark: top-K selection (min-heap vs sort vs naive scan)
------------------------------------------------------------
  values: 100,000 random balances

  k = 100 (the everyday top-loans case)
    parity : identical top-K on all 3 paths ✓
    heap   (O(n log k)) : 1.5 ms
    sort   (O(n log n)) : 21.7 ms
    naive  (O(n·k))     : 7.9 ms
    heap vs sort : 14.6x faster
    heap vs naive: 5.3x faster

  k = 5,000 (big K — naive degrades to O(n·k))
    parity : identical top-K on all 3 paths ✓
    heap   (O(n log k)) : 3.5 ms
    sort   (O(n log n)) : 23.6 ms
    naive  (O(n·k))     : 381.4 ms
    heap vs sort : 6.7x faster
    heap vs naive: 108.8x faster
```

## Union-find — `npm run bench:unionfind`

Duplicate-customer clustering: one near-O(1) pass vs checking every pair.

```text
Benchmark: duplicate-customer clustering (union-find vs naive pair scan)
--------------------------------------------------------------------------
  customers        : 10,000
  clusters (>= 2)  : 9 (9,982 customers involved)
  parity           : identical clusters on both paths ✓

  union-find (O(n α(n))) : 2.4 ms
  naive pair scan (O(n²)) : 583.5 ms
  speedup: 244x
```

## Running everything

```bash
npm run bench:lru
npm run bench:ratelimit
npm run bench:hashchain
npm run bench:hashtable
npm run bench:graph
npm run bench:queue
npm run bench:trie
npm run bench:heap
npm run bench:unionfind
```

The two DB-touching runs (hash-table's MongoDB comparison, and the graph
benchmark's larger cases) take tens of seconds; the rest finish in well
under a second each.
