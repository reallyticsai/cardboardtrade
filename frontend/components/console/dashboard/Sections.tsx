import Link from "next/link";
import { Pill, Td, Th, counted, fmtInt, fmtDateTime } from "../ui";
import { EmptyState, StatusBadge } from "../workspace";
import { BarList } from "../charts";
import { Card, EmptyPicture, Unread } from "./Card";
import type { Dashboard } from "@/lib/trade/dashboard";

/* Panels for the console home and the full report. Every value is passed in from lib/trade/dashboard.ts; nothing is computed or invented here. */

const val = (n: number | null | undefined) => (n == null ? <Unread /> : fmtInt(n));
const link = "font-medium text-accent-deep hover:underline";
const amount = (minor: number) => (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ---- console home ---- */

/** Quotations by status and money received per currency, in one small card. The full table is in the report. */
export function QuotesCard({ q, money, href }: { q: NonNullable<Dashboard["quotes"]>; money: Dashboard["money"]; href: string }) {
  const statuses = q.byStatus ? Object.entries(q.byStatus).sort((a, b) => b[1] - a[1]) : [];
  const nothing = q.byStatus && !statuses.length && money && !money.currencies.length;
  return (
    <Card title="Quotes and payments" href={href}>
      {nothing ? <EmptyPicture>No quotes or invoices yet.</EmptyPicture> : <div className="grid gap-5">
        <div>
          <h3 className="mb-1.5 text-[13px] font-medium text-stone">Quotes</h3>
          {q.byStatus == null ? <Unread className="text-sm" /> : statuses.length === 0 ? <p className="text-sm">No quotes yet.</p>
            : <BarList bars={statuses.slice(0, 3).map(([k, n]) => ({ label: k, value: n, unit: "quotes" }))} total={q.total} />}
        </div>
        <div>
          <h3 className="mb-2 text-[13px] font-medium text-stone">Payments received</h3>
          {money == null ? <Unread className="text-sm" /> : money.currencies.length === 0 ? <p className="text-sm">No invoices yet.</p> : (
            <ul className="grid gap-3">
              {money.currencies.slice(0, 2).map((c) => (
                <li key={c.currency}>
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13.5px]"><b className="font-semibold tabular-nums">{c.currency} {amount(c.received)}</b><span className="tabular-nums text-stone">of {amount(c.invoiced)}</span></p>
                  <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-line/50"><div className="h-full rounded-full bg-accent" style={{ width: `${c.invoiced > 0 ? Math.min(100, Math.max(0, (c.received / c.invoiced) * 100)) : 0}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>}
    </Card>
  );
}

/** The newest records. */
export function LatestActivity({ rows, href }: { rows: Dashboard["activity"]; href: string }) {
  return (
    <Card title="Latest activity" href={href}>
      {rows.length === 0 ? <EmptyPicture>Nothing has happened yet.</EmptyPicture> : (
        <ol className="-my-1 grid flex-1 content-between gap-1">
          {rows.map((a, i) => (
            <li key={i} className="grid grid-cols-[.5rem_minmax(0,1fr)] gap-x-3 py-1">
              <span aria-hidden className={`mt-1.5 size-2 rounded-full ${i ? "bg-line" : "bg-accent"}`} />
              <div className="min-w-0">
                <p className="line-clamp-2 text-[13.5px] leading-5" title={a.text}>{a.href ? <Link href={a.href} className="hover:underline">{a.text}</Link> : a.text}</p>
                <p className="text-[12px] leading-4 text-stone">{a.source} · {fmtDateTime(a.at)}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/* ---- full report ---- */

export function Tasks({ tasks }: { tasks: Dashboard["tasks"] }) {
  return (
    <Card id="tasks" title="Waiting for review" note="One record can wait in more than one line." flush>
      {tasks.items.length === 0 ? <EmptyState title="Nothing is waiting for an admin">All review queues are empty. New work appears here when an agent saves a lead, a check, a catalog row, a stock change or a draft for review.</EmptyState> : (
        <ul className="divide-y divide-line/70">
          {tasks.items.map((t) => (
            <li key={t.label}>
              <Link href={t.href ?? "#"} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-bone/60">
                <span className="min-w-0">{t.label}</span>
                <span data-task={t.label} data-value={t.count == null ? "unreadable" : String(t.count)} className="whitespace-nowrap tabular-nums">{t.count == null ? <Unread /> : counted(t.count, t.unit)}</span>
              </Link>
            </li>
          ))}
          <li className="flex justify-between px-5 py-3 text-sm font-semibold"><span>Total waiting</span><span data-task="total" data-value={tasks.unreadable ? "unreadable" : String(tasks.total)} className="tabular-nums">{tasks.unreadable ? <Unread /> : fmtInt(tasks.total)}</span></li>
        </ul>
      )}
    </Card>
  );
}

const toneFor = (t: string) => (t === "good" ? "good" : t === "bad" ? "bad" : t === "warn" ? "warn" : t === "info" ? "info" : "muted");
export function Providers({ data }: { data: NonNullable<Dashboard["providers"]> }) {
  const b = data.backend;
  return (
    <Card title="Agent health" note="Connected means the website can read the agent. Setup says whether its services are on." flush>
      <div className="flex flex-wrap items-center gap-2 border-b border-line/70 px-5 py-3 text-sm">
        <span className="text-stone">Backend</span>
        {b && b.reachable && b.status === 200 ? <Pill tone="good">Reachable</Pill> : <Pill tone="bad">{b && b.reachable ? `Error ${b.status}` : "Not reachable"}</Pill>}
        <Link href="/console/admin/agents" className={`ml-auto text-[13px] ${link}`}>AI Control Center</Link>
      </div>
      <div className="overflow-x-auto"><table className="w-full"><thead><tr><Th className="!px-5">Agent</Th><Th>Connection</Th><Th>Setup</Th><Th>Worker</Th><Th>Execution</Th></tr></thead>
        <tbody>{data.rows.map((r) => (
          <tr key={r.id}>
            <Td className="!px-5"><Link href={r.href ?? "#"} className="hover:underline">{r.name}</Link></Td>
            <Td><Pill tone={toneFor(r.status.connection.tone)} title={r.status.connection.detail}>{r.status.connection.label}</Pill></Td>
            <Td><Pill tone={toneFor(r.status.setup.tone)} title={r.status.setup.detail}>{r.status.setup.label}</Pill></Td>
            <Td><Pill tone={toneFor(r.status.worker.tone)} title={r.status.worker.detail}>{r.status.worker.label}</Pill></Td>
            <Td><Pill tone={toneFor(r.status.execution.tone)} title={r.status.execution.detail}>{r.status.execution.label}</Pill></Td>
          </tr>))}</tbody></table></div>
    </Card>
  );
}

export function Verification({ v }: { v: NonNullable<Dashboard["verification"]> }) {
  const kinds = ["company", "document", "product", "catalog", "stock"];
  const statuses: [string, string][] = [["pending", "Waiting for review"], ["changes_requested", "Correction requested"], ["approved", "Approved"], ["rejected", "Rejected"]];
  return (
    <Card title="Supplier verification" note="What suppliers sent in, by type and by decision." flush>
      {v.error ? <div className="px-5 py-4 text-sm"><Unread /></div> : (
        <>
          <ul className="divide-y divide-line/70">
            {kinds.map((k) => <li key={k}><Link href={`/console/verification?status=all&kind=${k}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-bone/60"><span className="capitalize">{k}</span><span data-verif={`kind:${k}`} data-value={v.byKind?.[k] == null ? "unreadable" : String(v.byKind[k])} className="tabular-nums">{val(v.byKind?.[k])}</span></Link></li>)}
          </ul>
          <ul className="grid grid-cols-2 gap-px border-t border-line/70 bg-line/70">
            {statuses.map(([k, label]) => <li key={k} className="bg-paper"><Link href={`/console/verification?status=${k}`} className="block px-5 py-4 hover:bg-bone/60"><p data-verif={`status:${k}`} data-value={v.byStatus?.[k] == null ? "unreadable" : String(v.byStatus[k])} className="text-xl font-semibold tabular-nums">{val(v.byStatus?.[k])}</p><p className="mt-0.5 text-[13px] text-stone">{label}</p></Link></li>)}
          </ul>
          {(v.total ?? 0) === 0 && <p className="border-t border-line/70 px-5 py-3 text-[13px] text-stone">No supplier has sent details yet. <Link href="/console/verification/suppliers" className={link}>Open invitations</Link></p>}
        </>
      )}
    </Card>
  );
}

/** What the number cards of the Stock tab do not show. Demo lots are listed here only when they have no card (zero or not read). */
export function InventoryOverview({ inv, admin }: { inv: Dashboard["inventory"]; admin: boolean }) {
  const rows: [string, number | null, string][] = admin ? [
    ["Offers eligible for matching", inv.matchingEligible, "/console/admin/agents/buyer-matching"],
    ["Catalog products", inv.catalogProducts, "/console/admin/agents/supplier-catalog"],
  ] : [];
  return (
    <Card title="Stock overview" note="Verified stock is kept apart from old lists and demo stock." flush>
      <ul className="divide-y divide-line/70 text-sm">
        {rows.map(([label, value, href]) => <li key={label}><Link href={href} className="flex justify-between gap-3 px-5 py-3 hover:bg-bone/60"><span>{label}</span><span data-inv={label} data-value={value == null ? "unreadable" : String(value)} className="tabular-nums">{val(value)}</span></Link></li>)}
        <li><Link href="/console/inventory" className="flex justify-between gap-3 px-5 py-3 hover:bg-bone/60"><span className="flex flex-wrap items-center gap-2">Lots from supplier lists <Pill tone="info">Legacy</Pill></span><span data-inv="Reported lots" data-value={inv.legacyReported == null ? "unreadable" : String(inv.legacyReported)} className="tabular-nums">{val(inv.legacyReported)}</span></Link></li>
        {!inv.demoLots && <li className="flex justify-between gap-3 px-5 py-3"><span className="flex flex-wrap items-center gap-2">Generated lots with model prices <Pill tone="muted">Demo</Pill></span><span data-inv="Demo stock lots" data-value={inv.demoLots == null ? "unreadable" : String(inv.demoLots)} className="tabular-nums">{val(inv.demoLots)}</span></li>}
      </ul>
      {admin && inv.verifiedLots === 0 && <p className="border-t border-line/70 px-5 py-3 text-[13px] text-stone">There is no verified stock yet. Invite a supplier, approve its company, documents and products, then confirm stock. <Link href="/console/verification/suppliers" className={link}>Invite a supplier</Link></p>}
      {inv.uploads && inv.uploads.length > 0 && (
        <div className="overflow-x-auto border-t border-line/70"><table className="w-full"><thead><tr><Th className="!px-5">Latest upload</Th><Th>Status</Th><Th className="text-right">Rows</Th><Th>When</Th></tr></thead>
          <tbody>{inv.uploads.map((u) => <tr key={u.id}><Td className="!px-5">{admin ? <Link className="hover:underline" href={`/console/uploads/${u.id}`}>{u.vendor}</Link> : u.vendor}</Td><Td><StatusBadge status={u.status} /></Td><Td className="text-right tabular-nums">{u.ok}/{u.total}</Td><Td className="text-stone">{fmtDateTime(u.at)}</Td></tr>)}</tbody></table></div>
      )}
    </Card>
  );
}

export function EmailActivity({ email }: { email: NonNullable<Dashboard["email"]> }) {
  return (
    <Card title="Email activity" flush>
      <div className="flex flex-wrap items-center gap-2 border-b border-line/70 px-5 py-3 text-sm">
        <span className="text-stone">Mode</span>
        {email.mode == null ? <Pill tone="muted">Not reported</Pill> : email.mode === "mock" ? <Pill tone="info" title="No real email is sent. This is the safe setting.">Mock (nothing is sent)</Pill> : <Pill tone="warn">Live</Pill>}
      </div>
      <ul className="divide-y divide-line/70">
        {email.rows.map((r) => <li key={r.label}><Link href={r.href ?? "#"} className="flex justify-between gap-3 px-5 py-3 text-sm hover:bg-bone/60"><span>{r.label}</span><span data-email={r.label} data-value={r.value == null ? "unreadable" : String(r.value)} className="tabular-nums">{val(r.value)}</span></Link></li>)}
      </ul>
    </Card>
  );
}

/** Quotations by status, then invoices and payments. Each currency keeps its own line. */
export function MoneyPanel({ q, money }: { q: NonNullable<Dashboard["quotes"]>; money: Dashboard["money"] }) {
  const entries = q.byStatus ? Object.entries(q.byStatus) : [];
  return (
    <Card id="money" title="Quotes and payments" note="Reversed payments and test buyers are left out of the amounts." flush>
      <div className="flex items-center justify-between gap-3 px-5 pt-4"><h3 className="text-sm">Quotations by status</h3><Link href="/console/quotations" className={`text-[13px] ${link}`}>Open quotations</Link></div>
      {q.byStatus == null ? <div className="px-5 py-3 text-sm"><Unread /></div>
        : entries.length === 0 ? <p className="px-5 py-3 text-sm text-stone">No quotations yet. A quotation needs verified stock, an approved freight rate and a reviewed buyer.</p>
        : <ul className="divide-y divide-line/70">{entries.map(([k, n]) => <li key={k} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><StatusBadge status={k} /><span data-quote={k} data-value={String(n)} className="tabular-nums">{fmtInt(n)}</span></li>)}</ul>}
      <div className="flex items-center justify-between gap-3 border-t border-line/70 px-5 pt-4"><h3 className="text-sm">Invoices and payments</h3><Link href="/console/finance" className={`text-[13px] ${link}`}>Open invoices &amp; payments</Link></div>
      {money == null ? <div className="px-5 py-3 text-sm"><Unread /></div>
        : money.currencies.length === 0 ? <p className="px-5 py-3 text-sm text-stone">No invoices yet. An invoice is recorded against an accepted quotation.</p>
        : <div className="overflow-x-auto"><table className="w-full"><thead><tr><Th className="!px-5">Currency</Th><Th className="text-right">Invoiced</Th><Th className="text-right">Received</Th><Th className="!pr-5 text-right">Outstanding</Th></tr></thead>
            <tbody>{money.currencies.map((c) => <tr key={c.currency}><Td className="!px-5">{c.currency}</Td><Td className="text-right tabular-nums">{amount(c.invoiced)}</Td><Td className="text-right tabular-nums">{amount(c.received)}</Td><Td className="!pr-5 text-right tabular-nums">{amount(c.outstanding)}</Td></tr>)}</tbody></table></div>}
      {q.policy && <p className="border-t border-line/70 px-5 py-3 text-[13px] text-stone">Pricing policy: {q.policy}.</p>}
    </Card>
  );
}
