import { requireUser } from "@/lib/trade/auth";
import { PageHead } from "@/components/console/ui";
import ExportQuotes from "@/components/console/ExportQuotes";

export const metadata = { title: "Shipment freight" };

export default async function ShipmentFreightPage() {
  await requireUser("admin");
  return <>
    <PageHead title="Shipment freight" sub="Record written provider prices for a shipment and verify them." />
    <ExportQuotes area="freight" />
  </>;
}
