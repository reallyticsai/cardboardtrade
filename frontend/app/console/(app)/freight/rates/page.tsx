import { requireUser } from "@/lib/trade/auth";
import { PageHead } from "@/components/console/ui";
import CourierRates from "@/components/console/CourierRates";

export const metadata = { title: "Courier rates" };

export default async function CourierRatesPage() {
  await requireUser("admin");
  return <>
    <PageHead title="Courier rates" sub="Parcel price estimates from the newest uploaded file." />
    <CourierRates />
  </>;
}
