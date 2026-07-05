/**
 * Express app: static dashboard + JSON API.
 *
 *   GET  /api/status        — mode, connectors, last sync, ledger size
 *   GET  /api/accounts      — balances per account
 *   GET  /api/transactions  — ?limit=&q= newest-first, searchable
 *   GET  /api/summary       — category spend (30d) + monthly in/out (6mo)
 *   POST /api/sync          — manual sync (rate-limited by the scheduler)
 */

const express = require('express');
const path = require('path');

function monthKey(date) {
  return String(date).slice(0, 7); // YYYY-MM
}

function buildSummary(transactions, { now = new Date() } = {}) {
  const cutoff30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  // Spend by category, last 30 days (outgoing only, transfers excluded —
  // moving money to savings isn't spending).
  const byCategory = new Map();
  for (const t of transactions) {
    if (t.amountMinor >= 0) continue;
    if (t.category === 'Transfers') continue;
    if (t.date < cutoff30) continue;
    byCategory.set(t.category, (byCategory.get(t.category) || 0) + Math.abs(t.amountMinor));
  }
  const categories = [...byCategory.entries()]
    .map(([category, totalMinor]) => ({ category, totalMinor }))
    .sort((a, b) => b.totalMinor - a.totalMinor);

  // Monthly in/out for the last 6 calendar months.
  const months = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push(monthKey(d.toISOString()));
  }
  const monthly = months.map((month) => {
    let inMinor = 0;
    let outMinor = 0;
    for (const t of transactions) {
      if (monthKey(t.date) !== month) continue;
      if (t.category === 'Transfers') continue;
      if (t.amountMinor >= 0) inMinor += t.amountMinor;
      else outMinor += Math.abs(t.amountMinor);
    }
    return { month, inMinor, outMinor };
  });

  return { categories, monthly };
}

function createApp({ store, syncRunner, scheduler, mode, connectors }) {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '../public')));

  app.get('/api/status', (req, res) => {
    res.json({
      ok: true,
      mode,
      connectors: connectors.map((c) => ({ name: c.name, configured: c.isConfigured() })),
      lastSync: scheduler.lastResult ? scheduler.lastResult.at : null,
      lastSyncOk: scheduler.lastResult ? scheduler.lastResult.ok : null,
      transactionCount: store.count(),
    });
  });

  app.get('/api/accounts', (req, res) => {
    res.json({ accounts: syncRunner.getAccounts() });
  });

  app.get('/api/transactions', (req, res) => {
    const limit = Math.min(Number.parseInt(req.query.limit, 10) || 50, 500);
    const q = String(req.query.q || '').trim().toLowerCase();
    let txns = store.getAll();
    if (q) {
      txns = txns.filter(
        (t) =>
          String(t.description).toLowerCase().includes(q) ||
          String(t.category).toLowerCase().includes(q)
      );
    }
    res.json({ total: txns.length, transactions: txns.slice(0, limit) });
  });

  app.get('/api/summary', (req, res) => {
    res.json(buildSummary(store.getAll()));
  });

  app.post('/api/sync', async (req, res) => {
    const result = await scheduler.trigger();
    if (result.skipped) {
      return res
        .status(429)
        .json({ ok: false, reason: result.reason, retryInMs: result.retryInMs || null });
    }
    res.json(result);
  });

  return app;
}

module.exports = { createApp, buildSummary };
