"use client";

import { TabBar, useUrlTab } from "../Tabs";

/** The tabs of the full report. The open tab is kept in the address (?tab=Buyers), so it can be linked. */
export default function ReportTabs({ panels }: { panels: { tab: string; node: React.ReactNode }[] }) {
  const tabs = panels.map((p) => p.tab);
  const [active, change] = useUrlTab(tabs, tabs[0]);
  return (
    <>
      <TabBar label="Report sections" tabs={tabs} active={active} onChange={change} panelId="report-panel" idPrefix="report-tab" />
      <div id="report-panel" role="tabpanel" aria-labelledby={`report-tab-${tabs.indexOf(active)}`} className="grid min-w-0 gap-6">{panels.find((p) => p.tab === active)?.node}</div>
    </>
  );
}
