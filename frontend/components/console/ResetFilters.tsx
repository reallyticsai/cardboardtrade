"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

/** "Reset" for a filter form. Hidden while the address has nothing to reset, because the button would do nothing. */
export default function ResetFilters({ href }: { href: string }) {
  const kept = new URLSearchParams(href.split("?")[1]);
  const filtered = [...useSearchParams()].some(([key, value]) => value && kept.get(key) !== value && !["page", "sort", "dir", "add", "saved", "ok", "err"].includes(key));
  return filtered ? <Link href={href} className="btn" prefetch={false}>Reset</Link> : null;
}
