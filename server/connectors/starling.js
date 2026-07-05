/**
 * Starling Bank connector.
 *
 * Auth: a Personal Access Token from https://developer.starlingbank.com,
 * read from STARLING_ACCESS_TOKEN. Scopes: account:read, balance:read,
 * transaction:read.
 *
 * API shapes follow https://developer.starlingbank.com/docs (v2):
 *   GET /api/v2/accounts
 *   GET /api/v2/accounts/{accountUid}/balance
 *   GET /api/v2/feed/account/{accountUid}/category/{categoryUid}?changesSince=...
 *
 * Feed items that aren't real spend are filtered out before they reach the
 * store: card-validation checks, reversed pre-authorisations, declined
 * payments, and zero-amount authorisations.
 */

const { normaliseCategory } = require('../categories');

const BASE = 'https://api.starlingbank.com/api/v2';

async function starlingGet(pathname, params = {}) {
  const url = new URL(BASE + pathname);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) url.searchParams.set(k, v);
  }
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${process.env.STARLING_ACCESS_TOKEN}` },
  });
  if (!res.ok) {
    throw new Error(`Starling API ${pathname} failed: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

/** True for feed items where money never actually left the account. */
function isNonSpend(item) {
  if (item.status === 'ACCOUNT_CHECK') return true; // card-validation check
  if (item.status === 'REVERSED') return true; // pre-auth taken then released
  if (item.status === 'DECLINED') return true; // payment bounced
  if (item.amount && item.amount.minorUnits === 0) return true; // £0 authorisation
  return false;
}

/** Convert one Starling feed item to the dashboard's normalised shape. */
function normaliseTransaction(item, accountUid) {
  const minor = item.amount ? item.amount.minorUnits : 0;
  const signed = item.direction === 'OUT' ? -Math.abs(minor) : Math.abs(minor);
  return {
    id: item.feedItemUid,
    accountId: accountUid,
    date: item.transactionTime.slice(0, 10),
    timestamp: item.transactionTime,
    description: item.counterPartyName || item.reference || 'Unknown',
    category: normaliseCategory('starling', item.spendingCategory),
    amountMinor: signed,
    currency: (item.amount && item.amount.currency) || 'GBP',
    source: 'starling',
  };
}

function createStarlingConnector() {
  return {
    name: 'starling',
    isConfigured: () => Boolean(process.env.STARLING_ACCESS_TOKEN),

    async fetchAccounts() {
      const { accounts } = await starlingGet('/accounts');
      const result = [];
      for (const acc of accounts || []) {
        const balance = await starlingGet(`/accounts/${acc.accountUid}/balance`);
        // totalEffectiveBalance includes money parked in savings spaces;
        // using effectiveBalance would make a transfer into a space look
        // like a drop in net worth.
        const effective = balance.totalEffectiveBalance || balance.effectiveBalance;
        result.push({
          id: acc.accountUid,
          name: acc.name || acc.accountType || 'Starling Account',
          institution: 'Starling',
          balanceMinor: effective ? effective.minorUnits : 0,
          currency: effective ? effective.currency : 'GBP',
        });
      }
      return result;
    },

    /**
     * Fetch feed items for each account's default category since `sinceIso`.
     * Throws on any API failure — the caller must not merge partial data.
     */
    async fetchTransactions({ sinceIso } = {}) {
      const { accounts } = await starlingGet('/accounts');
      const since = sinceIso || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const all = [];
      for (const acc of accounts || []) {
        const feed = await starlingGet(
          `/feed/account/${acc.accountUid}/category/${acc.defaultCategory}`,
          { changesSince: since }
        );
        for (const item of feed.feedItems || []) {
          if (isNonSpend(item)) continue;
          all.push(normaliseTransaction(item, acc.accountUid));
        }
      }
      return all;
    },
  };
}

module.exports = { createStarlingConnector, normaliseTransaction, isNonSpend };
