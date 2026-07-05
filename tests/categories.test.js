/** Tests for bank-category → canonical-category mapping. */

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  CATEGORIES,
  MONZO_MAP,
  STARLING_MAP,
  normaliseCategory,
} = require('../server/categories');

test('canonical category list is stable and includes Other', () => {
  assert.ok(CATEGORIES.includes('Other'));
  assert.ok(CATEGORIES.includes('Income'));
  assert.equal(new Set(CATEGORIES).size, CATEGORIES.length, 'no duplicates');
});

test('every Monzo mapping targets a canonical category', () => {
  for (const [raw, mapped] of Object.entries(MONZO_MAP)) {
    assert.ok(CATEGORIES.includes(mapped), `${raw} → ${mapped} must be canonical`);
  }
});

test('every Starling mapping targets a canonical category', () => {
  for (const [raw, mapped] of Object.entries(STARLING_MAP)) {
    assert.ok(CATEGORIES.includes(mapped), `${raw} → ${mapped} must be canonical`);
  }
});

test('Monzo categories map as expected', () => {
  assert.equal(normaliseCategory('monzo', 'eating_out'), 'Eating Out');
  assert.equal(normaliseCategory('monzo', 'groceries'), 'Groceries');
  assert.equal(normaliseCategory('monzo', 'subscriptions'), 'Bills');
  assert.equal(normaliseCategory('monzo', 'transport'), 'Transport');
  assert.equal(normaliseCategory('monzo', 'savings'), 'Transfers');
});

test('Starling categories map as expected', () => {
  assert.equal(normaliseCategory('starling', 'EATING_OUT'), 'Eating Out');
  assert.equal(normaliseCategory('starling', 'BILLS_AND_SERVICES'), 'Bills');
  assert.equal(normaliseCategory('starling', 'HOLIDAYS'), 'Entertainment');
  assert.equal(normaliseCategory('starling', 'MORTGAGE'), 'Housing');
  assert.equal(normaliseCategory('starling', 'SALARY'), 'Income');
});

test('mapping is case-insensitive per source convention', () => {
  assert.equal(normaliseCategory('monzo', 'EATING_OUT'), 'Eating Out');
  assert.equal(normaliseCategory('starling', 'eating_out'), 'Eating Out');
});

test('unknown or missing categories fall back to Other', () => {
  assert.equal(normaliseCategory('monzo', 'quantum_snacks'), 'Other');
  assert.equal(normaliseCategory('starling', 'NOT_A_CATEGORY'), 'Other');
  assert.equal(normaliseCategory('monzo', undefined), 'Other');
  assert.equal(normaliseCategory('monzo', ''), 'Other');
});

test('demo source passes canonical categories through and rejects junk', () => {
  assert.equal(normaliseCategory('demo', 'Groceries'), 'Groceries');
  assert.equal(normaliseCategory('demo', 'made-up'), 'Other');
});
