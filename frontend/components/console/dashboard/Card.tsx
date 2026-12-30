import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

/** The card used on the console home and the full report: 12px corners, 20px padding, a 16px title and an optional "View full" link. */
export function Card({ id, title, note, href, aside, flush = false, className = "", children }: {
  id?: string; title: string; note?: React.ReactNode; href?: string; aside?: React.ReactNode;
  /** For tables and lists that run from edge to edge. */
  flush?: boolean; className?: string; children: React.ReactNode;
}) {
  return (
    <section id={id} aria-label={title} className={`flex min-w-0 scroll-mt-6 flex-col rounded-[12px] border border-line bg-paper ${className}`}>
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0"><h2 className="text-base leading-6">{title}</h2>{note && <p className="mt-0.5 text-[13px] text-stone">{note}</p>}</div>
        {aside}
        {href && <Link href={href} aria-label={`View full: ${title}`} className="inline-flex min-h-6 shrink-0 items-center gap-1 text-[13px] font-medium text-stone transition-colors hover:text-accent-deep">View full<ArrowUpRight className="size-3.5" aria-hidden /></Link>}
      </div>
      {flush ? <div className="mt-4 min-w-0 flex-1 overflow-hidden rounded-b-[12px] border-t border-line/70">{children}</div> : <div className="flex min-w-0 flex-1 flex-col p-5 pt-4">{children}</div>}
    </section>
  );
}

/** Nothing to show yet. Never used for a failed read. */
export function EmptyPicture({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center">
      <Image src="/img/products/product_c_6_1.png" alt="" width={112} height={64} className="mix-blend-multiply brightness-105" />
      <p className="max-w-60 text-[13px] leading-relaxed text-stone">{children}</p>
    </div>
  );
}

/** A failed read. It is never shown as zero. */
export const Unread = ({ className = "" }: { className?: string }) => <span className={`text-[#a12d16] ${className}`}>Could not be read</span>;
