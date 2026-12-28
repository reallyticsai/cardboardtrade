"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { call, countryName, importRates, RatesUpload, SetupNeeded, type Rates } from "./CourierRates";
import { Pill } from "./ui";
import { checkLabels, localUnit, MARKET_PRICES, pkrEach, RESEARCH_DATE } from "@/lib/trade/market-research";

/*
 * "Can we make money?" check for parcel orders (D-041).
 * It compares courier estimates from an uploaded rates file. It is a planning tool: it saves no quote, and an estimate can never
 * be used in a sales quote. A real quote still needs a verified written courier price in "3. Freight rates".
 */

type Option = {
  provider: string; service: string; chargeable_kg: string; result: "Go" | "Maybe" | "No" | "No price"; reasons: string[];
  listed_kg?: string; days?: string; out_of_date?: boolean; warnings?: string[]; order_size?: string;
  goods_pkr?: string; freight_pkr?: string; total_cost_pkr?: string; price_pkr?: string; price_usd?: string; price_per_unit_pkr?: string;
  profit_pkr?: string; margin_pct?: string; buyer_landed_pkr?: string; buyer_saving_pct?: string | null;
};
const tones = { Go: "good", Maybe: "warn", No: "bad", "No price": "muted" } as const;
const pkr = (value?: string) => (value == null ? "—" : "PKR " + Math.round(Number(value)).toLocaleString("en-US"));

function Input({ name, label, def, required = true, type = "number", hint }: { name: string; label: string; def?: string; required?: boolean; type?: string; hint?: string }) {
  return (
    <label className="block text-[13px]">{label}{!required && <span className="text-stone"> (optional)</span>}
      <input name={name} type={type} step={type === "number" ? "any" : undefined} min={type === "number" ? 0 : undefined} defaultValue={def} required={required} className="field mt-1 !min-h-[36px] text-sm" />
      {hint && <span className="text-[12px] text-stone">{hint}</span>}
    </label>
  );
}

export default function OrderCheck() {
  const [rates, setRates] = useState<Rates | null>(null);
  const [options, setOptions] = useState<Option[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);
  const [country, setCountry] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const market = MARKET_PRICES.find((item) => item.country === country);

  // 503 means the rates table is not in the database yet.
  const fail = useCallback((problem: unknown) => {
    if ((problem as { status?: number }).status === 503) setSetup(true); else setError((problem as Error).message);
  }, []);
  const load = useCallback(async () => {
    try { setRates(await call<Rates>("")); setError(""); setSetup(false); } catch (problem) { fail(problem); }
  }, [fail]);
  useEffect(() => { void load(); }, [load]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); } catch (problem) { fail(problem); } finally { setBusy(false); }
  }
  const upload = (file: File) => run(async () => {
    const { saved, message } = await importRates(file);
    setRates(saved); setOptions(null);
    setNotice(message);
  });
  const check = (form: FormData) => run(async () => {
    setOptions(null);
    const body = Object.fromEntries([...form].map(([key, value]) => [key, String(value).trim()]).filter(([, value]) => value !== ""));
    const result = await call<{ items: Option[] }>("/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setOptions(result.items);
  });

  /** Puts the research figures in the form. Staff can change every one before they check. */
  function fill() {
    if (!market || !form.current) return;
    const values: Record<string, string> = {
      quantity: "100", unit_cost_pkr: "30", setup_pkr: "0", other_costs_pkr: "500", parcels: "1", parcel_kg: "5", length_cm: "40", width_cm: "30", height_cm: "10",
      import_charges_pct: market.vat == null ? "" : String(market.vat), local_unit_price: localUnit(market).toFixed(4).replace(/\.?0+$/, ""),
      local_currency: market.currency, local_to_pkr: String(market.toPkr),
    };
    for (const [name, value] of Object.entries(values)) (form.current.elements.namedItem(name) as HTMLInputElement).value = value;
    setOptions(null);
    setNotice(market.vat == null ? "Research figures filled in. Enter the import charges yourself: there is no single national rate." : "Research figures filled in. Check them before you use the result.");
  }

  if (setup) return <div data-testid="order-check"><SetupNeeded onRetry={() => void load()} /></div>;

  return <div className="space-y-4" data-testid="order-check">
    <p className="text-sm text-stone">Check whether a parcel order makes money and beats the buyer&apos;s local price. These are estimates for planning. They are never used in a quotation.</p>
    {error && <p role="alert" className="rounded-lg border border-[#e3b9a8] bg-[#fdf1ec] p-3 text-sm">{error} {!rates && <button type="button" className="btn btn-line ml-2 !h-8 text-sm" onClick={() => void load()}>Retry</button>}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}

    <div className="flex flex-wrap items-end gap-4 rounded-lg border border-line p-4 text-sm">
      <div className="min-w-0 flex-1" data-testid="oc-rates">
        <p className="font-medium">Courier rates file {rates?.out_of_date && <Pill tone="bad">Out of date</Pill>}</p>
        {rates?.batch
          ? <p className="break-words text-stone">{rates.file_name}, {rates.items.length} prices collected on {rates.compiled_at?.slice(0, 10)}.{rates.out_of_date && " Rates older than 7 days should be refreshed."}</p>
          : <p className="text-stone">{rates ? "No rates yet. Upload the rates CSV to begin." : "Loading…"}</p>}
      </div>
      <RatesUpload disabled={busy || !rates} onFile={(file) => void upload(file)} />
    </div>

    {!!rates?.batch && <form className="grid gap-3 rounded-lg border border-line p-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="oc-form" ref={form} onSubmit={(event) => { event.preventDefault(); void check(new FormData(event.currentTarget)); }}>
      <label className="block text-[13px]">Buyer country
        <select name="country" required value={country} onChange={(event) => { setCountry(event.target.value); setOptions(null); }} className="field mt-1 !min-h-[36px] text-sm">
          <option value="">Select…</option>
          {(rates.countries ?? []).map((code) => <option key={code} value={code}>{countryName(code)}</option>)}
        </select></label>
      <Input name="quantity" label="Quantity (pcs)" def="100" />
      <Input name="unit_cost_pkr" label="Our cost per piece (PKR)" />
      <Input name="setup_pkr" label="Printing setup (PKR)" def="0" />
      <Input name="other_costs_pkr" label="Other costs (PKR)" hint="Packing, pickup, papers, bank fees" />
      <Input name="margin" label="Target margin %" def="25" hint="Small orders 12–35, large 7–12" />
      <Input name="parcels" label="Number of parcels" def="1" />
      <Input name="parcel_kg" label="Weight per packed parcel (kg)" />
      <Input name="length_cm" label="Parcel length (cm)" />
      <Input name="width_cm" label="Parcel width (cm)" />
      <Input name="height_cm" label="Parcel height (cm)" />
      <Input name="import_charges_pct" label="Buyer's import charges %" hint="Duty and tax. Enter 0 only if confirmed" />
      <Input name="local_unit_price" label="Buyer's local price per piece" required={false} />
      <Input name="local_currency" label="Local currency" type="text" def="PKR" hint="Three letters, for example AED" />
      <Input name="local_to_pkr" label="PKR for 1 local unit" required={false} hint="Not needed for PKR" />
      <div className="flex items-end"><button className="btn btn-ink" disabled={busy}>{busy ? "Working…" : "Check order"}</button></div>
    </form>}

    {!!rates?.batch && market && <section aria-label="Research for this country" className="rounded-lg border border-line bg-paper p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="font-medium">Your research for {countryName(market.country)} <span className="font-normal text-stone">({RESEARCH_DATE})</span></h2>
        <button type="button" className="btn btn-line !h-9 text-sm" onClick={fill}>Fill the form with these figures</button>
      </div>
      <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-3">
        <div><dt className="text-stone">Local shop price per box</dt><dd><a className="underline" href={market.url} target="_blank" rel="noopener noreferrer">{market.currency} {Number(localUnit(market).toFixed(3))}</a>, about PKR {pkrEach(market).toFixed(0)}</dd><dd className="text-[12px] text-stone">{market.basis}. {checkLabels[market.check]}.</dd></div>
        <div><dt className="text-stone">General VAT</dt><dd>{market.vat == null ? "No single national rate" : `${market.vat}%`}</dd><dd className="text-[12px] text-stone">Customs duty is not included. Ask a broker.</dd></div>
        <div><dt className="text-stone">Example order in the report</dt><dd>100 cartons in one 5 kg parcel, 40 × 30 × 10 cm</dd><dd className="text-[12px] text-stone">PKR 30 per carton and PKR 500 packing are assumptions, not supplier prices.</dd></div>
      </dl>
    </section>}

    {options && (options.length === 0
      ? <p className="rounded-lg border border-dashed border-line p-4 text-sm text-stone">The rates file has no courier for this country.</p>
      : <ul className="grid gap-3 lg:grid-cols-2" data-testid="oc-results">{options.map((option) => <li key={option.provider + option.service} className="rounded-lg border border-line p-4 text-sm">
        <p className="flex flex-wrap items-center gap-2 font-medium">{option.provider} · {option.service} <Pill tone={tones[option.result]}>{option.result}</Pill>{option.out_of_date && <Pill tone="bad">Out of date</Pill>}</p>
        {option.reasons.length > 0 && <ul className="mt-1 list-disc pl-5 text-[#8a3a1b]">{option.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
        {option.price_pkr && <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 rounded bg-bone p-3 tabular-nums">
          <dt>Goods</dt><dd>{pkr(option.goods_pkr)}</dd>
          <dt>Freight ({option.chargeable_kg} kg, priced at {option.listed_kg} kg)</dt><dd>{pkr(option.freight_pkr)}</dd>
          <dt>Total cost</dt><dd>{pkr(option.total_cost_pkr)}</dd>
          <dt className="font-medium">Selling price</dt><dd className="font-medium">{pkr(option.price_pkr)} (${option.price_usd})</dd>
          <dt>Price per piece</dt><dd>PKR {option.price_per_unit_pkr}</dd>
          <dt>Profit</dt><dd>{pkr(option.profit_pkr)} ({option.margin_pct}%)</dd>
          <dt>Buyer pays with import charges</dt><dd>{pkr(option.buyer_landed_pkr)}</dd>
          <dt>Buyer saves</dt><dd>{option.buyer_saving_pct == null ? "Unknown" : `${option.buyer_saving_pct}%`}</dd>
        </dl>}
        {!!option.warnings?.length && <ul className="mt-2 list-disc pl-5 text-[12px] text-stone">{option.warnings.map((warning) => <li key={warning}>{warning}</li>)}{option.days && <li>Listed delivery time: {option.days} days</li>}</ul>}
      </li>)}</ul>)}
  </div>;
}
