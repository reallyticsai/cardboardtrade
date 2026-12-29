"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Card, Unread } from "./dashboard/Card";
import { counted } from "./ui";
import { useDismiss } from "./useDismiss";

/*
 * Small charts for the console, drawn without a chart library.
 * Pass only values that were read from the database or the backend. null means "could not be read" and is never drawn as zero.
 * Colours: orange first, ink second, red only for failures.
 * The hover box also opens by tap and by keyboard, and every number in it can also be reached without hovering
 * (at the end of the bar, or in the table view of ChartCard).
 */
const ORANGE = "#e35b2c", ORANGE_DEEP = "#c64a1e", INK = "#0e1013", FAILED = "#9b1c1c";
const SERIES = [ORANGE, INK];
const whole = (n: number) => n.toLocaleString("en-US");
const share = (value: number, total: number) => { const p = (value / total) * 100; return p > 0 && p < 0.1 ? "under 0.1%" : `${Number(p.toFixed(1))}%`; };

/** Round axis steps that fit the highest value. */
function axis(values: number[]) {
  const peak = Math.max(1, ...values);
  const unit = 10 ** Math.floor(Math.log10(peak));
  const step = [1, 2, 5, 10].map((x) => (x * unit) / 2).find((s) => s >= 1 && Number.isInteger(s) && s * 4 >= peak) ?? 5 * unit;
  const top = Math.ceil(peak / step) * step;
  return { top, ticks: Array.from({ length: top / step + 1 }, (_, i) => i * step) };
}

/** The small box that follows the pointer, the finger or the keyboard. */
function HoverBox({ title, rows, className = "", style }: { title: string; rows: { value: string; name: string; color?: string }[]; className?: string; style?: React.CSSProperties }) {
  return (
    <div data-testid="chart-hover" className={`pointer-events-none absolute z-20 w-max max-w-60 rounded-[8px] bg-ink px-3 py-2 text-left text-white shadow-[0_8px_24px_rgba(14,16,19,.18)] ${className}`} style={style}>
      <p className="text-[12px] leading-snug text-white/75">{title}</p>
      {rows.map((r) => (
        <p key={r.name} className="mt-0.5 flex items-center gap-2 text-[13px] leading-snug">
          {r.color && <span aria-hidden className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: r.color }} />}
          <span><b className="font-semibold tabular-nums">{r.value}</b> <span className="text-white/75">{r.name}</span></span>
        </p>
      ))}
    </div>
  );
}

/** A chart with a button that shows the same numbers as a table. */
export function ChartCard({ id, title, note, columns, rows, children }: {
  id?: string; title: string; note?: string; columns: string[]; rows: (string | number | null)[][]; children: React.ReactNode;
}) {
  const [table, setTable] = useState(false);
  return (
    <Card id={id} title={title} note={note} aside={rows.length > 0 && <button type="button" aria-pressed={table} onClick={() => setTable(!table)} className="min-h-6 shrink-0 text-[13px] font-medium text-stone hover:text-accent-deep">{table ? "Show chart" : "Show table"}</button>}>
      {table ? (
        <table className="w-full text-sm"><thead><tr>{columns.map((c, i) => <th key={c} className={`border-b border-line pb-2 text-[13px] font-medium text-stone ${i ? "text-right" : "text-left"}`}>{c}</th>)}</tr></thead>
          <tbody>{rows.map((row, r) => <tr key={r}>{row.map((cell, i) => <td key={i} className={`border-b border-line/60 py-1.5 ${i ? "text-right tabular-nums" : ""}`}>{cell == null ? <Unread /> : typeof cell === "number" ? whole(cell) : cell}</td>)}</tr>)}</tbody></table>
      ) : children}
    </Card>
  );
}

/** `unit` is the plural, for example "leads". */
export type Bar = { label: string; value: number | null; href?: string; unit?: string };

/**
 * Ranked horizontal bars in one colour, with the value at the end. For amounts per name (country, queue, status).
 * `total` is the whole that each bar is a part of. Leave it out when the bars are different things, or when part of it could not be read.
 */
export function BarList({ bars, total, empty = "No data yet" }: { bars: Bar[]; total?: number | null; empty?: React.ReactNode }) {
  const [active, setActive] = useState<number | null>(null);
  const box = useRef<HTMLUListElement>(null);
  useDismiss(box, active != null, () => setActive(null));
  if (!bars.length) return <p className="text-sm text-stone">{empty}</p>;
  const max = Math.max(1, ...bars.map((b) => b.value ?? 0)), linked = bars.some((b) => b.href);
  return (
    <ul ref={box} className="-mx-2 grid flex-1 content-between gap-0.5" style={{ maxHeight: `${bars.length * 3.75}rem` }}>
      {bars.map((b, i) => {
        const on = active === i, dim = active != null && !on;
        const part = b.value != null && total ? share(b.value, total) : null;
        const amount = b.value == null ? "Could not be read" : b.unit ? counted(b.value, b.unit) : whole(b.value);
        return (
          <li key={b.label} className={`relative flex items-center rounded-[8px] transition-colors ${on ? "bg-bone" : ""}`}
            onPointerEnter={() => setActive(i)} onPointerLeave={(e) => { if (e.pointerType === "mouse") setActive(null); }} onPointerCancel={() => setActive(null)}>
            <button type="button" aria-label={`${b.label}: ${amount}${part ? `, ${part} of the total` : ""}`} className="min-w-0 flex-1 cursor-default px-2 py-1.5 text-left font-normal"
              onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => setActive(i)}>
              <span className="flex items-baseline justify-between gap-3 text-[13.5px] leading-5">
                <span className="min-w-0">{b.label}</span>
                <span className="shrink-0 font-semibold tabular-nums">{b.value == null ? <Unread className="font-normal" /> : whole(b.value)}</span>
              </span>
              <span aria-hidden className="mt-1 block h-2 overflow-hidden rounded-full bg-line/50">
                {b.value != null && b.value > 0 && <span className="block h-full rounded-full transition-[background-color,opacity]" style={{ background: on ? ORANGE_DEEP : ORANGE, opacity: dim ? 0.45 : 1, width: `${(b.value / max) * 100}%`, minWidth: 6 }} />}
              </span>
            </button>
            {!b.href && linked && <span aria-hidden className="mr-1 size-8 shrink-0" />}
            {b.href && <Link href={b.href} aria-label={`Open ${b.label}`} className="mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-fog transition-colors hover:bg-paper hover:text-accent-deep"><ArrowUpRight className="size-4" aria-hidden /></Link>}
            {on && <HoverBox title={b.label} rows={[{ value: amount, name: part ? `· ${part} of total` : "" }]} className="bottom-full right-2 mb-1" />}
          </li>
        );
      })}
    </ul>
  );
}

/** A smooth curve through every point. It never swings above or below the real values, so a zero stays on the base line. */
function curve(points: [number, number][]) {
  const slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const lean = points.map((_, i) => {
    const before = slope[i - 1] ?? slope[i] ?? 0, after = slope[i] ?? before;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return points.map(([x, y], i) => {
    if (!i) return `M${x},${y}`;
    const [px, py] = points[i - 1], third = (x - px) / 3;
    return `C${px + third},${py + lean[i - 1] * third} ${x - third},${y - lean[i] * third} ${x},${y}`;
  }).join("");
}

export type AreaDay = { short: string; long: string };

/** Smooth daily curves. The first series has a soft orange fill, the second is an ink line. Name the series next to the chart. */
export function AreaChart({ days, series, label }: { days: AreaDay[]; series: { name: string; values: number[]; color?: string }[]; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const fill = useId();
  useDismiss(plot, active != null, () => setActive(null));
  const last = days.length - 1;
  const { top, ticks } = axis(series.flatMap((s) => s.values));
  const color = (i: number) => series[i].color ?? SERIES[i];
  const x = (i: number) => (i / last) * 100;
  const lines = series.map((s) => curve(s.values.map((v, i) => [(i / last) * 1000, 100 - (v / top) * 100])));
  const at = (event: React.PointerEvent) => {
    const r = plot.current!.getBoundingClientRect();
    setActive(Math.min(last, Math.max(0, Math.round(((event.clientX - r.left) / r.width) * last))));
  };
  const move = (event: React.KeyboardEvent) => {
    const now = active ?? last;
    const next = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, PageDown: now - 7, PageUp: now + 7, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, next)));
  };
  const read = active ?? last;
  const marks = [0, 1, 2, 3, 4].map((q) => Math.round((q / 4) * last));
  return (
    <div className="grid min-h-52 flex-1 grid-cols-[1.75rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] gap-x-2 pt-2">
      <div className="relative" aria-hidden>{ticks.map((t) => <span key={t} className="absolute right-0 translate-y-1/2 text-[12px] leading-none tabular-nums text-stone" style={{ bottom: `${(t / top) * 100}%` }}>{whole(t)}</span>)}</div>
      <div ref={plot} data-testid="area-chart" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={last} aria-valuenow={read}
        aria-valuetext={`${days[read].long}: ${series.map((s) => `${whole(s.values[read])} ${s.name.toLowerCase()}`).join(", ")}`}
        className="relative cursor-crosshair touch-pan-y rounded-[4px]"
        onPointerDown={at} onPointerMove={at} onPointerLeave={(e) => { if (e.pointerType === "mouse") setActive(null); }} onPointerCancel={() => setActive(null)}
        onFocus={() => setActive((now) => now ?? last)} onBlur={() => setActive(null)} onKeyDown={move}>
        {ticks.map((t) => <span key={t} aria-hidden className={`absolute inset-x-0 border-t ${t ? "border-line/60" : "border-line"}`} style={{ bottom: `${(t / top) * 100}%` }} />)}
        <svg aria-hidden viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          <defs><linearGradient id={fill} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={ORANGE} stopOpacity=".28" /><stop offset="1" stopColor={ORANGE} stopOpacity=".03" /></linearGradient></defs>
          {lines.map((line, i) => <g key={series[i].name}>
            {color(i) === ORANGE && <path d={`${line}L1000,100L0,100Z`} fill={`url(#${fill})`} />}
            <path d={line} fill="none" stroke={color(i)} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </g>)}
        </svg>
        {active != null && <>
          <span aria-hidden className="absolute inset-y-0 w-px bg-ink/40" style={{ left: `${x(active)}%` }} />
          {series.map((s, i) => <span key={s.name} aria-hidden className="absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-paper" style={{ left: `${x(active)}%`, bottom: `${(s.values[active] / top) * 100}%`, background: color(i) }} />)}
          <HoverBox title={days[active].long} rows={series.map((s, i) => ({ value: whole(s.values[active]), name: s.name.toLowerCase(), color: color(i) === INK ? "#fff" : color(i) }))}
            className={`top-0 ${x(active) > 50 ? "-ml-3 -translate-x-full" : "ml-3"}`} style={{ left: `${x(active)}%` }} />
        </>}
      </div>
      <span />
      <div className="relative mt-2 h-4 text-[12px] leading-4 text-stone" aria-hidden>
        {marks.map((m, i) => <span key={i} className={`absolute whitespace-nowrap ${i === 0 ? "" : i === 4 ? "-translate-x-full" : "-translate-x-1/2"}`} style={{ left: `${x(m)}%` }}>{days[m].short}</span>)}
      </div>
    </div>
  );
}

export type Column = { label: string; values: [number, number] };

/** Stacked columns over time: the normal amount in orange, the failed amount in red. */
export function StackedColumns({ columns, series, label }: { columns: Column[]; series: [string, string]; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  const box = useRef<HTMLElement>(null);
  useDismiss(box, active != null, () => setActive(null));
  const { top, ticks } = axis(columns.map((c) => c.values[0] + c.values[1]));
  const total = columns.reduce((a, c) => a + c.values[0] + c.values[1], 0);
  const colors = [ORANGE, FAILED];
  return (
    <figure ref={box} aria-label={label}>
      <figcaption className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-stone">
        {series.map((name, i) => <span key={name} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[2px]" style={{ background: colors[i] }} aria-hidden />{name}</span>)}
      </figcaption>
      <div className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2">
        <div className="relative h-52" aria-hidden>{ticks.map((t) => <span key={t} className="absolute right-0 translate-y-1/2 text-[12px] leading-none tabular-nums text-stone" style={{ bottom: `${(t / top) * 100}%` }}>{whole(t)}</span>)}</div>
        <div className="relative h-52">
          {ticks.map((t) => <span key={t} aria-hidden className={`absolute inset-x-0 border-t ${t ? "border-line/60" : "border-line"}`} style={{ bottom: `${(t / top) * 100}%` }} />)}
          <div className="absolute inset-0 flex">
            {columns.map((c, i) => {
              const sum = c.values[0] + c.values[1], on = active === i;
              return (
                <button key={c.label} type="button" aria-label={`Week of ${c.label}: ${c.values[0]} ${series[0].toLowerCase()}, ${c.values[1]} ${series[1].toLowerCase()}${total ? `, ${share(sum, total)} of all runs shown` : ""}`}
                  onPointerEnter={() => setActive(i)} onPointerLeave={(e) => { if (e.pointerType === "mouse") setActive(null); }} onPointerCancel={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => setActive(i)}
                  className={`relative flex h-full min-w-0 flex-1 cursor-default flex-col items-center justify-end gap-0.5 rounded-t-[6px] transition-opacity ${on ? "bg-bone" : active != null ? "opacity-50" : ""}`}>
                  {c.values[1] > 0 && <span className="w-3/5 max-w-7 shrink-0 rounded-t-[4px]" style={{ background: FAILED, height: `${(c.values[1] / top) * 100}%`, minHeight: 2 }} />}
                  {c.values[0] > 0 && <span className={`w-3/5 max-w-7 shrink-0 ${c.values[1] > 0 ? "" : "rounded-t-[4px]"}`} style={{ background: ORANGE, height: `calc(${(c.values[0] / top) * 100}% - ${c.values[1] > 0 ? 2 : 0}px)`, minHeight: 2 }} />}
                </button>
              );
            })}
          </div>
          {active != null && <HoverBox title={`Week of ${columns[active].label}`} className={`top-0 ${active >= columns.length / 2 ? "-translate-x-full" : ""}`} style={{ left: `${((active + (active >= columns.length / 2 ? 0 : 1)) / columns.length) * 100}%` }}
            rows={[...series.map((name, i) => ({ value: whole(columns[active].values[i]), name: name.toLowerCase(), color: colors[i] })), ...(total ? [{ value: share(columns[active].values[0] + columns[active].values[1], total), name: "of all runs shown" }] : [])]} />}
        </div>
        <span />
        <div className="mt-2 flex" aria-hidden>{columns.map((c, i) => <span key={c.label} className={`flex min-w-0 flex-1 justify-center whitespace-nowrap text-[12px] leading-tight text-stone ${(columns.length - 1 - i) % 2 ? "max-sm:invisible" : ""}`}>{c.label}</span>)}</div>
      </div>
    </figure>
  );
}
