"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useDismiss } from "./useDismiss";

export type MoreItem = { label: string; href?: string; external?: boolean; onSelect?: () => void; disabled?: boolean; title?: string; danger?: boolean };

/** Less-used actions behind one "More" button. `up` opens it above the button, for the bottom of a panel. */
export default function MoreMenu({ items, label = "More", up = false }: { items: (MoreItem | false | null | undefined)[]; label?: string; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), id = useId();
  useDismiss(box, open, () => setOpen(false));
  const shown = items.filter((item): item is MoreItem => Boolean(item));
  if (!shown.length) return null;
  const entries = () => [...box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []];
  const show = () => { setOpen(true); requestAnimationFrame(() => entries()[0]?.focus()); };
  const pick = (item: MoreItem) => { setOpen(false); button.current?.focus(); item.onSelect?.(); };
  const look = (item: MoreItem) => `flex min-h-10 w-full items-center px-4 text-left text-sm hover:bg-bone focus-visible:bg-bone focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 ${item.danger ? "text-[#a12d16]" : "text-ink"}`;
  return (
    <div ref={box} className="relative" onKeyDown={(event) => {
      if (!open) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); button.current?.focus(); return; }
      const list = entries(), at = list.indexOf(document.activeElement as HTMLElement);
      const next = event.key === "ArrowDown" ? (at + 1) % list.length : event.key === "ArrowUp" ? (at - 1 + list.length) % list.length : event.key === "Home" ? 0 : event.key === "End" ? list.length - 1 : -1;
      if (event.key === "Tab") setOpen(false);
      if (next >= 0) { event.preventDefault(); list[next]?.focus(); }
    }}>
      <button ref={button} type="button" className="btn" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => (open ? setOpen(false) : show())}>
        {label}<ChevronDown size={15} aria-hidden />
      </button>
      {open && <div id={id} role="menu" aria-label={label} className={`absolute right-0 z-40 max-h-80 w-max min-w-52 max-w-[min(20rem,80vw)] overflow-y-auto rounded-[8px] border border-line bg-paper py-1.5 shadow-lg ${up ? "bottom-full mb-2" : "top-full mt-2"}`}>
        {shown.map((item) => item.href?.startsWith("/api/") // a file: a plain link, so nothing is loaded in advance
          ? <a key={item.label} role="menuitem" tabIndex={-1} href={item.href} title={item.title} onClick={() => setOpen(false)} className={look(item)}>{item.label}</a>
          : item.href ? <Link key={item.label} role="menuitem" tabIndex={-1} href={item.href} title={item.title} onClick={() => setOpen(false)} className={look(item)} {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{item.label}</Link>
          : <button key={item.label} type="button" role="menuitem" tabIndex={-1} disabled={item.disabled} title={item.title} onClick={() => pick(item)} className={look(item)}>{item.label}</button>)}
      </div>}
    </div>
  );
}
