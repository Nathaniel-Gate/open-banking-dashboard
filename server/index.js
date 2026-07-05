/** Entrypoint: wire config → connectors → store → scheduler → HTTP. */

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const path = require('path');
const { TransactionStore } = require('./store');
const { resolveConnectors } = require('./connectors');
const { createSyncRunner } = require('./sync');
const { createScheduler } = require('./scheduler');
const { createApp } = require('./app');

const DATA_DIR = path.join(__dirname, '../data');
const PORT = Number.parseInt(process.env.PORT, 10) || 3000;
const SYNC_MINUTES = Number.parseInt(process.env.SYNC_INTERVAL_MINUTES, 10) || 15;

const { mode, connectors } = resolveConnectors();

// Demo and live data are kept in separate ledgers so trying demo mode
// can never touch (or be polluted by) your real transaction history.
const suffix = mode === 'demo' ? 'demo' : 'live';
const store = new TransactionStore(path.join(DATA_DIR, `transactions.${suffix}.json`));
const syncRunner = createSyncRunner({
  store,
  connectors,
  accountsFile: path.join(DATA_DIR, `accounts.${suffix}.json`),
});

const scheduler = createScheduler({
  run: syncRunner.runSync,
  intervalMs: SYNC_MINUTES * 60 * 1000,
  minGapMs: 60 * 1000,
});

const app = createApp({ store, syncRunner, scheduler, mode, connectors });

// Bind to localhost only — this is a personal dashboard, not a public site.
const HOST = process.env.HOST || '127.0.0.1';
app.listen(PORT, HOST, () => {
  console.log(`\n  Open Banking Dashboard`);
  console.log(`  http://${HOST}:${PORT}\n`);
  console.log(`  mode:       ${mode}${mode === 'demo' ? ' (no credentials needed)' : ''}`);
  console.log(`  connectors: ${connectors.map((c) => c.name).join(', ')}`);
  console.log(`  sync:       every ${SYNC_MINUTES} min (rate-limited)\n`);
  scheduler.start();
});
