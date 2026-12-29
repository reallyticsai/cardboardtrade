# Passwords, request limits and public routes

> Last verified against code: 2026-12-29

## Passwords
- `passwords.py` uses scrypt with N=32768, r=8, p=3 and a random salt. The stored text is `scrypt:32768:8:3:salt:hash`.
- Older hashes (`salt:hash`) still work. The next good sign-in replaces them. An older version of the app cannot read the new format, so roll back the database too if you roll back the code.
- `disabled` as a hash means no password works. Staff use it to turn off a buyer account.
- `frontend/lib/trade/password.ts` has the same rules for staff sign-in. Change both files together.
- New staff passwords need 12 to 128 characters. Existing shorter ones still work.

## Limits
| What | Limit | Where |
|---|---|---|
| Any request body | 24 MB, also without a length header | `core/limits.py` |
| Catalog, supplier and stock bodies | Lower limits of their own | each module |
| Supplier sign-in | 8 per email and visitor, 60 per visitor in 15 minutes | `supplier_discovery/portal.py` |
| Supplier changes | 300 per hour per supplier | same |
| Buyer sign-in and setup | 8 per email and visitor, 80 per visitor in 10 minutes | `buyer_rfq/portal.py` |
| Buyer messages, requests and files | A limit per account per 10 minutes (`writer`) | same |

Per-visitor counting needs `CARDBOARD_TRUST_CLIENT_IP_HEADER=1`. Set it only when nobody but the website can reach the backend. Without it all visitors share one larger limit.

## Public routes
- `/health`, `/livez`, `/readyz`, `/runtime/email-operations`, `/api/v1/agents`, and the sign-in and password routes of suppliers and buyers. They show no business data.
- `/docs`, `/redoc` and `/openapi.json` are off unless `CARDBOARD_API_DOCS=1`.
- `tests/test_access_and_limits.py` calls every route signed out. A new route without a guard fails that test. Add a route to its `PUBLIC` list only on purpose.
