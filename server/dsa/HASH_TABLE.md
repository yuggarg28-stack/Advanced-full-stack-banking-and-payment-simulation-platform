# Hash Table (from scratch) — `server/dsa/hashTable.js`

A hash table with separate chaining, written by hand. It powers an in-memory
`email -> customer` index behind an admin lookup endpoint.

## The structure

- Strings are hashed with **FNV-1a** (fast, spreads email-like keys well),
  then bucketed by `hash % capacity`.
- Each bucket is a small array — **separate chaining**. Collisions stay in the
  same bucket and are walked linearly.
- When the load factor passes **0.75** the table **doubles and rehashes**, so
  buckets stay short and lookups stay O(1) average.

| Operation | Complexity |
| --------- | ---------- |
| `get` / `put` / `del` | O(1) average, O(n) worst case (pathological collisions) |
| resize | O(n), amortized into puts |
| space | O(n) |

The O(n) worst case is why real databases don't stop at a hash map — but with
FNV-1a and resizing, it doesn't happen for real keys.

## Why build one when MongoDB already has indexes?

That's the honest question, and the answer is the point of this phase. The
benchmark (`npm run bench:hashtable`) runs the same lookup three ways:

```text
records        : 100,000 customers
lookups        : 100,000 by email (5,000 for MongoDB)

linear scan    : 36,433 ms (364 µs/lookup)
hash table     :     64 ms (639 ns/lookup, 570x faster than scan)
MongoDB index  :  1,970 ms (394 µs/lookup — 5,000 findOne calls)
```

Reading it properly:

- The custom table crushes the **O(n) linear scan** — that's the "no index"
  baseline a naive implementation would ship.
- MongoDB's own index is the same idea done *properly*: O(log n), durable,
  shared across processes, kept in sync. Its per-lookup cost here is dominated
  by the network round trip, not the B-tree.
- So the in-memory table isn't a MongoDB replacement — it's a legitimate
  pattern for **hot, read-mostly data served inside the process** (like the
  LRU cache from phase 1), and it demonstrates the structure end to end.

## How it's wired in

`GET /api/admin/customer-index/:email` (admin only) looks up a customer by
email from the in-memory index — O(1) average instead of a collection scan.
The index is built lazily on first use; a miss falls back to MongoDB and adds
the entry, so new registrations appear without a rebuild. It's per-process
memory, like the LRU cache and rate limiter.

## Tests

```bash
cd server && npm test        # includes tests/hashTable.test.js
```

Covers get/put/overwrite, delete, collisions (chaining, not lost), correctness
through 10k puts with forced resizes, bounded load factor, `entries()`, and a
generous check that buckets stay evenly distributed.
