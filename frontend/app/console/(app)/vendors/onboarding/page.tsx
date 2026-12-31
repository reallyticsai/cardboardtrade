import { redirect } from "next/navigation";
import { requireUser } from "@/lib/trade/auth";

/** Opening a supplier account is part of Supplier access. */
export default async function OpenSupplier({ searchParams }: { searchParams: Promise<{ discovery?: string }> }) {
  await requireUser("admin");
  const { discovery = "" } = await searchParams;
  redirect(`/console/verification/suppliers${/^\d{1,12}$/.test(discovery) ? `?lead=${discovery}` : ""}`);
}
