import type { Dashboard } from "@/lib/trade/dashboard";
import { AreaChart } from "../charts";
import { EmptyPicture, Unread } from "./Card";

const label = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...options });

/** New supplier and buyer leads per day. The empty picture appears only when both were read and both are zero. */
export default function LeadsChart({ leads }: { leads: Dashboard["leadDays"] }) {
  const series = [
    ...(leads?.supplier ? [{ name: "Supplier leads", values: leads.supplier, color: "#e35b2c" }] : []),
    ...(leads?.buyer ? [{ name: "Buyer leads", values: leads.buyer, color: "#0e1013" }] : []),
  ];
  if (!leads || !series.length) return <p className="text-sm"><Unread /></p>;
  if (series.length === 2 && series.every((s) => s.values.every((v) => v === 0))) return <EmptyPicture>No new leads in the last 60 days.</EmptyPicture>;
  return <AreaChart label="New leads per day, last 60 days. Use the arrow keys to read each day." series={series}
    days={leads.days.map((day) => ({ short: label(day, {}), long: label(day, { weekday: "short", year: "numeric" }) }))} />;
}

/** The days that have a new lead, newest first, for the table view. */
export const leadRows = (leads: Dashboard["leadDays"]): (string | number | null)[][] => (leads?.days ?? [])
  .map((day, i) => [label(day, { weekday: "short", year: "numeric" }), leads?.supplier ? leads.supplier[i] : null, leads?.buyer ? leads.buyer[i] : null])
  .filter((row) => row[1] || row[2]).reverse();
