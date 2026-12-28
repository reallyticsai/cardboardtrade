import { checkLabels, MARKET_PRICES, pkrEach, RESEARCH_DATE } from "@/lib/trade/market-research";
import DataTable from "./DataTable";
import { Panel } from "./ui";

const name = (code: string) => new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
const pkr = (value: number) => ({ text: value.toLocaleString("en-US", { maximumFractionDigits: 0 }), sort: value });

/** Local shop prices from the owner's research, and the most one box may cost us at each margin. Read-only. */
export default function MarketPrices() {
  return (
    <Panel className="mt-6 min-w-0">
      <div className="border-b border-line px-4 py-3">
        <h2 className="text-base font-medium">What buyers pay locally</h2>
        <p className="mt-0.5 text-[13px] text-stone">
          Shop prices from your research of {RESEARCH_DATE}. &quot;Most a box can cost us&quot; includes goods, printing, packing, freight and every other cost, if we sell at the local price.
          Sizes and quality differ, so compare like with like before you set a margin. These prices do not change any margin here.
        </p>
      </div>
      <DataTable label="What buyers pay locally" pageSize={20} columns={[
        { key: "country", label: "Country" }, { key: "listed", label: "Listed price", wrap: true }, { key: "each", label: "PKR per box", numeric: true },
        { key: "at12", label: "Most a box can cost us at 12%", numeric: true }, { key: "at25", label: "At 25%", numeric: true }, { key: "vat", label: "VAT", numeric: true }, { key: "check", label: "Price check" },
      ]} rows={MARKET_PRICES.map((m) => ({
        country: name(m.country), listed: { text: `${m.currency} ${m.listed}${m.pack > 1 ? ` for ${m.pack}` : ""}`, href: m.url, note: m.basis }, each: pkr(pkrEach(m)), at12: pkr(pkrEach(m) * 0.88), at25: pkr(pkrEach(m) * 0.75),
        vat: m.vat == null ? { text: "No single rate", sort: -1 } : { text: `${m.vat}%`, sort: m.vat }, check: checkLabels[m.check],
      }))} />
    </Panel>
  );
}
