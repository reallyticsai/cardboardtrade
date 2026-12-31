"use client";

import { createContext, useContext } from "react";
import { usePathname } from "next/navigation";
import { isTabPage } from "@/lib/trade/navigation";
import { useTrailName } from "./trail";

const Below = createContext<React.ReactNode>(null);
/** Puts `below` directly under the page head of the screen inside it. Used for the agent status row. */
export function UnderPageHead({ below, children }: { below: React.ReactNode; children: React.ReactNode }) {
  return <Below.Provider value={below}>{children}</Below.Provider>;
}

/**
 * The page's own line, under the section name and tabs (SectionNav).
 * On a tab the tab is already the title, so only the description shows. A record or agent page shows its name.
 * Children are the buttons: one main button, the rest in a MoreMenu. Always top right.
 */
export function PageHead({ title, sub, children }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  const tab = isTabPage(usePathname());
  const below = useContext(Below);
  useTrailName(title, !tab);
  return <>
    <div className={`mb-5 flex flex-wrap justify-between gap-x-8 gap-y-3 lg:flex-nowrap ${tab ? "items-center" : "items-start"}`}>
      <div className="min-w-0 max-w-4xl flex-1 basis-80">
        <h2 className={tab ? "sr-only" : "text-[1.5rem] leading-tight [overflow-wrap:anywhere]"}>{title}</h2>
        {sub && <div className={`text-sm leading-relaxed text-stone ${tab ? "" : "mt-1.5"}`}>{sub}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 lg:max-w-[60%] lg:shrink-0 lg:justify-end">{children}</div>}
    </div>
    {below}
  </>;
}
