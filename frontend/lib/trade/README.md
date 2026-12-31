# lib/trade (server-side console logic)

> Database, sign-in, pricing, uploads, matching and email-file code for the console.
> Last verified against code: 2026-12-31

## What it does
These files run only on the server (most start with `import "server-only"`). They open the shared SQLite file, check sign-in, price stock, read vendor Excel files, match buyers, and write offer emails as files.

## Where the code is
| File | What it does | Context file |
|---|---|---|
| `db.ts` | Opens `trade.db`, creates tables, `getSetting` and `setSetting` | [db-and-seed](context/db-and-seed.md) |
| `seed.ts`, `seed/` | First-run demo data | [db-and-seed](context/db-and-seed.md) |
| `auth.ts`, `password.ts`, `client-ip.ts` | Sign-in, sessions (stored as sha256 hashes), password hashing, and the trusted client address (`TRUSTED_PROXY_HOPS`). `supplier-portal.ts` and `supplier-onboarding.ts` pass that address to the backend as `x-cardboard-client-ip` | [auth-sessions](context/auth-sessions.md) |
| `pricing.ts`, `pricing-math.ts` | FX, margin, freight, price quotes. `pricing-math.ts` holds the pure maths and the 7-12% margin band for container price lists (small parcel orders use the backend rule, D-041; D-009: `BAND_MIN`, `BAND_MAX`, `bandedMargin`, `applyProfit`, `profitPolicyState`). Tested with `node --test scripts/pricing-math.test.mjs` | [pricing](context/pricing.md) |
| `uploads.ts`, `template.ts` | Store files, Excel template, row checks | [uploads-catalog](context/uploads-catalog.md) |
| `catalog.ts` | Product lines, allowed values, ports | [uploads-catalog](context/uploads-catalog.md) |
| `catalog-inventory.ts`, `inventory.ts`, `inventory-freshness.ts` | Read stock lots and catalog offers | [uploads-catalog](context/uploads-catalog.md) |
| `match.ts`, `geography.ts` | Score buyers against listings. `geography.ts` holds the country list (mirrors the backend, including common-name aliases and ISO alpha-3 codes; a backend test checks the copy matches) and the buyer target markets (D-008): `GULF`, `EU`, `US`, `buyerMarket()`, `marketGroup()` and `TARGET_MARKET_LABEL`. Buyers outside the Gulf, USA and EU, and buyers with an unknown country, are left out | [sendouts-mail](context/sendouts-mail.md) |
| `sendout.ts`, `mail.ts` | Build and "send" offer emails. `sendAll` claims each message first, so a double submit cannot deliver twice | [sendouts-mail](context/sendouts-mail.md) |
| `discovery.ts` | Links a "Selling request" enquiry to a supplier lead or vendor. Runs inside the enquiry save. Used by `app/api/request/route.ts`. | none |
| `dashboard.ts` | Server-only, read-only data for the console home (`/console`) and the full report (`/console/reports`). `leadDays` holds new supplier and buyer leads per day for the last 60 days (Pakistan days, admin only, no `[TEST]` records). `loadDashboard(role)` reads the shared database and the existing backend summaries (supplier portal, buyer matching, stock, discovery, RFQ, export quotes, pricing guard, health). It does not re-implement eligibility: verified suppliers, lots and offers come from the backend. A failed read gives null (an error state), never 0. Demo records and controlled test records are kept out of genuine totals. `isControlledTest(name)` and `CONTROLLED_TEST_PREFIX` (`[TEST]`) are the one shared rule for controlled QA records. | none (see `app/console/README.md`) |
| `navigation.ts` | The console menu: sections, tabs and which role sees each. `sectionsFor(role)`, `locate(role, path, params)`. It does not grant access. Tested by `scripts/navigation.test.mjs` | none |
| `agents.ts` | Static demo cards for the ten agents (`AGENT_DEMOS`). Used for agents with no real dashboard. | none |
| `backend-proxy.ts` | Shared code for every `app/api/console/<agent>/[...path]` proxy: sign-in and role check, path check, allow-listed headers, backend address and database-identity check | none (see `app/console/README.md`) |
| `legacy-actions.ts` | Sends pricing and freight saves to the backend (`/api/v1/operations/legacy/<resource>`) with the session cookie and a database check. Used by the pricing page. | [pricing](context/pricing.md) |
| `trail.ts` | Rules for the Back link: which page a record was opened from | [detail panel](../../components/context/detail-panel.md) |
| `contact.ts` | Shows phone, email and website quotes cleanly. Display only | same |
| `time.ts` | Shows every date and time in Pakistan time, on any server and in any browser. A saved time without a zone is UTC | none |
| `webhook-forward.ts` | Passes a signed Resend call to the backend unchanged, with a size limit | [web-security.md](context/web-security.md) |

## Settings (env vars)
`CONSOLE_ADMIN_PASSWORD`, `CONSOLE_SALES_PASSWORD`, `TRADE_DATA_DIR`, `TRADE_DEPLOYMENT_ID`, `MAIL_FROM`, `AGENTS_API_URL`, `BACKEND_URL_<SERVICE>`, `BACKEND_URL`. See `frontend/README.md`.

## Connections
- **Uses:** SQLite `trade.db` (shared with the backend). `db.ts` also reads `backend/agents/supplier_discovery/schema.sql`.
- **Used by:** console pages in `app/console/` and routes in `app/api/`.

## Context files
- [context/auth-sessions.md](context/auth-sessions.md)
- [context/db-and-seed.md](context/db-and-seed.md)
- [context/sendouts-mail.md](context/sendouts-mail.md)
- [context/web-security.md](context/web-security.md): page guard, headers, signed messages, safe links, public form limits
- [context/pricing.md](context/pricing.md)
- [context/uploads-catalog.md](context/uploads-catalog.md)

## Known gaps
- Only `navigation.ts`, `trail.ts`, `contact.ts`, `time.ts`, `webhook-forward.ts` and a few helpers have unit tests (`node --test scripts/*.test.mjs`). Checks are done by the Playwright scripts in `scripts/`.
- Pricing policy (OQ-047), freight estimate (OQ-048) and volume (OQ-051) are undecided. See [context/pricing.md](context/pricing.md).