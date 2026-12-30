import Link from "next/link";
import { ArrowUpRight, type LucideIcon } from "lucide-react";
import { fmtInt } from "../ui";
import { Unread } from "./Card";

export type NumberCard = { label: string; value: number | null; context?: string | null; href: string; icon: LucideIcon };

/** The six main numbers. The card itself is for reading; only the small arrow in the corner opens the page. */
export default function NumberCards({ cards }: { cards: NumberCard[] }) {
  return (
    <ul aria-label="Main numbers" className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 xl:grid-cols-6">
      {cards.map(({ label, value, context, href, icon: Icon }) => (
        <li key={label} className="flex min-w-0 flex-col rounded-[12px] border border-line bg-paper p-5">
          <div className="flex items-start justify-between">
            <span aria-hidden className="inline-flex size-9 items-center justify-center rounded-[10px] bg-accent/10 text-accent-deep"><Icon className="size-[18px]" strokeWidth={1.8} /></span>
            <Link href={href} aria-label={`Open ${label}`} className="-mr-2 -mt-2 inline-flex size-9 items-center justify-center rounded-md text-fog transition-colors hover:bg-bone hover:text-accent-deep"><ArrowUpRight className="size-4" aria-hidden /></Link>
          </div>
          <p className="mt-3 flex min-h-10 items-center text-[30px] font-bold leading-8 tracking-[-0.02em]">{value == null ? <Unread className="text-[15px] font-semibold leading-tight tracking-normal" /> : fmtInt(value)}</p>
          <p className="mt-1 text-[13px] leading-snug text-stone">{label}</p>
          {context && value != null && <p className="mt-1 text-[12px] leading-snug text-ink/75">{context}</p>}
        </li>
      ))}
    </ul>
  );
}
