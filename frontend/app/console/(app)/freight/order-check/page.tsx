import { requireUser } from "@/lib/trade/auth";
import { PageHead } from "@/components/console/ui";
import OrderCheck from "@/components/console/OrderCheck";

export const metadata = { title: "Order check" };

export default async function OrderCheckPage() {
  await requireUser("admin");
  return <>
    <PageHead title="Order check" sub="Test one parcel order before you offer a price." />
    <OrderCheck />
  </>;
}
