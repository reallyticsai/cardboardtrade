"use client";

import { useEffect, useState } from "react";
import { LoadingSkeleton, Panel } from "./ui";
import { EmptyState, Notice } from "./workspace";

type Product = { id: number; name: string | null; minimum_margin: string | null };
type Data = { items: Product[]; has_more: boolean };
const endpoint = "/api/console/operations/product-margins";

export default function ProductMargins() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Data>();
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string }>();
  const [busy, setBusy] = useState<number>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${endpoint}?page=${page}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setData(await response.json() as Data);
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError("Product margins could not be loaded."); });
    return () => controller.abort();
  }, [page, attempt]);

  function go(next: number) {
    setData(undefined); setLoadError(""); setMessage(undefined); setPage(next); setAttempt((n) => n + 1);
  }

  async function save(id: number, form: FormData) {
    setBusy(id);
    setMessage(undefined);
    try {
      const response = await fetch(`${endpoint}/${id}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ minimum_margin: form.get("minimum_margin") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : "Enter a minimum from 7 to 12%.");
      setData((current) => current && ({
        ...current, items: current.items.map((item) => item.id === id ? { ...item, minimum_margin: result.minimum_margin } : item),
      }));
      setMessage({ tone: "good", text: `Saved product #${id} at ${result.minimum_margin}%.` });
    } catch (error) {
      setMessage({ tone: "bad", text: error instanceof Error ? error.message : "The margin could not be saved." });
    } finally {
      setBusy(undefined);
    }
  }

  return <section>
    <p className="mb-4 text-sm text-stone">These minimums apply to large orders. Orders costing less than PKR 100,000 always need at least 12%.</p>
    {message && <Notice tone={message.tone}>{message.text}</Notice>}
    {loadError ? <Notice tone="bad">{loadError} <button type="button" className="btn btn-line ml-2 !h-8 text-sm" onClick={() => go(page)}>Retry</button></Notice>
      : !data ? <LoadingSkeleton label="Loading product margins…" />
      : <Panel>
        {data.items.length === 0
          ? <EmptyState title="No products on this page">Publish a supplier catalog product to set its minimum margin.</EmptyState>
          : <div className="divide-y divide-line/70">
            {data.items.map((product) => <form key={product.id} onSubmit={(event) => {
              event.preventDefault();
              void save(product.id, new FormData(event.currentTarget));
            }} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-40 flex-1 break-words text-sm">{product.name || "Catalog product"} <span className="text-stone">#{product.id}</span></div>
              <label className="flex flex-wrap items-center gap-2 text-[13px] text-stone">Minimum gross margin (%)
                <input className="field !min-h-9 !w-36 !py-1.5 text-sm tabular-nums" name="minimum_margin" type="number" min="7" max="12" step="0.0001"
                  placeholder="Policy default" defaultValue={product.minimum_margin ?? ""} required />
              </label>
              <button className="btn btn-line" disabled={busy !== undefined}>Save</button>
            </form>)}
          </div>}
      </Panel>}
    {data && (page > 1 || data.has_more) && <nav aria-label="Pagination" className="mt-3 flex items-center gap-3 text-sm">
      <button type="button" className="btn disabled:opacity-40" disabled={page === 1 || busy !== undefined} onClick={() => go(page - 1)}>Previous</button>
      <span className="text-stone">Page {page}</span>
      <button type="button" className="btn disabled:opacity-40" disabled={!data.has_more || busy !== undefined} onClick={() => go(page + 1)}>Next</button>
    </nav>}
  </section>;
}
