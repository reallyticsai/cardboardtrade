"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Panel } from "./ui";

/*
 * Small charts for the console, drawn without a chart library.
 * Pass only values that were read from the database or the backend. null means "could not be read" and is never drawn as zero.
 * Every chart has a table view, so no value depends on hovering or on colour.
 */
const SERIES = ["#2a78d6", "#e35b2c"];
const whole = (n: number) => n.toLocaleString("en-US");

export function ChartCard({ title, note, source, columns, rows, children }: {
  title: string; note?: string; source?: string; columns: string[]; rows: (string | number | null)[][]; children: React.ReactNode;
}) {
  const [table, setTable] = useState(false);
  return (
    <Panel className="flex min-w-0 flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
        <div className="min-w-0"><h2 className="text-base">{title}</h2>{note && <p className="mt-0.5 text-[13px] text-stone">{note}</p>}</div>
        {rows.length > 0 && <button type="button" aria-pressed={table} onClick={() => setTable(!table)} className="shrink-0 text-[13px] text-stone underline underline-offset-2 hover:text-ink">{table ? "Show chart" : "Show table"}</button>}
      </div>
      <div className="flex-1 p-5">
        {table ? (
          <table className="w-full text-sm"><thead><tr>{columns.map((c, i) => <th key={c} className={`border-b border-line pb-2 text-[13px] font-medium text-stone ${i ? "text-right" : "text-left"}`}>{c}</th>)}</tr></thead>
            <tbody>{rows.map((row, r) => <tr key={r}>{row.map((cell, i) => <td key={i} className={`border-b border-line/60 py-1.5 ${i ? "text-right tabular-nums" : ""}`}>{cell == null ? "Could not be read" : typeof cell === "number" ? whole(cell) : cell}</td>)}</tr>)}</tbody></table>
        ) : children}
      </div>
      {source && <p className="border-t border-line/70 px-5 py-2 text-[12px] text-stone">Source: {source}</p>}
    </Panel>
  );
}

export type Bar = { label: string; value: number | null; href?: string; hint?: string };

/** Ranked horizontal bars, one colour, value at the end. For amounts per name (country, queue, stage). */
export function BarList({ bars, empty = "No data yet" }: { bars: Bar[]; empty?: React.ReactNode }) {
  if (!bars.length) return <p className="text-sm text-stone">{empty}</p>;
  const max = Math.max(1, ...bars.map((b) => b.value ?? 0));
  return (
    <ul className="grid gap-1">
      {bars.map((b) => {
        const row = (
          <span className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)] items-center gap-3 text-sm max-sm:grid-cols-[minmax(0,8rem)_minmax(0,1fr)]">
            <span className="leading-snug">{b.label}</span>
            <span className="flex items-center gap-2">
              {b.value != null && b.value > 0 && <span className="h-4 rounded-r-[4px] transition-opacity group-hover:opacity-80" style={{ background: SERIES[0], width: `calc((100% - 3.5rem) * ${b.value / max})`, minWidth: 3 }} aria-hidden />}
              <span className="tabular-nums">{b.value == null ? <span className="text-[#a12d16]">Not read</span> : whole(b.value)}</span>
            </span>
          </span>
        );
        const cls = "group block rounded px-1.5 py-1.5";
        return <li key={b.label} title={b.hint}>{b.href ? <Link href={b.href} className={`${cls} hover:bg-bone`}>{row}</Link> : <span className={cls}>{row}</span>}</li>;
      })}
    </ul>
  );
}

export type Column = { label: string; values: [number, number] };

/** Stacked columns over time with two series, for example completed and failed runs. */
export function StackedColumns({ columns, series, label }: { columns: Column[]; series: [string, string]; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  const tip = useId();
  const peak = Math.max(1, ...columns.map((c) => c.values[0] + c.values[1]));
  const unit = 10 ** Math.floor(Math.log10(peak));
  const step = [1, 2, 5, 10].map((x) => (x * unit) / 2).find((s) => s >= 1 && Number.isInteger(s) && s * 4 >= peak) ?? 5 * unit;
  const top = Math.ceil(peak / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const shown = active == null ? null : columns[active];
  return (
    <figure aria-label={label}>
      <figcaption className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-stone">
        {series.map((name, i) => <span key={name} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[2px]" style={{ background: SERIES[i] }} aria-hidden />{name}</span>)}
        <span id={tip} role="status" className="ml-auto min-h-5 text-ink">{shown && <>{shown.label}: <b>{whole(shown.values[0])}</b> {series[0].toLowerCase()}, <b>{whole(shown.values[1])}</b> {series[1].toLowerCase()}</>}</span>
      </figcaption>
      <div className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2">
        <div className="relative h-44" aria-hidden>{ticks.map((t) => <span key={t} className="absolute right-0 translate-y-1/2 text-[12px] tabular-nums text-stone" style={{ bottom: `${(t / top) * 100}%` }}>{whole(t)}</span>)}</div>
        <div className="relative h-44">
          {ticks.map((t) => <span key={t} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(t / top) * 100}%` }} />)}
          <div className="absolute inset-0 flex">
            {columns.map((c, i) => (
              <button key={c.label} type="button" aria-label={`${c.label}: ${c.values[0]} ${series[0].toLowerCase()}, ${c.values[1]} ${series[1].toLowerCase()}`}
                onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                className={`flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-0.5 ${active === i ? "bg-bone" : ""}`}>
                {c.values[1] > 0 && <span className="w-3/5 max-w-6 shrink-0 rounded-t-[4px]" style={{ background: SERIES[1], height: `${(c.values[1] / top) * 100}%`, minHeight: 2 }} />}
                {c.values[0] > 0 && <span className={`w-3/5 max-w-6 shrink-0 ${c.values[1] > 0 ? "" : "rounded-t-[4px]"}`} style={{ background: SERIES[0], height: `calc(${(c.values[0] / top) * 100}% - ${c.values[1] > 0 ? 2 : 0}px)`, minHeight: 2 }} />}
              </button>
            ))}
          </div>
        </div>
        <span />
        <div className="mt-1.5 flex" aria-hidden>{columns.map((c) => <span key={c.label} className="min-w-0 flex-1 text-center text-[12px] leading-tight text-stone">{c.label}</span>)}</div>
      </div>
    </figure>
  );
}
