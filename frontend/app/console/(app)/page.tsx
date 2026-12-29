import { BadgeCheck, Boxes, ClipboardList, Factory, FileText, Inbox, PackageCheck, ReceiptText, Send, UserCheck, Waypoints } from "lucide-react";
import Link from "next/link";
import { requireUser } from "@/lib/trade/auth";
import { loadDashboard, type Dashboard } from "@/lib/trade/dashboard";
import { locate } from "@/lib/trade/navigation";
import { BarList } from "@/components/console/charts";
import AlertBell from "@/components/console/dashboard/AlertBell";
import Banner from "@/components/console/dashboard/Banner";
import { Card, EmptyPicture, Unread } from "@/components/console/dashboard/Card";
import LeadsChart from "@/components/console/dashboard/LeadsChart";
import NumberCards, { type NumberCard } from "@/components/console/dashboard/NumberCards";
import { LatestActivity, QuotesCard } from "@/components/console/dashboard/Sections";
import { counted, fmtInt } from "@/components/console/ui";
import { Notice } from "@/components/console/workspace";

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

const REPORT = "/console/reports";
const LAHORE = { timeZone: "Asia/Karachi" } as const;
const longDate = (at: Date) => at.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", ...LAHORE });
const money2 = (minor: number) => (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** New supplier and buyer leads per day, with the totals above the chart. */
function NewLeads({ leads }: { leads: Dashboard["leadDays"] }) {
  const sum = (values: number[] | null | undefined) => (values ? values.reduce((a, b) => a + b, 0) : null);
  const supplier = sum(leads?.supplier), buyer = sum(leads?.buyer);
  const week = leads?.supplier && leads.buyer ? (sum(leads.supplier.slice(-7)) ?? 0) + (sum(leads.buyer.slice(-7)) ?? 0) : null;
  const tiles = [{ label: "Supplier leads", value: supplier, key: "bg-accent" }, { label: "Buyer leads", value: buyer, key: "bg-ink" }, { label: "Both, last 7 days", value: week }];
  return (
    <Card title="New leads" note="Last 60 days" href={`${REPORT}?tab=Suppliers#leads`} className="lg:col-span-2">
      <ul className="mb-4 grid grid-cols-3 gap-2 sm:gap-4">
        {tiles.map((t) => (
          <li key={t.label} className="min-w-0 rounded-[10px] bg-bone/70 px-3 py-3 sm:px-4">
            <p className="flex min-h-8 items-center text-[28px] font-bold leading-8 tracking-[-0.02em]">{t.value == null ? <Unread className="text-[13px] font-semibold leading-tight tracking-normal" /> : fmtInt(t.value)}</p>
            <p className="mt-0.5 flex items-start gap-1.5 text-[13px] leading-[18px] text-stone">{t.key && <span aria-hidden className={`mt-2 h-0.5 w-3 shrink-0 rounded-full ${t.key}`} />}{t.label}</p>
          </li>
        ))}
      </ul>
      <LeadsChart leads={leads} />
    </Card>
  );
}

/**
 * Console home. Every number comes from lib/trade/dashboard.ts, which reads the shared database or an
 * existing backend summary. A read that fails says "Could not be read", never zero. Demo records and controlled test
 * records ([TEST] prefix) are never counted as genuine.
 * Admins see six numbers and two rows of cards; sales see their own six numbers and one row. Everything else is in /console/reports.
 */
export default async function Overview({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const user = await requireUser();
  const { denied } = await searchParams;
  const admin = user.role === "admin";
  if (user.role === "supplier_manager" || user.role === "finance") {
    const home = roleHome[user.role];
    return <>
      <Banner title={home.title} sub={longDate(new Date())} />
      {denied && <Notice tone="bad">Your role does not have access to that page.</Notice>}
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {home.links.map((l) => <li key={l.href}><Link href={l.href} className="block h-full rounded-[12px] border border-line bg-paper p-5 transition-colors hover:border-ink/30">
          <span className="block text-base font-medium">{l.title}</span><span className="mt-1 block text-[13px] text-accent-deep">{l.action}</span>
        </Link></li>)}
      </ul>
    </>;
  }
  const dash = await loadDashboard(user.role);
  const now = new Date(dash.generatedAt);
  const k = (key: string) => dash.kpis.find((x) => x.key === key);
  const count = (key: string) => { const v = k(key)?.value; return typeof v === "number" ? v : null; };
  const waiting = dash.tasks.items.length, suppliers = count("records"), pieces = dash.inventory.verifiedPieces;
  const realBuyers = k("buyers-qualified")?.sub?.replace(/^(\d+) genuine buyer records$/, "Of $1 real buyers");
  const owed = dash.money?.currencies.filter((c) => c.outstanding > 0) ?? [];
  const cards: NumberCard[] = admin ? [
    { label: "Waiting for review", value: count("tasks"), icon: ClipboardList, href: `${REPORT}?tab=Activity#tasks`, context: waiting ? `In ${counted(waiting, "queues")}` : "All queues are empty" },
    { label: "Verified suppliers", value: count("verified"), icon: BadgeCheck, href: k("verified")?.href ?? "/console/verification", context: suppliers == null ? null : `Of ${counted(suppliers, "suppliers")}` },
    { label: "Verified lots", value: count("lots"), icon: PackageCheck, href: "/console/verified-inventory", context: pieces == null ? null : counted(pieces, "pieces") },
    { label: "Qualified buyers", value: count("buyers-qualified"), icon: UserCheck, href: k("buyers-qualified")?.href ?? "/console/buyers", context: realBuyers },
    { label: "Quotations", value: count("quotes"), icon: FileText, href: "/console/quotations", context: dash.quotes?.byStatus ? `${fmtInt(dash.quotes.byStatus["Approved"] ?? 0)} approved` : null },
    { label: "Unpaid invoices", value: dash.money?.unpaid ?? null, icon: ReceiptText, href: "/console/finance", context: !dash.money?.currencies.length ? "No invoices yet" : !owed.length ? "All paid" : owed.length > 1 ? `In ${owed.length} currencies` : `${owed[0].currency} ${money2(owed[0].outstanding)} due` },
  ] : [
    { label: "Supplier records", value: suppliers, icon: Factory, href: "/console/vendors", context: k("records")?.sub },
    { label: "Qualified buyers", value: count("buyers-qualified"), icon: UserCheck, href: k("buyers-qualified")?.href ?? "/console/buyers", context: realBuyers },
    { label: "Enquiries", value: count("enquiries"), icon: Inbox, href: "/console/enquiries", context: k("enquiries")?.sub },
    { label: "Matching jobs", value: count("match-jobs"), icon: Waypoints, href: "/console/admin/agents/buyer-matching", context: k("match-jobs")?.sub },
    { label: "Sendouts sent", value: count("sendouts"), icon: Send, href: "/console/sendouts", context: "All time" },
    { label: "Reported stock lots", value: dash.inventory.legacyReported, icon: Boxes, href: "/console/inventory", context: "From supplier lists" },
  ];

  const mayOpen = (href: string) => admin || locate(user.role, href.split("?")[0], new URLSearchParams(href.split("?")[1])) != null;
  const latest = dash.activity.slice(0, 5).map((a) => ({ ...a, href: a.href && mayOpen(a.href) ? a.href : undefined }));
  const activity = <LatestActivity rows={latest} href={`${REPORT}?tab=Activity#activity`} />;
  // Queues that could not be read always stay in the list; the longest of the others fill the rest.
  const unread = dash.tasks.items.filter((t) => t.count == null), readable = dash.tasks.items.filter((t) => t.count != null);
  const queues = [...readable.slice(0, Math.max(0, 7 - unread.length)), ...unread].map((t) => ({ label: t.label.replace(/ waiting for .*$/, ""), value: t.count, href: t.href, unit: t.unit }));
  const countries = (dash.buyerCountries ?? []).filter((c) => c.label !== "Other countries").slice(0, 5);
  const allBuyerLeads = dash.buyerCountries?.reduce((a, c) => a + c.value, 0);

  return (
    <>
      <Banner title={`Good day, ${user.name.split(" ")[0]}`} sub={<>{longDate(now)}<span className="hidden sm:inline"> · </span><span className="block sm:inline">Updated {now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", ...LAHORE })}</span></>}>
        {(admin || dash.alerts.length > 0) && <AlertBell alerts={dash.alerts} />}
      </Banner>
      {denied && <Notice tone="warn">Your role does not have access to that page.</Notice>}

      <NumberCards cards={cards} />

      {admin ? <>
        <div className="mb-6 grid gap-6 lg:grid-cols-3">
          <NewLeads leads={dash.leadDays} />
          <Card title="Waiting for review" note={dash.tasks.items.length > queues.length ? "The longest queues" : undefined} href={`${REPORT}?tab=Activity#tasks`}>
            {queues.length ? <BarList bars={queues} total={dash.tasks.unreadable ? null : dash.tasks.total} /> : <EmptyPicture>Nothing is waiting for review.</EmptyPicture>}
          </Card>
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Buyer leads by country" note="Top 5" href={`${REPORT}?tab=Buyers`}>
            {dash.buyerCountries == null ? <p className="text-sm"><Unread /></p> : countries.length ? <BarList bars={countries.map((c) => ({ ...c, unit: "leads" }))} total={allBuyerLeads} /> : <EmptyPicture>No buyer leads yet.</EmptyPicture>}
          </Card>
          {dash.quotes && <QuotesCard q={dash.quotes} money={dash.money} href={`${REPORT}?tab=Buyers#money`} />}
          {activity}
        </div>
      </> : <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Buyer progress" href={`${REPORT}?tab=Buyers`}>
          <BarList bars={dash.buyerFunnel.map((s) => ({ label: s.label, value: s.value, href: s.href, unit: s.unit }))} />
        </Card>
        {activity}
      </div>}
    </>
  );
}
