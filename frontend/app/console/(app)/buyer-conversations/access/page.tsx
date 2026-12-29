import { cookies } from "next/headers";
import InviteLink, { type InviteState } from "@/components/console/InviteLink";
import { PageHead, Panel, Pill, Td, Th } from "@/components/console/ui";
import { Breadcrumbs, ErrorState, Notice } from "@/components/console/workspace";
import { requireUser } from "@/lib/trade/auth";
import { backendBase } from "@/lib/trade/backend-proxy";
import { loadJson } from "@/lib/trade/load";
import { attempt, cleanMessage, finish } from "@/lib/trade/supplier-workspace";

type Account = { id: number; email: string; company: string; active: number };

async function staffCall(path: string, body?: unknown) {
  const session = (await cookies()).get("cp_session")?.value ?? "";
  return fetch(`${backendBase("buyer-rfq")}/api/v1/buyer-portal/staff/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", Cookie: `cp_session=${encodeURIComponent(session)}` },
    body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(10000),
  });
}

/** Signs the buyer out everywhere and removes the password. A new invitation to the same email opens access again. */
async function turnOff(form: FormData) {
  "use server";
  await requireUser("buyerAccess");
  const outcome = await attempt(staffCall("accounts/disable", { account_id: Number(form.get("account_id")) }));
  finish("/console/buyer-conversations/access", outcome, "Access is off. The buyer has been signed out.");
}

async function issue(_previous: InviteState, form: FormData): Promise<InviteState> {
  "use server";
  await requireUser("buyerAccess");
  const origin = URL.parse(process.env.SUPPLIER_PUBLIC_URL ?? "");
  if (!origin || origin.username || origin.password || (origin.protocol !== "https:" &&
      !(origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)))) {
    return { error: "The application URL is unavailable. Check the server configuration." };
  }
  const details = Object.fromEntries(["company", "email", "country"].map((name) => [name, String(form.get(name) ?? "")]));
  const enquiryReference = String(form.get("enquiry_reference") ?? "").trim().toUpperCase();
  const result = await attempt(staffCall("invitations", { ...details, enquiry_reference: enquiryReference || null }));
  if (!result.ok) return { error: result.detail };
  const token = result.data.token;
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return { error: "The invitation could not be created." };
  const url = new URL("/buyer/setup", origin);
  url.searchParams.set("token", token);
  return { url: url.href };
}

export default async function BuyerAccessPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireUser("buyerAccess");
  const query = await searchParams;
  const accounts = await loadJson<{ items: Account[] }>(staffCall("accounts"));
  return <>
    <Breadcrumbs items={[{ label: "Conversations", href: "/console/buyer-conversations" }, { label: "Invite a buyer" }]} />
    <PageHead title="Invite a buyer" sub="Give your customer private access to conversations, documents and delivery updates." />
    {query.ok && <Notice tone="good">{cleanMessage(query.ok, "Saved.")}</Notice>}
    {query.err && <Notice tone="bad">{cleanMessage(query.err)}</Notice>}
    <Panel className="max-w-xl p-5">
      <InviteLink action={issue} linkLabel="Buyer invitation link">
        <label className="grid w-full gap-1 text-sm">Company name<input className="field" name="company" required minLength={2} maxLength={160} /></label>
        <label className="grid w-full gap-1 text-sm">Business email<input className="field" name="email" type="email" required maxLength={254} /></label>
        <label className="grid w-full gap-1 text-sm">Delivery country<input className="field" name="country" required minLength={2} maxLength={100} /></label>
        <label className="grid w-full gap-1 text-sm">Quote request reference (optional)<input className="field" name="enquiry_reference" maxLength={20} /></label>
      </InviteLink>
    </Panel>
    <h2 className="mb-3 mt-8 text-lg font-medium">Buyers with an account</h2>
    {!accounts.ok ? <ErrorState what="Buyer accounts" failure={accounts} />
      : !accounts.data.items.length ? <p className="text-sm text-stone">No buyer has an account yet.</p>
      : <Panel className="overflow-x-auto">
        <table className="w-full"><thead><tr><Th>Company</Th><Th>Email</Th><Th>Access</Th><Th><span className="sr-only">Change access</span></Th></tr></thead>
          <tbody>{accounts.data.items.map((account) => <tr key={account.id}>
            <Td className="font-medium">{account.company}</Td><Td>{account.email}</Td>
            <Td><Pill tone={account.active ? "good" : "muted"}>{account.active ? "On" : "Off"}</Pill></Td>
            <Td>{account.active ? <details>
              <summary className="cursor-pointer text-sm underline">Turn off access</summary>
              <form action={turnOff} className="mt-2 grid max-w-xs justify-items-start gap-2 whitespace-normal text-sm">
                <input type="hidden" name="account_id" value={account.id} />
                <p>{account.company} will be signed out and cannot sign in until you invite them again.</p>
                <button className="btn btn-line !h-9 text-sm">Turn off now</button>
              </form>
            </details> : <span className="text-sm text-stone">Invite again to turn on</span>}</Td>
          </tr>)}</tbody></table>
      </Panel>}
  </>;
}
