import { redirect } from "next/navigation";
import { requireUser } from "@/lib/trade/auth";

/** Invitations are sent with one click from the application or from Supplier access. */
export default async function NewInvitation({ searchParams }: { searchParams: Promise<{ application?: string; vendor?: string }> }) {
  await requireUser("admin");
  const { application = "", vendor = "" } = await searchParams;
  if (/^[a-f0-9]{32}$/.test(application)) redirect(`/console/supplier-enquiries/${application}`);
  redirect(`/console/verification/suppliers${/^\d{1,12}$/.test(vendor) ? `?vendor=${vendor}` : ""}`);
}
