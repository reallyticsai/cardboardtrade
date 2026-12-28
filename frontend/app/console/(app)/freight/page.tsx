import Link from "next/link";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/trade/auth";
import { backendBase } from "@/lib/trade/backend-proxy";
import { db } from "@/lib/trade/db";
import { loadJson, type Loaded } from "@/lib/trade/load";
import { pricingSettings } from "@/lib/trade/pricing";
import { PageHead, Panel, Pill } from "@/components/console/ui";
import { ErrorState } from "@/components/console/workspace";

export const metadata = { title: "Freight & Cost" };

type Rates = { batch: number | null; compiled_at?: string; out_of_date?: boolean; items: unknown[] };
type Freight = { items: { rate_status?: string }[] };
type Policy = { small_band: string[]; band_in_use: string[]; small_order_cost_pkr: string; minimum_profit_pkr: string };

/** Read only. A count that cannot be read is null, never zero. */
function localRead<T>(read: () => T): T | null {
  try { return read(); } catch { return null; }
}

function problem(result: Loaded<unknown> & { ok: false }) {
  return result.status === 503 ? "Setup needed. Open the page for details." : `Could not be read. ${result.detail}`;
}

export default async function FreightPage() {
  await requireUser("admin");
  const token = (await cookies()).get("cp_session")?.value ?? "";
  const get = <T,>(path: string) => loadJson<T>(fetch(`${backendBase("export-quotes")}/api/v1/export-quotes/${path}`, {
    headers: { Cookie: `cp_session=${encodeURIComponent(token)}` }, cache: "no-store", signal: AbortSignal.timeout(15000),
  }));
  const [rates, freight, summary] = await Promise.all([get<Rates>("estimates"), get<Freight>("records/freight"), get<{ profit_policy?: Policy }>("summary")]);
  const lanes = localRead(() => (db().prepare("SELECT count(*) n FROM freight_lanes WHERE active=1").get() as { n: number }).n);
  const fx = localRead(() => pricingSettings().fx);
  const fileFx = localRead(() => (db().prepare("SELECT DISTINCT usd_to_pkr v FROM freight_estimates WHERE batch=(SELECT max(batch) FROM freight_estimates)").all() as { v: string }[]).map((row) => row.v));
  const policy = summary.ok ? summary.data.profit_policy : undefined;
  const pkr = (value: string) => `PKR ${Number(value).toLocaleString("en-US")}`;
  // The record list returns the newest 100 only.
  const verified = freight.ok ? freight.data.items.filter((item) => item.rate_status === "Verified current").length : 0;

  const cards = [
    { title: "Courier estimates", href: "/console/freight/rates", link: "Open courier rates", text: "Parcel prices from an uploaded file. For planning only.",
      fact: !rates.ok ? problem(rates) : rates.data.batch ? `${rates.data.items.length.toLocaleString("en-US")} prices, collected on ${rates.data.compiled_at?.slice(0, 10)}` : "No rates file uploaded yet",
      old: rates.ok && !!rates.data.out_of_date },
    { title: "Container rates", href: "/console/admin/pricing", link: "Open container pricing", text: "An indicative price list for 40ft containers. The rates are not confirmed.",
      fact: lanes == null ? "Could not be read." : `${lanes} active ocean lanes` },
    { title: "Confirmed shipment freight", href: "/console/freight/shipments", link: "Open shipment freight", text: "A written price from a provider. The only kind a quotation can use.",
      fact: !freight.ok ? problem(freight) : `${verified} verified current ${verified === 1 ? "rate" : "rates"}${freight.data.items.length >= 100 ? " in the newest 100 records" : ""}` },
  ];

  return <>
    <PageHead title="Freight & Cost" sub="Three kinds of freight rate, and the rules a price must follow." />
    <div className="grid gap-4 lg:grid-cols-3">
      {cards.map((card) => <Panel key={card.title} className="flex flex-col gap-2 p-5">
        <h2 className="text-base font-medium">{card.title}</h2>
        <p className="text-sm text-stone">{card.text}</p>
        <p className="flex flex-wrap items-center gap-2 text-sm">{card.fact}{card.old && <Pill tone="bad">Out of date</Pill>}</p>
        <Link href={card.href} className="btn btn-line mt-auto self-start">{card.link}</Link>
      </Panel>)}
    </div>

    <div className="mt-6 grid items-start gap-4 lg:grid-cols-2">
      {!summary.ok ? <ErrorState what="Margin rules" failure={summary} /> : <Panel className="p-5">
        <h2 className="text-base font-medium">Margin rules</h2>
        {policy ? <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>Orders costing less than {pkr(policy.small_order_cost_pkr)}: {policy.small_band[0]}–{policy.small_band[1]}% gross margin.</li>
          <li>Larger orders: {policy.band_in_use[0]}–{policy.band_in_use[1]}% gross margin.</li>
          <li>At least {pkr(policy.minimum_profit_pkr)} profit per order.</li>
        </ul> : <p className="mt-2 text-sm text-stone">The backend sent no margin rules.</p>}
      </Panel>}
      <Panel className="p-5">
        <h2 className="text-base font-medium">Exchange rate, PKR per USD</h2>
        <dl className="mt-3 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div><dt className="text-stone">Saved in settings</dt>
            <dd className="mt-0.5 tabular-nums">{!fx ? "Could not be read" : fx.status === "ok" ? fx.value : `${fx.status === "missing" ? "Not set" : "Not valid"}. ${fx.value} is used instead.`}</dd></div>
          <div><dt className="text-stone">In the courier rates file</dt>
            <dd className="mt-0.5 tabular-nums">{fileFx?.length ? fileFx.join(", ") : "Not available"}</dd></div>
        </dl>
      </Panel>
    </div>
  </>;
}
