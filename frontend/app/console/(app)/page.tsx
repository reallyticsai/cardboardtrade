import { locate } from "@/lib/trade/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/trade/auth";
import { loadDashboard } from "@/lib/trade/dashboard";
import { BarList, ChartCard, StackedColumns } from "@/components/console/charts";
import DataTable, { type Cell } from "@/components/console/DataTable";
import { Notice } from "@/components/console/workspace";
import { PageHead, Panel, fmtDateTime } from "@/components/console/ui";
import KpiGrid from "@/components/console/dashboard/KpiGrid";
import Funnel from "@/components/console/dashboard/Funnel";
import { Alerts, EmailActivity, Executions, Head, InventoryOverview, MainCards, MoneyPanel, Providers, Tasks, VerifiedStock, Verification, type MainCard } from "@/components/console/dashboard/Sections";

export const metadata = { title: "Overview" };

/* Home pages for the two roles that see no numbers here: only links to the pages they may open. */
const roleHome = {
  supplier_manager: { title: "Supplier review", links: [
    { href: "/console/verification", title: "Verification", action: "Open Verification Center" },
    { href: "/console/verification/suppliers", title: "Supplier access", action: "Manage supplier access" },
    { href: "/console/buyer-conversations", title: "Buyer conversations", action: "Open conversations" },
    { href: "/console/admin/agents/buyer-matching", title: "Matching", action: "Open buyer matching" },
    { href: "/console/product-margins", title: "Product margins", action: "Open product margins" },
  ] },
  finance: { title: "Finance", links: [
    { href: "/console/verified-inventory", title: "Verified stock", action: "View verified stock costs" },
    { href: "/console/inventory", title: "Uploaded lots and cost export", action: "Open inventory export" },
    { href: "/console/uploads", title: "List uploads", action: "Open list uploads" },
    { href: "/console/finance", title: "Invoices & payments", action: "Open invoices and payments" },
  ] },
};

/*
 * Console home. Every number comes from lib/trade/dashboard.ts, which reads the shared database or an
 * existing backend summary. A read that fails shows an error, never zero. Demo records and controlled test records
 * ([TEST] prefix) are shown apart and labelled, never counted as genuine.
 * Admins see the full page; sales users see operational counts only (no review queues, quotations or provider data).
 */
export default async function Overview({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const user = await requireUser();
  const { denied } = await searchParams;
  const admin = user.role === "admin";
  if (user.role === "supplier_manager" || user.role === "finance") {
    const home = roleHome[user.role];
    return <>
      <PageHead title={home.title} sub="Choose where to work." />
      {denied && <Notice tone="bad">Your role does not have access to that page.</Notice>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {home.links.map((l) => <li key={l.href}><Link href={l.href} className="block h-full rounded-[8px] border border-line bg-paper px-5 py-4 hover:border-ink/30">
          <span className="block text-base font-medium">{l.title}</span><span className="mt-1 block text-[13px] text-accent">{l.action}</span>
        </Link></li>)}
      </ul>
    </>;
  }
  const dash = await loadDashboard(user.role);
  const k = (key: string) => dash.kpis.find((x) => x.key === key);
  const count = (key: string) => { const v = k(key)?.value; return typeof v === "number" ? v : null; };
  const card = (key: string, label: string): MainCard => ({ label, value: count(key), href: k(key)?.href });
  const cards: MainCard[] = admin
    ? [card("tasks", "Waiting for review"), card("verified", "Verified suppliers"), card("lots", "Verified lots"), card("buyers-qualified", "Qualified buyers"), { ...card("quotes", "Quotations"), href: "/console/quotations" }, { label: "Unpaid invoices", value: dash.money?.unpaid ?? null, href: "/console/finance" }]
    : [card("records", "Supplier records"), card("buyers-qualified", "Qualified buyers"), card("enquiries", "Enquiries"), card("match-jobs", "Matching jobs"), card("sendouts", "Sendouts sent"), { label: "Reported stock lots", value: dash.inventory.legacyReported, href: "/console/inventory" }];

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
  const unread = <p className="text-sm text-[#a12d16]" role="alert">This could not be read. It is not zero.</p>;

  const queues = dash.tasks.items.map((t) => ({ label: t.label, value: t.count, href: t.href, hint: `Counted in ${t.unit}. Source: ${t.source}` }));
  const countries = (dash.buyerCountries ?? []).map((c) => ({ label: c.label, value: c.value, href: "/console/admin/agents/buyer-discovery" }));
  const weeks = dash.runWeeks ?? [];
  const progress = dash.supplierFunnel.map((s) => ({ label: `${s.label} (${s.unit})`, value: s.value, href: s.href, hint: `Source: ${s.source}` }));
  const buyerProgress = <Funnel id="buyer" title="Buyer progress" intro="Genuine records in the Gulf, UK, USA and EU only. Demo buyers are not counted. Read it as a checklist, not a conversion rate." stages={dash.buyerFunnel} />;

  return (
    <>
      <PageHead title={`Good day, ${user.name.split(" ")[0]}`} sub={<>Suppliers, stock, buyers and quotations as of {fmtDateTime(dash.generatedAt)}.</>}>
        {admin && <Link href="/console/admin/agents" className="btn btn-ink">Open AI Control Center</Link>}
      </PageHead>
      {denied && <Notice tone="warn">Your role does not have access to that page.</Notice>}

      <MainCards cards={cards} />

      {(admin || dash.problems.length > 0) && <div className="mb-6"><Alerts alerts={dash.alerts} /></div>}

      {admin && <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <div id="tasks" className="grid min-w-0 scroll-mt-4">
          <ChartCard title="Work waiting by queue" note="Each queue is counted in its own unit. Select a bar to open it." source="review queues in the database and the RFQ and matching summaries" columns={["Queue", "Waiting"]} rows={queues.map((q) => [q.label, q.value])}>
            <BarList bars={queues} empty="Nothing is waiting for an admin." />
          </ChartCard>
        </div>
        <ChartCard title="Buyer leads by country" note="The eight biggest countries. Controlled test records are left out." source="buyer_discovery_leads" columns={["Country", "Leads"]} rows={countries.map((c) => [c.label, c.value])}>
          {dash.buyerCountries == null ? unread : <BarList bars={countries} empty="No buyer leads have been found yet." />}
        </ChartCard>
        <ChartCard title="Agent runs over time" note="Supplier discovery, buyer discovery and supplier qualification, last 8 weeks. Not failed includes runs still in progress." source="discovery_jobs, buyer_discovery_jobs, qualification_jobs" columns={["Week starting", "Not failed", "Failed"]} rows={weeks.map((w) => [w.label, w.completed, w.failed])}>
          {dash.runWeeks == null ? unread : <StackedColumns label="Agent runs per week" series={["Not failed", "Failed"]} columns={weeks.map((w) => ({ label: w.label, values: [w.completed, w.failed] }))} />}
        </ChartCard>
        <ChartCard title="Supplier progress" note="Each line counts its own kind of record. It is not a conversion rate." source="discovery_leads, qualification_jobs, vendors and the supplier portal summary" columns={["Step", "Count"]} rows={progress.map((p) => [p.label, p.value])}>
          <BarList bars={progress} />
        </ChartCard>
      </div>}

      {admin && dash.quotes ? <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6"><MoneyPanel q={dash.quotes} money={dash.money} /><VerifiedStock inv={dash.inventory} /></div>
        {buyerProgress}
      </div> : <div className="mb-6">{buyerProgress}</div>}

      <Panel className="mb-6 min-w-0">
        <Head title="Recent activity" sub="The latest 50 job and audit records, newest first." />
        <DataTable label="Recent activity" filterKey="source" columns={[{ key: "when", label: "When" }, { key: "what", label: "What", wrap: true }, { key: "source", label: "Source" }]} rows={activity}
          empty="No activity recorded yet. Runs, reviews and enquiries appear here as they happen." />
      </Panel>

      {admin && <div id="executions" className="mb-6 scroll-mt-4">
        <Panel className="min-w-0">
          <Head title="Agent runs" sub="Counted from each agent's own job table. Agents that run only when asked show zero until someone starts them." />
          <DataTable label="Agent runs" columns={[{ key: "agent", label: "Agent" }, { key: "day", label: "24 hours", numeric: true }, { key: "week", label: "7 days", numeric: true }, { key: "total", label: "All time", numeric: true }, { key: "failed", label: "Failed", numeric: true }, { key: "last", label: "Last run" }]} rows={runs} />
        </Panel>
      </div>}

      <details className="min-w-0">
        <summary className="cursor-pointer rounded-[8px] border border-line bg-paper px-4 py-3 text-base font-medium">All numbers and system details</summary>
        <div className="mt-6 grid gap-6">
          <KpiGrid kpis={dash.kpis} />
          {admin && <div className="grid items-start gap-6 lg:grid-cols-2">
            <Tasks tasks={dash.tasks} />
            <Funnel id="supplier" title="Supplier onboarding" intro="How far suppliers have got. Each line counts its own kind of record, so read it as a checklist, not a conversion rate." stages={dash.supplierFunnel} />
            {dash.verification && <Verification v={dash.verification} />}
            <InventoryOverview inv={dash.inventory} admin />
          </div>}
          {!admin && <InventoryOverview inv={dash.inventory} admin={false} />}
          {admin && dash.executions && <Executions rows={dash.executions} />}
          {admin && dash.email && <EmailActivity email={dash.email} />}
          {admin && dash.providers && <Providers data={dash.providers} />}
        </div>
      </details>
    </>
  );
}
