import InviteLink, { type InviteState } from "@/components/console/InviteLink";
import { PageHead, Panel } from "@/components/console/ui";
import { ErrorState, Notice } from "@/components/console/workspace";
import { Flash, Section, fieldClass, smallBtn } from "@/components/console/supplier-ui";
import { requireUser } from "@/lib/trade/auth";
import { portal } from "@/lib/trade/supplier-portal";
import { sealNotice } from "@/lib/trade/notice";
import { attempt, cleanMessage, finish, portalGet } from "@/lib/trade/supplier-workspace";
import { redirect } from "next/navigation";

export const metadata = { title: "Supplier access" };

const href = "/console/verification/suppliers";

const NOT_DELIVERED = new Set(["Test accepted", "Failed", "Bounced", "Delivery Failed"]);

type Supplier = { id: number; name: string; email: string; status: string; activated: number; suspended: number;
  invitation_id: string | null; invitation_active: number; invitation_status: string | null };

/** Emails the one-time invitation. The admin's click is the confirmation that live email asks for. */
async function emailInvitation(id: number, email: string): Promise<{ sent: boolean; message: string }> {
  const outcome = await attempt(portal(`/admin/vendors/${id}/invite`, { resend: true, authorization: "SEND LIVE" }, "admin"));
  if (!outcome.ok) return { sent: false, message: `The invitation email to ${email} was not sent: ${outcome.detail} You can create an invitation link below and share it yourself.` };
  return outcome.data.mode === "resend"
    ? { sent: true, message: `Invitation email sent to ${email}.` }
    : { sent: false, message: "Email is in test mode, so nothing was sent. Create an invitation link below and share it yourself." };
}

function report(result: { sent: boolean; message: string }, before = ""): never {
  redirect(`${href}?${new URLSearchParams({ [result.sent ? "ok" : "warn"]: sealNotice(before + result.message) })}`);
}

async function createSupplier(form: FormData) {
  "use server";
  await requireUser("supplierReview");
  const details = Object.fromEntries(["company", "email", "city", "address", "evidence"].map((key) => [key, String(form.get(key) ?? "")]));
  const outcome = await attempt(portal("/admin/managed-suppliers", details, "admin"));
  if (!outcome.ok) finish(href, outcome, "");
  report(await emailInvitation(Number(outcome.data.vendor_id), details.email.trim()), "Supplier created. ");
}

async function emailSupplier(id: number, email: string) {
  "use server";
  await requireUser("supplierReview");
  report(await emailInvitation(id, email));
}

async function inviteSupplier(id: number): Promise<InviteState> {
  "use server";
  await requireUser("supplierReview");
  const outcome = await attempt(portal(`/admin/vendors/${id}/invite`, { delivery: "manual", resend: true }, "admin"));
  if (!outcome.ok) return { error: outcome.detail };
  const url = outcome.data.invitation_url;
  return typeof url === "string" ? { url } : { error: "No invitation link was returned." };
}

async function revokeSupplierInvite(id: number, invitation: string) {
  "use server";
  await requireUser("supplierReview");
  const outcome = await attempt(portal(`/admin/vendors/${id}/invitations/${encodeURIComponent(invitation)}/revoke`, {}, "admin"));
  finish(href, outcome, "Invitation revoked.");
}

export default async function ManageSuppliers({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; warn?: string }> }) {
  await requireUser("supplierReview");
  const [result, query] = await Promise.all([portalGet<{ items: Supplier[] }>("/admin/managed-suppliers"), searchParams]);
  return <>
    <PageHead title="Supplier access" sub="Create a verified supplier record. The supplier gets an email with a one-time link to set up their login." />
    <Flash ok={cleanMessage(query.ok, "Saved.")} err={cleanMessage(query.err)} />
    {query.warn && cleanMessage(query.warn) && <Notice tone="warn">{cleanMessage(query.warn)}</Notice>}
    <div className="grid gap-4 lg:grid-cols-[1fr_1.25fr]">
      <Section title="Onboard a supplier" note="Use this form after checking the company's facility in Pakistan.">
        <form action={createSupplier} className="grid gap-3">
          <label className="grid gap-1 text-sm">Company name<input className={fieldClass} name="company" required minLength={2} maxLength={160} /></label>
          <label className="grid gap-1 text-sm">Business email<input className={fieldClass} name="email" type="email" required maxLength={254} /></label>
          <label className="grid gap-1 text-sm">City in Pakistan<input className={fieldClass} name="city" required minLength={2} maxLength={100} /></label>
          <label className="grid gap-1 text-sm">Facility address<input className={fieldClass} name="address" required minLength={5} maxLength={300} /></label>
          <label className="grid gap-1 text-sm">How you verified this facility<textarea className={fieldClass} name="evidence" rows={3} required minLength={8} maxLength={1000} /></label>
          <p className="text-[12.5px] text-stone">The invitation email goes to the business email above as soon as you create the supplier.</p>
          <button className="btn btn-ink justify-self-start">Create supplier and send invitation</button>
        </form>
      </Section>
      <Section title="Supplier accounts">
        {!result.ok ? <ErrorState what="Supplier accounts" failure={result} retryHref={href} />
          : result.data.items.length === 0 ? <p className="text-sm text-stone">No supplier accounts are assigned to you yet.</p>
          : <ul className="grid gap-3">{result.data.items.map((supplier) => <li key={supplier.id}>
            <Panel className="grid gap-2 p-4">
              <div><strong>{supplier.name}</strong><p className="text-sm text-stone">{supplier.email}</p></div>
              <p className="text-sm">{supplier.suspended || supplier.status === "blocked" ? "Access blocked" : supplier.activated ? "Account activated" : supplier.invitation_active ? `Invitation · ${supplier.invitation_status}` : "Setup pending"}</p>
              {Boolean(supplier.invitation_active && supplier.invitation_id) && <form action={revokeSupplierInvite.bind(null, supplier.id, supplier.invitation_id!)}><button className={smallBtn}>Revoke invitation</button></form>}
              {!supplier.activated && !supplier.suspended && supplier.status !== "blocked" &&
                <form action={emailSupplier.bind(null, supplier.id, supplier.email)}><button className={smallBtn}>{supplier.invitation_active ? "Send a new invitation email" : "Send invitation email"}</button></form>}
              {/* A link that was sent stays valid, so a replacement is offered only when nothing reached the supplier. */}
              {!supplier.activated && (!supplier.invitation_active || NOT_DELIVERED.has(supplier.invitation_status ?? "")) && !supplier.suspended && supplier.status !== "blocked" &&
                <InviteLink linkLabel="Supplier invitation link" action={inviteSupplier.bind(null, supplier.id)} />}
            </Panel>
          </li>)}</ul>}
      </Section>
    </div>
  </>;
}
