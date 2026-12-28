# Export Quotes — Order check

> Last verified against code: 2026-12-27

## Purpose
Staff can see quickly whether a small parcel order makes money and beats the price the buyer pays locally. It is a planning tool. It never creates a freight or sales record.

## How it works, step by step
1. An admin uploads a rates CSV with `POST /estimates/import`. City rows are merged into one price per country, courier, service and weight. If cities differ, the dearest price is kept. Countries outside our markets are skipped and counted.
2. Each upload is a new batch. Only the newest batch is used. Uploading the same file twice in a row does nothing.
3. `POST /estimates/check` takes one order. Charged weight = the larger of real weight and size (length x width x height / 5,000). It rounds up to the next listed weight.
4. Freight = base price + the file's 10% fee, fuel and handling, times the number of parcels.
5. Total cost = goods + printing setup + freight + other costs. Price = cost / (1 - margin), rounded up to a whole rupee.
6. The buyer's cost = our price + import charges. It is compared with the local price.

| Result | Rule |
|---|---|
| Go | Buyer saves 15% or more, and the margin is 20% or more (small orders only) |
| Maybe | Meets the owner's rules but misses a Go target, or the buyer's local price is missing |
| No | Margin outside the allowed range, profit below PKR 5,000, or dearer than buying locally |
| No price | The parcel is lighter or heavier than the courier's list. Ask for a quote |

## Key code
| Where | What |
|---|---|
| `estimates.py:parse` | Reads and checks the CSV |
| `estimates.py:options` | Picks the price for each courier and adds warnings |
| `estimates.py:judge` | Works out price, profit and result |
| `core/profit_policy.py` | Margin ranges and minimum profit (D-041) |

## Data it reads and writes
Writes `freight_estimates` on upload. Rows are never edited. The check writes nothing.

## Rules, guards and edge cases
- Admin only. Files are limited to 5 MB. One bad row refuses the whole file.
- Rates more than 7 days old are marked "Out of date", but the result is still shown.
- The size divisor of 5,000 is used for every courier. If the file does not show a courier's own rule, a warning says so.
- Large orders cannot reach a 20% margin, because their limit is 12%. That Go target is not used for them.
- Order size is judged on total cost, including freight. Very dear freight can turn a small order into a "large" one.
- A database that already has the export tables needs `migration.py` run once more. Until then the routes return 503.

## Tests
`backend/tests/test_freight_estimates.py`.

## Change notes
- 2026-12-22: First version.
- 2026-12-27: Moved to `/console/freight/order-check`. Rates are at `/console/freight/rates`. `GET /estimates` now also returns the `source` and `scope` note of each price. Browser test: `frontend/scripts/freight-browser.mjs`.
- 2026-12-27: The real database now has `freight_estimates` (backup taken first) with the owner's file: 657 prices, 17 countries. These rows have `actor_id` 0, which means "loaded during setup, not by a console user". The owner's local prices and VAT rates are in `frontend/lib/trade/market-research.ts`. Order check can fill its form from them, and Product margins lists them. They are single shop listings, so they never set a price by themselves.
