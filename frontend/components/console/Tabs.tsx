"use client";

import { useCallback } from "react";
import { useSearchParams } from "next/navigation";

/**
 * The open tab of a screen, kept in the address (?tab=...), so a refresh or a shared link opens the same tab.
 * An unknown value falls back to `initial`.
 */
export function useUrlTab<T extends string>(tabs: readonly T[], initial: T): [T, (next: T) => void] {
  const value = useSearchParams().get("tab");
  const active = tabs.find((tab) => tab === value) ?? initial;
  const change = useCallback((next: T) => {
    const url = new URL(window.location.href);
    if (next === initial) url.searchParams.delete("tab"); else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  }, [initial]);
  return [active, change];
}

/** Tabs inside one screen. Arrow keys, Home and End move between them. Pair with a role="tabpanel" that has `panelId`. */
export function TabBar<T extends string>({ label, tabs, active, onChange, panelId, idPrefix, names }: {
  label: string; tabs: readonly T[]; active: T; onChange: (next: T) => void; panelId?: string; idPrefix?: string; names?: Partial<Record<T, string>>;
}) {
  return (
    <div role="tablist" aria-label={label} className="mb-5 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]" onKeyDown={(event) => {
      const at = tabs.indexOf(active), last = tabs.length - 1;
      const next = event.key === "ArrowRight" ? (at === last ? 0 : at + 1) : event.key === "ArrowLeft" ? (at === 0 ? last : at - 1)
        : event.key === "Home" ? 0 : event.key === "End" ? last : -1;
      if (next < 0) return;
      event.preventDefault();
      onChange(tabs[next]);
      (event.currentTarget.children[next] as HTMLElement).focus();
    }}>
      {tabs.map((tab, i) => (
        <button key={tab} type="button" role="tab" id={idPrefix ? `${idPrefix}-${i}` : undefined} aria-selected={tab === active} aria-controls={panelId}
          tabIndex={tab === active ? 0 : -1} onClick={() => onChange(tab)}
          className={`min-h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13.5px] ring-1 ring-inset transition-colors ${tab === active ? "bg-ink text-white ring-ink" : "bg-paper text-stone ring-line hover:text-ink"}`}>
          {names?.[tab] ?? tab}
        </button>
      ))}
    </div>
  );
}
