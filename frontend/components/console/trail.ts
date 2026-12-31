"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname, type ReadonlyURLSearchParams } from "next/navigation";
import { isTabPage } from "@/lib/trade/navigation";
import { arrive, rename, type Trail } from "@/lib/trade/trail";

/*
 * Remembers, in this browser tab only, which page each record was opened from, so "Back" returns there
 * with the search, filters and page number. The rules are in lib/trade/trail.ts.
 */
const KEY = "console-trail", CHANGED = "console-trail-changed";

function read(): Trail {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? "") as Trail; } catch { return { from: {} }; }
}
function write(trail: Trail) {
  try { sessionStorage.setItem(KEY, JSON.stringify(trail)); } catch { return; } // storage is off: Back uses the fixed list
  window.dispatchEvent(new Event(CHANGED));
}

export function useTrail(path: string, params: ReadonlyURLSearchParams, label = "") {
  const query = params.toString(), name = isTabPage(path) ? label : "";
  useEffect(() => { write(arrive(read(), path, query, name)); }, [path, query, name]);
}

/** A record page gives its own name, so a page opened from it can say "Back to <name>". */
export function useTrailName(name: string, record: boolean) {
  const path = usePathname();
  useEffect(() => { if (record) write(rename(read(), path, name)); }, [record, path, name]);
}

const listen = (changed: () => void) => { window.addEventListener(CHANGED, changed); return () => window.removeEventListener(CHANGED, changed); };

export function useOrigin(path: string) {
  const saved = useSyncExternalStore(listen, () => JSON.stringify(read().from[path] ?? null), () => "null");
  return JSON.parse(saved) as Trail["from"][string] | null;
}
