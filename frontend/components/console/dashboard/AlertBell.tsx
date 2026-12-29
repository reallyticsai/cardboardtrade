"use client";

import Link from "next/link";
import { ArrowRight, Bell } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { Dashboard } from "@/lib/trade/dashboard";
import { Pill } from "../ui";
import { useDismiss } from "../useDismiss";

const severity = { bad: 0, warn: 1, info: 2 };

/** "Needs attention": a bell with the number of alerts, red when one is a problem. The list opens under it, the most serious first. */
export default function AlertBell({ alerts }: { alerts: Dashboard["alerts"] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const list = useId();
  useDismiss(box, open, (by) => { setOpen(false); if (by === "escape") button.current?.focus(); });
  const sorted = [...alerts].sort((a, b) => severity[a.tone] - severity[b.tone]);
  const problem = alerts.some((a) => a.tone === "bad");
  return (
    <div ref={box} className="relative" onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={button} type="button" data-testid="alert-bell" aria-expanded={open} aria-controls={list} onClick={() => setOpen(!open)}
        aria-label={`Needs attention: ${alerts.length} ${alerts.length === 1 ? "alert" : "alerts"}${problem ? ", including a problem" : ""}`}
        className="relative inline-flex size-11 items-center justify-center rounded-full bg-paper text-ink transition-colors hover:bg-white focus-visible:outline-white">
        <Bell className="size-5" strokeWidth={1.8} aria-hidden />
        {alerts.length > 0 && <span aria-hidden data-tone={problem ? "bad" : "normal"} className={`absolute -right-1.5 -top-1.5 inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-[12px] font-semibold tabular-nums text-white ring-2 ring-paper ${problem ? "bg-[#c4261d]" : "bg-ink"}`}>{alerts.length}</span>}
      </button>
      {open && (
        <div id={list} role="group" aria-label="Needs attention" className="absolute -right-5 top-full mt-3 w-[min(26rem,calc(100vw-2rem))] overflow-hidden rounded-[12px] border border-line bg-paper text-ink shadow-[0_16px_40px_rgba(14,16,19,.18)] sm:right-0">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5"><h2 className="text-base">Needs attention</h2><span className="text-[13px] text-stone">{alerts.length}</span></div>
          {sorted.length === 0 ? <p className="px-5 py-6 text-sm text-stone">Nothing needs attention.</p> : (
            <ul className="max-h-[min(26rem,60dvh)] divide-y divide-line/70 overflow-y-auto overscroll-contain">
              {sorted.map((a) => (
                <li key={a.text} className="grid justify-items-start gap-1.5 px-5 py-3.5 text-[13.5px] leading-snug">
                  <Pill tone={a.tone}>{a.tone === "bad" ? "Problem" : a.tone === "warn" ? "Attention" : "Note"}</Pill>
                  <p className="min-w-0 [overflow-wrap:anywhere]">{a.text}</p>
                  {a.href && a.action && <Link href={a.href} onClick={() => setOpen(false)} className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-deep hover:underline">{a.action}<ArrowRight className="size-3.5" aria-hidden /></Link>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
