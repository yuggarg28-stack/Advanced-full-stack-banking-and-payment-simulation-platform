/**
 * Hash table with separate chaining.
 *
 * Keys are strings, hashed with FNV-1a (fast, decent distribution for
 * emails/ids), then bucketed by modulo. Each bucket is a small array; lookups
 * walk it linearly, which stays O(1) average because the table resizes (and
 * rehashes) whenever the load factor passes 0.75. Worst case is O(n) if every
 * key collides, but with FNV-1a and resizing that doesn't happen in practice.
 *
 * Used as an in-memory email -> customer index for the admin lookup endpoint
 * (dsaController.customerIndexLookup) — see dsa/HASH_TABLE.md.
 */
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

class HashTable {
  constructor({ capacity = 16, loadFactor = 0.75 } = {}) {
    if (!Number.isInteger(capacity) || capacity <= 0) throw new Error('capacity must be a positive integer');
    this.capacity = capacity;
    this.loadFactor = loadFactor;
    this.buckets = Array.from({ length: capacity }, () => []);
    this._size = 0;
  }

  get size() {
    return this._size;
  }

  get load() {
    return this._size / this.capacity;
  }

  _bucket(key) {
    return fnv1a(String(key)) % this.capacity;
  }

  put(key, value) {
    const bucket = this.buckets[this._bucket(key)];
    for (const entry of bucket) {
      if (entry.key === key) {
        entry.value = value; // overwrite
        return;
      }
    }
    bucket.push({ key, value });
    this._size++;
    if (this.load > this.loadFactor) this._resize(this.capacity * 2);
  }

  get(key) {
    for (const entry of this.buckets[this._bucket(key)]) {
      if (entry.key === key) return entry.value;
    }
    return undefined;
  }

  has(key) {
    return this.get(key) !== undefined;
  }

  del(key) {
    const bucket = this.buckets[this._bucket(key)];
    for (let i = 0; i < bucket.length; i++) {
      if (bucket[i].key === key) {
        bucket.splice(i, 1);
        this._size--;
        return true;
      }
    }
    return false;
  }

  /** Rehash everything into a larger bucket array. */
  _resize(newCapacity) {
    const old = this.buckets;
    this.capacity = newCapacity;
    this.buckets = Array.from({ length: newCapacity }, () => []);
    this._size = 0;
    for (const bucket of old) {
      for (const entry of bucket) {
        this.buckets[this._bucket(entry.key)].push(entry);
        this._size++;
      }
    }
  }

  /** All entries as [key, value] pairs. */
  entries() {
    const out = [];
    for (const bucket of this.buckets) {
      for (const entry of bucket) out.push([entry.key, entry.value]);
    }
    return out;
  }
}

module.exports = { HashTable, fnv1a };
