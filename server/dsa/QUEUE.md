# Queue & Per-Key Serialization — `server/dsa/queue.js` + `server/dsa/serialQueue.js`

Two pieces: a **ring buffer** (the data structure) and a **SerialQueue** that
uses it to serialize async work per key — the mechanism that stops concurrent
loan payments from racing each other.

## The ring buffer

A FIFO queue in a fixed array with a `head` pointer and a length counter.
Pushes land at `(head + length) % capacity`, `shift()` takes from `head`, so
both ends are O(1). When full, it doubles and re-copies the live entries to
index 0 — O(n), but amortized over the pushes.

| Operation | Complexity |
| --------- | ---------- |
| `push` / `shift` / `peek` | O(1) |
| grow | O(n), amortized into pushes |
| space | O(capacity) |

The naive `Array.push` + `Array.shift` looks the same but `shift` moves every
remaining element — a queue that degrades to O(n²) under load.

## The concurrency story

Node is single-threaded, but async operations still interleave: two payments
for the same loan can both read the balance, then both write it, and one
update is lost. `applyLoanUpdate` already defends against this with a
conditional atomic update plus retries — the SerialQueue removes the race
entirely in-process instead of relying on the retry.

`SerialQueue.enqueue(key, task)` keeps a ring buffer of tail-promises per key.
Each task chains onto the previous one, so:

- tasks for the **same key run one at a time** — payments to the same loan
  can never overlap their read-modify-write;
- **different keys run independently** — separate loans aren't slowed down by
  each other;
- a failed task doesn't block the tasks behind it, and its error propagates
  to the caller;
- a key's queue is dropped once drained, so the map doesn't grow without
  bound.

## Benchmark — real numbers

`npm run bench:queue`:

```text
enqueue+dequeue 50,000 items
  ring buffer (O(1)) :   3.2 ms
  Array.shift (O(n)) : 140.6 ms
  speedup            : 46x

SerialQueue, 10,000 micro-tasks:
  1 key (serial)     : 11.1 ms
  100 keys (parallel):  8.3 ms

lost-update demo, 2,000 concurrent increments:
  no queue : 1 landed (1999 updates lost)
  queued   : 2000 landed (every update applied)
```

The last block is the whole point: without serialization, 1,999 of 2,000
concurrent read-modify-writes silently vanish; with it, all of them land.

## How it's wired in

`POST /api/pay-loan` and `POST /api/pay-lumpsum` run their handler body
through `paymentQueue.enqueue(loanId, ...)` — one payment at a time per loan.
The optimistic-concurrency retry in `applyLoanUpdate` stays as the second
line of defense for multi-process deployments.

## Tests

```bash
cd server && npm test        # includes tests/queue.test.js
```

Covers ring-buffer ordering, wrap-around, auto-grow and peek semantics; and
for the serializer: same-key tasks never overlap, different keys run in
parallel, failures don't block the queue, result/error propagation, key
cleanup after drain, and a lost-update test that asserts the naive version
loses updates while the queue lands all of them.
