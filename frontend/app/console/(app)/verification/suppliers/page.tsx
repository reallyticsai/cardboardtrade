import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import InviteLink, { type InviteState } from "@/components/console/InviteLink";
import InviteNotice from "@/components/console/InviteNotice";
import SubmitButton from "@/components/console/SubmitButton";
import SupplierAccessForm, { type AccessState, type AccessValues } from "@/components/console/SupplierAccessForm";
import { PageHead, Panel, Pill, Td, Th, fmtDateTime } from "@/components/console/ui";
import { EmptyState, ErrorState, FilterBar, FilterField, Notice, Pagination, StatusBadge, inputClass } from "@/components/console/workspace";
import { Section, smallBtn } from "@/components/console/supplier-ui";
import { requireUser } from "@/lib/trade/auth";
import { LINES, ORIGIN_CITIES } from "@/lib/trade/catalog";
import { cleanEmail, firstValue, formatPhone } from "@/lib/trade/contact";
import { db, json } from "@/lib/trade/db";
import { saveLegacy } from "@/lib/trade/legacy-actions";
import { sealNotice } from "@/lib/trade/notice";
import { inviteQuery, readInvite, sendInvitation } from "@/lib/trade/supplier-invites";
import { portal } from "@/lib/trade/supplier-portal";
import { attempt, finish, portalGet, toInt } from "@/lib/trade/supplier-workspace";

export const metadata = { title: "Supplier access" };

const href = "/console/verification/suppliers";
const NOT_DELIVERED = new Set(["Test accepted", "Failed", "Uncertain", "Bounced", "Delivery Failed"]);
/** The status of a supplier without a login, by what happened to the last invitation. */
const INVITED: Record<string, [label: string, tone: string]> = {
  pending: ["Invited", "info"], sent: ["Invited", "info"], delivered: ["Invited", "info"], delayed: ["Invited", "warn"], "test only": ["Test only", "warn"],
  failed: ["Not delivered", "bad"], expired: ["Invitation expired", "warn"], revoked: ["Invitation revoked", "muted"],
};
const APPLICATION = /^[a-f0-9]{32}$/;

type Supplier = { id: number; name: string; email: string; status: string; activated: number; suspended: number;
  invitation_id: string | null; invitation_active: number; invitation_status: string | null;
  invitation_at: string | null; invitation_state: string | null; blocker: string | null };
type Row = { id: string; vendor_id: number; supplier: string; email: string; state: string; channel: string; created_at: string; expires_at: string };
type List = { items: Row[]; more: boolean; page_size: number; counts: Record<string, number>; states: string[]; total: number; mode: string };
type Eligible = { items: { kind: string; application_id: string | null; vendor_id: number | null; company: string; email: string; basis: string; blocker: string | null }[] };
/** One supplier on this page, from its account or from the list of approved suppliers without one. */
type Entry = { key: string; name: string; email: string; account?: Supplier; application: string | null; vendor: number | null; blocker: string | null };
type Source = { kind: "new" | "vendor" | "lead"; id: number };

const NEW: Source = { kind: "new", id: 0 };
const EMPTY: AccessValues = { company: "", email: "", city: "", address: "", evidence: "", phone: "", website: "", type: "", lines: [], notes: "" };
const number = (value: string | undefined) => (/^\d{1,12}$/.test(value ?? "") ? Number(value) : 0);
const vendorName = (id: number) => (db().prepare("SELECT name FROM vendors WHERE id=?").get(id) as { name: string } | undefined)?.name;
/** The list the person was looking at, so an action in the history returns to the same search and page. */
const place = (keep: Record<string, string>, extra?: URLSearchParams) => {
  const query = new URLSearchParams(extra);
  for (const [key, value] of Object.entries(keep)) if (value) query.set(key, value);
  return query.size ? `${href}?${query}` : href;
};

/** Every supplier once: those who can be invited now, and everyone else. Only admins get the eligible list. */
function group(suppliers: Supplier[], eligible: Eligible["items"]): { ready: Entry[]; accounts: Entry[] } {
  const known = new Map(suppliers.map((s) => [s.id, s]));
  const emails = new Set(suppliers.map((s) => s.email.toLowerCase()));
  const ready: Entry[] = [], waiting: Entry[] = [];
  // A supplier record comes before an application that is not linked yet, so the same company is not listed twice.
  for (const item of [...eligible].sort((a, b) => Number(!a.vendor_id) - Number(!b.vendor_id))) {
    const account = item.vendor_id ? known.get(item.vendor_id) : undefined;
    if (!account && emails.has(item.email.toLowerCase())) continue;
    emails.add(item.email.toLowerCase());
    if (account && item.blocker) continue; // listed below with its account
    const entry = { key: `${item.application_id ?? ""}-${item.vendor_id}`, name: item.company, email: account?.email ?? item.email, account,
      application: item.application_id, vendor: item.vendor_id, blocker: item.blocker };
    (item.blocker ? waiting : ready).push(entry);
  }
  const shown = new Set(ready.map((entry) => entry.vendor));
  return { ready, accounts: [...suppliers.filter((s) => !shown.has(s.id)).map((s) => (
    { key: String(s.id), name: s.name, email: s.email, account: s, application: null, vendor: s.id, blocker: s.blocker })), ...waiting] };
}

async function saveSupplier(source: Source, previous: AccessState, form: FormData): Promise<AccessState> {
  "use server";
  const invite = form.get("intent") !== "save";
  // The Directory form and /admin/link were admin only, and so are saving without an invitation and existing records.
  const user = await requireUser(invite && source.kind === "new" ? "supplierReview" : "admin");
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const values: AccessValues = { company: text("company"), email: text("email"), city: text("city"), address: text("address"), evidence: text("evidence"),
    phone: text("phone"), website: text("website"), type: text("type"), lines: form.getAll("lines").map(String), notes: text("notes") };
  const refuse = (error: string, more: Partial<AccessState> = {}): AccessState => ({ n: previous.n + 1, error, values, ...more });

  if (!invite && source.kind === "new") {
    if (!values.company) return refuse("Enter the company name.");
    const error = await saveLegacy("vendors", { name: values.company, city: values.city, website: values.website || null, email: values.email || null,
      phone: values.phone || null, business_type: values.type || "manufacturer", product_lines: values.lines, notes: values.notes || null });
    if (error) return refuse(error);
    redirect("/console/vendors?saved=1");
  }
  const outcome = invite
    ? await attempt(portal("/admin/managed-suppliers", { ...values, ...(source.kind === "vendor" ? { vendor_id: source.id } : source.kind === "lead" ? { lead_id: source.id } : {}) }, "admin"))
    : await attempt(portal("/admin/link", { company: values.company, email: values.email, ...(source.kind === "vendor" ? { vendor_id: source.id } : { discovery_id: source.id }) }, "admin"));
  if (!outcome.ok) {
    if (!outcome.vendorIds?.length) return refuse(outcome.detail);
    if (user.role !== "admin") return refuse("This supplier already exists. Ask an admin to invite it.");
    return refuse("This supplier already exists. Use the existing record, so there is no second one.",
      { matches: outcome.vendorIds.map((id) => ({ id, name: vendorName(id) ?? `supplier #${id}` })) });
  }
  const vendor = Number(outcome.data.vendor_id);
  if (!invite) redirect(`/console/vendors/${vendor}/management?saved=1`);
  redirect(`${href}?${inviteQuery(await sendInvitation({ vendor }), source.kind === "vendor" ? "" : "Supplier created. ", vendor)}`);
}

async function emailSupplier(vendor: number, keep: Record<string, string>) {
  "use server";
  await requireUser("supplierReview");
  redirect(place(keep, inviteQuery(await sendInvitation({ vendor }), "", vendor)));
}

async function emailApplicant(application: string) {
  "use server";
  await requireUser("admin");
  if (!APPLICATION.test(application)) redirect(href);
  redirect(`${href}?${inviteQuery(await sendInvitation({ application }), "", application)}`);
}

async function inviteSupplier(id: number): Promise<InviteState> {
  "use server";
  await requireUser("supplierReview");
  const outcome = await attempt(portal(`/admin/vendors/${id}/invite`, { delivery: "manual", resend: true }, "admin"));
  if (!outcome.ok) return { error: outcome.detail };
  const url = outcome.data.invitation_url;
  return typeof url === "string" ? { url } : { error: "No invitation link was returned." };
}

async function revokeSupplierInvite(id: number, invitation: string, keep: Record<string, string>) {
  "use server";
  await requireUser("supplierReview");
  const outcome = await attempt(portal(`/admin/vendors/${id}/invitations/${encodeURIComponent(invitation)}/revoke`, {}, "admin"));
  if (outcome.ok) redirect(place(keep, new URLSearchParams({ ok: sealNotice("Invitation revoked. The link can no longer be used.") })));
  finish(place(keep), outcome, "");
}

/** Values already on file for an existing supplier or a discovery lead. Admins only. */
function prefill(vendorId: number, leadId: number): { source: Source; values: AccessValues; missing?: boolean } {
  if (vendorId) {
    const v = db().prepare(`SELECT v.*, (SELECT email FROM supplier_profiles WHERE vendor_id=v.id) account FROM vendors v WHERE v.id=?`).get(vendorId) as Record<string, string | null> | undefined;
    if (!v) return { source: NEW, values: EMPTY, missing: true };
    return { source: { kind: "vendor", id: vendorId }, values: { ...EMPTY, company: v.name ?? "", email: v.account || cleanEmail(v.email), city: firstValue(v.city), address: v.address ?? "",
      phone: formatPhone(v.phone), website: v.website ?? "", type: v.business_type ?? "", lines: json<string[]>(v.product_lines, []), notes: v.notes ?? "" } };
  }
  const lead = db().prepare("SELECT * FROM discovery_leads WHERE id=?").get(leadId) as Record<string, string | number | null> | undefined;
  if (!lead) return { source: NEW, values: EMPTY, missing: true };
  if (lead.linked_vendor_id) redirect(`${href}?vendor=${lead.linked_vendor_id}`);
  return { source: { kind: "lead", id: leadId }, values: { ...EMPTY, company: String(lead.company ?? ""), email: cleanEmail(lead.email), city: firstValue(lead.city),
    phone: formatPhone(lead.phone), website: firstValue(lead.website), lines: json<unknown[]>(String(lead.products ?? ""), []).map(firstValue).filter(Boolean) } };
}

export default async function ManageSuppliers({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser("supplierReview");
  const admin = user.role === "admin";
  const f = await searchParams;
  const q = typeof f.q === "string" ? f.q.slice(0, 160) : "", state = typeof f.state === "string" ? f.state.slice(0, 20) : "", page = toInt(f.page);
  const vendorId = admin ? number(f.vendor) : 0, leadId = admin ? number(f.lead) : 0;
  const { source, values, missing } = vendorId || leadId ? prefill(vendorId, leadId) : { source: NEW, values: EMPTY, missing: false };
  const keep: Record<string, string> = { q, state, page: page > 1 ? String(page) : "" };
  const search = new URLSearchParams({ q, page: String(page), ...(state ? { state } : {}) });
  const [result, list, eligible] = await Promise.all([
    portalGet<{ items: Supplier[] }>("/admin/managed-suppliers"),
    admin ? portalGet<List>(`/admin/invitations?${search}`) : null,
    admin ? portalGet<Eligible>("/admin/invitations/eligible") : null,
  ]);
  const { ready, accounts } = group(result.ok ? result.data.items : [], result.ok && eligible?.ok ? eligible.data.items : []);
  const again = f.again && APPLICATION.test(f.again) && admin ? emailApplicant.bind(null, f.again) : number(f.again) ? emailSupplier.bind(null, number(f.again), {}) : undefined;
  return <>
    <PageHead title="Supplier access" sub="Add a verified supplier and email a one-time link to set up their login." />
    <InviteNotice result={readInvite(f)} again={again} />
    {missing && <Notice tone="warn">That record was not found. Fill in the form to add the supplier.</Notice>}
    <div className="grid items-start gap-4 lg:grid-cols-[1.25fr_1fr]">
      <Section title={source.kind === "vendor" ? `Invite ${values.company}` : source.kind === "lead" ? `Add and invite ${values.company}` : "Add a supplier"}
        note={source.kind === "new" ? "Use this form after checking the company's facility in Pakistan."
          : <>{source.kind === "vendor" ? "Already in the directory. No second record is made." : "Found by Supplier Discovery. Check every detail first."} <Link className="underline" href={href}>Start an empty form</Link></>}>
        <SupplierAccessForm key={`${source.kind}-${source.id}`} action={saveSupplier.bind(null, source)} initial={values} source={source.kind} cities={ORIGIN_CITIES} lines={LINES} canSave={admin} />
      </Section>
      <div className="grid gap-4">
        {eligible && !eligible.ok && <Notice tone="warn">Could not check who is ready to invite: {eligible.detail}</Notice>}
        {ready.length > 0 && <Section title={`Ready to invite (${ready.length})`} note="Approved, checked and without a login. These can be invited now.">
          <ul className="-my-4 max-h-96 divide-y divide-line overflow-y-auto">{ready.map((entry) => <SupplierRow key={entry.key} entry={entry} admin={admin} />)}</ul>
        </Section>}
        <Section title="Supplier accounts">
          {!result.ok ? <ErrorState what="Supplier accounts" failure={result} retryHref={href} />
            : accounts.length === 0 ? <p className="text-sm text-stone">{ready.length ? "No supplier has been invited yet." : admin ? "No supplier accounts yet." : "No supplier accounts are assigned to you yet."}</p>
            : <ul className="-my-4 max-h-[40rem] divide-y divide-line overflow-y-auto">{accounts.map((entry) => <SupplierRow key={entry.key} entry={entry} admin={admin} />)}</ul>}
        </Section>
      </div>
    </div>

    {list && <details id="history" className="group mt-6" open={["q", "state", "page"].some((key) => key in f)}>
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden size={16} className="text-stone transition-transform group-open:rotate-90" />Invitation history{list.ok && ` (${list.data.total})`}
      </summary>
      <p className="mb-3 mt-1 text-[12.5px] text-stone">{!list.ok ? "Every invitation and what happened to it." : list.data.mode === "resend" ? "Live email: every send goes to the supplier." : list.data.mode === "disabled" ? "Email is turned off, so invitations cannot be emailed." : "Test mode: no real email is sent."}</p>
      {!list.ok ? <ErrorState what="The invitation history" failure={list} retryHref={href} /> : <>
        <FilterBar resetHref={href}>
          <FilterField label="Supplier or email"><input name="q" defaultValue={q} maxLength={160} className={inputClass} /></FilterField>
          <FilterField label="State"><select name="state" defaultValue={state} className={inputClass}><option value="">Any state ({list.data.total})</option>{list.data.states.map((s) => <option key={s} value={s}>{s} ({list.data.counts[s] ?? 0})</option>)}</select></FilterField>
        </FilterBar>
        <Panel className="overflow-x-auto">
          {list.data.items.length === 0 ? <EmptyState title={q || state ? "No invitations match these filters" : "No invitations sent yet"}>Sent invitations and their delivery history are listed here.</EmptyState> : (
            <table className="w-full text-left">
              <thead><tr><Th>Supplier</Th><Th>Recipient</Th><Th>State</Th><Th>Channel</Th><Th>Created</Th><Th>Expires</Th><Th>Actions</Th></tr></thead>
              <tbody>{list.data.items.map((r) => {
                const canRevoke = ["pending", "test only", "sent", "delivered", "delayed"].includes(r.state);
                return <tr key={r.id} className="hover:bg-bone/60">
                  <Td><Link className="font-medium hover:underline" href={`/console/vendors/${r.vendor_id}`}>{r.supplier}</Link></Td>
                  <Td>{r.email}</Td><Td><StatusBadge status={r.state} /></Td><Td>{r.channel}</Td>
                  <Td className="whitespace-nowrap">{fmtDateTime(r.created_at)}</Td><Td className="whitespace-nowrap">{fmtDateTime(r.expires_at)}</Td>
                  <Td><div className="flex items-center gap-3 whitespace-nowrap">
                    <Link className="underline" href={`/console/supplier-invitations/${r.id}`}>Details</Link>
                    {(canRevoke || r.state === "failed" || r.state === "expired") && <form action={emailSupplier.bind(null, r.vendor_id, keep)}><SubmitButton className="underline disabled:opacity-45">Send again</SubmitButton></form>}
                    {canRevoke && <form action={revokeSupplierInvite.bind(null, r.vendor_id, r.id, keep)}><SubmitButton pending="Revoking…" className="text-[#a12d16] underline disabled:opacity-45">Revoke</SubmitButton></form>}
                  </div></Td>
                </tr>;
              })}</tbody>
            </table>
          )}
        </Panel>
        <Pagination page={page} more={list.data.more} params={{ q, state }} />
      </>}
    </details>}
  </>;
}

/** One supplier: who it is, where it stands, the last invitation and what can be done now. */
function SupplierRow({ entry, admin }: { entry: Entry; admin: boolean }) {
  const { account: s, vendor } = entry;
  const blocked = Boolean(s && (s.suspended || s.status === "blocked"));
  const open = !blocked && !s?.activated;
  const active = Boolean(s?.invitation_active);
  const [label, tone] = blocked ? ["Access blocked", "bad"] : s?.activated ? ["Activated", "good"] : INVITED[s?.invitation_state ?? ""] ?? ["Not invited", "muted"];
  const send = entry.application ? emailApplicant.bind(null, entry.application) : vendor ? emailSupplier.bind(null, vendor, {}) : null;
  const canSend = open && !entry.blocker && send;
  const last = s?.invitation_at && `${fmtDateTime(s.invitation_at)} · ${s.invitation_status === "Link created" && active ? "link created, not emailed" : s.invitation_state}`;
  return <li className="grid gap-2.5 py-4">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-medium [overflow-wrap:anywhere]">{entry.name}</p>
        <p className="text-sm text-stone [overflow-wrap:anywhere]">{entry.email}</p>
        <p className="mt-1 text-[12.5px] text-stone">Last invitation: {!last ? "none" : admin && s?.invitation_id ? <Link className="underline" href={`/console/supplier-invitations/${s.invitation_id}`}>{last}</Link> : last}</p>
      </div>
      <span className="shrink-0"><Pill tone={tone}>{label}</Pill></span>
    </div>
    {open && entry.blocker && <p className="text-[12.5px] text-stone">Cannot be invited yet: {entry.blocker}</p>}
    {(canSend || active) && <div className="flex flex-wrap items-start gap-2">
      {canSend && <form action={canSend}><SubmitButton className={smallBtn}>{active ? "Send again" : "Send invitation"}</SubmitButton></form>}
      {active && vendor && s?.invitation_id && <form action={revokeSupplierInvite.bind(null, vendor, s.invitation_id, {})}><SubmitButton pending="Revoking…" className={smallBtn}>Revoke</SubmitButton></form>}
      {/* A link that was sent stays valid, so a replacement is offered only when nothing reached the supplier. */}
      {canSend && s && (!active || NOT_DELIVERED.has(s.invitation_status ?? "")) && <InviteLink linkLabel="Supplier invitation link" action={inviteSupplier.bind(null, s.id)} />}
    </div>}
  </li>;
}
