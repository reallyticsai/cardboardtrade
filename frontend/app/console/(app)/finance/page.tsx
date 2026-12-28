import Link from "next/link";
import { PageHead, Panel, Td, Th } from "@/components/console/ui";
import { EmptyState, ErrorState, Pagination } from "@/components/console/workspace";
import { financeRequest, type FinanceQuote } from "@/lib/trade/finance";
import { loadJson, type Loaded } from "@/lib/trade/load";

export const metadata = { title: "Invoices & payments" };

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const query = await searchParams;
  const page = typeof query.page === "string" && /^[1-9][0-9]{0,5}$/.test(query.page)
    ? Math.min(100000, Number(query.page)) : 1;
  // Await outside loadJson: the permission check inside financeRequest redirects by throwing.
  const response = await financeRequest(`?page=${page}`);
  const result: Loaded<{ items: FinanceQuote[]; has_more: boolean }> = response ? await loadJson(Promise.resolve(response))
    : { ok: false, status: 0, kind: "unreachable", detail: "The backend service could not be reached." };

  return <>
    <PageHead title="Invoices & payments" sub="Record buyer invoices and confirmed receipts against accepted quotations." />
    {!result.ok ? <ErrorState what="Invoices and payments" failure={result} /> : <>
      <Panel className="overflow-x-auto">
        {result.data.items.length === 0
          ? <EmptyState title="No accepted quotations on this page.">A buyer must accept a quotation first. Then you can record its invoice and payments here.</EmptyState>
          : <table className="w-full">
            <thead><tr><Th>Buyer and product</Th><Th>Quotation</Th><Th>Invoice</Th><Th className="text-right">Outstanding</Th></tr></thead>
            <tbody>{result.data.items.map((quote) => <tr key={quote.reference}>
              <Td className="!whitespace-normal">{quote.company}<span className="block text-stone">{quote.product}</span></Td>
              <Td><Link className="underline" href={`/console/finance/${quote.reference}`}>{quote.reference}</Link></Td>
              <Td>{quote.invoice?.number ?? "Awaiting invoice"}</Td>
              <Td className="text-right tabular-nums">{quote.invoice ? `${quote.invoice.currency} ${quote.invoice.balance}` : "—"}</Td>
            </tr>)}</tbody>
          </table>}
      </Panel>
      <Pagination page={page} more={result.data.has_more && page < 100000} params={{}} />
    </>}
  </>;
}
