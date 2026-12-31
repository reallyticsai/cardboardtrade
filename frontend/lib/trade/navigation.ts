/*
 * The console menu, in one place. The sidebar and the section tabs both read this file.
 * It decides only what is SHOWN. Access is still checked by requireUser() on every page and by the backend.
 * Keep the `roles` here equal to, or narrower than, the page's own guard (see ./roles.ts).
 */
import type { ConsoleRole } from "./roles";

export type SectionId = "dashboard" | "suppliers" | "buyers" | "inventory" | "freight" | "finance" | "ai" | "users";
export type NavTab = {
  id: string; label: string; href: string; roles: readonly ConsoleRole[];
  /** Only this exact address, not the pages below it. */
  exact?: boolean;
  /** Pages with another address that belong to this tab. */
  owns?: readonly string[];
};
export type NavSection = { id: SectionId; label: string; tabs: readonly NavTab[] };

const ADMIN = ["admin"] as const;
const SALES = ["admin", "sales"] as const;
const STOCK = ["admin", "sales", "finance"] as const;
const COSTS = ["admin", "finance"] as const;
const REVIEW = ["admin", "supplier_manager"] as const;
const DEALS = ["admin", "sales", "supplier_manager"] as const;
const agent = (id: string) => `/console/admin/agents/${id}`;

export const SECTIONS: readonly NavSection[] = [
  { id: "dashboard", label: "Dashboard", tabs: [
    { id: "overview", label: "Overview", href: "/console", roles: ["admin", "sales", "supplier_manager", "finance"], exact: true },
    { id: "reports", label: "Full report", href: "/console/reports", roles: SALES },
  ] },
  { id: "suppliers", label: "Suppliers", tabs: [
    { id: "directory", label: "Directory", href: "/console/vendors", roles: SALES },
    { id: "enquiries", label: "Enquiries", href: "/console/supplier-enquiries", roles: ADMIN },
    { id: "verification", label: "Verification", href: "/console/verification", roles: REVIEW },
    { id: "access", label: "Supplier access", href: "/console/verification/suppliers", roles: REVIEW, owns: ["/console/supplier-invitations", "/console/vendors/onboarding"] },
  ] },
  { id: "buyers", label: "Buyers", tabs: [
    { id: "directory", label: "Directory", href: "/console/buyers", roles: SALES },
    { id: "enquiries", label: "Enquiries", href: "/console/enquiries", roles: SALES },
    { id: "rfq", label: "RFQ triage", href: agent("buyer-rfq"), roles: SALES },
    { id: "conversations", label: "Conversations", href: "/console/buyer-conversations", roles: DEALS },
    { id: "matching", label: "Matching", href: agent("buyer-matching"), roles: DEALS },
    { id: "signals", label: "Buying signals", href: agent("buyer-intent"), roles: SALES },
    { id: "sendouts", label: "Sendouts", href: "/console/sendouts", roles: SALES },
  ] },
  { id: "inventory", label: "Virtual Inventory", tabs: [
    { id: "verified", label: "Verified stock", href: "/console/verified-inventory", roles: COSTS },
    { id: "lots", label: "Uploaded lots", href: "/console/inventory", roles: STOCK },
    { id: "catalog", label: "Supplier catalog", href: "/console/inventory?view=catalog", roles: STOCK },
    { id: "uploads", label: "List uploads", href: "/console/uploads", roles: COSTS },
    { id: "intake", label: "Catalog review", href: agent("supplier-catalog"), roles: ADMIN },
    { id: "approvals", label: "Product approvals", href: "/console/verification?kind=product", roles: ADMIN },
    { id: "monitoring", label: "Stock monitoring", href: agent("supplier-stock"), roles: ADMIN },
  ] },
  { id: "freight", label: "Freight & Cost", tabs: [
    { id: "overview", label: "Overview", href: "/console/freight", roles: ADMIN, exact: true },
    { id: "rates", label: "Courier rates", href: "/console/freight/rates", roles: ADMIN },
    { id: "check", label: "Order check", href: "/console/freight/order-check", roles: ADMIN },
    { id: "shipments", label: "Shipment freight", href: "/console/freight/shipments", roles: ADMIN },
    { id: "container", label: "Container pricing", href: "/console/admin/pricing", roles: ADMIN },
    { id: "margins", label: "Product margins", href: "/console/product-margins", roles: REVIEW },
  ] },
  { id: "finance", label: "Invoices & Payments", tabs: [
    { id: "quotations", label: "Quotations", href: "/console/quotations", roles: ADMIN },
    { id: "invoices", label: "Invoices & payments", href: "/console/finance", roles: COSTS },
  ] },
  { id: "ai", label: "AI Control Center", tabs: [
    { id: "supplier", label: "Supplier", href: "/console/admin/agents", roles: ADMIN },
    { id: "buyer", label: "Buyer", href: "/console/admin/agents?category=buyer", roles: ADMIN, owns: [agent("buyer-discovery")] },
    { id: "operations", label: "Operations", href: "/console/admin/agents?category=operations", roles: ADMIN, owns: [agent("ops-pricing"), agent("ops-compliance")] },
    { id: "email", label: "Email Operations", href: "/console/admin/email-operations", roles: ADMIN },
  ] },
  { id: "users", label: "Users & Roles", tabs: [
    { id: "users", label: "Users & Roles", href: "/console/admin/users", roles: ADMIN },
  ] },
];

export type Params = { get(name: string): string | null };

/** How well an address fits: 0 is no fit; a longer path, then a matching query, wins. */
function fit(target: string, path: string, params: Params, exact = false): number {
  const [base, query] = target.split("?");
  if (path !== base && (exact || query || !path.startsWith(`${base}/`))) return 0;
  if (!query) return base.length * 10;
  return [...new URLSearchParams(query)].every(([key, value]) => params.get(key) === value) ? base.length * 10 + 5 : 0;
}

/** Sections with at least one tab this role may see. */
export function sectionsFor(role: ConsoleRole) {
  return SECTIONS.map((section) => ({ ...section, tabs: section.tabs.filter((tab) => tab.roles.includes(role)) }))
    .filter((section) => section.tabs.length > 0);
}

/** The section and tab for an address, for this role. Null when the page belongs to no visible tab. */
export function locate(role: ConsoleRole, path: string, params: Params) {
  let best: { section: ReturnType<typeof sectionsFor>[number]; tab: NavTab } | null = null, top = 0;
  for (const section of sectionsFor(role)) for (const tab of section.tabs) {
    const score = Math.max(fit(tab.href, path, params, tab.exact), ...(tab.owns ?? []).map((address) => fit(address, path, params)));
    if (score > top) { top = score; best = { section, tab }; }
  }
  return best;
}

const TAB_PAGES = new Set(SECTIONS.flatMap((section) => section.tabs.map((tab) => tab.href.split("?")[0])));
/** True for a page that is a tab itself, false for a record or another page below it. */
export const isTabPage = (path: string) => TAB_PAGES.has(path);
