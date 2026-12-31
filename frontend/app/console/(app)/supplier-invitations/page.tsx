import { redirect } from "next/navigation";
import { requireUser } from "@/lib/trade/auth";

/** The invitation list moved into Supplier access. Old links keep their search. */
export default async function SupplierInvitations({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser("admin");
  const f = await searchParams;
  const query = new URLSearchParams();
  for (const key of ["q", "state", "page"]) if (typeof f[key] === "string" && f[key]) query.set(key, f[key]);
  redirect(`/console/verification/suppliers${query.size ? `?${query}` : ""}`);
}
