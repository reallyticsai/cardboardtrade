"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { locate } from "@/lib/trade/navigation";
import type { ConsoleRole } from "@/lib/trade/roles";
import { showInRow } from "./Tabs";
import { useTrail } from "./trail";

/** Top of every console page: the section name, then its tabs. The page's own line and buttons follow (PageHead). */
export default function SectionNav({ role }: { role: ConsoleRole }) {
  const path = usePathname(), params = useSearchParams();
  const here = locate(role, path, params);
  const active = useRef<HTMLAnchorElement>(null);
  const tabId = here?.tab.id;
  useTrail(path, params, here?.tab.label);
  useEffect(() => { showInRow(active.current?.closest("ul") ?? null, active.current); }, [tabId]);
  if (!here) return null;
  const { section, tab: open } = here;
  return (
    <header className="mb-5">
      <h1 className="text-[1.75rem] leading-tight sm:text-[2rem]">{section.label}</h1>
      {section.tabs.length > 1 && (
        <nav aria-label={`${section.label} pages`} data-testid="section-nav" className="mt-3 border-b border-line">
          <ul className="-mb-px flex gap-6 overflow-x-auto [scrollbar-width:thin]">
            {section.tabs.map((tab) => {
              const current = tab.id === open.id;
              return (
                <li key={tab.id} className="shrink-0">
                  <Link ref={current ? active : undefined} href={tab.href} aria-current={current ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center border-b-2 px-0.5 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${current ? "border-accent font-semibold text-ink" : "border-transparent text-stone hover:border-line hover:text-ink"}`}>
                    {tab.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </header>
  );
}
