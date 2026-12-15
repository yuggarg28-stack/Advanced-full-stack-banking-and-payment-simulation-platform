/**
 * LRUCache — a Least-Recently-Used cache implemented from scratch.
 *
 * Data structure: hash map + doubly linked list.
 *   - The Map is the O(1) index: key -> node. (A Map is a hash table under
 *     the hood; building a second custom hash table here would add nothing.)
 *   - The doubly linked list tracks recency: `head` is the most recently used
 *     entry, `tail` the least recently used. Every get/put moves the touched
 *     node to the head in O(1); when the cache is over capacity the tail is
 *     evicted.
 *   - Optional TTL: each node stores an expiry timestamp. Expired entries are
 *     evicted lazily on access (get/has) so stale values never leak out, and
 *     the eviction pass while over capacity drops expired tail entries first.
 *
 * Complexity: get O(1) amortized, put O(1) amortized, del O(1), space O(capacity).
 *
 * Why implement this instead of the `lru-cache` npm package or Redis?
 *   - It is one of the most commonly asked DSA interview problems, and the
 *     pattern (cache hot reads, invalidate on writes) is a real backend
 *     technique — implementing it yourself shows you understand both the
 *     structure and why it matters in production. See dsa/LRU_CACHE.md.
 */
class LRUCache {
  /**
   * @param {object} [opts]
   * @param {number} [opts.capacity=100]  Max entries before eviction.
   * @param {number} [opts.ttlMs=0]       Entry lifetime in ms; 0 = no expiry.
   * @param {() => number} [opts.now]     Clock for TTL (injectable for tests).
   */
  constructor({ capacity = 100, ttlMs = 0, now = Date.now } = {}) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new Error('capacity must be a positive integer');
    }
    this.capacity = capacity;
    this.ttlMs = ttlMs;
    this.now = now;

    this.map = new Map(); // key -> node
    this.head = null; // most recently used
    this.tail = null; // least recently used
  }

  get size() {
    return this.map.size;
  }

  /** @returns {*} the value, or undefined on miss (missing or expired). */
  get(key) {
    const node = this.map.get(key);
    if (!node) return undefined;
    if (this._expired(node)) {
      this._remove(node);
      return undefined;
    }
    this._moveToHead(node);
    return node.value;
  }

  /** Insert or update a key. Over-capacity caches evict the LRU (tail) entry. */
  put(key, value) {
    const existing = this.map.get(key);
    if (existing) {
      existing.value = value;
      existing.expiresAt = this._expiry();
      this._moveToHead(existing);
      return;
    }
    const node = { key, value, expiresAt: this._expiry(), prev: null, next: null };
    this.map.set(key, node);
    this._addToHead(node);
    while (this.map.size > this.capacity) {
      if (!this.tail) break;
      this._remove(this.tail);
    }
  }

  has(key) {
    const node = this.map.get(key);
    if (!node) return false;
    if (this._expired(node)) {
      this._remove(node);
      return false;
    }
    return true;
  }

  /** Remove a key. Returns true if it existed. */
  del(key) {
    const node = this.map.get(key);
    if (!node) return false;
    this._remove(node);
    return true;
  }

  clear() {
    this.map.clear();
    this.head = null;
    this.tail = null;
  }

  /** Live keys, most-recently-used first (inspection/debugging). */
  keys() {
    const out = [];
    let cur = this.head;
    while (cur) {
      if (!this._expired(cur)) out.push(cur.key);
      cur = cur.next;
    }
    return out;
  }

  _expiry() {
    return this.ttlMs > 0 ? this.now() + this.ttlMs : Infinity;
  }

  _expired(node) {
    return node.expiresAt <= this.now();
  }

  _addToHead(node) {
    node.prev = null;
    node.next = this.head;
    if (this.head) this.head.prev = node;
    this.head = node;
    if (!this.tail) this.tail = node;
  }

  _remove(node) {
    if (node.prev) node.prev.next = node.next;
    else this.head = node.next;
    if (node.next) node.next.prev = node.prev;
    else this.tail = node.prev;
    this.map.delete(node.key);
  }

  _moveToHead(node) {
    if (node === this.head) return;
    if (node.prev) node.prev.next = node.next;
    if (node.next) node.next.prev = node.prev;
    if (node === this.tail) this.tail = node.prev;
    node.prev = null;
    node.next = this.head;
    if (this.head) this.head.prev = node;
    this.head = node;
  }
}

module.exports = { LRUCache };
