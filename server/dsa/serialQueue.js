const { Queue } = require('./queue');

/**
 * SerialQueue — per-key serialization for async work.
 *
 * A Queue of tail-promises per key. Each task chains onto the previous
 * task's promise, so tasks for the same key run strictly one at a time — two
 * concurrent payments for the same loan can never interleave between their
 * awaits. Different keys get their own queue and run independently.
 *
 * This is the in-process half of the concurrency story: it removes the race
 * entirely, so the optimistic-concurrency retry in applyLoanUpdate is only
 * needed for multi-process deployments.
 *
 * Usage: await serialQueue.enqueue(loanId, async () => { ... });
 * The returned promise resolves with the task's result and rejects with its
 * error; a rejected task never blocks the tasks behind it.
 */
class SerialQueue {
  constructor() {
    this.queues = new Map(); // key -> Queue<Promise>
  }

  /** Number of keys with pending work (tests/debugging). */
  get keyCount() {
    return this.queues.size;
  }

  enqueue(key, task) {
    let q = this.queues.get(key);
    if (!q) {
      q = new Queue();
      this.queues.set(key, q);
    }

    // Chain after whatever is currently at the back (or nothing).
    const prev = q.isEmpty() ? Promise.resolve() : q.peekBack();
    const run = prev.then(task, task); // run task even if the previous failed
    // The tail settles after the task AND its cleanup, so by the time `run`
    // resolves the key has been dropped if nothing else is queued. It always
    // settles, so a failure never blocks the tasks behind it.
    const tail = run.then(
      () => this._finish(key, q),
      () => this._finish(key, q)
    );
    q.push(tail);

    return run;
  }

  /** Tails settle in FIFO order, so the finished one is always at the front. */
  _finish(key, q) {
    q.shift();
    if (q.isEmpty()) this.queues.delete(key);
  }
}

module.exports = { SerialQueue };
