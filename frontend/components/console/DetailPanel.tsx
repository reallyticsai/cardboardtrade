"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { cleanEmail, cleanQuote, formatPhone, siteName } from "@/lib/trade/contact";
import { fmtDate, fmtDateTimeYear, savedTime } from "@/lib/trade/time";
import MoreMenu, { type MoreItem } from "./MoreMenu";

/*
 * The one detail view for every AI agent: fixed top, tabs, one scroll area, fixed bottom.
 * Pass only the tabs and buttons the agent needs.
 */
export type PanelTab = { id: string; label: string; count?: number; content: React.ReactNode };
export type PanelAction = { label: string; onClick: () => void; disabled?: boolean; title?: string };
type Falsy = false | null | undefined;

export default function DetailPanel({ title, status, place, onClose, tabs, card, notice, note, dirty = false, primary, secondary, more = [], footer, initialTab }: {
  title: string; status?: React.ReactNode; place?: React.ReactNode; onClose: () => void;
  /** A tab that is false is not shown. Use it for data this agent does not have. */
  tabs: (PanelTab | Falsy)[];
  /** Shown first on the first tab, usually a ContactCard. */
  card?: React.ReactNode;
  /** An error or result, above the tabs. */
  notice?: React.ReactNode;
  /** The review note, just above the buttons. A note that is not empty counts as unsaved. */
  note?: { value: string; onChange: (next: string) => void; label?: string; placeholder?: string; disabled?: boolean };
  /** Other unsaved input inside the panel. Closing asks first. */
  dirty?: boolean;
  primary?: PanelAction | Falsy; secondary?: PanelAction | Falsy; more?: (MoreItem | Falsy)[];
  /** Extra controls next to the note, such as a select. */
  footer?: React.ReactNode; initialTab?: string;
}) {
  const box = useRef<HTMLDialogElement>(null), heading = useRef<HTMLHeadingElement>(null), id = useId();
  const shown = tabs.filter((tab): tab is PanelTab => Boolean(tab));
  const [chosen, setChosen] = useState(initialTab ?? shown[0]?.id);
  const [asking, setAsking] = useState(false);
  const active = shown.find((tab) => tab.id === chosen) ?? shown[0];
  const unsaved = dirty || Boolean(note?.value.trim());
  const close = () => { if (unsaved && !asking) setAsking(true); else if (!unsaved) onClose(); };

  useEffect(() => {
    const dialog = box.current, opener = document.activeElement as HTMLElement | null, page = document.body;
    if (!dialog) return;
    const before = [page.style.overflow, page.style.paddingRight], bar = window.innerWidth - document.documentElement.clientWidth;
    if (!dialog.open) dialog.showModal();
    heading.current?.focus();
    page.style.overflow = "hidden"; // no second scrollbar; on <html> this would unpin the sidebar
    if (bar > 0) page.style.paddingRight = `${bar}px`;
    return () => { [page.style.overflow, page.style.paddingRight] = before; dialog.close(); opener?.focus?.(); };
  }, []);

  const step = (event: React.KeyboardEvent) => {
    const at = shown.indexOf(active), last = shown.length - 1;
    const next = event.key === "ArrowRight" ? (at === last ? 0 : at + 1) : event.key === "ArrowLeft" ? (at === 0 ? last : at - 1) : event.key === "Home" ? 0 : event.key === "End" ? last : -1;
    if (next < 0) return;
    event.preventDefault();
    setChosen(shown[next].id);
    (event.currentTarget.children[next] as HTMLElement).focus();
  };
  const actions = primary || secondary || more.some(Boolean);

  return (
    <dialog ref={box} aria-labelledby={`${id}-title`} data-testid="detail-panel"
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClose={() => { if (!box.current?.open) onClose(); }} // the browser itself closes a dialog on a fast second Escape
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); close(); } }}
      onPointerDown={(event) => { if (event.target === event.currentTarget) close(); }}
      className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-none border-0 bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/30 open:flex sm:w-[640px]">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col text-sm">
        <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-5 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2 ref={heading} id={`${id}-title`} tabIndex={-1} className="text-xl font-semibold leading-tight outline-none [overflow-wrap:anywhere]">{title}</h2>
              {status}
            </div>
            {place && <p className="mt-1 text-stone">{place}</p>}
          </div>
          <button type="button" onClick={close} aria-label="Close" className="grid size-10 shrink-0 place-items-center rounded-[8px] text-stone hover:bg-bone hover:text-ink"><X size={20} aria-hidden /></button>
        </div>
        {notice && <div className="px-5 sm:px-6">{notice}</div>}
        {shown.length > 1 ? (
          <div role="tablist" aria-label="Details" onKeyDown={step} className="flex shrink-0 gap-5 overflow-x-auto border-b border-line px-5 [scrollbar-width:none] sm:px-6">
            {shown.map((tab) => (
              <button key={tab.id} type="button" role="tab" id={`${id}-${tab.id}`} aria-selected={tab === active} aria-controls={`${id}-body`} tabIndex={tab === active ? 0 : -1} onClick={() => setChosen(tab.id)}
                className={`min-h-11 shrink-0 whitespace-nowrap border-b-2 px-0.5 ${tab === active ? "border-accent font-semibold text-ink" : "border-transparent text-stone hover:text-ink"}`}>
                {tab.label}{tab.count ? <span className="ml-1.5 rounded-full bg-bone px-1.5 py-0.5 text-[12px] font-normal text-stone">{tab.count}</span> : null}
              </button>
            ))}
          </div>
        ) : <div className="border-b border-line" />}
        <div key={active?.id} id={`${id}-body`} role={shown.length > 1 ? "tabpanel" : undefined} aria-labelledby={shown.length > 1 && active ? `${id}-${active.id}` : undefined} tabIndex={0}
          className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto overscroll-contain px-5 py-5 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-6 [&>*]:min-w-0">
          {active === shown[0] && card}
          {active?.content}
        </div>
        {asking && unsaved ? (
          <div role="alertdialog" aria-label="Unsaved changes" className="grid gap-3 border-t border-line bg-[#fdf1e7] px-5 py-4 sm:px-6">
            <p><b>You have not saved what you typed.</b> Close and lose it?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" autoFocus className="btn btn-ink" onClick={() => setAsking(false)}>Keep editing</button>
              <button type="button" className="btn" onClick={onClose}>Close without saving</button>
            </div>
          </div>
        ) : (actions || note || footer) && (
          <div className="grid gap-3 border-t border-line bg-paper px-5 py-4 sm:px-6">
            {footer}
            {note && <label className="grid gap-1 text-[13px] text-stone">{note.label ?? "Review note"}
              <textarea rows={2} className="field resize-none text-ink" value={note.value} placeholder={note.placeholder} disabled={note.disabled} onChange={(event) => note.onChange(event.target.value)} />
            </label>}
            {actions && <div className="flex flex-wrap items-center gap-2">
              {primary && <button type="button" className="btn btn-ink max-sm:w-full" onClick={primary.onClick} disabled={primary.disabled} title={primary.title}>{primary.label}</button>}
              {secondary && <button type="button" className="btn" onClick={secondary.onClick} disabled={secondary.disabled} title={secondary.title}>{secondary.label}</button>}
              <span className="ml-auto"><MoreMenu up items={more} /></span>
            </div>}
          </div>
        )}
      </div>
    </dialog>
  );
}

export const Missing = ({ children = "Not provided" }: { children?: React.ReactNode }) => <span className="text-[#a8a29a]">{children}</span>;

/** A titled part of a tab. */
export function PanelSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="grid gap-2.5 [&>*]:min-w-0"><h3 className="text-[13px] font-semibold text-ink">{title}</h3>{children}</section>;
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const timer = setTimeout(() => setDone(false), 1500); return () => clearTimeout(timer); }, [done]);
  return <button type="button" aria-label={done ? `${label} copied` : `Copy ${label.toLowerCase()}`} title={done ? "Copied" : "Copy"} onClick={() => void navigator.clipboard?.writeText(text).then(() => setDone(true), () => undefined)}
    className="grid size-8 shrink-0 place-items-center rounded text-stone hover:bg-bone hover:text-ink">{done ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}</button>;
}

/** Email, phone and website, each once, with a copy button. */
export function ContactCard({ email, phone, website, children }: { email?: unknown; phone?: unknown; website?: string | null; children?: React.ReactNode }) {
  const mail = cleanEmail(email), number = formatPhone(phone), site = siteName(website);
  const rows = [
    { label: "Email", text: mail, href: `mailto:${mail}` },
    { label: "Phone", text: number, href: `tel:${number.replace(/[^+\d]/g, "")}` },
    { label: "Website", text: site, href: website ?? "" },
  ];
  return (
    <dl className="rounded-[8px] border border-line">
      {rows.map((row) => (
        <div key={row.label} className="flex min-h-11 items-center gap-3 border-b border-line/70 px-4 last:border-0">
          <dt className="w-20 shrink-0 text-stone">{row.label}</dt>
          <dd className="flex min-w-0 flex-1 items-center justify-between gap-2">
            {row.text ? <>
              <a className="min-w-0 truncate hover:underline" href={row.href} title={row.label === "Website" ? row.href : undefined} {...(row.label === "Website" ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}>{row.text}</a>
              <CopyButton label={row.label} text={row.label === "Website" ? row.href : row.text} />
            </> : <Missing />}
          </dd>
        </div>
      ))}
      {children}
    </dl>
  );
}

export function Tags({ items }: { items: readonly string[] | null | undefined }) {
  const list = [...new Set((items ?? []).map((item) => item.trim()).filter(Boolean))];
  if (!list.length) return <Missing />;
  return <ul className="flex flex-wrap gap-1.5">{list.map((item) => <li key={item} className="rounded-full bg-bone px-2.5 py-1 text-[13px]">{item}</li>)}</ul>;
}

/** Label and value rows. An empty value reads "Not provided". */
export function Facts({ rows }: { rows: ([string, React.ReactNode] | Falsy)[] }) {
  return (
    <dl className="grid">
      {rows.filter((row): row is [string, React.ReactNode] => Boolean(row)).map(([label, value]) => (
        <div key={label} className="grid gap-x-4 gap-y-0.5 border-b border-line/70 py-2 last:border-0 sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="text-stone">{label}</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">{value === null || value === undefined || value === "" ? <Missing /> : value}</dd>
        </div>
      ))}
    </dl>
  );
}

const words = (key: string) => { const text = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase(); return text.charAt(0).toUpperCase() + text.slice(1); };

/** Saved data of any shape as readable rows. Use instead of printing JSON: nothing is left out. */
export function DataRows({ value, skip = [] }: { value: unknown; skip?: readonly string[] }): React.ReactNode {
  if (value === null || value === undefined || value === "" || (typeof value === "object" && !Object.keys(value).length)) return <Missing>None</Missing>;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value !== "object") return <span className="whitespace-pre-wrap">{String(value)}</span>;
  if (Array.isArray(value)) return value.every((item) => typeof item !== "object" || item === null) ? value.map(String).join(", ")
    : <ol className="grid gap-3">{value.map((item, i) => <li key={i} className="rounded-[8px] border border-line px-3 py-1"><DataRows value={item} skip={skip} /></li>)}</ol>;
  return <Facts rows={Object.entries(value).filter(([key]) => !skip.includes(key)).map(([key, item]) => [words(key), <DataRows key={key} value={item} skip={skip} />])} />;
}

export type EvidenceFact = { label: string; value?: string; url?: string | null; source?: string; at?: string | null; quote?: string | null };

const day = (at?: string | null) => (savedTime(at) ? fmtDate(at) : "");

function Marked({ text, find }: { text: string; find?: string }) {
  const at = find ? text.toLowerCase().indexOf(find.toLowerCase()) : -1;
  return at < 0 || !find ? text : <>{text.slice(0, at)}<mark className="rounded bg-[#ffe3cf] px-0.5 text-ink">{text.slice(at, at + find.length)}</mark>{text.slice(at + find.length)}</>;
}

/** One row per fact: what was found, where and when. The original words show only after "Show source text". */
export function EvidenceList({ facts, empty = "No evidence was saved for this record." }: { facts: EvidenceFact[]; empty?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!facts.length) return <p className="text-stone">{empty}</p>;
  return (
    <ul className="grid">
      {facts.map((fact, i) => (
        <li key={i} className="border-b border-line/70 py-3 first:pt-0 last:border-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="min-w-0 [overflow-wrap:anywhere]"><b className="font-medium">{fact.label}</b>{fact.value && <> · {fact.value}</>}</p>
            {fact.quote && <button type="button" aria-expanded={open === i} className="shrink-0 text-[13px] text-accent hover:underline" onClick={() => setOpen(open === i ? null : i)}>{open === i ? "Hide source text" : "Show source text"}</button>}
          </div>
          <p className="mt-0.5 text-[13px] text-stone">Found {fact.url && siteName(fact.url) ? <>on <a className="underline decoration-line underline-offset-2 hover:text-ink" href={fact.url} target="_blank" rel="noopener noreferrer nofollow">{siteName(fact.url)}</a></> : fact.source ? `in ${fact.source}` : "in the saved record"}{day(fact.at) && ` · ${day(fact.at)}`}</p>
          {open === i && fact.quote && <blockquote className="mt-2 rounded-[8px] bg-bone px-3 py-2.5 text-[13px] leading-relaxed [overflow-wrap:anywhere]"><Marked text={cleanQuote(fact.quote)} find={fact.value} /></blockquote>}
        </li>
      ))}
    </ul>
  );
}

export type HistoryItem = { at?: string | null; title: React.ReactNode; detail?: React.ReactNode; by?: string | null };

/** Newest first is up to the caller. */
export function HistoryList({ items, empty = "Nothing recorded yet." }: { items: HistoryItem[]; empty?: string }) {
  if (!items.length) return <p className="text-stone">{empty}</p>;
  return (
    <ol className="grid gap-4 border-l border-line pl-4">
      {items.map((item, i) => (
        <li key={i} className="relative before:absolute before:-left-[1.3rem] before:top-1.5 before:size-2 before:rounded-full before:bg-line">
          <p className="font-medium [overflow-wrap:anywhere]">{item.title}</p>
          <p className="text-[13px] text-stone">{[item.at && fmtDateTimeYear(item.at), item.by].filter(Boolean).join(" · ")}</p>
          {item.detail && <div className="mt-1 [overflow-wrap:anywhere]">{item.detail}</div>}
        </li>
      ))}
    </ol>
  );
}
