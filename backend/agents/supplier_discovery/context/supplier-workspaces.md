# Supplier workspaces (admin)

> Last verified against code: 2026-12-31

## What it does
Admin pages for the supplier side: enquiries, invitations, verification, verified inventory, directory and supplier profile. The pages call the backend through `frontend/lib/trade/supplier-workspace.ts`. If the backend fails, the page shows the real status and reason with a Retry link, never an empty list.

## Backend
Code is in `workspace.py` (same router as `portal.py`, prefix `/api/v1/supplier-portal`) and `onboarding.py` (prefix `/api/v1/supplier-onboarding`). All of these are admin only.

| Route | Use |
|---|---|
| `GET /supplier-onboarding/applications` | List with `q`, `status`, `assigned`, `page`; returns counts |
| `GET /supplier-onboarding/applications/{id}` | Application, history with names, duplicate matches, linked supplier, latest invitation, reviewers |
| `POST .../applications/{id}/review` | Actions: Under initial review, Contacted, More information requested, Changes requested, Approved, Rejected, Note, Assign to me. Reason required |
| `POST .../applications/{id}/assign` | Set or clear the reviewer (active admins only) |
| `GET /admin/invitations`, `/admin/invitations/{id}` | List (filters `q`, `state`) and delivery history |
| `GET /admin/invitations/eligible` | Approved applications and active suppliers, each with its blocker from `invite_blockers` (D-007). Opened accounts no longer count |
| `POST /admin/invitations/preview`, `POST /admin/invitations` | Preview without writing; send (opens the account if needed, then sends) |
| `GET /admin/verification` | Queue by `kind`, `status`, `q`, `assigned` |
| `GET /admin/records/{id}`, `POST /admin/records/{id}/assign` | Evidence detail with checks and history; reviewer assignment |
| `GET /admin/inventory` | Verified lots with filters `q`, `vendor_id`, `category`, `freshness`, `min_qty`, `currency`, `sort` |
| `GET /admin/directory`, `GET /admin/vendors/{id}/profile` | Directory and profile |
| `GET /admin/files/{revision}?inline=true` | Sandboxed PDF preview (admin only) |

Decisions still go through `POST /admin/vendors/{id}/review`. That keeps the Operations policy check. Nothing in the workspace verifies by itself.

## Rules worth knowing
- Invitation states: pending, test only (mock mode, nothing was emailed), sent, delivered, delayed, failed, accepted, expired, revoked. Resend revokes the previous link.
- Supplier access (`/console/verification/suppliers`) is the only place to add and invite a supplier (D-046). `?vendor=<id>` fills the form from an existing supplier and `?lead=<id>` from a discovery lead (admins only). `POST /admin/managed-suppliers` takes `vendor_id` or `lead_id`, so no second supplier is made. "Save without inviting" adds a supplier with only a name (admins only).
- One click sends. The result shows on the same page: sent, test mode, or not sent with the reason, and "Send again". `portal.failure_text` turns a provider error into safe words. It never shows the key, the link or the provider's own text.
- A new email cancels the older link only after the email was accepted. If sending fails, the link the supplier already has still works. "Send again" also works after a network failure. A second send within two minutes of one that is still going out is refused.
- Each supplier is on the page once, with its status, last invitation and actions. "Ready to invite" lists only suppliers who can be invited now and is hidden when empty. Everyone else is under "Supplier accounts", with the reason if they cannot be invited yet. `GET /admin/managed-suppliers` returns `invitation_at`, `invitation_state` and `blocker` for this. `GET /admin/invitations/eligible` lists a supplier once, even with several approved applications.
- Delivered, delayed and failed come from the Resend webhook ([resend-mail-webhooks.md](../../supplier_stock_monitor/context/resend-mail-webhooks.md)).
- The invitation history is at the bottom of Supplier access, closed until opened, for admins only. `/console/supplier-invitations`, `/new` and `/console/vendors/onboarding` redirect. `/console/supplier-invitations/<id>` still shows the full delivery history.
- Who can be invited is decided in one place, `portal.invite_blockers` (D-007). An admin approval and evidence of a Pakistani location are both needed. Both send endpoints and the preview use it.
- Delivery: `SUPPLIER_EMAIL_MODE` unset with `STOCK_EMAIL_MODE=mock` writes a `.eml` into `outbox/stock-monitor` next to the database. `test` skips delivery. `resend` is the only live mode. The backend still asks for SEND LIVE with each send, and the console adds it when an admin clicks the button, so nobody types it. It has its own switches, so stock emails can stay in mock mode: `SUPPLIER_LIVE_SEND_AUTHORIZATION=authorized`, `STOCK_RESEND_DOMAIN_VERIFIED=true` and `RESEND_API_KEY` as a process variable. They work with `CARDBOARD_DISABLE_PROVIDERS=1`. If one is missing, the send is refused with the reason and the old link keeps working.
- Verified stock means (`portal.eligible_stock`, D-006): the company and a document approved by an admin, the product and the stock lot approved, approval matches the current company and product versions, a verified email, a non-suspended account, a Pakistani facility address, ready stock, quantity and price above zero, price valid today, confirmed in the last 7 days.
- The directory loads all suppliers and filters in Python. That is fine for hundreds of suppliers; move to SQL paging if it grows to many thousands.
- Table `supplier_review_assignments` is new. Run `python -m agents.supplier_discovery.portal_migration --database <trade.db>` once. Without it the queue works and assignment returns a clear 503.

## Tests
`backend/tests/test_supplier_workspace_flow.py`, plus `test_supplier_portal.py`, `test_supplier_onboarding.py`.

## Structured product and stock fields, approval fill (2026-12-02)
- Product records accept optional `length`, `width`, `height`, `dim_unit` (mm, cm, in), `board_build`, `flute`, `ply`, `gsm`, `material`, `category`. The size is also saved as `length_mm`, `width_mm`, `height_mm`.
- Stock records accept optional `unit` (pieces, bundles, kg, tonnes; default pieces), `weight_kg` with `weight_basis` (per_unit or per_1000), `cbm_per_1000`, plus the existing lead time, currency and warehouse. A stock lot needs carton size or CBM per 1000.
- Old payloads without these fields still load. Verified inventory (`enrich` in `workspace.py`) uses the structured value first and only reads GSM, ply, board build, flute and size from old free text when the structured value is blank. `spec_source` says which was used. CBM comes from CBM per 1000, else carton size for pieces; it is 0 for kg, tonnes and bundles.
- Approving a company copies its city and facility address into the vendor row only where the vendor field is blank, and writes an audit entry. It never overwrites.
- The record detail response adds `title` and `status` to the related company, product and documents.
- Test: `backend/tests/test_supplier_structured_fields.py`. Last verified 2026-12-02.
