// Run: node --test scripts/navigation.test.mjs   (Node 22.18+ strips TypeScript types by default)
import test from "node:test";
import assert from "node:assert/strict";
import { SECTIONS, locate, sectionsFor } from "../lib/trade/navigation.ts";
import { permits } from "../lib/trade/roles.ts";

const at = (role, url) => { const [path, query] = url.split("?"); const f = locate(role, path, new URLSearchParams(query)); return f && `${f.section.id}/${f.tab.id}`; };

// The page guard for every tab (requireUser in the page file). Update both together.
const GUARD = {
  "/console/vendors": "inventory", "/console/supplier-enquiries": "admin", "/console/verification": "supplierReview",
  "/console/verification/suppliers": "supplierReview", "/console/buyers": "buyerWork", "/console/enquiries": "buyerWork", "/console/admin/agents/buyer-rfq": "buyerWork",
  "/console/buyer-conversations": "buyerConversation", "/console/admin/agents/buyer-matching": "buyerConversation", "/console/admin/agents/buyer-intent": "buyerWork",
  "/console/sendouts": "buyerWork", "/console/verified-inventory": "supplierCosts", "/console/inventory": "inventory", "/console/uploads": "supplierCosts",
  "/console/admin/agents/supplier-catalog": "admin", "/console/admin/agents/supplier-stock": "admin", "/console/freight": "admin", "/console/freight/rates": "admin",
  "/console/freight/order-check": "admin", "/console/freight/shipments": "admin", "/console/admin/pricing": "admin", "/console/product-margins": "supplierReview",
  "/console/quotations": "admin", "/console/finance": "finance", "/console/admin/agents": "admin", "/console/admin/email-operations": "admin", "/console/admin/users": "admin",
  "/console/reports": "buyerWork",
};

test("no role is shown a page its guard refuses", () => {
  for (const section of SECTIONS) for (const tab of section.tabs) {
    if (tab.href === "/console") continue;
    const guard = GUARD[tab.href.split("?")[0]];
    assert.ok(guard, `no guard listed for ${tab.href}`);
    for (const role of tab.roles) assert.ok(permits(role, guard), `${role} is shown ${tab.href}`);
  }
});

test("each role gets its sections", () => {
  const ids = (role) => sectionsFor(role).map((s) => s.id).join(" ");
  assert.equal(ids("admin"), "dashboard suppliers buyers inventory freight finance ai users");
  assert.equal(ids("sales"), "dashboard suppliers buyers inventory");
  assert.equal(ids("supplier_manager"), "dashboard suppliers buyers freight");
  assert.equal(ids("finance"), "dashboard inventory finance");
});

test("detail pages and old addresses open the right tab", () => {
  for (const [url, want] of [
    ["/console", "dashboard/overview"], ["/console/reports", "dashboard/reports"], ["/console/reports?tab=Buyers", "dashboard/reports"], ["/console/vendors/12/management", "suppliers/directory"], ["/console/verification/9", "suppliers/verification"],
    ["/console/verification/suppliers", "suppliers/access"], ["/console/supplier-invitations/x", "suppliers/access"], ["/console/vendors/onboarding", "suppliers/access"], ["/console/verification?kind=product", "inventory/approvals"], ["/console/verification?kind=stock", "suppliers/verification"],
    ["/console/inventory?view=catalog", "inventory/catalog"], ["/console/inventory?view=specs", "inventory/lots"], ["/console/sendouts/3/compose", "buyers/sendouts"],
    ["/console/admin/agents", "ai/supplier"], ["/console/admin/agents?category=buyer", "ai/buyer"], ["/console/admin/agents/supplier-discovery", "ai/supplier"], ["/console/admin/agents/buyer-discovery", "ai/buyer"], ["/console/admin/agents/ops-pricing", "ai/operations"],
    ["/console/admin/agents/supplier-stock", "inventory/monitoring"], ["/console/freight/rates", "freight/rates"], ["/console/finance/CP-1", "finance/invoices"],
  ]) assert.equal(at("admin", url), want, url);
  assert.equal(at("supplier_manager", "/console/verification?kind=product"), "suppliers/verification");
  assert.equal(at("sales", "/console/admin/users"), null);
  assert.equal(at("sales", "/console/reports"), "dashboard/reports");
  assert.equal(at("supplier_manager", "/console/reports"), null);
  assert.equal(at("finance", "/console/reports"), null);
});
