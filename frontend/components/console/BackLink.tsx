"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useOrigin } from "./trail";

/** Back to the page this record was opened from, with its search, filters and page number. Opened directly, it goes to `href`. */
export default function BackLink({ href, label }: { href: string; label: string }) {
  const origin = useOrigin(usePathname());
  return (
    <Link href={origin?.url ?? href} data-testid="back-link" className="mb-3 inline-flex min-h-8 items-center gap-1.5 text-sm text-stone hover:text-ink">
      <ArrowLeft size={15} aria-hidden />Back to {origin?.label || (origin ? "the previous page" : label)}
    </Link>
  );
}
