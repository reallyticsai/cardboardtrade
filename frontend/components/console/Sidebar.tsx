"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Bot, Boxes, Factory, LayoutDashboard, LogOut, Menu, ReceiptText, Ship, UserCog, Users, X } from "lucide-react";
import { Mark } from "@/components/Logo";
import type { User } from "@/lib/trade/auth";
import { locate, sectionsFor, type SectionId } from "@/lib/trade/navigation";
import { roleLabels } from "@/lib/trade/roles";

const icons: Record<SectionId, typeof Bot> = {
  dashboard: LayoutDashboard, suppliers: Factory, buyers: Users, inventory: Boxes, freight: Ship, finance: ReceiptText, ai: Bot, users: UserCog,
};

/** The main menu: one link per section. The pages inside a section are listed by SectionNav. Both read lib/trade/navigation.ts. */
export default function Sidebar({ user }: { user: User }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const activeId = locate(user.role, usePathname(), useSearchParams())?.section.id;
  return (
    <aside className="sticky top-0 z-30 flex w-full shrink-0 flex-col border-b border-line bg-paper lg:sticky lg:h-dvh lg:w-60 lg:border-b-0 lg:border-r">
      <div className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 lg:px-5 lg:pt-5">
        <Link href="/console" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 rounded-sm focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-4">
          <Mark className="size-7" />
          <span className="leading-tight"><span className="label-mono block text-[10px] text-stone">Cardboard Package</span><span className="font-display font-semibold">Trading</span></span>
        </Link>
        <div className="flex items-center gap-3 lg:hidden">
          <span className="max-w-36 truncate text-xs text-stone">{user.name} · {roleLabels[user.role]}</span>
          <button type="button" aria-label={mobileOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileOpen} onClick={() => setMobileOpen(!mobileOpen)} className="inline-flex size-10 items-center justify-center rounded-md border border-line text-ink hover:bg-bone focus-visible:outline-2 focus-visible:outline-accent">
            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      <nav data-testid="console-sidebar-navigation" aria-label="Console" className={`${mobileOpen ? "block" : "hidden"} absolute left-0 top-full w-full max-h-[calc(100dvh-4rem)] space-y-5 overflow-y-auto overscroll-contain bg-paper px-3 pb-3 lg:static lg:block lg:min-h-0 lg:flex-1 lg:px-3 lg:pb-3 lg:pt-5`}>
        <ul className="space-y-1">
          {sectionsFor(user.role).map((section) => {
            const active = section.id === activeId, Icon = icons[section.id];
            return (
              <li key={section.id}>
                <Link href={section.tabs[0].href} onClick={() => setMobileOpen(false)} aria-current={active ? "page" : undefined} data-nav-active={active ? "true" : undefined}
                  className={`relative flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${active ? "bg-[#f7eee9] font-medium text-ink" : "text-ink/80 hover:bg-bone hover:text-ink"}`}>
                  {active && <span aria-hidden="true" data-testid="nav-active-indicator" className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-accent" />}
                  <Icon className={`size-[18px] shrink-0 ${active ? "text-accent" : ""}`} strokeWidth={1.6} />{section.label}
                </Link>
              </li>
            );
          })}
        </ul>
      {mobileOpen && <div className="border-t border-line px-5 py-3 lg:hidden"><p className="label-mono text-[10px] text-stone">{user.initials} · {roleLabels[user.role]}</p><form action="/api/console/logout" method="post"><button className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-sm text-sm text-stone hover:text-ink focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"><LogOut className="size-4" />Sign out</button></form></div>}
      </nav>
      <div className="hidden shrink-0 border-t border-line px-5 py-4 lg:block">
        <p className="truncate text-sm font-medium">{user.name}</p>
        <p className="label-mono mt-0.5 text-[10px] text-stone">{roleLabels[user.role]} · {user.initials}</p>
        <form action="/api/console/logout" method="post"><button className="mt-3 inline-flex items-center gap-1.5 rounded-sm text-sm text-stone hover:text-ink focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"><LogOut className="size-3.5" />Sign out</button></form>
      </div>
    </aside>
  );
}
