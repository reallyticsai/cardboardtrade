import { requireUser } from "@/lib/trade/auth";
import { PageHead } from "@/components/console/ui";
import AgentOverview from "@/components/console/AgentOverview";

export const metadata = { title: "AI Control Center" };

export default async function AgentControlCenter({ searchParams }: { searchParams?: Promise<{ category?: string }> }) {
  await requireUser("admin");
  const params = searchParams ? await searchParams : {};
  return <><PageHead title="AI Control Center" sub="See what each AI agent does, whether it is ready and what is waiting for a person." /><AgentOverview initialCategory={params.category} /></>;
}
