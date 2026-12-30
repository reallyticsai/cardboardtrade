"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { locate } from "@/lib/trade/navigation";
import type { ConsoleRole } from "@/lib/trade/roles";
import { showInRow } from "./Tabs";

/** Tabs for the current section. Shown above every page of a section that has more than one tab for this role. */
export default function SectionNav({ role }: { role: ConsoleRole }) {
  const here = locate(role, usePathname(), useSearchParams());
  const active = useRef<HTMLAnchorElement>(null);
  const tabId = here?.tab.id;
  useEffect(() => { showInRow(active.current?.closest("ul") ?? null, active.current); }, [tabId]);
  if (!here || here.section.tabs.length < 2) return null;
  return (
    <nav aria-label={`${here.section.label} pages`} data-testid="section-nav" className="mb-6 border-b border-line">
      <p className="mb-1 text-[13px] font-medium text-stone">{here.section.label}</p>
      <ul className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:thin]">
        {here.section.tabs.map((tab) => {
          const current = tab.id === here.tab.id;
          return (
            <li key={tab.id} className="shrink-0">
              <Link ref={current ? active : undefined} href={tab.href} aria-current={current ? "page" : undefined}
                className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${current ? "border-accent font-semibold text-ink" : "border-transparent text-stone hover:border-line hover:text-ink"}`}>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
