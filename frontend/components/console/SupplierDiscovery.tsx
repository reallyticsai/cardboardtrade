"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { fmtDateTime, PageHead, Pager, Panel, Pill, Td, Th, LoadingSkeleton } from "./ui";
import DetailPanel, { ContactCard, DataRows, EvidenceList, type EvidenceFact, Facts, HistoryList, PanelSection, Tags } from "./DetailPanel";
import MoreMenu from "./MoreMenu";
import { firstValue } from "@/lib/trade/contact";
import { TabBar, useUrlTab } from "./Tabs";
import AgentConnectionBadge from "./AgentConnectionBadge";

type Match = { kind: string; id: number; name: string; reasons: string[] };
type Source = { id: number; source_type: string; url: string; enquiry_id: string | null; accessed_at: string; evidence: Record<string, unknown> };
type Lead = { id: number; company: string; city: string; country: string; products: string[]; email: string; phone: string; website: string; source_type: string; status: string; discovered_at: string; linked_vendor_id?: number | null; linked_lead_id?: number | null; duplicate_matches: Match[]; sources?: Source[]; history?: { id: number; actor?: string; action: string; detail: string; at: string }[]; research?: { id: number; url: string; status: string; detail?: string; accessed_at: string }[] };
type Job = { actor: string; finished_at: string | null; filters: Record<string, unknown>; diagnostics?: { public_sources: string[]; failures: number; provider: string | null; search_requests_reserved: number | null; queries: string[]; results_discovered: number; urls_crawled: number; candidate_outcomes: number; non_candidate_attempts: number; reasons: Record<string, number>; duration_seconds: number | null }; id: number; trigger_type: string; status: string; stage: string; created_at: string; found: number; duplicates: number; failed: number; skipped: number; error: string | null; search_results?: { id: number; provider: string; query: string; url: string; title: string; disposition: string }[]; attempts?: { id: number; url: string; status: string; detail: string; accessed_at: string }[] };
type JobSummary = { id: number; status: string; finished_at: string | null; found: number; duplicates: number; failed: number; skipped: number };
type Schedule = { runtime: string; next_execution_at: string | null; last_tick_at: string | null; enabled: boolean; can_execute?: boolean; saved_enabled?: boolean; saved_interval_seconds?: number; saved_next_run_at?: string | null; interval_seconds: number; filters: { product: string; city: string; keywords: string; mode?: "automatic" | "seeds" | null; rotation_enabled?: boolean }; rotation_enabled: boolean; next_criteria: { product: string; city: string; keywords: string }; status: string; blocked_reason: string | null; next_run_at: string | null; last_error: string | null; last_job: { id: number; status: string } | null };
type Summary = { agent_status: "Running" | "Ready" | "Paused" | "Error"; total: number; web_discoveries: number; website_submissions: number; pending_review: number; duplicates: number; completed_jobs: number; failed_jobs: number; last_completed_research: string | null; last_completed_job?: JobSummary | null; last_discovery_with_new_suppliers: string | null; last_discovery_with_new_suppliers_job_id: number | null; search_usage: { used: number; limit: number; reserved: number; cache_seconds: number; paused_reason: string | null; cycle_renewal: string | null; account: { account_status: string; searches_per_month: number; plan_renewal_date: string | null; plan_searches_left: number; total_searches_left: number; checked_at: string } | null }; active: boolean; latest_job: Job | null; schedule: Schedule; provider_check: { status: string; checked_at: string | null; error: string | null; result_count?: number }; configuration: { seed_urls: string[]; allowed_domains: string[]; search_provider: string; search_configured: boolean; schedule_seconds: number; automatic_ready: boolean; source_policy: string; setup_errors: string[] } };

type ResearchInput = { product: string; city: string; keywords: string; mode: "automatic" | "manual" | "seeds"; seed_urls: string[]; source_permission_confirmed: boolean };
type Preview = { provider: string; query: string | null; estimated_queries: number; cache: string; blocked_reason: string | null; urls: string[]; source_policy: string; scheduler_runtime: string; usage: Summary["search_usage"] };

class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
async function api<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/console/discovery/${path}`, { cache: "no-store", signal: AbortSignal.timeout(20000), ...(body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  } catch { throw new ApiError("Cannot reach Supplier Discovery. Check that the web app and the backend service are running, then retry.", 503); }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(typeof data?.detail === "string" ? data.detail : `Supplier Discovery request failed (HTTP ${response.status}). Check the service and research inputs, then Retry.`, response.status);
  if (!data) throw new ApiError("Supplier Discovery returned an invalid response. Restart the backend and Retry.", 503);
  return data;
}
function Reference({ url, children }: { url: string; children?: React.ReactNode }) {
  return /^https?:\/\//i.test(url) ? <a className="break-all text-accent hover:underline" href={url} target="_blank" rel="noopener noreferrer">{children ?? url}</a> : <span>{children ?? (url || "Not provided")}</span>;
}
const timestamp = (value: string | null) => value ? new Date(value).toLocaleString("en-GB", { timeZone: "Asia/Karachi" }) + " PKT" : "No research yet";

const LABELS: Record<string, string> = { company: "Company", city: "City", country: "Country", email: "Email", phone: "Phone", product: "Product", products: "Product", page_title: "Page title" };
type Snippet = { field?: string; field_value: string; quote: string };

/** One row per fact. Records saved before snippets had a field name are matched by their value. */
function sourceFacts(source: Source): EvidenceFact[] {
  const { evidence } = source, snippets = Array.isArray(evidence.snippets) ? evidence.snippets as Snippet[] : [];
  const fields = (evidence.fields && typeof evidence.fields === "object" ? evidence.fields : {}) as Record<string, unknown>;
  const all = (key: string) => (Array.isArray(fields[key]) ? fields[key] as unknown[] : [fields[key]]).map(firstValue).filter(Boolean);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const origin = { url: source.url, source: source.source_type, at: source.accessed_at };
  const facts = snippets.map((snippet) => {
    const text = firstValue(snippet.field_value), quote = snippet.quote ?? "", at = quote.toLowerCase().indexOf(text.toLowerCase());
    if (text === "manufacturer capability") return { ...origin, label: "Says it makes packaging", quote };
    const key = snippet.field ?? Object.keys(LABELS).find((name) => all(name).some((value) => same(value, text))) ?? (same(text, "Pakistan") ? "country" : "");
    // The words as the website wrote them, so they can be marked in the quote.
    return { ...origin, label: LABELS[key] ?? "Other", value: at < 0 ? text : quote.slice(at, at + text.length), quote };
  });
  const missing = Object.keys(LABELS).filter((key) => key !== "product").flatMap((key) => all(key)
    .filter((value) => !facts.some((fact) => fact.label === LABELS[key] && "value" in fact && same(fact.value ?? "", value)))
    .map((value) => ({ ...origin, label: LABELS[key], value })));
  return [...facts, ...missing];
}

function SourceEvidence({ sources }: { sources: Source[] }) {
  const found = sources.filter((source) => Array.isArray(source.evidence.snippets));
  return <>
    {(!!found.length || !sources.length) && <EvidenceList facts={found.flatMap(sourceFacts)} />}
    {sources.map((source) => {
      const files = Array.isArray(source.evidence.attachments) ? source.evidence.attachments.filter((file): file is string => typeof file === "string") : [];
      const form = !found.includes(source);
      if (!form && !files.length && !source.enquiry_id) return null;
      return <PanelSection key={source.id} title={`${source.source_type} · ${fmtDateTime(source.accessed_at)}`}>
        {source.enquiry_id && <p>Original form: <Link href="/console/enquiries" className="text-accent hover:underline">{source.enquiry_id}</Link></p>}
        {form && source.url && <Reference url={source.url} />}
        {form && <DataRows value={source.evidence} skip={["attachments"]} />}
        {!!files.length && <ul className="grid gap-1">{files.map((file) => <li key={file}><a className="text-accent hover:underline" href={`/api/console/files/${file.split("/").map(encodeURIComponent).join("/")}`} target="_blank" rel="noopener noreferrer">Attachment: {file.split("/").pop()}</a></li>)}</ul>}
      </PanelSection>;
    })}
  </>;
}

/** A saved review is stored as JSON. Show its note and links as words. */
function HistoryDetail({ text }: { text: string }) {
  const page = /^web:(https?:.*):[0-9a-f]{40,}$/.exec(text)?.[1];
  if (page) return <Reference url={page} />;
  let data: unknown;
  try { data = JSON.parse(text); } catch { return text; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return <DataRows value={data} />;
  const rows = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== null && value !== ""));
  return <DataRows value={rows} />;
}

function PanelNotice({ error, notice }: { error: string; notice: string }) {
  if (error) return <p role="alert" className="mb-3 rounded-[8px] bg-[#fbe6e1] px-3 py-2 text-[#a12d16]">{error}</p>;
  return notice ? <p role="status" className="mb-3 rounded-[8px] bg-[#e6f2ea] px-3 py-2 text-[#1f6b3a]">{notice}</p> : null;
}
const statusPill = (status: string) => <Pill tone={({ Reviewed: "good", Completed: "good", Successful: "good", "Pending Review": "warn", Duplicate: "muted", Dismissed: "muted", Failed: "bad" } as Record<string, string>)[status] ?? "info"}>{status}</Pill>;

export default function SupplierDiscovery() {
  const initialized = useRef(false);
  const refreshSequence = useRef(0);
  const [preview, setPreview] = useState<{ input: ResearchInput; result: Preview } | null>(null);
  const [tab, setTab] = useUrlTab(["Suppliers", "History"], "Suppliers");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [detail, setDetail] = useState<Lead | null>(null);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState({ q: "", product: "", city: "", status: "" });
  const [research, setResearch] = useState({ product: "", city: "", keywords: "" });
  const [sourceUrl, setSourceUrl] = useState("");
  const [researchMode, setResearchMode] = useState<"automatic" | "manual" | "seeds">("automatic");
  const [scheduleDraft, setScheduleDraft] = useState<Pick<Schedule, "enabled" | "interval_seconds" | "filters">>({ enabled: false, interval_seconds: 3600, filters: { product: "", city: "", keywords: "", mode: "seeds" as "automatic" | "seeds" | null | undefined } });
  const [scheduleDirty, setScheduleDirty] = useState(false);
  const [permission, setPermission] = useState(false);
  const [reviewNote, setReviewNote] = useState("");

  const refresh = useCallback(async () => {
    const sequence = ++refreshSequence.current;
    try {
      const query = new URLSearchParams({ ...filters, page: String(page) });
      const [s, l, j] = await Promise.all([api<Summary>("summary"), api<{ items: Lead[]; total: number }>(`leads?${query}`), api<{ items: Job[] }>("jobs")]);
      if (sequence !== refreshSequence.current) return;
      if (!s.schedule || !s.provider_check || !s.search_usage || !Array.isArray(s.configuration?.setup_errors)) throw new ApiError("The discovery backend is outdated. Restart backend/.venv/Scripts/python.exe backend/run.py to load automatic search and scheduling.", 503);
      if (!initialized.current) {
        initialized.current = true;
        setResearch({ product: s.schedule.filters.product || "", city: s.schedule.filters.city || "", keywords: s.schedule.filters.keywords || "" });
        setResearchMode(s.configuration.automatic_ready ? "automatic" : "seeds");
      }
      // Search may become ready while the page is open; do not stay on seed websites that do not exist.
      if (s.configuration.automatic_ready && !s.configuration.seed_urls.length) setResearchMode((mode) => mode === "seeds" ? "automatic" : mode);
      setSummary(s); setLeads(l.items); setTotal(l.total); setJobs(j.items); setLoadError("");
      setJob((current) => current ? { ...current, ...(j.items.find((entry) => entry.id === current.id) ?? {}) } : current);
    } catch (err) { if (sequence !== refreshSequence.current) return; setLoadError(err instanceof Error ? err.message : "Unable to load discovery"); }
    finally { if (sequence === refreshSequence.current) setLoading(false); }
  }, [filters, page]);
  useEffect(() => { void refresh(); const interval = setInterval(() => { void refresh(); }, 5000); return () => clearInterval(interval); }, [refresh]);

  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "Action failed"); }
    finally { setBusy(false); }
  }
  async function review(action: string, match?: Match) {
    if (!detail) return;
    await perform(async () => {
      await api(`leads/${detail.id}/review`, { action, note: reviewNote, ...(match ? { [match.kind === "vendor" ? "linked_vendor_id" : "linked_lead_id"]: match.id } : {}) });
      setDetail(await api<Lead>(`leads/${detail.id}`)); setReviewNote(""); setNotice("Review saved. Supplier verification remains separate.");
    });
  }

  const validUrl = (() => { try { const url = new URL(sourceUrl.trim()); return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password; } catch { return false; } })();
  const hasCriteria = Object.values(research).some((value) => value.trim());
  const sourceReady = researchMode === "automatic" ? !!summary?.configuration.automatic_ready : researchMode === "manual" ? validUrl && permission : !!summary?.configuration.seed_urls.length;
  // With nothing typed in, Run Now starts the automation itself instead of waiting for its next time.
  const runsAutomation = researchMode === "automatic" && !hasCriteria;
  const canRun = !!summary && !loadError && !busy && !summary.active && sourceReady && (!runsAutomation || !!summary.schedule.can_execute);
  const disabledReason = busy ? "Another action is in progress." : summary?.active ? "A research job is already running." : !summary || loadError ? "Connect to the discovery backend first." : researchMode === "automatic" && !summary.configuration.automatic_ready ? "Search provider not configured. Add backend credentials, or select Manual website." : researchMode === "manual" && !validUrl ? "Enter a valid public HTTP(S) supplier website." : researchMode === "manual" && !permission ? "Confirm permission to research the website." : researchMode === "seeds" && !summary.configuration.seed_urls.length ? "No permitted seed URLs are configured." : runsAutomation && !summary.schedule.can_execute ? (summary.schedule.enabled ? summary.schedule.blocked_reason || "Automation cannot run right now." : "Resume the automation, or enter a product, city or keywords in Settings.") : "";
  const displayedSchedule = scheduleDirty ? scheduleDraft : summary?.schedule ?? scheduleDraft;
  async function retry() { setLoading(true); setError(""); await refresh(); }

  return <article data-testid="agent-dashboard" data-agent-id="supplier-discovery">
    <PageHead title="Supplier Discovery" sub="Find suppliers, review the evidence and build your pipeline."><AgentConnectionBadge endpoint="/api/console/discovery/summary" />
      {summary?.active && summary.latest_job && <button className="btn" disabled={busy} onClick={() => void perform(async () => { await api(`jobs/${summary.latest_job!.id}/cancel`, {}); setNotice("Job cancelled. Saved evidence remains available; no automatic retry."); })}>Cancel Job</button>}
      <button className="btn btn-ink" disabled={!canRun} title={disabledReason} onClick={() => void perform(async () => {
      if (runsAutomation) {
        await api("schedule/run-now", {});
        setPreview(null);
        setNotice("Automation is starting now. It uses at most one search. New suppliers appear below in a minute or two.");
        return;
      }
      const input = { ...research, mode: researchMode, seed_urls: researchMode === "manual" ? [sourceUrl.trim()] : [], source_permission_confirmed: researchMode === "manual" && permission };
      setPreview({ input, result: await api<Preview>("jobs/preview", input) });
    })}>Run Now</button>
      <MoreMenu items={[
        { label: settingsOpen ? "Hide settings" : "Settings", onSelect: () => setSettingsOpen(!settingsOpen) },
        summary?.schedule.enabled
          ? { label: "Pause Automation", disabled: busy, onSelect: () => void perform(async () => { await api("schedule/pause", {}); setNotice("Schedule paused. No future runs will start. Use Cancel Job to stop current research."); }) }
          : { label: "Resume Automation", disabled: busy || !summary || !(summary.configuration.automatic_ready || summary.configuration.seed_urls.length), onSelect: () => void perform(async () => { await api("schedule/resume", {}); setNotice("Schedule enabled. See Settings for the saved due time and scheduler runtime."); }) },
      ]} />
    </PageHead>
    {disabledReason && !summary?.active && <p className="mb-4 text-[13px] text-stone">{disabledReason} Open More, then Settings, to set up research.</p>}
    {preview && <section aria-label="Research preview" className="mb-5 rounded-[8px] border border-line bg-paper p-4 text-sm">
      <h2 className="font-semibold">Confirm manual research</h2>
      <p>{preview.result.provider} &middot; {preview.result.source_policy}</p>
      <p>Criteria: {[preview.input.product, preview.input.city, preview.input.keywords].filter(Boolean).join(" / ") || "All configured sources"}</p>
      {preview.result.query && <p>Query: {preview.result.query}</p>}
      {preview.result.urls.map((url, index) => <p key={index}><Reference url={url} /></p>)}
      <p>Estimated provider searches: {preview.result.estimated_queries} &middot; {preview.result.cache}</p>
      <p>{preview.result.estimated_queries ? "An uncached request may use one SerpApi search credit." : "No new search credit estimated."} Last confirmed provider allowance: {preview.result.usage.account ? `${preview.result.usage.account.total_searches_left} at ${timestamp(preview.result.usage.account.checked_at)}` : "No saved account snapshot"}.</p>
      <p>Application budget remaining: {Math.max(0, preview.result.usage.limit - preview.result.usage.used)} &middot; Scheduler: {preview.result.scheduler_runtime}</p>
      {preview.result.blocked_reason && <p role="alert">{preview.result.blocked_reason}</p>}
      <div className="mt-3 flex flex-wrap gap-3">
        <button className="btn btn-ink" disabled={busy || !!loadError || !!summary?.active || !!preview.result.blocked_reason} onClick={() => void perform(async () => {
          const result = await api<{ id: number }>("jobs", { ...preview.input, external_search_confirmed: true });
          setPreview(null);
          setNotice(`Research job #${result.id} started.`);
        })}>Confirm and start research</button>
        <button className="btn btn-line" onClick={() => setPreview(null)}>Cancel preview</button>
      </div>
    </section>}
    {loading && <LoadingSkeleton label="Loading discovery records…" />}
    {!detail && !job && (error || loadError) && <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm">{error || loadError}<button disabled={loading} onClick={() => void retry()} className="ml-3 underline">Retry</button></div>}
    {!detail && !job && notice && <p role="status" className="mt-3 text-sm text-green-800">{notice}</p>}
    {summary && !summary.configuration.automatic_ready && <p className="mt-4 text-xs text-stone">Search provider not configured. Permitted seed research and manual websites remain available.</p>}
    {summary && <>
      <p className="mt-4 text-xs text-stone">Application search budget this billing cycle: {summary.search_usage.used} / {summary.search_usage.limit} used. {Math.max(0, summary.search_usage.limit - summary.search_usage.used)} remaining. Provider reserve: {summary.search_usage.reserved} searches.</p>
      {summary.search_usage.account && <p className="mt-1 text-xs text-stone">Last confirmed SerpApi quota: {Math.min(summary.search_usage.account.plan_searches_left, summary.search_usage.account.total_searches_left)} searches at {timestamp(summary.search_usage.account.checked_at)}. Renewal: {summary.search_usage.account.plan_renewal_date ?? "Unconfirmed"}.</p>}
      {summary.latest_job && <div role="status" className="mt-4 rounded-[8px] border border-line bg-paper px-4 py-3 text-sm">
        <p><b className="font-medium">Latest job #{summary.latest_job.id}</b>: {summary.latest_job.status} &middot; {summary.latest_job.stage}{!["Running", "Queued"].includes(summary.latest_job.status) && <span> &middot; New {summary.latest_job.found} &middot; Duplicates {summary.latest_job.duplicates} &middot; Failed {summary.latest_job.failed} &middot; Skipped {summary.latest_job.skipped}</span>}</p>
        {summary.latest_job.error && <p className="mt-1 text-red-800">{summary.latest_job.error}</p>}
        {summary.latest_job.skipped > 0 && summary.latest_job.diagnostics?.reasons && <p className="mt-1 text-[13px] text-stone">Why skipped: {Object.entries(summary.latest_job.diagnostics.reasons).map(([reason, count]) => `${reason}: ${count}`).join(" · ")}{summary.latest_job.found === 0 && summary.latest_job.duplicates === 0 && ". This run stored no new suppliers and linked no duplicates."}</p>}
      </div>}
      {summary.search_usage.paused_reason && <p role="status" className="mt-3 rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm">{summary.search_usage.paused_reason}</p>}
      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-[8px] border border-line bg-paper p-4">
          <dt className="text-xs text-stone">Last completed research</dt>
          <dd className="mt-2 break-words text-base font-medium tabular-nums">
            {summary.last_completed_job ? `Job #${summary.last_completed_job.id}` : "None"}
            <span className="block text-xs font-normal text-stone">{timestamp(summary.last_completed_research)}</span>
          </dd>
        </div>
        <div className="rounded-[8px] border border-line bg-paper p-4">
          <dt className="text-xs text-stone">Last discovery with new suppliers</dt>
          <dd className="mt-2 break-words text-base font-medium tabular-nums">
            {summary.last_discovery_with_new_suppliers_job_id ? `Job #${summary.last_discovery_with_new_suppliers_job_id}` : "None"}
            <span className="block text-xs font-normal text-stone">{timestamp(summary.last_discovery_with_new_suppliers)}</span>
          </dd>
        </div>
        <div className="rounded-[8px] border border-line bg-paper p-4">
          <dt className="text-xs text-stone">Saved recurring schedule</dt>
          <dd className="mt-2 break-words text-base font-medium tabular-nums">
            {summary.schedule.enabled ? "Enabled" : "Disabled"}
            <span className="block text-xs font-normal text-stone">
              {Math.round(summary.schedule.interval_seconds / 3600)}h interval ({summary.schedule.interval_seconds / 60}m)
            </span>
          </dd>
        </div>
        <div className="rounded-[8px] border border-line bg-paper p-4">
          <dt className="text-xs text-stone">Scheduler runtime</dt>
          <dd className="mt-2 break-words text-base font-medium">
            {summary.schedule.runtime}
            <span className="block text-xs font-normal text-stone">
              {summary.schedule.can_execute ? "Worker can execute" : "Worker suspended (no auto-run)"}
            </span>
          </dd>
        </div>
        <div className="rounded-[8px] border border-line bg-paper p-4">
          <dt className="text-xs text-stone">Saved next due</dt>
          <dd className="mt-2 break-words text-base font-medium tabular-nums">
            {summary.schedule.next_run_at ? timestamp(summary.schedule.next_run_at) : "Not scheduled"}
            <span className="block text-xs font-normal text-stone">
              {summary.schedule.next_execution_at ? `Next execution: ${timestamp(summary.schedule.next_execution_at)}` : "No execution scheduled"}
            </span>
          </dd>
        </div>
      </dl>
    </>}
    <section id="discovery-settings" aria-label="Discovery settings" hidden={!settingsOpen} className="mt-5 rounded-[8px] border border-line bg-paper p-4">
    <h2 className="font-semibold">Research settings</h2>
    {summary && <>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section aria-label="DuckDuckGo search" className="rounded border border-line p-4 text-sm">
          <h4 className="font-semibold">DuckDuckGo search</h4>
          <p className="mt-2">{"DuckDuckGo organic results via SerpApi"} &middot; {summary.configuration.automatic_ready ? "Credentials configured" : "Search provider not configured"}</p>
          <p className="mt-2 text-xs text-stone">Scheduled seed research and manual website research remain available without a search key. Add SERPAPI_API_KEY to backend/.env locally; a new key is detected automatically. Never enter it in this dashboard.</p>
          <p className="mt-2 text-xs">Source policy: {summary.configuration.source_policy === "public" ? "Public search results, subject to robots and access restrictions" : "Configured permitted domains only"}. {summary.configuration.allowed_domains.length} listed domains; {summary.configuration.seed_urls.length} permitted seeds.</p>
          {summary.configuration.setup_errors.map((message) => <p key={message} className="mt-2 text-xs text-stone">{message}</p>)}
          <p className="mt-2 text-xs">Last account check: {summary.search_usage.account?.checked_at ? timestamp(summary.search_usage.account.checked_at) : "Not checked"}</p>
          {summary.search_usage.account && <p className="mt-2 text-xs">Remaining SerpApi allowance: {Math.min(summary.search_usage.account.plan_searches_left, summary.search_usage.account.total_searches_left)} searches at the last free account check. No search credits are used to check the account.</p>}
          {summary.search_usage.account && <dl className="mt-3 grid grid-cols-2 gap-3 text-xs"><div><dt className="text-stone">Subscription</dt><dd className="mt-1">{summary.search_usage.account.account_status}</dd></div><div><dt className="text-stone">Monthly allowance</dt><dd className="mt-1">{summary.search_usage.account.searches_per_month}</dd></div><div><dt className="text-stone">Provider renewal date</dt><dd className="mt-1">{summary.search_usage.account.plan_renewal_date || "Not supplied by provider"}</dd></div><div><dt className="text-stone">Local budget renewal</dt><dd className="mt-1">Only after provider confirmation</dd></div></dl>}
          {summary.provider_check.error && <p className="mt-2 text-xs text-red-800">{summary.provider_check.error}</p>}
          <button type="button" disabled={busy || !summary.configuration.search_configured} className="btn mt-3" onClick={() => void perform(async () => { await api("provider/check", research); setNotice("SerpApi account checked. No search credits used. Run Now searches DuckDuckGo organic results."); })}>Check account (free)</button>
        </section>
        <section aria-label="Recurring discovery" className="rounded border border-line p-4 text-sm">
          <h4 className="font-semibold">Recurring discovery</h4>
          <p className="mt-2">Saved schedule: {summary.schedule.enabled ? "Enabled" : "Disabled"} ({Math.round(summary.schedule.interval_seconds / 3600)}h interval) &middot; Runtime: {summary.schedule.runtime} &middot; Saved next due: {summary.schedule.next_run_at ? timestamp(summary.schedule.next_run_at) : "Not scheduled"}</p>
          <p className="mt-1 text-xs text-stone">Can execute automatically now: {summary.schedule.can_execute ? "Yes (worker active)" : `No (${summary.schedule.blocked_reason || `scheduler runtime: ${summary.schedule.runtime}`})`}</p>
          {summary.schedule.blocked_reason && <p className="mt-2 text-xs text-red-800">{summary.schedule.blocked_reason}</p>}
          {summary.schedule.last_error && <p className="mt-2 text-xs text-red-800">Last scheduler error: {summary.schedule.last_error}</p>}
          {summary.schedule.last_job && <p className="mt-2 text-xs">Last scheduled job #{summary.schedule.last_job.id}: {summary.schedule.last_job.status}</p>}
          {summary.schedule.rotation_enabled && <p className="mt-2 text-xs text-stone">Rotates every {summary.schedule.interval_seconds / 60} minutes. Next: {summary.schedule.next_criteria.product} &middot; {summary.schedule.next_criteria.city || "Pakistan"} &middot; {summary.schedule.next_criteria.keywords}. Existing suppliers are rechecked after seven days where permitted.</p>}
          <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void perform(async () => { await api("schedule", { enabled: displayedSchedule.enabled, interval_seconds: displayedSchedule.interval_seconds, filters: displayedSchedule.filters }); setScheduleDirty(false); setNotice("Recurring discovery settings saved."); }); }}>
            <label className="flex items-center gap-2 text-xs sm:col-span-2"><input type="checkbox" checked={!!displayedSchedule.filters.rotation_enabled} onChange={(e) => { setScheduleDraft({ ...displayedSchedule, filters: { ...displayedSchedule.filters, mode: e.target.checked ? "automatic" : displayedSchedule.filters.mode, rotation_enabled: e.target.checked } }); setScheduleDirty(true); }} />Rotate cities, categories and keywords</label>
            <label className="text-xs">Scheduled method<select aria-label="Scheduled method" disabled={!!displayedSchedule.filters.rotation_enabled} className="field mt-1" value={displayedSchedule.filters.mode || (summary.configuration.automatic_ready ? "automatic" : "seeds")} onChange={(e) => { setScheduleDraft({ ...displayedSchedule, filters: { ...displayedSchedule.filters, mode: e.target.value as "automatic" | "seeds" } }); setScheduleDirty(true); }}><option value="seeds">Permitted seed websites</option><option value="automatic">DuckDuckGo via SerpApi</option></select></label>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={displayedSchedule.enabled} onChange={(e) => { setScheduleDraft({ ...displayedSchedule, enabled: e.target.checked }); setScheduleDirty(true); }} />Enable recurring research</label>
            <label className="text-xs">Interval (minutes)<input type="number" min={1} max={43200} required className="field mt-1" value={displayedSchedule.interval_seconds / 60} onChange={(e) => { setScheduleDraft({ ...displayedSchedule, interval_seconds: Math.max(60, Math.round(Number(e.target.value) * 60)) }); setScheduleDirty(true); }} /></label>
            {(["product", "city", "keywords"] as const).map((field) => <label className="text-xs" key={field}>Scheduled {field}<input className="field mt-1" disabled={!!displayedSchedule.filters.rotation_enabled} value={displayedSchedule.filters[field] ?? ""} onChange={(e) => { setScheduleDraft({ ...displayedSchedule, filters: { ...displayedSchedule.filters, [field]: e.target.value } }); setScheduleDirty(true); }} /></label>)}
            <button disabled={busy || (displayedSchedule.enabled && !(summary.configuration.automatic_ready || summary.configuration.seed_urls.length))} className="btn btn-line self-end disabled:opacity-50">Save schedule</button>
            <p className="text-xs leading-5 text-stone sm:col-span-2">Rotating automation uses the saved interval and rotation criteria. Run Now always uses your manual research settings. Only one research job runs at a time; repeated results link existing leads. Enabling requires a configured search provider or permitted backend seeds.</p>
          </form>
        </section>
      </div>
    </>}
    <div className="mt-5 grid gap-3 border-t border-line pt-5 md:grid-cols-3">
      <label className="text-xs md:col-span-3">Research mode<select aria-label="Research mode" className="field mt-1 max-w-sm" value={researchMode} onChange={(e) => setResearchMode(e.target.value as "automatic" | "manual" | "seeds")}><option value="automatic">DuckDuckGo search by product, city and keywords</option><option value="manual">Manual website research</option><option value="seeds">Configured permitted seeds</option></select></label>
      {(["product", "city", "keywords"] as const).map((field) => <label key={field} className="text-xs capitalize">Research {field}<input className="field mt-1" value={research[field]} onChange={(e) => setResearch({ ...research, [field]: e.target.value })} /></label>)}
      <label className="text-xs md:col-span-3">Public supplier website (manual research only)<input type="url" placeholder="https://www.cbi.com.pk/" className="field mt-1" value={sourceUrl} onChange={(e) => { setSourceUrl(e.target.value); setPermission(false); if (e.target.value.trim()) setResearchMode("manual"); }} /></label>
      {researchMode === "manual" && <label className="flex items-start gap-2 text-xs md:col-span-3"><input type="checkbox" checked={permission} onChange={(e) => setPermission(e.target.checked)} />I have permission to research this public website and have checked its terms.</label>}
      <p id="discovery-requirements" className="text-xs leading-5 text-stone md:col-span-3">{disabledReason || (researchMode === "automatic" ? "Ready for automatic search. No supplier URL is needed. Search results are validated and crawled under the configured source policy." : "Ready to research the selected permitted sources.")} City is optional. Discovery never approves a vendor.</p>
    </div>
    </section>
    <div className="mt-6"><TabBar label="Discovery views" tabs={["Suppliers", "History"]} active={tab} onChange={setTab} panelId={`discovery-${tab}`} /></div>
    <section id="discovery-Suppliers" hidden={tab !== "Suppliers"}>
    <div className="grid gap-3 md:grid-cols-4">{(["q", "city", "product"] as const).map((field) => <label key={field} className="text-xs">{field === "q" ? "Search suppliers" : `Filter ${field}`}<input className="field mt-1" value={filters[field]} onChange={(e) => { setPage(1); setFilters({ ...filters, [field]: e.target.value }); }} /></label>)}<label className="text-xs">Review status<select className="field mt-1" value={filters.status} onChange={(e) => { setPage(1); setFilters({ ...filters, status: e.target.value }); }}><option value="">All statuses</option>{["Pending Review", "Reviewed", "Dismissed", "Duplicate"].map((s) => <option key={s}>{s}</option>)}</select></label></div>
    {!loading && !loadError && !leads.length && <p className="my-6 text-sm text-stone">No supplier leads match. Run permitted research or submit the website’s I want to sell form.</p>}
    {!!leads.length && <Panel className="mt-4 overflow-x-auto"><table className="w-full"><thead><tr>{["Company", "City", "Products", "Source", "Status"].map((name) => <Th key={name}>{name}</Th>)}</tr></thead><tbody>{leads.map((lead) => <tr key={lead.id} className="hover:bg-bone/40">
      <Td className="min-w-44 whitespace-normal!"><button className="text-left font-medium text-ink hover:text-accent hover:underline" onClick={() => void perform(async () => { setDetail(await api<Lead>(`leads/${lead.id}`)); setReviewNote(""); })}>{lead.company}</button></Td>
      <Td>{lead.city || "Not provided"}</Td>
      <Td className="min-w-44 whitespace-normal! text-stone">{lead.products.join(", ") || "Not provided"}</Td>
      <Td>{lead.source_type}</Td>
      <Td>{statusPill(lead.status)}</Td>
    </tr>)}</tbody></table></Panel>}
    {summary && <Pager page={page} total={total} unit="leads" onPage={setPage} />}
    </section>
    {detail && <DetailPanel key={detail.id} title={detail.company} status={statusPill(detail.status)} place={[detail.city, detail.country].filter(Boolean).join(", ") || "Place not provided"} onClose={() => { setDetail(null); setReviewNote(""); setError(""); setNotice(""); }}
      card={<ContactCard email={detail.email} phone={detail.phone} website={detail.website} />}
      notice={(error || notice) && <PanelNotice error={error} notice={notice} />}
      tabs={[
        { id: "overview", label: "Overview", content: <>
          <PanelSection title="Products"><Tags items={detail.products} /></PanelSection>
          <Facts rows={[
            ["Source", detail.source_type],
            ["First found", fmtDateTime(detail.discovered_at)],
            !!detail.linked_vendor_id && ["Linked supplier", <Link key="vendor" className="text-accent hover:underline" href={`/console/vendors/${detail.linked_vendor_id}`}>Supplier #{detail.linked_vendor_id}</Link>],
            !!detail.linked_lead_id && ["Duplicate of", `Lead #${detail.linked_lead_id}`],
          ]} />
        </> },
        { id: "evidence", label: "Evidence", content: <SourceEvidence sources={detail.sources ?? []} /> },
        { id: "duplicates", label: "Duplicates", count: detail.duplicate_matches.length, content: detail.duplicate_matches.length
          ? <ul className="grid">{detail.duplicate_matches.map((match) => <li key={`${match.kind}-${match.id}`} className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 py-3 first:pt-0 last:border-0">
            <div className="min-w-0"><p className="font-medium [overflow-wrap:anywhere]">{match.name}</p><p className="text-[13px] text-stone">{match.kind === "vendor" ? "Supplier" : "Lead"} #{match.id} · Same {match.reasons.join(", ")}</p></div>
            <button type="button" disabled={busy} className="btn" onClick={() => void review(match.kind === "vendor" ? "review" : "duplicate", match)}>{match.kind === "vendor" ? "Link supplier for qualification" : "Link duplicate"}</button>
          </li>)}</ul>
          : <p className="text-stone">No matching leads or suppliers.</p> },
        { id: "history", label: "History", content: <HistoryList items={[
          ...(detail.history ?? []).map((entry) => ({ at: entry.at, title: entry.action, by: entry.actor, detail: entry.detail && <HistoryDetail text={entry.detail} /> })),
          ...(detail.research ?? []).map((entry) => ({ at: entry.accessed_at, title: `Website check: ${entry.status}`, detail: <>{entry.url && <Reference url={entry.url} />}{entry.detail && <p>{entry.detail}</p>}</> })),
        ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))} /> },
      ]}
      note={{ value: reviewNote, onChange: setReviewNote, placeholder: "Optional", disabled: busy }}
      primary={{ label: "Approve for qualification", disabled: busy, onClick: () => void review("review") }}
      secondary={{ label: "Dismiss", disabled: busy, onClick: () => void review("dismiss") }}
      more={[
        { label: "Return to pending", disabled: busy, onSelect: () => void review("reopen") },
        detail.status !== "Dismissed" && detail.status !== "Duplicate" && { label: "Open supplier onboarding", href: `/console/verification/suppliers?lead=${detail.id}` },
        /^https?:\/\//i.test(detail.website) && { label: "Open website", href: detail.website, external: true },
      ]} />}
    <section id="discovery-History" hidden={tab !== "History"}>
      {!loading && !loadError && !jobs.length && <p className="text-sm text-stone">No research jobs yet.</p>}
      {!!jobs.length && <Panel className="overflow-x-auto"><table className="w-full"><thead><tr>{["Job", "Started", "Status", "New", "Duplicates", "Failed", "Skipped"].map((name) => <Th key={name}>{name}</Th>)}</tr></thead><tbody>{jobs.map((entry) => <tr key={entry.id} className="hover:bg-bone/40">
        <Td><button className="font-medium hover:text-accent hover:underline" onClick={() => void perform(async () => setJob(await api<Job>(`jobs/${entry.id}`)))}>View job #{entry.id}</button><span className="block text-[12px] text-stone">{entry.trigger_type}</span></Td>
        <Td>{fmtDateTime(entry.created_at)}</Td>
        <Td className="min-w-44 whitespace-normal!">{statusPill(entry.status)}{entry.stage !== entry.status && <span className="ml-2 text-stone">{entry.stage}</span>}{entry.error && <p className="mt-1 text-red-800">{entry.error}</p>}</Td>
        {[entry.found, entry.duplicates, entry.failed, entry.skipped].map((count, index) => <Td key={index} className="tabular-nums">{count}</Td>)}
      </tr>)}</tbody></table></Panel>}
    </section>
    {job && <DetailPanel key={`job-${job.id}`} title={`Job #${job.id}`} status={statusPill(job.status)} place={`${job.trigger_type} · ${fmtDateTime(job.created_at)}`} onClose={() => { setJob(null); setError(""); setNotice(""); }}
      notice={(error || job.error) && <PanelNotice error={error || job.error || ""} notice="" />}
      tabs={[
        { id: "overview", label: "Overview", content: <>
          <Facts rows={[
            ["New suppliers", job.found], ["Duplicates", job.duplicates], ["Failed", job.failed], ["Skipped", job.skipped],
            ["Stage", job.stage], ["Started by", job.actor], ["Finished", job.finished_at ? fmtDateTime(job.finished_at) : "Not finished"],
            ["Searched for", [job.filters?.product, job.filters?.city, job.filters?.keywords].filter(Boolean).map(String).join(" / ") || "No saved criteria"],
          ]} />
          {job.skipped > 0 && !!job.diagnostics?.reasons && <PanelSection title="Why skipped"><Facts rows={Object.entries(job.diagnostics.reasons).map(([reason, count]) => [reason, count])} /></PanelSection>}
        </> },
        { id: "results", label: "Search results", count: job.search_results?.length, content: job.search_results?.length
          ? <ul className="grid">{job.search_results.map((result) => <li key={result.id} className="grid gap-0.5 border-b border-line/70 py-3 first:pt-0 last:border-0"><Reference url={result.url}>{result.title || result.url}</Reference><p>{result.disposition}</p><p className="text-[13px] text-stone">{result.provider}: {result.query}</p></li>)}</ul>
          : <p className="text-stone">No search results were saved.</p> },
        { id: "attempts", label: "Websites checked", count: job.attempts?.length, content: <>
          {job.attempts?.length
            ? <ul className="grid">{job.attempts.map((entry) => <li key={entry.id} className="grid gap-1 border-b border-line/70 py-3 first:pt-0 last:border-0"><div className="flex items-center justify-between gap-3">{statusPill(entry.status)}<span className="text-[13px] text-stone">{fmtDateTime(entry.accessed_at)}</span></div>{entry.url ? <Reference url={entry.url} /> : <p className="text-stone">About the whole job</p>}<p>{entry.detail}</p></li>)}</ul>
            : <p className="text-stone">No websites were checked.</p>}
          {job.diagnostics && <PanelSection title="Run details"><Facts rows={[
            ["Search provider", job.diagnostics.provider], ["Searches reserved", job.diagnostics.search_requests_reserved], ["Search words", job.diagnostics.queries.join(" / ")],
            ["Results recorded", job.diagnostics.results_discovered], ["Results opened", job.diagnostics.urls_crawled], ["Website outcomes", job.diagnostics.candidate_outcomes], ["Job-level entries", job.diagnostics.non_candidate_attempts], ["Search failures", job.diagnostics.failures],
            ["Duration", job.diagnostics.duration_seconds !== null && `${job.diagnostics.duration_seconds} seconds`],
            !!job.diagnostics.public_sources?.length && ["Public sources", <ul key="sources">{job.diagnostics.public_sources.map((url) => <li key={url}><Reference url={url} /></li>)}</ul>],
          ]} /></PanelSection>}
        </> },
      ]} />}
  </article>;
}
