/**
 * Monzo connector.
 *
 * Auth: a Monzo OAuth access token, read from MONZO_ACCESS_TOKEN. See the
 * README for the OAuth walkthrough (Monzo has no long-lived personal
 * tokens for production accounts — you create an OAuth client at
 * https://developers.monzo.com and exchange the authorisation code).
 *
 * API shapes follow https://docs.monzo.com:
 *   GET /accounts
 *   GET /balance?account_id=...
 *   GET /transactions?account_id=...&since=...&expand[]=merchant
 */

const { normaliseCategory } = require('../categories');

const BASE = 'https://api.monzo.com';

async function monzoGet(pathname, params = {}) {
  const url = new URL(BASE + pathname);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((item) => url.searchParams.append(k, item));
    else if (v !== undefined) url.searchParams.set(k, v);
  }
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${process.env.MONZO_ACCESS_TOKEN}` },
  });
  if (!res.ok) {
    throw new Error(`Monzo API ${pathname} failed: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

/** Convert one Monzo transaction to the dashboard's normalised shape. */
function normaliseTransaction(t, accountId) {
  const merchant = t.merchant && typeof t.merchant === 'object' ? t.merchant : null;
  return {
    id: t.id,
    accountId,
    date: t.created.slice(0, 10),
    timestamp: t.created,
    description: (merchant && merchant.name) || t.description || 'Unknown',
    category: normaliseCategory('monzo', t.category || (merchant && merchant.category)),
    amountMinor: t.amount, // Monzo amounts are already signed minor units
    currency: t.currency || 'GBP',
    source: 'monzo',
  };
}

function createMonzoConnector() {
  return {
    name: 'monzo',
    isConfigured: () => Boolean(process.env.MONZO_ACCESS_TOKEN),

    async fetchAccounts() {
      const { accounts } = await monzoGet('/accounts');
      const open = (accounts || []).filter((a) => !a.closed);
      const result = [];
      for (const acc of open) {
        const balance = await monzoGet('/balance', { account_id: acc.id });
        result.push({
          id: acc.id,
          name: acc.description || 'Monzo Account',
          institution: 'Monzo',
          balanceMinor: balance.balance,
          currency: balance.currency || 'GBP',
        });
      }
      return result;
    },

    /**
     * Fetch transactions for all open accounts since `sinceIso`.
     * Throws on any API failure — the caller must not merge partial data.
     */
    async fetchTransactions({ sinceIso } = {}) {
      const { accounts } = await monzoGet('/accounts');
      const open = (accounts || []).filter((a) => !a.closed);
      const all = [];
      for (const acc of open) {
        const { transactions } = await monzoGet('/transactions', {
          account_id: acc.id,
          since: sinceIso,
          'expand[]': 'merchant',
        });
        // Skip declined transactions — money never moved.
        for (const t of transactions || []) {
          if (t.decline_reason) continue;
          all.push(normaliseTransaction(t, acc.id));
        }
      }
      return all;
    },
  };
}

module.exports = { createMonzoConnector, normaliseTransaction };
