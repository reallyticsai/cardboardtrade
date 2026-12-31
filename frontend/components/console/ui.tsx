import Link from "next/link";

export { PageHead } from "./PageHead";

export function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`relative rounded-[8px] border border-line bg-paper ${className}`}>{children}</div>;
}

const tones: Record<string, string> = {
  good: "bg-[#e6f2ea] text-[#1f6b3a] ring-[#bfdcc8]", info: "bg-bone text-ink ring-line", warn: "bg-[#fdf1e7] text-[#9a4a12] ring-[#f3cfb2]",
  bad: "bg-[#fbe6e1] text-[#a12d16] ring-[#f1bfb3]", ink: "bg-ink text-white ring-ink", muted: "bg-transparent text-stone ring-line",
};
export function Pill({ children, tone = "info", title }: { children: React.ReactNode; tone?: keyof typeof tones | string; title?: string }) {
  return <span title={title} className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium ring-1 ${tones[tone] ?? tones.info}`}>{children}</span>;
}

export const statusTone = (s: string) => ({ online: "good", checked: "good", published: "good", active: "good", sent: "good", outbox: "good", replied: "good", reserved: "warn", uploaded: "info", prospect: "info", onboarding: "warn", draft: "info", queued: "info", offline: "muted", superseded: "muted", sold: "muted", failed: "bad", blocked: "bad" } as Record<string, string>)[s] ?? "info";

export function Stat({ label, value, href }: { label: string; value: React.ReactNode; href?: string }) {
  const inner = (<><p className="font-display text-3xl tabular-nums tracking-[-0.03em]">{value}</p><p className="label-mono mt-1 text-stone">{label}</p></>);
  return href ? <Link href={href} className="rounded-[8px] border border-line bg-paper p-5 hover:border-ink/30">{inner}</Link> : <div className="rounded-[8px] border border-line bg-paper p-5">{inner}</div>;
}

export function Th({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <th className={`whitespace-nowrap border-b border-line px-3 py-2.5 text-left text-[12px] font-medium text-stone ${className}`}>{children}</th>;
}
export function Td({ children, className = "", title, colSpan }: { children?: React.ReactNode; className?: string; title?: string; colSpan?: number }) {
  return <td title={title} colSpan={colSpan} className={`whitespace-nowrap border-b border-line/70 px-3 py-2.5 text-[13.5px] ${className}`}>{children}</td>;
}

export const fmtInt = (n: number | null | undefined) => (n == null ? "—" : Math.round(n).toLocaleString("en-US"));
/** Pakistan time, whatever time zone the server or the browser runs in. */
export { fmtDate, fmtDateTime, fmtDateTimeYear, fmtDay } from "@/lib/trade/time";
/** A number with its unit, given in the plural: 1 enquiry, 2 enquiries. */
export const counted = (n: number, units: string) => `${n.toLocaleString("en-US")} ${n === 1 ? units.replace(/ies$/, "y").replace(/(ch|sh|x)es$/, "$1").replace(/s$/, "") : units}`;

/** Count, Previous and Next for a list loaded in the browser. The buttons show only when there is another page. */
export function Pager({ page, total, onPage, unit = "records", size = 20, className = "mt-4" }: { page: number; total: number; onPage: (next: number) => void; unit?: string; size?: number; className?: string }) {
  const pages = Math.max(1, page, Math.ceil(total / size));
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 text-sm text-stone ${className}`}>
      <span>{counted(total, unit)}{pages > 1 && ` · page ${page} of ${pages}`}</span>
      {pages > 1 && <div className="flex gap-2">
        <button type="button" className="btn" disabled={page === 1} onClick={() => onPage(page - 1)}>Previous</button>
        <button type="button" className="btn" disabled={page === pages} onClick={() => onPage(page + 1)}>Next</button>
      </div>}
    </div>
  );
}

/** Placeholder bars while a dashboard loads. Announced to screen readers as a status. */
export function LoadingSkeleton({ label = "Loading…", rows = 4 }: { label?: string; rows?: number }) {
  return (
    <div role="status" aria-busy="true" className="mt-4 rounded-[8px] border border-line bg-paper p-5">
      <span className="sr-only">{label}</span>
      <div className="grid animate-pulse gap-3" aria-hidden="true">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-5 rounded bg-bone" style={{ width: `${95 - i * 9}%` }} />)}</div>
    </div>
  );
}
