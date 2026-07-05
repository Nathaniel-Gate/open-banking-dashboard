/** Tests for the demo data generator — determinism and sanity. */

const test = require('node:test');
const assert = require('node:assert/strict');

const { generate } = require('../server/connectors/demo');
const { CATEGORIES } = require('../server/categories');

const FIXED = { seed: 42, days: 180, endDate: '2026-06-30' };

test('same seed and end date produce byte-identical output', () => {
  const a = generate(FIXED);
  const b = generate(FIXED);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test('different seeds produce different data', () => {
  const a = generate(FIXED);
  const b = generate({ ...FIXED, seed: 7 });
  assert.notEqual(JSON.stringify(a.transactions), JSON.stringify(b.transactions));
  assert.notEqual(a.accounts[0].id, b.accounts[0].id);
});

test('transaction ids are unique', () => {
  const { transactions } = generate(FIXED);
  const ids = new Set(transactions.map((t) => t.id));
  assert.equal(ids.size, transactions.length);
});

test('all dates fall inside the requested window', () => {
  const { transactions } = generate(FIXED);
  const start = new Date('2026-06-30T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - (FIXED.days - 1));
  const startIso = start.toISOString().slice(0, 10);
  for (const t of transactions) {
    assert.ok(t.date >= startIso && t.date <= FIXED.endDate, `${t.date} out of range`);
  }
});

test('amounts are signed correctly: income positive, spend negative', () => {
  const { transactions } = generate(FIXED);
  const salary = transactions.filter((t) => t.category === 'Income');
  const groceries = transactions.filter((t) => t.category === 'Groceries');
  assert.ok(salary.length >= 5, 'roughly monthly salary over 180 days');
  assert.ok(salary.every((t) => t.amountMinor > 0));
  assert.ok(groceries.length > 0);
  assert.ok(groceries.every((t) => t.amountMinor < 0));
});

test('every generated category is canonical', () => {
  const { transactions } = generate(FIXED);
  for (const t of transactions) {
    assert.ok(CATEGORIES.includes(t.category), `${t.category} must be canonical`);
  }
});

test('every transaction has the full normalised shape', () => {
  const { transactions } = generate(FIXED);
  for (const t of transactions) {
    assert.equal(typeof t.id, 'string');
    assert.equal(typeof t.accountId, 'string');
    assert.match(t.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(t.timestamp, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/);
    assert.equal(typeof t.description, 'string');
    assert.ok(Number.isInteger(t.amountMinor), 'amounts are integer minor units');
    assert.equal(t.currency, 'GBP');
    assert.equal(t.source, 'demo');
  }
});

test('generated volume is realistic (roughly 2-8 transactions a day)', () => {
  const { transactions } = generate(FIXED);
  const perDay = transactions.length / FIXED.days;
  assert.ok(perDay > 1 && perDay < 10, `got ${perDay.toFixed(1)}/day`);
});

test('accounts carry plausible balances and required fields', () => {
  const { accounts } = generate(FIXED);
  assert.equal(accounts.length, 2);
  for (const acc of accounts) {
    assert.equal(typeof acc.id, 'string');
    assert.equal(typeof acc.name, 'string');
    assert.equal(acc.currency, 'GBP');
    assert.ok(Number.isInteger(acc.balanceMinor));
  }
});
