import Link from "next/link";
import { PageHead, Panel, Td, Th } from "@/components/console/ui";
import { EmptyState, ErrorState, StatusBadge, type LoadFailure } from "@/components/console/workspace";
import { staffDeal } from "@/lib/trade/deal-thread";
import { requireUser } from "@/lib/trade/auth";
import { permits } from "@/lib/trade/roles";

export const metadata = { title: "Conversations" };

export default async function BuyerConversationsPage() {
  const user = await requireUser("buyerConversation");
  const response = await staffDeal("").catch(() => null);
  type Row = { id: string; buyer_company: string; state: string; staff_name: string | null };
  const data = response?.ok ? await response.json() as { items: Row[] } : null;
  const failure: LoadFailure | null = data ? null : {
    status: response?.status ?? 0,
    kind: !response ? "unreachable" : response.status === 401 ? "signin" : response.status === 403 ? "forbidden" : "error",
    detail: response ? "The server did not return the conversations." : "No answer from the server.",
  };
  return <>
    <PageHead title="Conversations" sub="Reply to buyer requests, share documents and post delivery updates.">
      {permits(user.role, "buyerAccess") && <Link className="btn btn-ink" href="/console/buyer-conversations/access">Invite a buyer</Link>}
    </PageHead>
    {data ? <Panel className="overflow-x-auto">
      {data.items.length ? <table className="w-full text-left">
        <thead><tr><Th>RFQ</Th><Th>Buyer</Th><Th>Status</Th><Th>Assigned staff</Th></tr></thead>
        <tbody>{data.items.map((row) => <tr key={row.id} className="hover:bg-bone/60"><Td><Link className="underline" href={`/console/buyer-conversations/${row.id}`}>{row.id}</Link></Td>
          <Td>{row.buyer_company}</Td><Td><StatusBadge status={row.state} /></Td><Td>{row.staff_name ?? "Unassigned"}</Td></tr>)}</tbody>
      </table> : <EmptyState title="No buyer conversations are available to you yet" />}
    </Panel> : <ErrorState what="Conversations" failure={failure!} />}
  </>;
}
