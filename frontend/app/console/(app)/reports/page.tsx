import { requireUser } from "@/lib/trade/auth";
import { loadDashboard, type Kpi } from "@/lib/trade/dashboard";
import { locate } from "@/lib/trade/navigation";
import { BarList, ChartCard, StackedColumns } from "@/components/console/charts";
import DataTable, { type Cell } from "@/components/console/DataTable";
import { Card, Unread } from "@/components/console/dashboard/Card";
import Funnel from "@/components/console/dashboard/Funnel";
import LeadsChart, { leadRows } from "@/components/console/dashboard/LeadsChart";
import KpiGrid from "@/components/console/dashboard/KpiGrid";
import ReportTabs from "@/components/console/dashboard/ReportTabs";
import { EmailActivity, InventoryOverview, MoneyPanel, Providers, Tasks, Verification } from "@/components/console/dashboard/Sections";
import { PageHead, fmtDateTime } from "@/components/console/ui";

export const metadata = { title: "Full report" };

/** The tab each number belongs to. A number without a rule goes to Activity, so a new one is never lost. */
const tabOf = (k: Kpi) => ({ Suppliers: "Suppliers", Inventory: "Stock", Buyers: "Buyers" })[k.group]
  ?? ({ quotes: "Buyers", "failed-jobs": "Agents", sendouts: "Email" })[k.key] ?? "Activity";

/**
 * Everything behind the console home, in tabs. Same data and same role rules as the home page (lib/trade/dashboard.ts):
 * sales get only the panels that loadDashboard("sales") fills, so they have no Agents tab.
 */
export default async function FullReport() {
  const user = await requireUser("buyerWork"); // admin and sales
  const admin = user.role === "admin";
  const dash = await loadDashboard(admin ? "admin" : "sales");
  const numbers = (tab: string) => <KpiGrid label={`${tab} numbers`} kpis={dash.kpis.filter((k) => tabOf(k) === tab)} />;

  const activity: Record<string, Cell>[] = dash.activity.map((a) => ({
    when: { text: fmtDateTime(a.at), sort: a.at.includes("T") ? a.at : a.at.replace(" ", "T") + "Z" },
    what: { text: a.text, href: a.href && (admin || locate(user.role, a.href.split("?")[0], new URLSearchParams(a.href.split("?")[1]))) ? a.href : undefined },
    source: a.source,
  }));
  const n = (value: number | null, bad = false): Cell => (value == null ? { text: "Could not be read", sort: -1, bad: true } : { text: value.toLocaleString("en-US"), sort: value, bad: bad && value > 0 });
  const runs: Record<string, Cell>[] = (dash.executions ?? []).map((r) => ({
    agent: { text: r.agent, href: r.href, note: r.what },
    day: n(r.last24), week: n(r.last7), total: n(r.total), failed: n(r.failed, true),
    last: { text: r.last ? fmtDateTime(r.last) : r.total == null ? "Could not be read" : "never", sort: r.last ?? "" },
  }));
  const countries = dash.buyerCountries ?? [], weeks = dash.runWeeks ?? [];
  const inCard = "[&_td:first-child]:!pl-5 [&_th:first-child]:!pl-5 [&>div>div:first-child]:!px-5 [&_nav]:!px-5"; // lines the table up with the card title

  const panels = [
    { tab: "Suppliers", node: <>
      {numbers("Suppliers")}
      {admin && <ChartCard id="leads" title="New leads per day" note="Suppliers in orange, buyers in black. Last 60 days." columns={["Day", "Supplier leads", "Buyer leads"]} rows={leadRows(dash.leadDays)}>
        <LeadsChart leads={dash.leadDays} />
      </ChartCard>}
      {admin && <div className="grid gap-6 lg:grid-cols-2">
        <Funnel id="supplier" title="Supplier progress" intro="Each line counts its own kind of record." stages={dash.supplierFunnel} />
        {dash.verification && <Verification v={dash.verification} />}
      </div>}
    </> },
    { tab: "Buyers", node: <>
      {numbers("Buyers")}
      <div className={admin ? "grid gap-6 lg:grid-cols-2" : "grid"}>
        <Funnel id="buyer" title="Buyer progress" intro="Gulf, UK, USA and EU only. Demo buyers are not counted." stages={dash.buyerFunnel} />
        {admin && <div className="grid min-w-0 grid-rows-[auto_1fr] gap-6">
          <ChartCard title="Buyer leads by country" note="The eight biggest countries" columns={["Country", "Leads"]} rows={countries.map((c) => [c.label, c.value])}>
            {dash.buyerCountries == null ? <p className="text-sm"><Unread /></p> : <BarList bars={countries.map((c) => ({ ...c, unit: "leads", href: "/console/admin/agents/buyer-discovery" }))} total={countries.reduce((a, c) => a + c.value, 0)} empty="No buyer leads have been found yet." />}
          </ChartCard>
          {dash.quotes && <MoneyPanel q={dash.quotes} money={dash.money} />}
        </div>}
      </div>
    </> },
    { tab: "Stock", node: <>{numbers("Stock")}<InventoryOverview inv={dash.inventory} admin={admin} /></> },
    ...(admin ? [{ tab: "Agents", node: <>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="grid min-w-0 lg:col-span-2">
          <ChartCard title="Agent runs over time" note="Research and supplier checks, last 8 weeks. Runs in progress count as not failed." columns={["Week starting", "Not failed", "Failed"]} rows={weeks.map((w) => [w.label, w.completed, w.failed])}>
            {dash.runWeeks == null ? <p className="text-sm"><Unread /></p> : <StackedColumns label="Agent runs per week" series={["Not failed", "Failed"]} columns={weeks.map((w) => ({ label: w.label, values: [w.completed, w.failed] }))} />}
          </ChartCard>
        </div>
        <div className="grid min-w-0 [&>ul]:!grid-cols-1">{numbers("Agents")}</div>
      </div>
      <Card id="executions" title="Agent runs" note="Agents that run only when asked show zero until someone starts them." flush>
        <div className={inCard}><DataTable label="Agent runs" columns={[{ key: "agent", label: "Agent" }, { key: "day", label: "24 hours", numeric: true }, { key: "week", label: "7 days", numeric: true }, { key: "total", label: "All time", numeric: true }, { key: "failed", label: "Failed", numeric: true }, { key: "last", label: "Last run" }]} rows={runs} /></div>
      </Card>
      {dash.providers && <Providers data={dash.providers} />}
    </> }] : []),
    { tab: "Email", node: <>{numbers("Email")}{dash.email && <EmailActivity email={dash.email} />}</> },
    { tab: "Activity", node: <>
      {numbers("Activity")}
      {admin && <Tasks tasks={dash.tasks} />}
      <Card id="activity" title="Recent activity" note="The latest 50 records, newest first." flush>
        <div className={inCard}><DataTable label="Recent activity" filterKey="source" columns={[{ key: "when", label: "When" }, { key: "what", label: "What", wrap: true }, { key: "source", label: "Source" }]} rows={activity}
          empty="No activity recorded yet. Runs, reviews and enquiries appear here as they happen." /></div>
      </Card>
    </> },
  ];
  return (
    <>
      <PageHead title="Full report" sub={`All numbers behind the dashboard, as of ${fmtDateTime(dash.generatedAt)}.`} />
      <ReportTabs panels={panels} />
    </>
  );
}
