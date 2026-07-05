/**
 * Demo connector — generates realistic synthetic UK transactions from a
 * fixed seed, so the whole dashboard runs with zero credentials.
 *
 * The generator is deterministic: the same (seed, endDate) pair always
 * produces exactly the same accounts and transactions. That determinism is
 * asserted in tests/demo.test.js.
 *
 * Everything here is invented. Merchants are generic, amounts are drawn
 * from plausible ranges, and account ids are derived from the seed.
 */

const { CATEGORIES } = require('../categories');

/** Small, well-known seedable PRNG (mulberry32). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Invented merchant pool: [name, category, minPence, maxPence, weekly frequency]
const MERCHANTS = [
  ['Fresh Fields Supermarket', 'Groceries', 1200, 8500, 2.2],
  ['Corner Grocer', 'Groceries', 300, 1800, 1.5],
  ['Brew & Bean Coffee', 'Eating Out', 280, 650, 3.0],
  ['Noodle Republic', 'Eating Out', 900, 2400, 1.2],
  ['The Copper Kettle', 'Eating Out', 1500, 4500, 0.8],
  ['Slice House Pizza', 'Eating Out', 1100, 2800, 0.6],
  ['City Transit', 'Transport', 180, 950, 4.0],
  ['Northgate Rail', 'Transport', 800, 4200, 0.7],
  ['RideShare UK', 'Transport', 600, 2200, 0.9],
  ['Streamly', 'Entertainment', 999, 999, 0.23],
  ['Tunebox Music', 'Entertainment', 1199, 1199, 0.23],
  ['Odeon Row Cinema', 'Entertainment', 1100, 2600, 0.4],
  ['Page & Spine Books', 'Shopping', 800, 3500, 0.5],
  ['Thread Union Clothing', 'Shopping', 1900, 9500, 0.5],
  ['Everyday Pharmacy', 'Health', 400, 2200, 0.6],
  ['Peak Fitness Gym', 'Health', 3200, 3200, 0.23],
  ['Voltstream Energy', 'Bills', 8500, 14500, 0.23],
  ['AquaFlow Water', 'Bills', 3100, 3100, 0.23],
  ['Skyline Broadband', 'Bills', 3499, 3499, 0.23],
  ['Mobile One', 'Bills', 1500, 1500, 0.23],
];

const RENT_PENCE = 142500; // £1,425/month, invented
const SALARY_PENCE = 289400; // £2,894/month net, invented

function pad(n) {
  return String(n).padStart(2, '0');
}

function isoDate(d) {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * Generate a deterministic set of demo accounts + transactions.
 *
 * @param {object} opts
 * @param {number} [opts.seed=42]       PRNG seed — same seed, same data.
 * @param {number} [opts.days=180]      How many days of history to generate.
 * @param {string} [opts.endDate]       ISO date (YYYY-MM-DD) history ends on.
 *                                      Defaults to today (UTC).
 * @returns {{accounts: Array<object>, transactions: Array<object>}}
 */
function generate({ seed = 42, days = 180, endDate } = {}) {
  const rand = mulberry32(seed);
  const end = endDate ? new Date(`${endDate}T00:00:00Z`) : new Date();
  end.setUTCHours(0, 0, 0, 0);

  const accountId = `demo_acc_${seed.toString(36)}`;
  const savingsId = `demo_sav_${seed.toString(36)}`;
  const transactions = [];
  let counter = 0;

  const push = (dayDate, { description, category, amountMinor }) => {
    counter += 1;
    const hour = 8 + Math.floor(rand() * 14); // 08:00–21:59
    const minute = Math.floor(rand() * 60);
    const date = isoDate(dayDate);
    transactions.push({
      id: `demo_tx_${seed.toString(36)}_${counter}`,
      accountId,
      date,
      timestamp: `${date}T${pad(hour)}:${pad(minute)}:00Z`,
      description,
      category,
      amountMinor,
      currency: 'GBP',
      source: 'demo',
    });
  };

  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(end.getTime() - i * 24 * 60 * 60 * 1000);
    const dayOfMonth = day.getUTCDate();

    // Monthly fixtures: salary on the 25th, rent on the 1st.
    if (dayOfMonth === 25) {
      push(day, {
        description: 'Meridian Media Ltd — Salary',
        category: 'Income',
        amountMinor: SALARY_PENCE + Math.floor(rand() * 40) * 100 - 2000,
      });
    }
    if (dayOfMonth === 1) {
      push(day, {
        description: 'Rowan Property Mgmt — Rent',
        category: 'Housing',
        amountMinor: -RENT_PENCE,
      });
    }
    // Monthly transfer to savings on the 26th.
    if (dayOfMonth === 26) {
      push(day, {
        description: 'Transfer to Savings',
        category: 'Transfers',
        amountMinor: -(20000 + Math.floor(rand() * 15) * 1000),
      });
    }

    // Day-to-day spending, drawn per merchant from its weekly frequency.
    for (const [name, category, min, max, perWeek] of MERCHANTS) {
      if (rand() < perWeek / 7) {
        const amount = min + Math.floor(rand() * (max - min + 1));
        push(day, { description: name, category, amountMinor: -amount });
      }
    }

    // Occasional one-off refund, so the ledger has realistic credits.
    if (rand() < 0.02) {
      push(day, {
        description: 'Thread Union Clothing — Refund',
        category: 'Shopping',
        amountMinor: 1900 + Math.floor(rand() * 30) * 100,
      });
    }
  }

  // Balance = an invented opening float plus everything that happened.
  const net = transactions.reduce((sum, t) => sum + t.amountMinor, 0);
  const openingMinor = 485000; // £4,850 opening balance, invented
  const savingsMinor = 421000 + Math.floor(rand() * 500) * 100;

  const accounts = [
    {
      id: accountId,
      name: 'Demo Current Account',
      institution: 'Demo Bank',
      balanceMinor: openingMinor + net,
      currency: 'GBP',
    },
    {
      id: savingsId,
      name: 'Demo Savings',
      institution: 'Demo Bank',
      balanceMinor: savingsMinor,
      currency: 'GBP',
    },
  ];

  // Sanity: every category we emit must be canonical.
  for (const t of transactions) {
    if (!CATEGORIES.includes(t.category)) {
      throw new Error(`demo generator produced non-canonical category: ${t.category}`);
    }
  }

  return { accounts, transactions };
}

/** Connector interface implementation (see connectors/index.js). */
function createDemoConnector({ seed = 42 } = {}) {
  return {
    name: 'demo',
    isConfigured: () => true,
    async fetchAccounts() {
      return generate({ seed }).accounts;
    },
    async fetchTransactions() {
      return generate({ seed }).transactions;
    },
  };
}

module.exports = { generate, createDemoConnector, mulberry32 };
