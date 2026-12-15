const crypto = require('crypto');

/** SHA-256 hex digest of a string. */
function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * HashChain — an append-only, tamper-evident chain of entries (a mini
 * blockchain for a single writer).
 *
 * Each entry's hash covers the previous entry's hash plus its own payload:
 *
 *   hash[i] = sha256(hash[i-1] + "|" + payload[i])
 *
 * so any change to an entry — its payload, its hash, its position, or the
 * chain's length — makes the recomputed hash disagree with the stored one,
 * and the mismatch cascades through every following entry.
 *
 * Usage (with persistence):
 *   - append: read the last stored hash (or GENESIS for an empty chain),
 *     then `HashChain.append(lastHash, payload)` to get the next entry
 *     { hash, prevHash } to store.
 *   - verify: `HashChain.verify(storedEntries, getPayload)` walks the stored
 *     chain, recomputes every hash, and reports the first mismatch.
 *
 * Complexity: append O(1) (one SHA-256), verify O(n) (one SHA-256 per entry),
 * space O(1) per entry.
 *
 * Why a hash chain and not a Merkle tree? A Merkle tree pays off when you
 * need O(log n) membership/consistency proofs for a huge, multi-writer log.
 * A per-customer ledger is single-writer, append-only and small; the chain is
 * simpler, and its tamper-evidence (any edit detected on verify) is the same.
 * See dsa/HASH_CHAIN.md.
 */
class HashChain {
  /** The fixed hash anchoring the start of every chain. */
  static GENESIS = 'genesis';

  /** Canonical hash of one entry: prevHash | payload string. */
  static hashOf(prevHash, payload) {
    return sha256(`${prevHash}|${payload}`);
  }

  /**
   * Build the next entry for `payload` (a string — use JSON.stringify for
   * objects) given the previous entry's hash. O(1).
   * @returns {{ hash: string, prevHash: string }}
   */
  static append(prevHash, payload) {
    const prev = prevHash || HashChain.GENESIS;
    return { hash: HashChain.hashOf(prev, payload), prevHash: prev };
  }

  /**
   * Verify a stored chain. O(n).
   *
   * @param {Array} entries         Stored entries, in chain order.
   * @param {(entry, index) => string} getPayload  Returns the canonical
   *   payload string for an entry (e.g. `e => e.payload`). Defaults to
   *   reading `entry.payload`.
   * @returns {{ valid: boolean, checked: number, tamperedIndex?: number }}
   *   `valid: false` with `tamperedIndex` = index of the first bad entry:
   *   either its stored hash doesn't match the recomputed one, or its
   *   stored prevHash doesn't match the previous entry's hash (catches
   *   edited payloads, edited hashes, and insertions/deletions).
   */
  static verify(entries, getPayload = (e) => e.payload) {
    let prev = HashChain.GENESIS;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const expected = HashChain.hashOf(prev, getPayload(entry, i));
      if (entry.hash !== expected || entry.prevHash !== prev) {
        return { valid: false, checked: i + 1, tamperedIndex: i };
      }
      prev = entry.hash;
    }
    return { valid: true, checked: entries.length };
  }

  /**
   * In-memory convenience wrapper (tests, benchmarks, non-persistent use).
   */
  constructor() {
    this.entries = [];
    this.lastHash = HashChain.GENESIS;
  }

  get length() {
    return this.entries.length;
  }

  /** Append a payload in memory; returns the stored entry. O(1). */
  append(payload) {
    const { hash, prevHash } = HashChain.append(this.lastHash, payload);
    const entry = { index: this.entries.length, prevHash, hash, payload };
    this.entries.push(entry);
    this.lastHash = hash;
    return entry;
  }

  /** Verify this instance's own chain. */
  verify() {
    return HashChain.verify(this.entries);
  }
}

module.exports = { HashChain, sha256 };
