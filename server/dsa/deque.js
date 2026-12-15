/**
 * Deque — double-ended queue implemented from scratch as a doubly linked list.
 *
 * The rate limiter keeps each key's request timestamps in arrival order and
 * needs O(1) push at the back (new request) and O(1) pop at the front (a
 * request that fell out of the window). An array would need O(n) to shift
 * elements out of the front; the linked list makes both ends O(1). See
 * dsa/RATE_LIMITER.md for why this structure is the right fit.
 *
 * Complexity: pushBack/popFront/popBack/peekFront/peekBack all O(1),
 * space O(number of entries).
 */
class Deque {
  constructor() {
    this.head = null;
    this.tail = null;
    this.length = 0;
  }

  get size() {
    return this.length;
  }

  isEmpty() {
    return this.length === 0;
  }

  peekFront() {
    return this.head ? this.head.value : undefined;
  }

  peekBack() {
    return this.tail ? this.tail.value : undefined;
  }

  /** Add to the back (newest) — O(1). */
  pushBack(value) {
    const node = { value, prev: this.tail, next: null };
    if (this.tail) this.tail.next = node;
    else this.head = node;
    this.tail = node;
    this.length++;
  }

  /** Remove from the front (oldest) — O(1). */
  popFront() {
    if (!this.head) return undefined;
    const value = this.head.value;
    this.head = this.head.next;
    if (this.head) this.head.prev = null;
    else this.tail = null;
    this.length--;
    return value;
  }

  /** Remove from the back (newest) — O(1). */
  popBack() {
    if (!this.tail) return undefined;
    const value = this.tail.value;
    this.tail = this.tail.prev;
    if (this.tail) this.tail.next = null;
    else this.head = null;
    this.length--;
    return value;
  }

  clear() {
    this.head = null;
    this.tail = null;
    this.length = 0;
  }

  /** All values, front (oldest) to back (newest) — for inspection/tests. */
  toArray() {
    const out = [];
    let cur = this.head;
    while (cur) {
      out.push(cur.value);
      cur = cur.next;
    }
    return out;
  }
}

module.exports = { Deque };
