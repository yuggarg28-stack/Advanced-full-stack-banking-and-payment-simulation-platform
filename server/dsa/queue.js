/**
 * FIFO queue as a circular buffer (ring buffer).
 *
 * A fixed array with `head` and `length`; pushes land at
 * (head + length) % capacity and shift takes from head, so both ends are
 * O(1). When the buffer fills up it doubles and copies the entries back to
 * index 0 — O(n), amortized into the pushes.
 *
 * The naive alternative — `array.push` + `array.shift` — looks identical but
 * shift is O(n) (it moves every remaining element), which turns a queue into
 * an O(n²) disaster under load. See dsa/QUEUE.md.
 */
class Queue {
  constructor(capacity = 16) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new Error('capacity must be a positive integer');
    }
    this.buf = new Array(capacity);
    this.capacity = capacity;
    this.head = 0;
    this.length = 0;
  }

  get size() {
    return this.length;
  }

  isEmpty() {
    return this.length === 0;
  }

  /** Front element without removing it. */
  peek() {
    return this.length ? this.buf[this.head] : undefined;
  }

  /** Back element without removing it. */
  peekBack() {
    return this.length ? this.buf[(this.head + this.length - 1) % this.capacity] : undefined;
  }

  push(value) {
    if (this.length === this.capacity) this._grow();
    this.buf[(this.head + this.length) % this.capacity] = value;
    this.length++;
  }

  shift() {
    if (this.length === 0) return undefined;
    const value = this.buf[this.head];
    this.buf[this.head] = undefined; // drop the reference
    this.head = (this.head + 1) % this.capacity;
    this.length--;
    return value;
  }

  _grow() {
    const old = this.buf;
    const fresh = new Array(this.capacity * 2);
    for (let i = 0; i < this.length; i++) {
      fresh[i] = old[(this.head + i) % this.capacity];
    }
    this.buf = fresh;
    this.capacity = fresh.length;
    this.head = 0;
  }

  /** All values, front to back — for inspection/tests. */
  toArray() {
    const out = [];
    for (let i = 0; i < this.length; i++) out.push(this.buf[(this.head + i) % this.capacity]);
    return out;
  }
}

module.exports = { Queue };
