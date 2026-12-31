"use client";

import SupplierPublicEvidence from "./SupplierPublicEvidence";
import { apiJson, postInit } from "@/lib/trade/client-api";
import Link from "next/link";
import { FormEvent, startTransition, useCallback, useEffect, useRef, useState } from "react";
import { Upload, FileSpreadsheet, Search, ArrowRight, Pause, Play } from "lucide-react";
import { PageHead, Pager, Panel, Pill, Stat, Td, Th, fmtDate, LoadingSkeleton } from "./ui";
import AgentConnectionBadge from "./AgentConnectionBadge";
import { TabBar, useUrlTab } from "./Tabs";
import DetailPanel, { DataRows, Facts, HistoryList, PanelSection } from "./DetailPanel";

type Data = Record<string, string | number | null>;
type Product = { id: number; job_id: string; supplier: string; vendor_id: number; data: Data; source: Record<string, unknown>; raw: Data; errors: string[]; warnings: string[]; matches: Record<string, unknown>[]; status: string; version: number; target_id: number | null; update_fields: string[] };
type Job = { id: string; supplier: string; supplier_status?: string; qualification_count?: number; name: string; kind: string; source_url: string | null; status: string; stage: string; parsed_count: number; error: string | null; warnings: string[]; created_at: string; counts?: Record<string, number>; history?: { action: string; detail: string; created_at: string }[] };
type Summary = { imports: number; extracted: number; awaiting_review: number; approved_products: number; failed: number; active: number; status: string; recent: { id: string; name: string; status: string; parsed_count: number; updated_at: string }[]; activity: { action: string; created_at: string; job_id: string }[]; controls: { paused: boolean; max_rows: number; max_file_mb: number }; ai: { enabled: boolean; key_name: string | null; max_requests_per_job: number }; usage: { status: string; requests: number; input_tokens: number; output_tokens: number }[] };
type Options = { vendors: { id: number; name: string; code: string; status: string; verification_status?: string }[]; categories: string[]; fields: string[] };
const tabs = ["Overview", "Catalog Imports", "Product Review", "Supplier Catalog"];
const base = "/api/console/catalog";
async function api<T>(path: string, body?: unknown): Promise<T> {
  return apiJson<T>(base + path, body ? postInit(body) : {}, 25000);
}
// Saved text that holds JSON is opened up, so DataRows can show it as rows.
function readable(value: unknown): unknown {
  if (typeof value === "string" && /^\s*[[{]/.test(value)) { try { return readable(JSON.parse(value)); } catch { return value; } }
  if (Array.isArray(value)) return value.map(readable);
  return value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, readable(item)])) : value;
}
function detailRows(detail: string) {
  if (!detail) return null;
  const value = readable(detail);
  return typeof value === "string" ? value : <DataRows value={value}/>;
}
export default function SupplierCatalogIntake() {
  const [tab, setTab] = useUrlTab(tabs, "Overview"), [summary, setSummary] = useState<Summary>(), [options, setOptions] = useState<Options>();
  const [jobs, setJobs] = useState<Job[]>([]), [rows, setRows] = useState<Product[]>([]), [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0), [page, setPage] = useState(1), [q, setQ] = useState(""), [vendor, setVendor] = useState(""), [category, setCategory] = useState(""), [status, setStatus] = useState(""), [jobFilter, setJobFilter] = useState("");
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [message, setMessage] = useState(""), [error, setError] = useState("");
  const [selected, setSelected] = useState<number[]>([]), [editing, setEditing] = useState<Product>(), [jobDetail, setJobDetail] = useState<Job>();
  const [draft, setDraft] = useState<Data>({}), [reason, setReason] = useState(""), [target, setTarget] = useState(""), [updateFields, setUpdateFields] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string,string>>({});
  const [filterVersion, setFilterVersion] = useState(0);
  const [useAi, setUseAi] = useState(false), [refreshUrl, setRefreshUrl] = useState(false);
  const [importMode, setImportMode] = useState("file"), [importVendor, setImportVendor] = useState(""), [url, setUrl] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const refresh = useCallback(async () => {
    const [stats, opts] = await Promise.all([api<Summary>("/summary"), api<Options>("/options")]);
    setSummary(stats); setOptions(opts);
    const query = new URLSearchParams({ page: String(page), q, vendor, category, status, job: jobFilter });
    for (const [key, value] of [...query]) if (!value) query.delete(key);
    if (tab === "Catalog Imports") { const result = await api<{ rows: Job[]; total: number }>(`/imports?page=${page}${status ? `&status=${encodeURIComponent(status)}` : ""}`); setJobs(result.rows); setTotal(result.total); }
    if (tab === "Product Review") { const result = await api<{ rows: Product[]; total: number }>("/rows?" + query); setRows(result.rows); setTotal(result.total); }
    if (tab === "Supplier Catalog") { const result = await api<{ rows: Product[]; total: number }>("/products?" + query); setProducts(result.rows); setTotal(result.total); }
  // Filters are applied explicitly using the Search button.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, page, filterVersion, jobFilter]);
  useEffect(() => { let active = true; setLoading(true); setSelected([]); refresh().catch(e => { if(active) setError(e.message); }).finally(() => { if(active) setLoading(false); }); return () => { active = false; }; }, [refresh]);
  useEffect(() => {
    if (!summary?.active) return;
    const timer = setTimeout(() => { void refresh().catch(e => setError(e.message)); }, 2500);
    return () => clearTimeout(timer);
  }, [summary, refresh]);
  async function act(work: () => Promise<unknown>, success: string) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try { await work(); if(success) setMessage(success); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : "Action failed"); } finally { setBusy(false); }
  }
  function switchTab(next: string) { startTransition(() => { setTab(next); setPage(1); setSelected([]); setStatus(""); setJobFilter(""); }); }
  async function submitImport(event: FormEvent) {
    event.preventDefault();
    await act(async () => {
      let result: { id: string; duplicate: boolean };
      if (importMode === "url") result = await api("/url", { vendor_id: Number(importVendor), url, use_ai: useAi, reviewed_refresh: refreshUrl });
      else {
        const file = fileRef.current?.files?.[0];
        if (!file) throw new Error("Choose a catalog file");
        const data = new FormData(); data.set("vendor_id", importVendor); data.set("file", file); data.set("use_ai", String(useAi));
        const response = await fetch(base + "/imports", { method: "POST", body: data });
        result = await response.json(); if (!response.ok) throw new Error((result as unknown as { detail: string }).detail);
      }
      if (result.duplicate) { setMessage("This unchanged source already exists. Open its original import; no duplicate products were created."); }
      setJobFilter(result.id);
      if (!result.duplicate) setMessage("Catalog received. Processing uses the real background queue.");
    }, "");
  }
  async function decision(action: string, ids: number[]) {
    const chosen = rows.filter(r => ids.includes(r.id));
    if (!chosen.length || new Set(chosen.map(r => r.job_id)).size !== 1) { setError("Select products from one import at a time"); return; }
    const note = window.prompt(`${action === "publish" ? "Publish selected approved offers to Inventory" : action + " selected products"}. Enter a review note:`);
    if (!note || note.trim().length < 3) return;
    await act(() => api(`/imports/${chosen[0].job_id}/review`, { ids, action, note }), action === "publish" ? "Approved offers published to Inventory. Supplier verification is unchanged." : "Review decision saved");
    setSelected([]);
  }
  function openEdit(row: Product) { setEditing(row); setDraft({ ...row.data }); setReason(""); setTarget(String(row.target_id ?? "")); setUpdateFields(row.update_fields); setError(""); }
  async function openJob(id: string) { await act(async () => { const result = await api<Job>(`/imports/${id}`); setMapping({}); setJobDetail(result); }, ""); }
  const closeEdit = () => { setEditing(undefined); setError(""); };
  const closeJob = () => { setJobDetail(undefined); setError(""); };
  const jobAction = (body: unknown, success: string) => { if (jobDetail) void act(async () => { await api(`/imports/${jobDetail.id}/action`, body); setJobDetail(undefined); }, success); };
  const running = Boolean(jobDetail && ["Queued","Processing"].includes(jobDetail.status));
  const unsavedEdit = Boolean(editing && editing.status !== "Published" && (reason.trim() || target !== String(editing.target_id ?? "") || [...updateFields].sort().join() !== [...editing.update_fields].sort().join() || Object.keys(draft).some(k => String(draft[k] ?? "") !== String(editing.data[k] ?? ""))));
  const notice = error ? <p role="alert" className="mb-3 rounded-[8px] border border-red-200 bg-red-50 p-3 text-red-800">{error}</p> : null;
  const button = "btn btn-line !h-9 !px-3 text-xs disabled:opacity-50";
  return <article data-testid="catalog-dashboard" className="min-w-0">
    <PageHead title="Catalog review" sub="The Supplier Catalog Intake agent imports supplier evidence so you can review every offer and publish it with a traceable source."><AgentConnectionBadge endpoint="/api/console/catalog/summary"/><button className="btn btn-ink !h-10" onClick={() => switchTab("Catalog Imports")}><Upload size={16}/>Import Catalog</button></PageHead>
    {error && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error} <button onClick={() => void act(refresh, "Reconnected")} className="ml-3 underline">Retry</button></div>}
    {message && <p role="status" className="mb-4 rounded-lg bg-bone p-3 text-sm">{message}</p>}
    <TabBar label="Catalog sections" tabs={tabs} active={tab} onChange={switchTab} panelId="catalog-panel" />
    {loading ? <LoadingSkeleton label="Loading catalog records…" /> : !summary ? <Panel className="p-8"><p>Catalog data is unavailable. Use Retry to load records before interpreting counts or importing a catalog.</p></Panel> : <section role="tabpanel" id="catalog-panel" aria-label={tab}>
    {tab === "Overview" && <>
      <SupplierPublicEvidence productFamilies />
      {summary.imports === 0 && <Panel className="mb-5 p-5"><h2 className="font-semibold">No supplier catalogs imported</h2><p className="mt-2 text-sm text-stone">Catalog offers are separate from existing inventory lots and earlier list uploads. Import a catalog from an existing supplier, review its rows and publish approved offers.</p><div className="mt-3 flex flex-wrap gap-3"><button className={button} onClick={() => switchTab("Catalog Imports")}>Import first supplier catalog</button><Link className="text-sm text-accent underline" href="/console/inventory">View existing inventory</Link></div></Panel>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">{[["Catalog imports",summary?.imports],["Products extracted",summary?.extracted],["Awaiting review",summary?.awaiting_review],["Published offers",summary?.approved_products],["Failed imports",summary?.failed]].map(([label,value]) => <Stat key={label} label={String(label)} value={value ?? 0}/>)}</div>
      <div className="grid gap-5 lg:grid-cols-2"><Panel className="p-5"><h2 className="font-semibold">Recently processed suppliers</h2>{summary?.recent.length ? summary.recent.map(r => <button key={r.id} onClick={() => void openJob(r.id)} className="flex w-full items-center justify-between gap-3 border-b border-line py-3 text-left text-sm"><span>{r.name}<span className="block text-xs text-stone">{r.parsed_count} products · {fmtDate(r.updated_at)}</span></span><Pill>{r.status}</Pill></button>) : <p className="py-8 text-sm text-stone">No imports yet. Start with an existing supplier and a catalog.</p>}</Panel>
      <Panel className="p-5"><h2 className="font-semibold">Processing controls</h2><p className="my-3 text-sm text-stone">Operational state: {summary.status} · {summary?.active ?? 0} active jobs · one worker · no recurring website scraping</p><button disabled={busy} className={button} onClick={() => void act(() => api("/controls", { ...summary!.controls, paused: !summary!.controls.paused }), "Queue control saved")}>{summary?.controls.paused ? <Play size={14}/> : <Pause size={14}/>} {summary?.controls.paused ? "Resume queued jobs" : "Pause queued jobs"}</button>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void act(() => api("/controls", { paused: Boolean(summary?.controls.paused), max_rows: Number(f.get("rows")), max_file_mb: Number(f.get("mb")) }), "Import limits saved"); }}><label className="text-xs">Max rows<input name="rows" type="number" min="1" max="10000" defaultValue={summary?.controls.max_rows} className="field mt-1 !w-28"/></label><label className="text-xs">Max MB<input name="mb" type="number" min="1" max="20" defaultValue={summary?.controls.max_file_mb} className="field mt-1 !w-24"/></label><button className="btn btn-line" disabled={busy}>Save limits</button></form>
      <div className="mt-5 border-t border-line pt-4 text-sm"><p>AI: {summary?.ai.enabled ? `Configured · ${summary.ai.key_name}` : "Unavailable · parser and manual review remain active"}</p><p className="mt-1 text-xs text-stone">At most one optional AI request per job. No search credits used by catalog intake.</p>{summary?.usage.map((u,i) => <p key={i} className="mt-2 text-xs">{u.status} · {u.requests} requests · {u.input_tokens + u.output_tokens} tokens</p>)}</div></Panel></div>
      <Panel className="mt-5 p-5"><h2 className="font-semibold">Recent activity</h2>{summary?.activity.map((a,i) => <p key={i} className="mt-3 flex justify-between text-sm"><span>{a.action}</span><span className="text-stone">{fmtDate(a.created_at)}</span></p>)}</Panel>
    </>}
    {tab === "Catalog Imports" && <>
      <Panel className="mb-5 p-5"><form onSubmit={submitImport} className="grid items-end gap-4 md:grid-cols-2"><label className="text-sm">Existing supplier<select required aria-label="Import supplier" className="field mt-2" value={importVendor} onChange={e => setImportVendor(e.target.value)}><option value="">Choose supplier</option>{options?.vendors.filter(v => v.status !== "blocked").map(v => <option key={v.id} value={v.id}>{v.name} · {v.code}</option>)}</select></label><label className="text-sm">Source type<select aria-label="Source type" className="field mt-2" value={importMode} onChange={e => setImportMode(e.target.value)}><option value="file">Excel, CSV or PDF file</option><option value="url">Permitted public catalog URL</option></select></label>{importMode === "file" ? <label className="text-sm">Catalog file<input ref={fileRef} type="file" aria-label="Catalog file" accept=".xlsx,.csv,.pdf" required className="field mt-2"/></label> : <label className="text-sm">Supplier catalog URL<input type="url" required className="field mt-2" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://supplier.example/products"/></label>}<button disabled={busy} className="btn btn-ink disabled:opacity-50"><FileSpreadsheet size={17}/>{busy ? "Submitting…" : "Queue import"}</button>{importMode === "url" && <label className="text-xs md:col-span-2"><input type="checkbox" checked={refreshUrl} onChange={e => setRefreshUrl(e.target.checked)}/> Fetch a revised observation of this URL for a new Admin review</label>}{summary?.ai.enabled && <label className="text-xs md:col-span-2"><input type="checkbox" checked={useAi} onChange={e => setUseAi(e.target.checked)}/> Allow at most one AI request only when deterministic parsing finds no rows</label>}<p className="text-xs text-stone md:col-span-2">Maximum {summary?.controls.max_file_mb} MB / {summary?.controls.max_rows} rows. Original files are retained for Admin review. No automatic supplier approval.</p></form></Panel>
      <Panel className="overflow-x-auto"><table className="w-full"><thead><tr><Th>Source / supplier</Th><Th>Progress</Th><Th>Status</Th><Th>Review</Th></tr></thead><tbody>{jobs.map(j => <tr key={j.id}><Td><button className="text-left font-medium hover:text-accent" onClick={() => void openJob(j.id)}>{j.name}</button><p className="text-xs text-stone">{j.supplier} · {fmtDate(j.created_at)}</p></Td><Td>{j.stage}<p className="text-xs text-stone">{j.parsed_count} rows extracted</p></Td><Td><Pill tone={j.status === "Failed" ? "bad" : "muted"}>{j.status}</Pill>{j.error && <p className="max-w-80 whitespace-normal text-xs text-red-700">{j.error}</p>}</Td><Td><button className={button} onClick={() => startTransition(() => { setJobFilter(j.id); setPage(1); setTab("Product Review"); })}>Review rows <ArrowRight size={13}/></button></Td></tr>)}</tbody></table>{!jobs.length && <p className="p-8 text-sm text-stone">No catalog imports.</p>}</Panel>
    </>}
    {(tab === "Product Review" || tab === "Supplier Catalog") && <>
      <form onSubmit={e => { e.preventDefault(); setPage(1); setFilterVersion(v => v+1); }} className="mb-4 flex flex-wrap items-end gap-2"><label className="text-xs">Search<input aria-label="Search products" className="field mt-1 !w-52" value={q} onChange={e => setQ(e.target.value)} placeholder="Name, SKU or supplier"/></label><label className="text-xs">Supplier<select aria-label="Filter supplier" className="field mt-1 !w-48" value={vendor} onChange={e => setVendor(e.target.value)}><option value="">All suppliers</option>{options?.vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>{tab === "Product Review" && <><label className="text-xs">Category<select className="field mt-1 !w-44" value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{options?.categories.map(c => <option key={c}>{c}</option>)}</select></label><label className="text-xs">Status<select aria-label="Filter review status" className="field mt-1 !w-44" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{["Needs Review","Correction Requested","Approved","Rejected","Published"].map(s => <option key={s}>{s}</option>)}</select></label></>}<button className="btn btn-line"><Search size={15}/>Search</button>{jobFilter && <button type="button" className={button} onClick={() => setJobFilter("")}>Clear import filter</button>}</form>
      {tab === "Product Review" && <div className="mb-3 flex flex-wrap items-center gap-2 text-xs"><span>{selected.length} selected</span>{["approve","reject","correction","publish"].map(a => <button key={a} disabled={busy || !selected.length} className={button} onClick={() => void decision(a, selected)}>{a === "correction" ? "Request correction" : a === "publish" ? "Publish approved" : a === "approve" ? "Approve selected" : "Reject selected"}</button>)}</div>}
      <Panel className="overflow-x-auto"><table className="w-full"><thead><tr>{tab === "Product Review" && <Th>Select</Th>}<Th>Product / supplier</Th><Th>Specifications</Th><Th>Commercial evidence</Th><Th>Review / source</Th></tr></thead><tbody>{(tab === "Product Review" ? rows : products).map(r => <tr key={r.id} data-testid="catalog-product-row">{tab === "Product Review" && <Td><input aria-label={`Select ${r.data.vendor_sku ?? r.id}`} type="checkbox" checked={selected.includes(r.id)} disabled={r.status === "Published"} onChange={e => setSelected(s => e.target.checked ? [...s,r.id] : s.filter(id => id !== r.id))}/></Td>}<Td><span className="font-medium">{r.data.name}</span><p className="mt-1 text-xs text-stone">{r.data.vendor_sku ?? "No SKU"} · {r.supplier}</p><p className="mt-1 text-xs text-stone">{r.data.line}</p><p className="mt-1 max-w-56 whitespace-normal text-xs text-stone">Agent #2: {options?.vendors.find(v => v.id === r.vendor_id)?.verification_status ?? "Not evaluated"}</p></Td><Td>{[r.data.length_mm,r.data.width_mm,r.data.height_mm].map(v => v ?? "?").join(" × ")} mm<p className="text-xs text-stone">{[r.data.ply ? `${r.data.ply} ply` : "",r.data.flute,r.data.board].filter(Boolean).join(" · ") || "Material not supplied"}</p></Td><Td>{r.data.price == null ? "Price unknown" : `${r.data.currency} ${r.data.price} / ${r.data.price_unit}`}<p className="text-xs text-stone">MOQ {r.data.moq ?? "unknown"} · lead {r.data.lead_days ?? "?"} days</p><p className="text-xs text-stone">{r.data.availability} · qty {r.data.qty ?? "unknown"}</p></Td><Td>{tab === "Product Review" ? <><Pill>{r.status}</Pill><button className="ml-2 text-xs text-accent underline" onClick={() => openEdit(r)}>Details / edit</button>{r.errors.length > 0 && <p className="mt-1 max-w-64 whitespace-normal text-xs text-red-700">{r.errors.join("; ")}</p>}{r.matches.length > 0 && <p className="text-xs text-amber-700">{r.matches.length} potential matches</p>}</> : <><Link className="text-accent underline" href={`/console/inventory?view=catalog&product=${r.id}`}>View in Inventory</Link><p className="text-xs text-stone">{String(r.source.document ?? "Website")} · {fmtDate(String(r.source.observed_at))}</p><a className="text-xs underline" href={r.source.source_url ? String(r.source.source_url) : `${base}/imports/${r.source.job_id}/source`}>Source document</a></>}</Td></tr>)}</tbody></table>{!(tab === "Product Review" ? rows : products).length && <p className="p-8 text-sm text-stone">No products match these filters.</p>}</Panel>
      <p className="mt-3 text-xs text-stone">Supplier claims remain unverified unless Agent #2 has independent evidence. Catalog approval never confirms ready stock.</p>
    </>}
    {tab !== "Overview" && <Pager page={page} total={total} onPage={setPage}/>}
    </section>}
    {editing && <DetailPanel key={editing.id} title={String(editing.data.name || editing.data.vendor_sku || "Unnamed product")} status={<Pill>{editing.status}</Pill>} place={editing.supplier} onClose={closeEdit} dirty={unsavedEdit} notice={notice} tabs={[
      { id: "overview", label: "Overview", content: <form className="grid gap-4" onSubmit={e => { e.preventDefault(); void act(async () => { await api(`/rows/${editing.id}/edit`, { version: editing.version, data: draft, reason, target_id: target ? Number(target) : null, update_fields: updateFields }); setEditing(undefined); }, "Correction saved and validation refreshed"); }}>
        {editing.errors.length + editing.warnings.length > 0 && <div className="rounded-[8px] bg-[#fdf1e7] px-3 py-2.5 text-amber-800">{editing.errors.concat(editing.warnings).map((w,i) => <p key={i}>{w}</p>)}</div>}
        <div className="grid gap-3 sm:grid-cols-2">{options?.fields.map(field => <label key={field} className="grid content-end gap-1 text-[13px] text-stone">{field.charAt(0).toUpperCase() + field.slice(1).replaceAll("_"," ")}{field === "line" ? <select aria-label={`Edit ${field}`} disabled={editing.status === "Published"} className="field text-ink" value={String(draft[field] ?? "")} onChange={e => setDraft(d => ({ ...d,[field]: e.target.value }))}><option value="">Choose category</option>{options.categories.map(c => <option key={c}>{c}</option>)}</select> : <input aria-label={`Edit ${field}`} disabled={editing.status === "Published"} className="field text-ink" value={String(draft[field] ?? "")} onChange={e => setDraft(d => ({ ...d,[field]: e.target.value === "" ? null : e.target.value }))}/>}</label>)}</div>
        {editing.status !== "Published" && <><label className="grid gap-1 text-[13px] text-stone">Update target (existing catalog offer ID only)<input aria-label="Update target" type="number" min="1" className="field !w-44 text-ink" value={target} onChange={e => setTarget(e.target.value)}/></label>{target && <fieldset><legend className="mb-1 text-[13px] text-stone">Approve only these update fields</legend><div className="flex flex-wrap gap-3">{options?.fields.map(f => <label key={f} className="text-[13px]"><input type="checkbox" checked={updateFields.includes(f)} onChange={e => setUpdateFields(s => e.target.checked ? [...s,f] : s.filter(x => x !== f))}/> {f.replaceAll("_"," ")}</label>)}</div></fieldset>}<label className="grid gap-1 text-[13px] text-stone">Correction reason<textarea aria-label="Correction reason" required minLength={3} rows={2} className="field text-ink" value={reason} onChange={e => setReason(e.target.value)}/></label><button disabled={busy} className="btn btn-ink justify-self-start">Save correction</button></>}
      </form> },
      { id: "evidence", label: "Evidence", content: <><a className="btn btn-line justify-self-start" href={`${base}/imports/${editing.job_id}/source`}>Download original source</a><PanelSection title="Source"><DataRows value={readable(editing.source)}/></PanelSection><PanelSection title="Original values"><DataRows value={readable(editing.raw)}/></PanelSection></> },
      editing.matches.length > 0 && { id: "duplicates", label: "Duplicates", count: editing.matches.length, content: <DataRows value={readable(editing.matches)}/> },
    ]}/>}
    {jobDetail && <DetailPanel key={jobDetail.id} title={jobDetail.name} status={<Pill tone={jobDetail.status === "Failed" ? "bad" : "muted"}>{jobDetail.status}</Pill>} place={jobDetail.supplier} onClose={closeJob} dirty={Object.keys(mapping).length > 0} notice={notice}
      primary={running ? { label: "Cancel job", disabled: busy, onClick: () => jobAction({ action: "cancel" }, "Job cancelled") } : { label: "Retry parsing", disabled: busy, onClick: () => jobAction({ action: "retry" }, "Import requeued") }} tabs={[
      { id: "overview", label: "Overview", content: <>
        {jobDetail.error && <p className="rounded-[8px] bg-red-50 px-3 py-2.5 text-red-800">{jobDetail.error}</p>}
        <Facts rows={[["Rows extracted", jobDetail.parsed_count], ["Stage", jobDetail.stage], ["Supplier status", jobDetail.supplier_status], ["Identity evaluations", `${jobDetail.qualification_count ?? 0} linked`], ["Imported", fmtDate(jobDetail.created_at)]]}/>
        {jobDetail.warnings.length > 0 && <PanelSection title="Warnings">{jobDetail.warnings.map((w,i) => <p key={i}>{w.replace(/\{'worksheet': '([^']*)'\}/, "worksheet “$1”")}</p>)}</PanelSection>}
        <p className="text-stone">Catalog approval records source evidence. Buyer matching also requires independently reviewed supplier identity and fresh approved stock confirmation.</p>
        <div className="flex flex-wrap gap-x-4 gap-y-2"><Link href="/console/admin/agents/supplier-qualification" className="text-accent underline">Open supplier qualification</Link>{jobDetail.source_url ? <a href={jobDetail.source_url} target="_blank" rel="noreferrer" className="text-accent underline">Original catalog URL</a> : <a href={`${base}/imports/${jobDetail.id}/source`} className="text-accent underline">Download original file</a>}</div>
      </> },
      !running && { id: "mapping", label: "Column mapping", content: <form className="grid gap-3" onSubmit={e => { e.preventDefault(); jobAction({ action: "remap", mapping }, "Supplier mapping saved; parsing requeued"); }}><p className="text-stone">Map exact source header names to internal fields. Saved for this supplier.</p><div className="grid gap-2 sm:grid-cols-2"><input id="catalog-header" aria-label="Source column header" className="field" placeholder="Exact source column header"/><select aria-label="Internal mapping field" className="field" onChange={e => { const input = document.getElementById("catalog-header") as HTMLInputElement; if(input.value) setMapping(m => ({ ...m,[input.value]: e.target.value })); }}><option value="">Map to…</option>{options?.fields.concat("unit").map(f => <option key={f} value={f}>{f.replaceAll("_"," ")}</option>)}</select></div>{Object.keys(mapping).length > 0 && <Facts rows={Object.entries(mapping).map(([header, field]) => [header, field.replaceAll("_"," ")])}/>}<button className="btn btn-line justify-self-start" disabled={busy}>Save mapping and reparse</button></form> },
      { id: "history", label: "History", content: <HistoryList items={(jobDetail.history ?? []).map(h => ({ at: h.created_at, title: h.action, detail: detailRows(h.detail) }))}/> },
    ]}/>}
  </article>;
}
