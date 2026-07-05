/**
 * Canonical spending categories, plus mappings from each bank's own
 * category vocabulary onto them.
 *
 * Monzo and Starling each expose their own category enums; the dashboard
 * normalises everything to one small, stable set so charts and filters
 * behave identically regardless of which bank a transaction came from.
 */

const CATEGORIES = [
  'Groceries',
  'Eating Out',
  'Transport',
  'Bills',
  'Entertainment',
  'Shopping',
  'Housing',
  'Health',
  'Income',
  'Transfers',
  'Other',
];

// Monzo transaction categories → canonical.
// https://docs.monzo.com/#transactions
const MONZO_MAP = {
  groceries: 'Groceries',
  eating_out: 'Eating Out',
  transport: 'Transport',
  bills: 'Bills',
  subscriptions: 'Bills',
  entertainment: 'Entertainment',
  shopping: 'Shopping',
  general: 'Other',
  holidays: 'Entertainment',
  personal_care: 'Health',
  medical: 'Health',
  family: 'Shopping',
  income: 'Income',
  salary: 'Income',
  transfers: 'Transfers',
  savings: 'Transfers',
  cash: 'Other',
  expenses: 'Other',
  charity: 'Other',
};

// Starling spendingCategory values → canonical.
// https://developer.starlingbank.com/docs
const STARLING_MAP = {
  GROCERIES: 'Groceries',
  EATING_OUT: 'Eating Out',
  TRANSPORT: 'Transport',
  BILLS_AND_SERVICES: 'Bills',
  SUBSCRIPTIONS: 'Bills',
  ENTERTAINMENT: 'Entertainment',
  SHOPPING: 'Shopping',
  LIFESTYLE: 'Entertainment',
  HOLIDAYS: 'Entertainment',
  GENERAL: 'Other',
  HOME: 'Housing',
  RENT: 'Housing',
  MORTGAGE: 'Housing',
  WELLNESS: 'Health',
  MEDICAL: 'Health',
  INCOME: 'Income',
  SALARY: 'Income',
  SAVING: 'Transfers',
  TRANSFERS: 'Transfers',
  PAYMENTS: 'Other',
  CHARITY: 'Other',
  GIFTS: 'Shopping',
  PETS: 'Other',
  FAMILY: 'Shopping',
};

/**
 * Map a bank-specific category string to a canonical category.
 *
 * @param {'monzo'|'starling'|string} source  Which connector produced it.
 * @param {string} raw                        The bank's own category value.
 * @returns {string}                          One of CATEGORIES (falls back to 'Other').
 */
function normaliseCategory(source, raw) {
  if (!raw) return 'Other';
  if (source === 'monzo') return MONZO_MAP[String(raw).toLowerCase()] || 'Other';
  if (source === 'starling') return STARLING_MAP[String(raw).toUpperCase()] || 'Other';
  // Demo (and any future connector) is expected to emit canonical categories.
  return CATEGORIES.includes(raw) ? raw : 'Other';
}

module.exports = { CATEGORIES, MONZO_MAP, STARLING_MAP, normaliseCategory };
