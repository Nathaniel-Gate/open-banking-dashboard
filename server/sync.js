/**
 * Sync orchestrator — fetches from every active connector and merges the
 * results into the store.
 *
 * The no-data-loss contract lives here:
 *   - each connector's fetch either fully succeeds or throws
 *   - a throw means NOTHING from that connector is merged this round
 *   - the store itself never deletes, so even a successful-but-short
 *     fetch can only add or update
 *
 * Account balances are kept in a separate snapshot file with the same
 * posture: a failed fetch leaves the last known balances in place.
 */

const fs = require('fs');
const path = require('path');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

function createSyncRunner({ store, connectors, accountsFile }) {
  async function runSync() {
    const sinceIso = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const results = [];

    for (const connector of connectors) {
      try {
        // Fetch everything for this connector FIRST; merge only after
        // both calls succeed, so a mid-sync failure changes nothing.
        const [accounts, transactions] = await Promise.all([
          connector.fetchAccounts(),
          connector.fetchTransactions({ sinceIso }),
        ]);

        const { added, updated, total } = store.merge(transactions);

        // Update this connector's balances, preserving other connectors'.
        const snapshot = readJson(accountsFile, { accounts: [] });
        const others = (snapshot.accounts || []).filter(
          (a) => !accounts.some((n) => n.id === a.id)
        );
        writeJsonAtomic(accountsFile, {
          accounts: [...others, ...accounts],
          updatedAt: new Date().toISOString(),
        });

        results.push({ connector: connector.name, ok: true, added, updated, total });
      } catch (err) {
        // Ledger and balances left untouched for this connector.
        results.push({ connector: connector.name, ok: false, error: err.message });
        console.warn(`[sync] ${connector.name} failed (${err.message}) — store left untouched`);
      }
    }

    return results;
  }

  function getAccounts() {
    return readJson(accountsFile, { accounts: [] }).accounts || [];
  }

  return { runSync, getAccounts };
}

module.exports = { createSyncRunner };
