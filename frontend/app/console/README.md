# Console pages and API routes

> Every page under `/console` and every proxy under `/api/console`.
> Last verified against code: 2026-12-31 (section name above the tabs, one supplier form, detail panels, D-046; earlier: console home and full report, D-044; earlier: menu and page regrouping, D-042; earlier: console shell, overview, AI Control Center, uploads, users reworked 2026-12-01; buyer market labels, pricing policy view and Retry buttons updated 2026-12-02)

## What it does
This is the staff console. Staff sign in, manage stock lists, buyers and email sendouts, and open the AI agent dashboards.

## Sign-in guard
`app/console/(app)/layout.tsx` calls `requireUser()` from `lib/trade/auth.ts`. With no valid session it redirects to `/console/login`. Many admin pages call `requireUser("admin")`. A sales user is then sent to `/console?denied=1`. The layout is `force-dynamic`. It also shows a banner when the data folder name starts with `.qa-` (a QA copy of the database). `/console/login` is outside the `(app)` group, so it needs no sign-in.

## Menu (2026-12-27, D-042)
The sidebar has Dashboard plus seven sections. Every page starts with the section name, then the tabs of that section, then one line with the description and the buttons (one main button, the rest under "More"). The owner prefers this to a menu that opens inside the sidebar (2026-12-29), so keep it. The whole menu is one file, `lib/trade/navigation.ts`, used by `Sidebar.tsx` and `SectionNav.tsx`. To add a page, add it there. `owns` lists pages with another address that belong to a tab.

| Section | Tabs |
|---|---|
| Suppliers | Directory, Enquiries, Invitations, Verification, Supplier access |
| Buyers | Directory, Enquiries, RFQ triage, Conversations, Matching, Buying signals, Sendouts |
| Virtual Inventory | Verified stock, Uploaded lots, Supplier catalog, List uploads, Catalog review, Product approvals, Stock monitoring |
| Freight & Cost | Overview, Courier rates, Order check, Shipment freight, Container pricing, Product margins |
| Invoices & Payments | Quotations, Invoices & payments |
| AI Control Center | Agents, Email Operations |
| Users & Roles | Users & Roles |

- The menu only decides what is shown. `requireUser()` on each page and the backend still decide access. `scripts/navigation.test.mjs` checks that no role sees a page its guard refuses.
- All old addresses still work. Only headings and menu places changed.
- The open tab inside an agent page is in the address (`?tab=`), so a tab can be linked and Back works.

## Pages
| Route | Purpose | Who |
|---|---|---|
| `/console/login` | Sign-in form | anyone |
| `/console` | Short home page: photo banner with the alert bell, six numbers, then two rows of cards (new leads, waiting for review, buyer leads by country, quotes and payments, latest activity). Sales see their own six numbers, buyer progress and latest activity | any user |
| `/console/reports` | Full report: everything else, in tabs (Suppliers, Buyers, Stock, Agents, Email, Activity). `?tab=Buyers` opens a tab. Sales have no Agents tab and see only what `loadDashboard("sales")` returns | admin, sales |
| `/console/inventory` | Stock lots from supplier uploads, plus catalog offers (`CatalogInventory`) | any user |
| `/console/uploads` | List of vendor stock uploads and their check status | any user |
| `/console/uploads/new` | Upload a vendor file | any user |
| `/console/uploads/[id]` | One upload: files, issues, publish | any user |
| `/console/vendors` | Vendor list | any user (some actions admin) |
| `/console/vendors/[id]` | One vendor | any user (some actions admin) |
| `/console/buyers` | Buyer list, add buyer. Eligibility shows "Eligible (Gulf, UK, USA, EU)" or "Outside target markets" (D-008) | any user (add is admin) |
| `/console/buyers/[id]` | One buyer: contacts, history | any user (some actions admin) |
| `/console/enquiries` | Website enquiries to follow up. Each country shows "Target market" or "Outside target" (D-008). Attachment links show for admins only; sales users see "(admin only)" | any user |
| `/console/sendouts` | Sendout tracking | any user |
| `/console/sendouts/new` | Step 1: pick listings | any user |
| `/console/sendouts/[id]/buyers` | Step 2: pick buyers | any user |
| `/console/sendouts/[id]/compose` | Step 3: write and test messages | any user |
| `/console/sendouts/[id]/send` | Step 4: send (writes to the outbox) | any user |
| `/console/freight` | The three kinds of freight rate, margin rules and the exchange rate | admin |
| `/console/freight/rates` | Upload and browse courier estimates | admin |
| `/console/freight/order-check` | Does this parcel order make money? | admin |
| `/console/freight/shipments` | Freight providers, shipment requests and confirmed rates | admin |
| `/console/quotations` | Build and approve internal sales quotes | admin |
| `/console/finance`, `/[reference]` | Invoices and payments on accepted quotations | admin, finance |
| `/console/admin/pricing` | Container pricing: settings and port freight. The owner margin policy (7-12%) is shown read-only, with no save (D-009) | admin |
| `/console/admin/users` | Users | admin |
| `/console/admin/agents` | AI Control Center (agent list) | admin |
| `/console/admin/agents/[id]` | One agent dashboard | admin; buyer-intent and buyer-matching open to any user |
| `/console/admin/email-operations` | Email drafts and operations | admin |

"Some actions admin" means the page calls `requireUser("admin")` somewhere inside it, usually in a form action. Check the page for details.

## Agent id to component to backend
`admin/agents/[id]/page.tsx` picks the component by agent id.
| Agent id | Component in `components/console/` | Proxy folder |
|---|---|---|
| `supplier-discovery` | `SupplierDiscovery.tsx` | `discovery` |
| `supplier-qualification` | `SupplierQualification.tsx` | `qualification` |
| `supplier-catalog` | `SupplierCatalogIntake.tsx` | `catalog` |
| `supplier-stock` | `SupplierStockMonitor.tsx` | `stock` |
| `buyer-discovery` | `BuyerDiscoveryManager.tsx` (imports `ExportQuotes.tsx`) | `buyer-discovery`, `export-quotes` |
| `buyer-rfq` | `RFQReviewDashboard.tsx` | `buyer-rfq` |
| `buyer-intent` | `BuyerIntentDashboard.tsx` | `buyer-intent` |
| `buyer-matching` | `BuyerMatchDashboard.tsx` | `buyer-matching` |
| `ops-pricing`, `ops-compliance` | `OperationsDashboard.tsx` (agent `pricing` or `compliance`) | `operations` |
| any other id | 404 (the old demo preview with sample numbers was removed on 2026-12-01) | none |

Other components:
- `AgentOverview.tsx`: the list page at `/console/admin/agents`. It calls each agent's `/summary` route and `/api/console/agents-health` (a new read-only route that returns the backend's `/health` and `/readyz`). Each card shows connection, setup, worker, execution, waiting reviews and last failure as separate facts. `AgentStatusPanel.tsx` shows the same block above every agent dashboard. The rules live in `lib/trade/agent-status.ts`.
- `EmailOperationsDashboard.tsx` (uses `EmailDrafts.tsx`): the `/console/admin/email-operations` page. It calls the `stock` proxy.
- `CatalogInventory.tsx`: used by `/console/inventory`.
- Helpers: `AgentConnectionBadge`, `BuyerResearchReadiness`, `SupplierPublicEvidence`.
- The old, unused `BuyerDiscovery.tsx` and `BuyerRFQDashboard.tsx` were deleted on 2026-11-29. The live pages use `BuyerDiscoveryManager.tsx` and `RFQReviewDashboard.tsx`.

## API routes under `app/api/console/`
Every proxy route is a thin file that calls `proxyToBackend` in `lib/trade/backend-proxy.ts`. The helper does the work:
- Sign-in check (401 JSON, not a redirect), then the admin check where listed. The backend checks the same `cp_session` cookie again.
- For POST, PATCH and other mutations: an `Origin` header is required and must match the request host. Missing or untrusted origins are rejected before forwarding. Bodies over 22 MB get 413.
- Every path piece must match the allowed characters, and `.` or `..` is refused (400). Pieces are URL-encoded before they are sent on.
- Only these headers go to the backend: `cookie`, `accept`, `content-type`, `x-forwarded-for` (and `origin` for operations and export quotes).
- Backend address: `BACKEND_URL_<SERVICE>` (for example `BACKEND_URL_STOCK`), then the old per-service name in the table, then `BACKEND_URL`, then `http://127.0.0.1:8000`.
- If the backend cannot be reached the route returns JSON with status 502 (503 with a code for stock, catalog, discovery and qualification, as before).
- "Database check" compares the backend header `X-Trade-Database` with `expectedDatabaseIdentity()`: the SHA-256 of `TRADE_DEPLOYMENT_ID` if it is set, otherwise of the local database path.

| Folder | Backend path | Old env var (still works) | Access and notes |
|---|---|---|---|
| `buyer-discovery/[...path]` | `/api/v1/buyer-discovery/` | `BUYER_DISCOVERY_BACKEND_URL` | GET, POST. Signed-in user. |
| `export-quotes/[...path]` | `/api/v1/export-quotes/` | `BUYER_DISCOVERY_BACKEND_URL` | GET, POST. Signed-in user. |
| `buyer-intent/[...path]` | `/api/v1/buyer-intent/` | `BUYER_INTENT_BACKEND_URL` | GET, POST. Signed-in user. |
| `buyer-matching/[...path]` | `/api/v1/buyer-matching/` | `BUYER_MATCH_BACKEND_URL` | GET, POST. Signed-in user. |
| `buyer-rfq/[...path]` | `/api/v1/buyer-rfq/` | `BACKEND_URL` | GET, POST, PATCH. Signed-in user. Uploads pass the original content type. |
| `operations/[...path]` | `/api/v1/operations/` | `OPERATIONS_BACKEND_URL` | GET, POST. Signed-in user. Also passes `Origin`. 15 s timeout. |
| `discovery/[...path]` | `/api/v1/discovery/` | `AGENTS_API_URL` | Admin only. Database check (skipped if the backend sends no header, then a clear error). 15 s timeout. |
| `qualification/[...path]` | `/api/v1/qualification/` | `AGENTS_API_URL` | Admin only. Same as discovery. |
| `catalog/[...path]` | `/api/v1/catalog/` | `AGENTS_API_URL` | Admin only. Database check (strict). 20 s timeout. |
| `stock/[...path]` | `/api/v1/stock/` | `AGENTS_API_URL` | Admin only. Same as catalog. |
| `files/[...path]` | none (local) | none | Admin only. Download of stored files, outbox `.eml` files and old enquiry uploads. Blocks path escape and symlinks. |
| `template` | none (local) | none | Admin only. Blank supplier Excel template. |
| `inventory/export` | none (local) | none | Internal Excel export of inventory with cost build-up. Signed-in. Never send to buyers. |
| `logout` | none (local) | none | POST. Ends the session and redirects to login. |

Outside this folder: `app/api/request/route.ts` takes the public enquiry form.

## Operations workspace at /console (2026-12-02)
- `page.tsx` calls `loadDashboard()` in `lib/trade/dashboard.ts`; the panels live in `components/console/dashboard/` (`KpiGrid`, `Funnel`, `Sections`). Every number is a read-only SQL count on the shared database or an existing backend summary. A failed read shows an error, never 0. Each zero card says why it is zero and links to the next action. Every card, funnel stage and queue links to its records page.
- Demo data (`buyers.is_demo`, legacy `items` with `price_source='demo-model'`) and controlled test records (names starting `[TEST]`) are counted on their own and never added to genuine totals. Buyer markets use `buyerMarket()` (Gulf, UK, USA, EU).
- Sales users do not see review queues, quotations, verification, email or provider data.
- Each number has a `data-metric`, `data-stage`, `data-task`, `data-exec` or similar attribute so a QA script can compare the page with an independent query.
- Known limit: counts that come from the backend supplier portal summary (verified suppliers, registered, invitations, lots) cannot hide `[TEST]` records; the backend would need the same rule.

## Console shell and overview (2026-12-01)
- The overview no longer hides supplier-statistics errors. A failed call shows an error box with the status and a Retry link. It also shows a "Next actions" list built from real counts.
- Uploads: empty state, a readable error when a save fails, wrapped step bar on phones. The list is titled "List uploads".
- Users page: save and error messages are styled alerts.

## Rules added 2026-12-02
- Owner pricing policy: the admin pricing page shows it read-only (`ProfitPolicyForm`, no save button). The margin is fixed at 7-12% (D-009).
- Buyer and enquiry labels use the target markets: Gulf countries, USA and EU (D-008).
- Error boxes (`ErrorState` in `components/console/workspace.tsx`) have a real Retry button (`components/console/RetryButton.tsx`). It re-runs the page load.
- Buyer matching: an admin can use "Edit requirement" on the Buyer Requirements tab. It calls `POST /api/v1/buyer-matching/requirements/{id}/revise`, which saves a new version that needs review again.

## Known gaps
- The proxies now check sign-in. The admin-only rules for the buyer, export-quotes and operations routes are still left to the backend (it answers 401 or 403 on its admin routes).
- Sales users can still see links to pages that use `/api/console/files/...` (sendout `.eml` and uploads). Those downloads now return 403 for them. Unclear if sales should be able to download their own sendout files.
- `inventory/export` only needs a signed-in user, not admin, though it shows vendor and cost data. Unclear if this is wanted.

## Supplier pages (2026-12-01, admin only)
| Route | Purpose |
|---|---|
| `/console/supplier-enquiries`, `/[id]` | Public applications: list, duplicate check, reviewer, notes, approve or reject |
| `/console/verification/suppliers` | Supplier access: the one form to add and invite a supplier, each supplier once with status, last invitation and actions, suppliers ready to invite, and the invitation history (closed until opened) |
| `/console/supplier-invitations/[id]` | Full delivery history of one invitation. The old list, `/new` and `/console/vendors/onboarding` redirect to Supplier access |
| `/console/verification`, `/[id]` | Verification queue and evidence page with approve, correction, reject |
| `/console/verified-inventory`, `/[id]` | Verified, current ready stock and lot detail |
| `/console/vendors`, `/[id]` | Supplier directory and profile (sales users see a basic list) |

They use `components/console/supplier-ui.tsx` and `lib/trade/supplier-workspace.ts`. Errors show the real status and reason. See `backend/agents/supplier_discovery/context/supplier-workspaces.md`.

## Changes on 2026-12-29
- **Invite a buyer** (`/console/buyer-conversations/access`) lists buyers with an account. "Turn off access" signs the buyer out and removes the password. A new invitation turns it on again.
- Users: new passwords need at least 12 characters.
- Messages after saving are signed (`lib/trade/notice.ts`). Use `sealNotice` and `readNotice` for text in a link.
- **Console home** is short now (D-044). The tables, the stage lists and the system details moved to `/console/reports`. Panels that showed the same numbers twice are shown once.
- The home page has these parts in `components/console/dashboard/`: `Banner`, `AlertBell`, `NumberCards`, `Card`, and the small cards in `Sections.tsx`. `ReportTabs` and `KpiGrid` belong to the report. `LeadsChart` is used by both.
- A number that could not be read says "Could not be read". An empty chart shows a small box picture. Never swap the two.
