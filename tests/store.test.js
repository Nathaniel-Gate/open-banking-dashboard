/**
 * Tests for the append/merge-only transaction store — these encode the
 * repo's core design guarantee: a sync can never lose data.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { TransactionStore } = require('../server/store');

function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'obd-store-'));
  return path.join(dir, 'transactions.json');
}

function txn(id, overrides = {}) {
  return {
    id,
    accountId: 'acc_1',
    date: '2026-06-01',
    timestamp: '2026-06-01T12:00:00Z',
    description: `Merchant ${id}`,
    category: 'Groceries',
    amountMinor: -1000,
    currency: 'GBP',
    source: 'demo',
    ...overrides,
  };
}

test('merge adds new transactions', () => {
  const store = new TransactionStore(tmpFile());
  const result = store.merge([txn('a'), txn('b')]);
  assert.deepEqual(result, { added: 2, updated: 0, total: 2 });
  assert.equal(store.count(), 2);
});

test('GUARANTEE: a fetch missing older transactions never removes them', () => {
  const store = new TransactionStore(tmpFile());
  store.merge([txn('old_1'), txn('old_2'), txn('old_3')]);

  // Next sync returns only one new transaction (e.g. a short fetch window).
  const result = store.merge([txn('new_1')]);

  assert.equal(result.added, 1);
  assert.equal(result.total, 4, 'older transactions must survive a short fetch');
  const ids = store.getAll().map((t) => t.id);
  for (const id of ['old_1', 'old_2', 'old_3', 'new_1']) {
    assert.ok(ids.includes(id), `${id} must still be in the ledger`);
  }
});

test('GUARANTEE: an empty fetch is a complete no-op', () => {
  const file = tmpFile();
  const store = new TransactionStore(file);
  store.merge([txn('a')]);
  const before = fs.readFileSync(file, 'utf8');

  const result = store.merge([]);

  assert.deepEqual(result, { added: 0, updated: 0, total: 1 });
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'file must be byte-identical');
});

test('GUARANTEE: a failed fetch (merge never called) leaves the file untouched', () => {
  const file = tmpFile();
  const store = new TransactionStore(file);
  store.merge([txn('a'), txn('b')]);
  const before = fs.readFileSync(file, 'utf8');

  // Simulate the sync orchestrator's behaviour on connector failure:
  // the connector throws, so merge() is simply never called.
  const failingFetch = async () => {
    throw new Error('429 Too Many Requests');
  };
  return failingFetch().catch(() => {
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    assert.equal(store.count(), 2);
  });
});

test('merge updates an existing transaction by id (fresh wins)', () => {
  const store = new TransactionStore(tmpFile());
  store.merge([txn('a', { amountMinor: -500, description: 'Pending hold' })]);

  const result = store.merge([txn('a', { amountMinor: -520, description: 'Settled charge' })]);

  assert.deepEqual(result, { added: 0, updated: 1, total: 1 });
  const [only] = store.getAll();
  assert.equal(only.amountMinor, -520);
  assert.equal(only.description, 'Settled charge');
});

test('merge is idempotent — re-syncing the same data changes nothing', () => {
  const store = new TransactionStore(tmpFile());
  const batch = [txn('a'), txn('b'), txn('c')];
  store.merge(batch);
  const result = store.merge(batch);
  assert.equal(result.total, 3);
  assert.equal(store.count(), 3);
});

test('ledger persists across store instances (round-trip)', () => {
  const file = tmpFile();
  new TransactionStore(file).merge([txn('a'), txn('b')]);

  const reopened = new TransactionStore(file);
  assert.equal(reopened.count(), 2);
  assert.deepEqual(reopened.getAll().map((t) => t.id).sort(), ['a', 'b']);
});

test('a corrupt ledger file does not crash the store', () => {
  const file = tmpFile();
  fs.writeFileSync(file, '{not valid json');
  const store = new TransactionStore(file);
  assert.equal(store.count(), 0);
  store.merge([txn('a')]);
  assert.equal(store.count(), 1);
});

test('getAll returns newest first', () => {
  const store = new TransactionStore(tmpFile());
  store.merge([
    txn('a', { date: '2026-01-05', timestamp: '2026-01-05T09:00:00Z' }),
    txn('b', { date: '2026-03-10', timestamp: '2026-03-10T09:00:00Z' }),
    txn('c', { date: '2026-02-20', timestamp: '2026-02-20T09:00:00Z' }),
  ]);
  assert.deepEqual(store.getAll().map((t) => t.id), ['b', 'c', 'a']);
});

test('merge rejects transactions without an id', () => {
  const store = new TransactionStore(tmpFile());
  assert.throws(() => store.merge([{ description: 'no id' }]), TypeError);
});

test('merge rejects non-array input', () => {
  const store = new TransactionStore(tmpFile());
  assert.throws(() => store.merge({ id: 'a' }), TypeError);
});

test('numeric and string ids that collide are treated as the same transaction', () => {
  const store = new TransactionStore(tmpFile());
  store.merge([txn(123)]);
  const result = store.merge([txn('123', { amountMinor: -999 })]);
  assert.deepEqual(result, { added: 0, updated: 1, total: 1 });
});
