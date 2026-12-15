# Hash-Chained Transaction Ledger (from scratch) — `server/dsa/hashChain.js`

An append-only, **tamper-evident** ledger: every transaction in a customer's
history is chained to the previous one with SHA-256, mini-blockchain style.
It backs the real audit endpoints `GET /api/ledger` and
`GET /api/ledger/verify`.

## How it works

Each entry's hash covers the previous entry's hash plus its own canonical
payload:

```
hash[i] = SHA-256( hash[i-1]  "|"  payload[i] )
```

The first entry anchors on a fixed `GENESIS` value. Verification walks the
chain from the start, recomputing every hash and comparing to the stored one
— any difference stops the walk and reports the index:

| What an attacker does | What verify sees |
| --------------------- | ---------------- |
| edits a payload (amount, date, ...) | hash mismatch at that entry |
| edits a stored hash | mismatch at that entry |
| rewrites a `prevHash` link | mismatch at that entry |
| deletes an entry | next entry's hash no longer matches |
| inserts a forged entry | hash mismatch at the forged entry |

| Operation | Complexity |
| --------- | ---------- |
| `append`  | O(1) — one SHA-256 |
| `verify`  | O(n) — one SHA-256 per entry |
| space     | O(1) per entry (a hash + prevHash + payload) |

**Honest limitation:** the chain detects *changes*, not *unauthorized full
rewrites* — if an attacker re-hashes the entire tail they can forge it. Real
ledgers anchor the latest head hash somewhere trusted (a signed checkpoint,
or the DB row's `__v`/timestamps). The payload is stored as a canonical JSON
*string* captured at write time, so verification hashes the stored bytes and
can never drift on object key order.

## Why a hash chain and not a Merkle tree?

A Merkle tree pays off for a huge, multi-writer log where you need O(log n)
membership/consistency proofs. A per-customer ledger is single-writer,
append-only and small: appends are O(1), full verification is one pass, and
the tamper-evidence story is identical. A chain is the simpler structure that
fits the problem — and "why not the fancier thing" is exactly the reasoning
interviewers want to hear. (A Merkle tree would be the upgrade path if the
ledger ever grew to millions of entries needing spot-check proofs.)

## Why no library?

Hashing is three lines of Node's built-in `crypto`; the interesting part is
the *chaining scheme and the verification walk*, which is the interview
content. Pulling in a blockchain library for this would be cargo-culting —
and the point of this project is the hand-written structure.

## How it's wired into the running system

Every money movement appends a transaction to the customer's chain
(`server/controllers/ledgerController.js`, called from `bankController.js`):

| Event | Type | Recorded when |
| ----- | ---- | ------------- |
| `POST /api/submit-loan` | `loan` | loan created |
| `POST /api/pay-loan` | `emi` | EMI paid (exact amount charged) |
| `POST /api/pay-lumpsum` | `lumpsum` | lump-sum payment |

Endpoints:

- `GET /api/ledger` — the customer's full ledger in chain order (hashes
  included, payload omitted).
- `GET /api/ledger/verify` — recomputes the chain; `{ valid: true }` or
  `{ valid: false, tamperedIndex }` naming the first corrupted entry.

Entries persist in the `Transaction` collection (`server/models/Transaction.js`,
which previously existed but was unused — now it's the ledger). Appends are
O(1): read the customer's last entry, hash, insert. Single-writer per
customer (the request flow serializes appends), noted in the code.

## Benchmark — real numbers

`npm run bench:hashchain` builds a 100,000-entry chain, times appends against
a bare array push, times full verification, then edits one entry and verifies
again. Latest run:

```text
Benchmark: hash-chained ledger (append / verify / tamper detection)
--------------------------------------------------------------------
  entries      : 100,000
  append chain : 226.7 ms  (2267 ns/entry, with integrity)
  append array :  13.8 ms  ( 138 ns/entry, no integrity)
  verify chain : 145.2 ms  (intact chain, 100,000 hashes recomputed, valid=true)
  tamper demo  : entry #50,000 edited -> verify flagged index 50000 in 90.2 ms (valid=false)
```

SHA-256 costs ~16x a bare push — a few microseconds per entry — and buys
tamper-evidence a plain array cannot provide at all.

## Tests

```bash
cd server && npm test        # includes tests/hashChain.test.js
```

Covers genesis anchoring and chaining, hash determinism, verification of
intact chains (in-memory and stored-style entries), and detection of every
tamper class: edited payload, edited hash, edited `prevHash`, deleted entry,
and inserted forged entry.
