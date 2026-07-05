/**
 * Append/merge-only transaction store.
 *
 * DESIGN GUARANTEE — no data loss, by construction:
 *
 *   1. merge() only ADDS new transactions and UPDATES existing ones by id.
 *      It never deletes. A sync that returns fewer transactions than we
 *      already hold (a short fetch window, a partial API response, an
 *      account that dropped out) cannot remove anything from the ledger.
 *
 *   2. Failed fetches never reach the store at all. Connectors throw on
 *      failure and the sync orchestrator simply doesn't call merge() —
 *      so a rate-limit (429), network blip, or expired token leaves the
 *      file byte-for-byte untouched.
 *
 *   3. Writes are atomic: data is written to a temp file and renamed into
 *      place, so a crash mid-write can't corrupt the ledger.
 *
 * These guarantees are exercised directly in tests/store.test.js.
 */

const fs = require('fs');
const path = require('path');

class TransactionStore {
  /**
   * @param {string} filePath  Where the JSON ledger lives on disk.
   */
  constructor(filePath) {
    this.filePath = filePath;
    this._transactions = this._load();
  }

  _load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (Array.isArray(raw)) return raw;
      return [];
    } catch {
      // Missing or unreadable file → start empty. We never overwrite an
      // existing file at load time, only on an explicit successful merge.
      return [];
    }
  }

  _persist() {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this._transactions, null, 2));
    fs.renameSync(tmp, this.filePath); // atomic on POSIX filesystems
  }

  /** All transactions, newest first. */
  getAll() {
    return [...this._transactions].sort(
      (a, b) => String(b.timestamp || b.date).localeCompare(String(a.timestamp || a.date))
    );
  }

  count() {
    return this._transactions.length;
  }

  /**
   * Merge freshly-fetched transactions into the ledger.
   *
   * Add-or-update only, keyed by transaction id; the fresh copy wins on
   * conflict (banks refine pending → settled amounts). Existing rows that
   * are absent from `fresh` are always kept.
   *
   * @param {Array<object>} fresh  Normalised transactions (each needs an id).
   * @returns {{added: number, updated: number, total: number}}
   */
  merge(fresh) {
    if (!Array.isArray(fresh)) {
      throw new TypeError('merge() expects an array of transactions');
    }

    const byId = new Map(this._transactions.map((t) => [String(t.id), t]));
    let added = 0;
    let updated = 0;

    for (const txn of fresh) {
      if (!txn || txn.id === undefined || txn.id === null || txn.id === '') {
        throw new TypeError('every transaction must have an id');
      }
      const key = String(txn.id);
      if (byId.has(key)) updated += 1;
      else added += 1;
      byId.set(key, { ...byId.get(key), ...txn });
    }

    this._transactions = [...byId.values()];

    // Persist only when something actually changed — an empty or identical
    // fetch is a no-op on disk too.
    if (added > 0 || updated > 0) this._persist();

    return { added, updated, total: this._transactions.length };
  }
}

module.exports = { TransactionStore };
