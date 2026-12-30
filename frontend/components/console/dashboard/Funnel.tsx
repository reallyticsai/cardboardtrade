import Link from "next/link";
import { Card, Unread } from "./Card";
import type { Stage } from "@/lib/trade/dashboard";

/** A stage-by-stage list of real counts. These are counts per stage, not conversion rates. */
export default function Funnel({ id, title, intro, stages }: { id: string; title: string; intro: string; stages: Stage[] }) {
  const max = Math.max(1, ...stages.map((s) => s.value ?? 0));
  const stop = stages.findIndex((s) => s.value === 0), halt = stages[stop];
  return (
    <Card title={title} note={intro} flush>
      <ol className="divide-y divide-line/70">
        {stages.map((s, i) => {
          const row = (
            <div className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-3 px-5 py-3">
              <span className="text-[13px] text-stone tabular-nums">{i + 1}</span>
              <div className="min-w-0">
                <p className="text-sm">{s.label} <span className="text-[13px] text-stone">({s.unit})</span></p>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line/50" aria-hidden><div className="h-full rounded-full bg-accent" style={{ width: `${s.value ? Math.max(2, (s.value / max) * 100) : 0}%` }} /></div>
                {s.note && <p className="mt-1.5 text-[12px] text-stone">{s.note}</p>}
              </div>
              <span data-stage={`${id}:${s.label}`} data-value={s.value == null ? "unreadable" : String(s.value)} className="font-semibold tabular-nums">{s.value == null ? <Unread className="text-[13px] font-normal" /> : s.value.toLocaleString("en-US")}</span>
            </div>
          );
          return <li key={s.label}>{s.href ? <Link href={s.href} className="block hover:bg-bone/60">{row}</Link> : row}</li>;
        })}
      </ol>
      {halt && <p className="border-t border-line/70 px-5 py-3 text-[13px] text-stone">The flow stops at step {stop + 1}, {halt.label.toLowerCase()}: nothing has reached it yet.{halt.href && <> <Link href={halt.href} className="font-medium text-accent-deep hover:underline">Open it</Link></>}</p>}
    </Card>
  );
}
