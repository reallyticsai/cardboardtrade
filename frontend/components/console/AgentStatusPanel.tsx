"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { AgentInfo } from "@/lib/trade/agents";
import { buildStatus, fetchAgent, fetchPlatform, type AgentStatus, type Fact } from "@/lib/trade/agent-status";
import { Panel, Pill } from "./ui";

export function FactCell({ title, fact }: { title: string; fact: Fact }) {
  return (
    <div className="min-w-0">
      <p className="label-mono text-stone">{title}</p>
      <div className="mt-1"><Pill tone={fact.tone}>{fact.label}</Pill></div>
      {fact.detail && <p className="mt-1.5 text-[12.5px] leading-snug text-stone">{fact.detail}</p>}
    </div>
  );
}

/** One-line status above an agent dashboard; "Show details" opens the full block. */
export default function AgentStatusPanel({ agent }: { agent: AgentInfo }) {
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [tick, setTick] = useState(0);
  const [choice, setChoice] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([fetchAgent(agent.route), fetchPlatform()]).then(([result, platform]) => { if (live) setStatus(buildStatus(agent, result, platform)); });
    return () => { live = false; };
  }, [agent, tick]);
  const pills = status ? [["Connection", status.connection], ["Setup", status.setup], ["Worker", status.worker], ["Execution", status.execution]] as const : null;
  // Open by itself when something is wrong, until the person chooses.
  const open = choice ?? false;
  return (
    <Panel className="mb-5 px-4 py-3">
      <section aria-label={`${agent.name} status`} data-testid="agent-status-panel">
        <div className="flex flex-wrap items-center gap-3 text-sm sm:flex-nowrap">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
          <p className="font-medium">Agent status</p>
          {!status ? <Pill tone="muted">Checking</Pill> : <>
            {pills?.map(([name, fact]) => <Pill key={name} tone={fact.tone} title={fact.detail}>{name}: {fact.label}</Pill>)}
            {status.failure && <Pill tone="bad" title={status.failure.reason}>Last run had a failure</Pill>}
            <span className="text-stone">{status.reviews?.count == null ? "Waiting count not reported" : `${status.reviews.count} ${status.reviews.label}`}</span>
          </>}
          </div>
          <span className="flex shrink-0 gap-2">
            {open && <button type="button" onClick={() => { setChoice(true); setStatus(null); setTick((t) => t + 1); }} className="btn btn-line"><RefreshCw className="size-3.5" aria-hidden />Refresh status</button>}
            <button type="button" aria-expanded={open} aria-controls="agent-status-details" onClick={() => setChoice(!open)} className="btn btn-line">{open ? "Hide details" : "Show details"}</button>
          </span>
        </div>
        <div id="agent-status-details" hidden={!open}>
        <p className="my-4 max-w-3xl border-t border-line pt-4 text-sm text-stone">{agent.boundary}</p>
        {!status ? <div className="grid animate-pulse gap-4 sm:grid-cols-4" aria-busy="true" aria-label="Loading status">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 rounded bg-bone" />)}</div> : (
          <>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <FactCell title="Backend connection" fact={status.connection} />
              <FactCell title="Providers and setup" fact={status.setup} />
              <FactCell title="Worker or scheduler" fact={status.worker} />
              <FactCell title="Execution" fact={status.execution} />
            </div>
            <div className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-3">
              <div><p className="label-mono text-stone">Waiting for a person</p><p className="mt-1 text-sm">{status.reviews?.count == null ? "Not reported" : `${status.reviews.count} ${status.reviews.label}`}</p></div>
              <div><p className="label-mono text-stone">Last failure</p><p className="mt-1 text-sm">{status.failure ? <span className="text-[#a12d16]">{status.failure.reason}</span> : status.connection.tone === "good" ? "None reported" : "Not known"}</p></div>
              <div><p className="label-mono text-stone">Related records</p><p className="mt-1 flex flex-wrap gap-x-3 text-sm">{agent.records.map((l) => <Link key={l.href} className="underline" href={l.href}>{l.label}</Link>)}</p></div>
            </div>
            {status.notes.length > 0 && <ul className="mt-4 list-disc space-y-1 pl-5 text-[13px] text-stone">{status.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          </>
        )}
        </div>
      </section>
    </Panel>
  );
}
