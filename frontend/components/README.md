# Components

> Marketing site components, console components and shared UI.
> Last verified against code: 2026-12-29

## Marketing components (`components/`)
These build the public page `app/page.tsx` in this order: `Header`, `Hero`, `ProductMarquee`, `ModernTouch`, `Comparison`, `BuyerSeller`, `Products`, `SmartMatching`, `ExportMap`, `Faq`, `ContactForm`, `Footer`.
| File | What it does |
|---|---|
| `Header.tsx`, `Footer.tsx` | Top bar and page footer |
| `Hero.tsx` | Top banner |
| `ProductMarquee.tsx` | Scrolling product strip |
| `ModernTouch.tsx` | "Modern touch" section |
| `Comparison.tsx` | Comparison section |
| `BuyerSeller.tsx` | Buyer and seller section |
| `Products.tsx` | Product list |
| `SmartMatching.tsx` | Matching explainer |
| `ExportMap.tsx` | Export map section (the world dots data is in `lib/worldDots.json`) |
| `Faq.tsx` | Questions and answers |
| `ContactForm.tsx` | Enquiry form (posts to `/api/request`, per the route's role) |
| `Logo.tsx`, `Reveal.tsx`, `SectionHead.tsx` | Small shared pieces for the marketing site |

All marketing words live in `lib/content.ts`. It exports items such as `site`, `nav`, `hero`, `promise`, `modern` and `comparison`. Change copy there, not in the components.

## Console components (`components/console/`)
Agent dashboards (see `app/console/README.md` for which agent uses which):
`SupplierDiscovery`, `SupplierQualification`, `SupplierCatalogIntake`, `SupplierStockMonitor`, `BuyerDiscoveryManager`, `RFQReviewDashboard`, `BuyerIntentDashboard`, `BuyerMatchDashboard`, `OperationsDashboard`, `EmailOperationsDashboard`, `AgentOverview`.

Helpers for those dashboards: `AgentConnectionBadge`, `BuyerResearchReadiness`, `SupplierPublicEvidence`, `ExportQuotes`, `EmailDrafts`.

Trade workflow pieces (used by the upload, inventory and sendout pages): `UploadForm`, `ListingPicker`, `BuyerPicker`, `SendButton`, `CatalogInventory`.

The old, unused `BuyerDiscovery.tsx` and `BuyerRFQDashboard.tsx` were deleted on 2026-11-29.

## Shared console UI
| File | What it does |
|---|---|
| `ui.tsx` | Shared bits: `PageHead`, `Panel` (it is `relative`, so hidden labels stay inside a scrolling table), `Pill`, `statusTone`, `Stat`, `Th`, `Td`, and format helpers `fmtInt`, `fmtDate`, `fmtDateTime`, `fmtLahore` (Pakistan time on any server), `counted` (1 enquiry, 2 enquiries) |
| `ui.tsx` also has | `LoadingSkeleton` (grey bars while a dashboard loads; added 2026-12-01) |
| `Sidebar.tsx` | Left menu: Dashboard and seven sections, from `lib/trade/navigation.ts`. On a phone it is a collapsible menu. |
| `AgentStatusPanel.tsx` | Status block above every agent dashboard: backend connection, setup, worker, execution, waiting reviews, last failure, related records. Reads real data only. |
| `AgentOverview.tsx` | AI Control Center cards. Shows the same facts per agent. "Not connected", "never run" and "failed" are different labels. |
| `SectionNav.tsx` | The tabs at the top of each menu section. Reads `lib/trade/navigation.ts` |
| `Tabs.tsx` | `TabBar` and `useUrlTab`: tabs inside a page, kept in the address as `?tab=`. `showInRow` brings a tab into view sideways without moving the page (also used by `SectionNav.tsx`) |
| `charts.tsx` | `AreaChart`, `BarList`, `StackedColumns`, `ChartCard`. Drawn without a library. Orange first, ink second, red only for failures. Every chart has a hover box that also opens by tap and by keyboard (arrow keys on the area chart). `ChartCard` can show its numbers as a table |
| `useDismiss.ts` | Closes a small box on Escape or a press outside. Used by the charts and the alert bell |
| `dashboard/` | Parts of the console home and the full report. `Card` is the shared card: 12px corners, 20px padding, "View full" link. `EmptyPicture` is for no data, `Unread` is for a failed read |
| `DataTable.tsx` | Table with search, one filter and pages, for rows already loaded |
| `CourierRates.tsx` | Courier rates page: upload, search and filter the newest file. Also compares countries at one weight |
| `Steps.tsx` | Step bar for the four-step sendout flow |
| `ListingPicker.tsx`, `BuyerPicker.tsx` | Selection tables used in the sendout steps |
| `RetryButton.tsx` | A real "Retry" button for error boxes. It re-runs the page load with `router.refresh()`. Used by `ErrorState` in `workspace.tsx`. Added 2026-12-02 |
| `ProfitPolicyForm.tsx` | The owner margin policy on the admin pricing page. Read-only since 2026-12-02 (D-009): it shows the margin rules (D-041) and a small calculator, with no save |
| `OrderCheck.tsx` | The Order check page under Freight & Cost: see if a parcel order makes money. Saves no quote. Can fill the form from the owner's research |
| `MarketPrices.tsx` | Local shop prices by country, shown on the Product margins page. Read-only |

Most dashboards are client components. They call `/api/console/<agent>/...` with `fetch`.

## Rules added 2026-12-01
- No invented numbers. `lib/trade/agents.ts` holds only fixed facts. Status comes from `lib/trade/agent-status.ts`.
- Dashboards call the backend through `lib/trade/client-api.ts` (`apiJson`). Errors read "Error 503: reason" or "Not connected: ...", never "no data".
- The public homepage samples (vendor fit in `ModernTouch.tsx`, the extracted spec in `SmartMatching.tsx`) carry an "Illustrative example" label.

## Known gaps
- The exact behaviour of each dashboard is not described here. Read the component.
- `PricingNotes` (policy note, FX warning, CFR estimate note, volume footnote), `ProfitPolicyForm` (admin pricing policy form with live example), and a rebuilt `ExportQuotes` (forms, blockers, approve or reject, audit history).