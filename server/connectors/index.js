/**
 * Connector registry.
 *
 * Every connector implements the same small interface:
 *
 *   name           string — 'demo' | 'monzo' | 'starling'
 *   isConfigured() boolean — are its credentials present?
 *   fetchAccounts()             → Promise<Account[]>
 *   fetchTransactions({sinceIso}) → Promise<Transaction[]>
 *
 * Both fetch methods THROW on any failure. That contract is what makes the
 * store's no-data-loss guarantee hold: the sync orchestrator only merges
 * data from a fetch that fully succeeded.
 *
 * Normalised shapes:
 *   Account:     { id, name, institution, balanceMinor, currency }
 *   Transaction: { id, accountId, date, timestamp, description,
 *                  category, amountMinor, currency, source }
 *   (amountMinor is signed integer minor units: negative = money out)
 *
 * Demo mode is the DEFAULT: it is used whenever no bank token is set, or
 * when DEMO_MODE=true forces it.
 */

const { createDemoConnector } = require('./demo');
const { createMonzoConnector } = require('./monzo');
const { createStarlingConnector } = require('./starling');

/**
 * Decide which connectors are active for this process, from env config.
 * @returns {{mode: 'demo'|'live', connectors: Array<object>}}
 */
function resolveConnectors(env = process.env) {
  const monzo = createMonzoConnector();
  const starling = createStarlingConnector();
  const banksConfigured = [monzo, starling].filter((c) => c.isConfigured());

  const forceDemo = String(env.DEMO_MODE || '').toLowerCase() === 'true';
  if (forceDemo || banksConfigured.length === 0) {
    const seed = Number.parseInt(env.DEMO_SEED, 10);
    return {
      mode: 'demo',
      connectors: [createDemoConnector({ seed: Number.isFinite(seed) ? seed : 42 })],
    };
  }
  return { mode: 'live', connectors: banksConfigured };
}

module.exports = { resolveConnectors };
