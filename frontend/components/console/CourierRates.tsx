"use client";

import { useCallback, useEffect, useState } from "react";
import DataTable, { type Cell, type TableColumn } from "./DataTable";
import { LoadingSkeleton, Panel, Pill } from "./ui";
import { EmptyState, Notice, SummaryStrip } from "./workspace";
import { CHECKED_RATES } from "@/lib/trade/market-research";

/*
 * The courier rates file (D-041): what is in the newest upload. OrderCheck shares the request helper, the upload control and
 * the "Setup needed" state. These are planning estimates. They are never used in a quotation.
 */

const endpoint = "/api/console/export-quotes/estimates";
type RateItem = { country: string; provider: string; service: string; kg: string; base_pkr: string; total_pkr: string; days: string; status: string; source: string; scope: string };
export type Rates = { batch: number | null; file_name?: string; compiled_at?: string; out_of_date?: boolean; countries?: string[]; items: RateItem[]; skipped_outside_markets?: number };

export const countryName = (code: string) => new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;

export async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try { response = await fetch(endpoint + path, { cache: "no-store", ...init }); } catch { throw new Error("The console could not reach the backend."); }
  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;
  const detail = data?.detail;
  const message = Array.isArray(detail) ? detail.map((d) => `${(d.loc ?? []).slice(1).join(" ").replace(/_/g, " ")}: ${d.msg}`).join("; ")
    : typeof detail === "string" ? detail : `The backend answered with status ${response.status}.`;
  throw Object.assign(new Error(message), { status: response.status });
}

export async function importRates(file: File) {
  const body = new FormData();
  body.set("file", file);
  const saved = await call<Rates>("/import", { method: "POST", body });
  return { saved, message: `Saved ${saved.items.length} prices.${saved.skipped_outside_markets ? ` ${saved.skipped_outside_markets} rows were skipped because the country is outside our markets.` : ""}` };
}

export function RatesUpload({ disabled, onFile }: { disabled: boolean; onFile: (file: File) => void }) {
  return (
    <label className="block min-w-0 max-w-full text-[13px]">Upload rates (CSV)
      <input type="file" accept=".csv" disabled={disabled} className="field mt-1" onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) onFile(file);
      }} />
    </label>
  );
}

export function SetupNeeded({ onRetry }: { onRetry: () => void }) {
  return (
    <Panel>
      <EmptyState title="Setup needed" actions={<button type="button" className="btn btn-line" onClick={onRetry}>Retry</button>}>
        The rates table has not been added to the database yet. An admin must approve that one-time step.
      </EmptyState>
    </Panel>
  );
}

const columns: TableColumn[] = [
  { key: "country", label: "Country" }, { key: "courier", label: "Courier" }, { key: "service", label: "Service", wrap: true },
  { key: "kg", label: "Weight kg", numeric: true }, { key: "base", label: "Base PKR", numeric: true }, { key: "total", label: "Total PKR with extras", numeric: true },
  { key: "days", label: "Delivery days" }, { key: "status", label: "Status" }, { key: "source", label: "Source and scope", wrap: true },
];
const statuses: Record<string, string> = { "VERIFIED PUBLISHED": "Published", ESTIMATED: "Estimated" };
const amount = (value: string) => ({ text: Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 }), sort: Number(value) });

/** Only web addresses become links. Anything else in the file is shown as plain text. */
function sourceCell({ source, scope }: RateItem): Cell {
  let url: URL | null = null;
  try { url = new URL(source); } catch { /* not an address */ }
  const web = url?.protocol === "http:" || url?.protocol === "https:";
  return { text: web ? url!.hostname : source || "No source in file", href: web ? url!.href : undefined, note: scope || undefined };
}

/** One weight, every country and service side by side. Computed from the uploaded file only. */
function CountryComparison({ items }: { items: RateItem[] }) {
  const weights = [...new Set(items.map((item) => Number(item.kg)))].sort((a, b) => a - b);
  const [kg, setKg] = useState(weights.includes(5) ? 5 : weights[0]);
  const listed = items.filter((item) => Number(item.kg) === kg);
  const services = [...new Set(items.map((item) => `${item.provider} · ${item.service}`))];
  const cheapest = [...new Set(items.map((item) => item.country))].map((country) => {
    const prices = listed.filter((item) => item.country === country).sort((a, b) => Number(a.total_pkr) - Number(b.total_pkr));
    const row: Record<string, Cell> = { country: countryName(country), best: prices[0] ? { ...amount(prices[0].total_pkr), note: `${prices[0].provider} · ${prices[0].service}` } : null };
    for (const item of prices) row[`${item.provider} · ${item.service}`] = { ...amount(item.total_pkr), note: item.status === "ESTIMATED" ? "Estimated" : undefined };
    return row;
  });
  return (
    <Panel className="mb-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0"><h2 className="text-base font-medium">Compare by country</h2><p className="mt-0.5 text-[12px] text-stone">Total PKR for one parcel, with the extras in the file. A dash means no listed price at this weight.</p></div>
        <label className="text-[13px]">Parcel weight
          <select value={kg} onChange={(event) => setKg(Number(event.target.value))} className="field ml-2 !min-h-9 !w-auto !py-1.5 text-sm">{weights.map((weight) => <option key={weight} value={weight}>{weight} kg</option>)}</select>
        </label>
      </div>
      <DataTable label="Compare by country" pageSize={20} rows={cheapest} columns={[{ key: "country", label: "Country" }, { key: "best", label: "Lowest listed", numeric: true },
        ...services.map((service) => ({ key: service, label: service, numeric: true }))]} />
    </Panel>
  );
}

export default function CourierRates() {
  const [rates, setRates] = useState<Rates | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(false);

  const fail = useCallback((problem: unknown) => {
    if ((problem as { status?: number }).status === 503) setSetup(true); else setError((problem as Error).message);
  }, []);
  const load = useCallback(async () => {
    try { setRates(await call<Rates>("")); setError(""); setSetup(false); } catch (problem) { fail(problem); }
  }, [fail]);
  useEffect(() => { void load(); }, [load]);

  async function upload(file: File) {
    setBusy(true); setError(""); setNotice("");
    try {
      const { saved, message } = await importRates(file);
      setRates(saved); setNotice(message);
    } catch (problem) { fail(problem); } finally { setBusy(false); }
  }

  if (setup) return <div data-testid="courier-rates"><SetupNeeded onRetry={() => void load()} /></div>;

  const control = <RatesUpload disabled={busy || !rates} onFile={(file) => void upload(file)} />;
  return (
    <div data-testid="courier-rates">
      {error && <Notice tone="bad">{error} {!rates && <button type="button" className="btn btn-line ml-2 !h-8 text-sm" onClick={() => { setError(""); void load(); }}>Retry</button>}</Notice>}
      {notice && <Notice tone="good">{notice}</Notice>}
      {rates?.out_of_date && <Notice tone="warn"><Pill tone="bad">Out of date</Pill> Some rates are more than 7 days old. Upload a newer file.</Notice>}
      <Notice>
        The file has no pickup, remote area, insurance, origin tax, brokerage, duty, import tax or door total. These are not included in the prices below, and they are not zero.
        Estimates are for planning only. They never become a quotation.
      </Notice>

      {!rates ? (!error && <LoadingSkeleton label="Loading courier rates…" />) : !rates.batch ? (
        <Panel><EmptyState title="No courier rates yet" actions={control}>Upload the rates CSV to see the prices here and to use Order check.</EmptyState></Panel>
      ) : <>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <p className="min-w-0 break-words text-sm text-stone">File: <span className="text-ink">{rates.file_name}</span></p>
          {control}
        </div>
        <SummaryStrip items={[
          { label: "Prices", value: rates.items.length.toLocaleString("en-US") },
          { label: "Countries", value: rates.countries?.length },
          { label: "Collected on", value: rates.compiled_at?.slice(0, 10) },
        ]} />
        <p className="mb-4 text-sm text-stone">Countries: {(rates.countries ?? []).map(countryName).join(", ")}</p>
        {rates.compiled_at === CHECKED_RATES && <Notice tone="good">
          Checked on 27 December 2026: every base price in this file matches the price tables published by UPS, Pakistan Post and Leopards, and the State Bank exchange rate.
          Not confirmed: the UPS extras (45.5% fuel, 10% fee and handling), the EMS Plus zone for prices marked &quot;Estimated&quot;, and whether Pakistan Post accepts commercial cartons.
        </Notice>}
        {rates.compiled_at === CHECKED_RATES && <p className="mb-4 text-[13px] text-stone">No price found yet for DHL, FedEx, TCS, Aramex, M&amp;P and SkyNet. Ask them for a written quote.</p>}
        <CountryComparison items={rates.items} />
        <h2 className="mb-3 text-base font-medium">All prices</h2>
        <Panel>
          <DataTable label="Courier rates" columns={columns} filterKey="country" pageSize={25} rows={rates.items.map((item) => ({
            country: countryName(item.country), courier: item.provider, service: item.service, kg: amount(item.kg), base: amount(item.base_pkr), total: amount(item.total_pkr),
            days: item.days || "Not in file", status: statuses[item.status] ?? (item.status || "Not in file"), source: sourceCell(item),
          }))} />
        </Panel>
      </>}
    </div>
  );
}
