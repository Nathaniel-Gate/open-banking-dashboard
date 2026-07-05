/** Dashboard bootstrap: fetch API data and render every section. */

(function () {
  'use strict';

  const { renderDonut, renderBars, colorFor, money } = window.Charts;

  const $ = (id) => document.getElementById(id);

  async function getJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} → ${res.status}`);
    return res.json();
  }

  // ── Status / header ──────────────────────────────────────────────────
  async function loadStatus() {
    const status = await getJson('/api/status');
    const badge = $('mode-badge');
    badge.hidden = false;
    badge.textContent = status.mode === 'demo' ? 'Demo mode' : 'Live';
    if (status.lastSync) {
      const when = new Date(status.lastSync).toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
      });
      $('last-sync').textContent = status.lastSyncOk === false
        ? `Last sync failed — showing saved data`
        : `Synced ${when}`;
    }
  }

  // ── Balance cards ────────────────────────────────────────────────────
  async function loadAccounts() {
    const { accounts } = await getJson('/api/accounts');
    const total = accounts.reduce((s, a) => s + a.balanceMinor, 0);
    $('total-balance').textContent = money(total);
    $('account-list').textContent = accounts
      .map((a) => `${a.name} ${money(a.balanceMinor)}`)
      .join('  ·  ');
  }

  // ── Charts + monthly cards ───────────────────────────────────────────
  async function loadSummary() {
    const summary = await getJson('/api/summary');
    renderDonut($('donut'), $('donut-legend'), summary.categories);
    renderBars($('bars'), $('bars-legend'), summary.monthly);

    const current = summary.monthly[summary.monthly.length - 1];
    if (current) {
      $('month-in').textContent = money(current.inMinor);
      $('month-out').textContent = money(current.outMinor);
    }
  }

  // ── Transactions table ───────────────────────────────────────────────
  async function loadTransactions(query = '') {
    const url = query
      ? `/api/transactions?limit=50&q=${encodeURIComponent(query)}`
      : '/api/transactions?limit=50';
    const { transactions } = await getJson(url);

    const tbody = $('txn-rows');
    tbody.innerHTML = '';
    $('txn-empty').hidden = transactions.length > 0;

    const fmtDate = (iso) =>
      new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      });

    for (const t of transactions) {
      const tr = document.createElement('tr');

      const date = document.createElement('td');
      date.className = 'date';
      date.textContent = fmtDate(t.date);

      const desc = document.createElement('td');
      desc.className = 'desc';
      desc.textContent = t.description;

      const cat = document.createElement('td');
      const chip = document.createElement('span');
      chip.className = 'chip';
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = colorFor(t.category);
      chip.append(sw, document.createTextNode(t.category));
      cat.appendChild(chip);

      const amt = document.createElement('td');
      amt.className = t.amountMinor >= 0 ? 'num credit' : 'num';
      amt.textContent = t.amountMinor >= 0
        ? `+${money(t.amountMinor)}`
        : `−${money(Math.abs(t.amountMinor))}`;

      tr.append(date, desc, cat, amt);
      tbody.appendChild(tr);
    }
  }

  // ── Sync button ──────────────────────────────────────────────────────
  async function syncNow() {
    const btn = $('sync-btn');
    btn.disabled = true;
    btn.textContent = 'Syncing…';
    try {
      const res = await fetch('/api/sync', { method: 'POST' });
      const body = await res.json();
      if (res.status === 429) {
        const secs = Math.ceil((body.retryInMs || 0) / 1000);
        $('last-sync').textContent = `Rate-limited — try again in ${secs}s`;
      } else {
        await refreshAll();
      }
    } catch {
      $('last-sync').textContent = 'Sync failed — showing saved data';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sync now';
    }
  }

  async function refreshAll() {
    await Promise.all([loadStatus(), loadAccounts(), loadSummary(), loadTransactions($('search').value.trim())]);
  }

  // ── Wire up ──────────────────────────────────────────────────────────
  let searchTimer = null;
  $('search').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadTransactions(e.target.value.trim()), 200);
  });

  $('sync-btn').addEventListener('click', syncNow);

  refreshAll().catch((err) => {
    console.error(err);
    $('last-sync').textContent = 'Could not reach the server API';
  });

  // The first background sync may finish just after page load — refresh
  // once shortly after to pick it up.
  setTimeout(() => refreshAll().catch(() => {}), 1500);
})();
