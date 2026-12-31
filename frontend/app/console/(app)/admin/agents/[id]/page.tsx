import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/trade/auth";
import { agentById } from "@/lib/trade/agents";
import AgentStatusPanel from "@/components/console/AgentStatusPanel";
import BackLink from "@/components/console/BackLink";
import { UnderPageHead } from "@/components/console/PageHead";
import SupplierDiscovery from "@/components/console/SupplierDiscovery";
import SupplierQualification from "@/components/console/SupplierQualification";
import SupplierStockMonitor from "@/components/console/SupplierStockMonitor";
import SupplierCatalogIntake from "@/components/console/SupplierCatalogIntake";
import BuyerDiscovery from "@/components/console/BuyerDiscoveryManager";
import BuyerRFQDashboard from "@/components/console/RFQReviewDashboard";
import BuyerIntentDashboard from "@/components/console/BuyerIntentDashboard";
import BuyerMatchDashboard from "@/components/console/BuyerMatchDashboard";
import OperationsDashboard from "@/components/console/OperationsDashboard";

export default async function AgentDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  if (id === "buyer-discovery" && tab === "Export Quotations") redirect("/console/quotations"); // the old address
  const agent = agentById(id);
  if (!agent) notFound();
  const user = await requireUser(id === "buyer-matching" ? "buyerConversation" : agent.salesCanOpen ? "buyerWork" : "admin");
  const showResearch = user.role === "admin" && process.env.CARDBOARD_PROFILE?.trim().toLowerCase() !== "store";
  const group = agent.group === "Buyer agents" ? { label: "Buyer agents", query: "?category=buyer" } : agent.group === "Shared operations" ? { label: "Operations agents", query: "?category=operations" } : { label: "Supplier agents", query: "" };
  // These screens are tabs of another section, so a Back link would lead out of it.
  const sectionScreen = ["buyer-rfq", "buyer-matching", "buyer-intent", "supplier-catalog", "supplier-stock"].includes(id);
  const back = user.role === "admin" && !sectionScreen ? <BackLink href={`/console/admin/agents${group.query}`} label={group.label} /> : null;
  return <>
    {back}
    <UnderPageHead below={user.role === "admin" && <AgentStatusPanel key={agent.id} agent={agent} />}>
    {id === "ops-pricing" ? <OperationsDashboard agent="pricing" />
      : id === "ops-compliance" ? <OperationsDashboard agent="compliance" />
      : id === "supplier-discovery" ? <SupplierDiscovery />
      : id === "supplier-qualification" ? <SupplierQualification />
      : id === "supplier-catalog" ? <SupplierCatalogIntake />
      : id === "supplier-stock" ? <SupplierStockMonitor />
      : id === "buyer-discovery" ? <BuyerDiscovery initialTab={tab} />
      : id === "buyer-rfq" ? <BuyerRFQDashboard canEdit={user.role === "admin"} />
      : id === "buyer-intent" ? <BuyerIntentDashboard showResearch={user.role === "admin"} />
      : <BuyerMatchDashboard showResearch={showResearch} isAdmin={user.role === "admin"} />}
    </UnderPageHead>
  </>;
}
