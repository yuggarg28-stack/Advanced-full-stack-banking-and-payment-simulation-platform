# DSA utilities (`server/utils/dsa.js`)

Four small algorithms that power admin endpoints. They predate the six
hand-built structures in `server/dsa/` and live in this file because they are
stateless functions / tiny classes rather than stateful structures. Same
rules apply: no libraries, unit tested (`server/tests/dsa.test.js`), and each
one is wired into a live endpoint.

## 1. Trie — prefix search (`/api/admin/search?q=...`)

**Complexity:** insert O(k), search O(k + m) where k = prefix length and m =
matched words (bounded by the `limit`). Memory O(total characters).

**Why it's here:** admin autocomplete over loan names. A linear scan or regex
is O(n) per query no matter how short the prefix is; the trie only walks the
characters of the prefix plus the matches found. Benchmark
(`npm run bench:trie`, 49,941 loan names, 1,000 prefix queries):

```text
trie  (O(k + matches)) :    5.4 ms
scan  (O(n) each)      :  546.1 ms   (101x slower)
regex (O(n) each)      : 1047.9 ms   (195x slower)
```

Parity: all three paths return identical matches on every query.

## 2. Min-heap — top-K (`/api/admin/top-loans?k=...`)

**Complexity:** top-K with a size-K heap is O(n log k) time, O(k) memory.
`push`/`pop` are O(log k); the heap keeps only the k largest seen so far.

**Why it's here:** "top loans by outstanding balance" is exactly the top-K
selection problem. Sorting everything is O(n log n) and keeps the whole
array; extracting the max k times is O(n·k). The heap is the middle path
that scales. Benchmark (`npm run bench:heap`, 100,000 balances):

```text
k = 100:      heap 1.5 ms  |  sort 22.0 ms (14.7x)  |  naive 8.0 ms (5.3x)
k = 5,000:    heap 3.5 ms  |  sort 24.0 ms (6.8x)   |  naive 381.5 ms (108.8x)
```

The naive scan looks fine at small k and collapses as k grows (O(n·k)).
All three paths return identical top-K lists on both workloads.

## 3. Union-Find — duplicate customers (`/api/admin/duplicates`)

**Complexity:** near-O(1) amortized per union/find with path compression and
union by rank — O(n α(n)) to cluster n customers. Inverse Ackermann α(n) is
effectively constant.

**Why it's here:** grouping customers that share a phone number or email is
"connected components under a shared attribute." The naive approach checks
every pair — O(n²). Union-Find links each customer to the first owner of
each attribute in one pass. Benchmark (`npm run bench:unionfind`, 10,000
customers, 9 duplicate clusters):

```text
union-find (O(n α(n))) :   2.4 ms
naive pair scan (O(n²)) : 627.8 ms   (260x slower)
```

Parity: both paths produce the identical set of clusters.

## 4. Minimum loss — loan-amount pairs (`/api/admin/min-loss`)

**Complexity:** O(n log n) from one sort, O(n) memory.

**Why it's here:** given a list of loan amounts over time, find the buy/sell
pair with the smallest positive loss (buy high, sell low, buy before sell).
The classic trick: in sorted order, the minimal positive loss between a
higher-earlier and lower-later pair always appears between *adjacent*
entries, so one pass over the sorted array finds it — no O(n²) pair scan.

## Running the benchmarks

```bash
npm run bench:trie        # trie vs linear scan vs regex
npm run bench:heap        # min-heap top-K vs sort vs naive scan
npm run bench:unionfind   # union-find clustering vs naive pair scan
```
