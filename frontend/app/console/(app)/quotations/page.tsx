import { requireUser } from "@/lib/trade/auth";
import { PageHead } from "@/components/console/ui";
import ExportQuotes from "@/components/console/ExportQuotes";

export const metadata = { title: "Quotations" };

export default async function QuotationsPage() {
  await requireUser("admin");
  return <>
    <PageHead title="Quotations" sub="Build, check and approve internal sales quotes." />
    <ExportQuotes area="quotations" />
  </>;
}
