"use client";

import Link from "next/link";
import { useState } from "react";
import { Td } from "./ui";

export type Cell = string | number | null | { text: string; sort?: string | number; href?: string; note?: string; bad?: boolean };
export type TableColumn = { key: string; label: string; numeric?: boolean; wrap?: boolean };

const view = (cell: Cell) => (cell !== null && typeof cell === "object" ? cell : { text: cell == null ? "—" : typeof cell === "number" ? cell.toLocaleString("en-US") : cell });
const order = (cell: Cell) => (cell !== null && typeof cell === "object" ? cell.sort ?? cell.text : cell);

/** A table for rows that are already loaded: search, one optional filter, sorting and pages, all in the browser. */
export default function DataTable({ columns, rows, filterKey, pageSize = 10, label, empty }: {
  columns: TableColumn[]; rows: Record<string, Cell>[]; filterKey?: string; pageSize?: number; label: string; empty?: React.ReactNode;
}) {
  const [query, setQuery] = useState(""), [filter, setFilter] = useState(""), [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  if (!rows.length) return <div className="p-5 text-sm text-stone">{empty ?? "Nothing to show yet."}</div>;
  const options = filterKey ? [...new Set(rows.map((r) => view(r[filterKey]).text))].sort() : [];
  const text = query.trim().toLowerCase();
  let found = rows.filter((r) => (!filter || view(r[filterKey!]).text === filter) &&
    (!text || columns.some((c) => { const v = view(r[c.key]); return `${v.text} ${v.note ?? ""}`.toLowerCase().includes(text); })));
  if (sort) found = [...found].sort((a, b) => {
    const x = order(a[sort.key]), y = order(b[sort.key]);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1; // unknown values stay last
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * sort.dir;
  });
  const pages = Math.max(1, Math.ceil(found.length / pageSize)), current = Math.min(page, pages);
  const filterName = columns.find((c) => c.key === filterKey)?.label ?? "";
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line/70 px-4 py-3">
        <input type="search" aria-label={`Search ${label}`} placeholder="Search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} className="field !min-h-9 !w-52 !py-1.5 text-sm" />
        {options.length > 1 && <select aria-label={`Filter by ${filterName}`} value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} className="field !min-h-9 !w-auto !py-1.5 text-sm">
          <option value="">{filterName}: all</option>{options.map((o) => <option key={o}>{o}</option>)}</select>}
        <span role="status" className="ml-auto text-[13px] text-stone">{found.length.toLocaleString("en-US")} {found.length === 1 ? "row" : "rows"}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full" aria-label={label}>
          <thead><tr>{columns.map((c) => {
            const on = sort?.key === c.key;
            return <th key={c.key} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className={`whitespace-nowrap border-b border-line px-4 py-2.5 text-[13px] font-medium text-stone ${c.numeric ? "text-right" : "text-left"}`}>
              <button type="button" className="hover:text-ink" onClick={() => { setSort({ key: c.key, dir: on && sort.dir === 1 ? -1 : 1 }); setPage(1); }}>{!c.numeric && c.label}<span aria-hidden className={`inline-block w-2 ${c.numeric ? "mr-1" : "ml-1"}`}>{on ? (sort.dir === 1 ? "↑" : "↓") : ""}</span>{c.numeric && c.label}</button></th>;
          })}</tr></thead>
          <tbody>{found.slice((current - 1) * pageSize, current * pageSize).map((r, i) => <tr key={i} className="hover:bg-bone/60">{columns.map((c) => {
            const v = view(r[c.key]);
            return <Td key={c.key} className={`!px-4 ${c.numeric ? "text-right tabular-nums" : ""} ${c.wrap ? "!whitespace-normal max-sm:min-w-56" : ""} ${v.bad ? "text-[#a12d16]" : ""}`}>{v.href ? <Link href={v.href} className="hover:underline" {...(v.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{v.text}</Link> : v.text}{v.note && <span className="block text-[12px] text-stone">{v.note}</span>}</Td>;
          })}</tr>)}</tbody>
        </table>
      </div>
      {!found.length && <p className="p-5 text-sm text-stone">Nothing matches. Clear the search or the filter.</p>}
      {pages > 1 && <nav aria-label={`${label} pages`} className="flex items-center gap-3 px-4 py-3 text-sm">
        <button type="button" className="btn btn-line !h-9 !px-3 text-sm disabled:opacity-40" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
        <span className="text-stone">Page {current} of {pages}</span>
        <button type="button" className="btn btn-line !h-9 !px-3 text-sm disabled:opacity-40" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
      </nav>}
    </div>
  );
}
