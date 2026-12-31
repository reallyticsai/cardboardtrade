/**
 * Dates and times for people. The whole console shows Pakistan time, whatever time zone the server or the browser uses.
 * Import-free, so the tests can load it directly.
 */
const PAKISTAN = "Asia/Karachi";

/** A saved time. The database writes "2026-12-31 07:35:00" and "...T07:35:00.123Z"; without a zone it is UTC. */
export function savedTime(value: string | null | undefined): Date | null {
  if (!value) return null;
  const text = value.trim().replace(" ", "T");
  const date = new Date(!text.includes("T") || /(Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : `${text}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

const show = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: PAKISTAN });
  return (value: string | null | undefined) => {
    const date = savedTime(value);
    return date ? format.format(date) : value || "—";
  };
};

/** 31 Dec 2026 */
export const fmtDate = show({ day: "numeric", month: "short", year: "numeric" });
/** 31 Dec, 12:35 */
export const fmtDateTime = show({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** 31 Dec 2026, 12:35 */
export const fmtDateTimeYear = show({ day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** 31 Dec */
export const fmtDay = show({ day: "numeric", month: "short" });
