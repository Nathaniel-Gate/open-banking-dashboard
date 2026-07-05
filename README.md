# Open Banking Dashboard

A self-hosted personal finance dashboard for UK open-banking APIs — Monzo and Starling connectors, a loss-proof transaction ledger, and a demo mode that runs with zero credentials.

![Node](https://img.shields.io/badge/node-%E2%89%A518-339933?logo=node.js&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)
![Dependencies](https://img.shields.io/badge/runtime%20deps-2-lightgrey)
![Tests](https://img.shields.io/badge/tests-node%20--test-brightgreen)

```
┌──────────────────────────────────────────────────────────────────┐
│ ▐█ Open Banking Dashboard          [DEMO MODE] Synced 17:11 Sync │
├──────────────────┬───────────────────┬───────────────────────────┤
│ TOTAL BALANCE    │ IN THIS MONTH     │ OUT THIS MONTH            │
│ £7,516.68        │ £2,885.00         │ £1,665.23                 │
├──────────────────┴────────┬──────────┴───────────────────────────┤
│ Spending by category      │ Money in / out (6 months)            │
│      ╭────╮   ● Housing   │  £3k ┤ ▓▓ ░░  ▓▓ ░░  ▓▓ ░░  ▓▓ ░░    │
│     │ £3.0k │ ● Eating Out│  £2k ┤ ▓▓ ░░  ▓▓ ░░  ▓▓ ░░  ▓▓ ░░    │
│      ╰────╯   ● Bills …   │  £1k ┤ ▓▓ ░░  ▓▓ ░░  ▓▓ ░░  ▓▓ ░░    │
│    (donut, hover ££)      │      └─Feb────Mar────Apr────May──    │
├───────────────────────────┴──────────────────────────────────────┤
│ Recent transactions                        [ search…           ] │
│ 5 Jul  Brew & Bean Coffee      (Eating Out)              −£4.63  │
│ 5 Jul  RideShare UK            (Transport)              −£15.00  │
│ 1 Jul  Rowan Property Mgmt     (Housing)              −£1,425.00 │
└──────────────────────────────────────────────────────────────────┘
```

## What it does

- Pulls accounts, balances, and transactions from **Monzo** and **Starling** through their official APIs, normalises everything (categories, signed minor-unit amounts, one transaction shape) and stores it locally.
- Serves a single-page dashboard: balance summary cards, spending-by-category donut, monthly in/out chart, and a searchable transaction table. Vanilla JS, hand-rolled SVG charts, no frontend framework, dark and light themes.
- Runs a background sync on a rate-limited schedule, and exposes a small JSON API you can build on.
- **Demo mode is the default**: with no credentials configured, a deterministic generator produces six months of realistic synthetic UK transactions from a fixed seed, so `npm install && npm start` gives you the full working app in under a minute.

## Architecture

```
                    ┌────────────────────────────────────────────┐
                    │                 server/                    │
                    │                                            │
 Monzo API ────────▶│ connectors/monzo.js ──┐                    │
 Starling API ─────▶│ connectors/starling.js├─▶ sync.js ─▶ store.js
 (none needed) ────▶│ connectors/demo.js ───┘      ▲        (append/
                    │                              │       merge-only
                    │            scheduler.js ─────┘        JSON ledger)
                    │        (rate-limited, 15 min)             │
                    │                                           ▼
                    │  app.js (Express) ◀── /api/* ◀── data/*.json
                    └───────────┬────────────────────────────────┘
                                ▼
                    public/  (vanilla JS + SVG charts)
```

Every connector implements the same four-method interface (`name`, `isConfigured`, `fetchAccounts`, `fetchTransactions`) and **throws on any failure** — that contract is what makes the storage guarantee below hold.

## Design decision: the ledger can never lose data

> The failure mode this design eliminates: a sync hits a rate limit (HTTP 429),
> gets back an empty or partial response, and the app happily writes it over
> your transaction history. That must be impossible **by construction**, not
> by hoping the API behaves.

The transaction store (`server/store.js`) is **append/merge-only**:

1. **Merge, never replace.** Syncs merge by transaction id — new ids are added, existing ids are updated in place (banks refine pending holds into settled amounts). Transactions absent from a fetch are always kept, so a short fetch window or partial response can only ever add or refresh data.
2. **Failed fetches never touch the store.** Connectors throw on any error; the sync orchestrator only merges after a connector's fetch fully succeeds. A 429, a network blip, or an expired token leaves the ledger byte-for-byte untouched.
3. **Atomic writes.** The ledger is written to a temp file and renamed into place, so a crash mid-write cannot corrupt it.

These guarantees are encoded as tests (`tests/store.test.js` — look for the `GUARANTEE:` cases), not just comments. Related: the sync scheduler enforces a minimum interval (default 15 minutes) plus a cooldown on manual syncs, because polling bank APIs aggressively is precisely how you earn the 429s in the first place.

## Quickstart

```bash
git clone https://github.com/Nathaniel-Gate/open-banking-dashboard.git
cd open-banking-dashboard
npm install
npm start
```

Open http://127.0.0.1:3000 — the dashboard starts in **demo mode** with generated data. No credentials, no signup, nothing leaves your machine.

Run the tests:

```bash
npm test
```

## Connecting real accounts

Copy `.env.example` to `.env`, then configure one or both banks. When any bank token is present (and `DEMO_MODE` isn't `true`), the app switches to live mode. Demo and live data are kept in separate ledger files, so experimenting in demo mode never touches real history.

### Starling (simplest)

Starling issues long-lived Personal Access Tokens directly:

1. Create an account at [developer.starlingbank.com](https://developer.starlingbank.com) and register a Personal Access application.
2. Grant it the scopes `account:read`, `balance:read`, `transaction:read`.
3. Put the token in `.env` as `STARLING_ACCESS_TOKEN=...`

### Monzo

Monzo has no personal tokens for production accounts — you go through their OAuth flow once and supply the resulting access token. Honestly stated: this is more manual, and tokens expire (hours for non-approved clients), so treat Monzo support as a working integration you'll re-authorise periodically rather than set-and-forget.

1. Create an OAuth client at [developers.monzo.com](https://developers.monzo.com) (confidentiality: *Confidential*).
2. Direct your browser to `https://auth.monzo.com/?client_id=<CLIENT_ID>&redirect_uri=<REDIRECT_URI>&response_type=code&state=<RANDOM>` and approve.
3. Exchange the returned `code` for an access token (`POST https://api.monzo.com/oauth2/token` with your client id/secret) and approve the data access prompt in the Monzo app.
4. Put the access token in `.env` as `MONZO_ACCESS_TOKEN=...`

## API

| Endpoint | Description |
|---|---|
| `GET /api/status` | Mode, active connectors, last sync result, ledger size |
| `GET /api/accounts` | Accounts with balances (minor units) |
| `GET /api/transactions?limit=&q=` | Newest-first transactions, searchable |
| `GET /api/summary` | Category spend (30 days) + monthly in/out (6 months) |
| `POST /api/sync` | Manual sync — returns `429` if inside the cooldown window |

## Security notes

- **Tokens live only in environment variables** (`.env`, which is gitignored). They are never written to disk or logged.
- **Localhost by default.** The server binds to `127.0.0.1`; exposing it further is a deliberate act (set `HOST`), and you should put real authentication in front of it if you do.
- **Your data stays local.** Transactions are stored as JSON under `data/` (gitignored). There is no analytics, no telemetry, and no third-party service in the data path.
- Bank connectors use read-only scopes; this app never initiates payments.

## License

MIT © 2026 Nathaniel Gate
