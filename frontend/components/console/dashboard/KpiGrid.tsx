import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Pill } from "../ui";
import { Unread } from "./Card";
import type { Kpi } from "@/lib/trade/dashboard";

/*
 * Number cards for the full report. Each card shows one real value, links to its records page, and,
 * when the value is zero or could not be read, says why and what to do next.
 */
const shown = (v: NonNullable<Kpi["value"]>) => (typeof v === "number" ? Math.round(v).toLocaleString("en-US") : v);

function NumberBox({ k }: { k: Kpi }) {
  const unread = k.value == null;
  const zero = k.value === 0;
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] text-stone">{k.label}</p>
        {k.demo && <Pill tone="muted">{k.key === "test-records" ? "Test" : "Demo"}</Pill>}
      </div>
      <p data-metric={k.key} data-value={unread ? "unreadable" : String(k.value)} className="mt-2 flex min-h-8 items-center text-[28px] font-bold leading-8 tracking-[-0.02em]">{k.value == null ? <Unread className="text-[15px] font-semibold tracking-normal" /> : shown(k.value)}</p>
      {k.sub && <p className="mt-1 text-[13px] leading-snug text-stone">{k.sub}</p>}
    </>
  );
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-[12px] border border-line bg-paper">
      {k.href ? <Link href={k.href} className="block grow p-5 hover:bg-bone/60">{body}</Link> : <div className="grow p-5">{body}</div>}
      {(zero || unread) && (
        <div className="border-t border-line/70 px-5 py-3 text-[13px] leading-snug">
          {unread ? k.error && <p className="text-[#a12d16]">{k.error}</p> : k.why && <p className="text-stone">{k.why}</p>}
          {k.next && <Link href={k.next.href} className="mt-1.5 inline-flex items-center gap-1 font-medium text-accent-deep hover:underline">{k.next.label}<ArrowRight className="size-3.5" aria-hidden /></Link>}
        </div>
      )}
    </li>
  );
}

export default function KpiGrid({ label, kpis }: { label: string; kpis: Kpi[] }) {
  if (!kpis.length) return null;
  return <ul aria-label={label} className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">{kpis.map((k) => <NumberBox key={k.key} k={k} />)}</ul>;
}
