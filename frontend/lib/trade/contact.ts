/*
 * How contact details and quotes from websites are shown. Display only: the saved record is never changed.
 */

/** Some websites publish a list, and old records saved it as text: "['+923001234567']". Take the first real value. */
export function firstValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(firstValue).find(Boolean) ?? "";
  if (value == null || typeof value === "object") return "";
  const text = String(value).trim();
  if (!/^[[{(]\s*[[{'"]/.test(text)) return text;
  const inner = [...text.matchAll(/'([^']*)'|"([^"]*)"/g)].map((m) => (m[1] ?? m[2]).trim()).filter((part) => part && !/^@?[a-z]+$/i.test(part));
  return inner[0] ?? "";
}

export const cleanEmail = (value: unknown) => firstValue(value).replace(/^mailto:/i, "").split("?")[0].trim();

/** "+923001234567" and "0300-1234567" both read "+92 300 1234567". A number we do not know stays as it is. */
export function formatPhone(value: unknown): string {
  const raw = firstValue(value).replace(/^tel:/i, "").trim(), digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("0092") ? digits.slice(4) : digits.startsWith("92") && digits.length >= 11 ? digits.slice(2) : /^0[1-9]\d{8,9}$/.test(digits) ? digits.slice(1) : "";
  const number = local.replace(/^0/, "");
  if (/^3\d{9}$/.test(number)) return `+92 ${number.slice(0, 3)} ${number.slice(3)}`;
  if (/^(21|42|51|41|61|91|55|52|22|81)\d{7,8}$/.test(number)) return `+92 ${number.slice(0, 2)} ${number.slice(2)}`;
  return raw;
}

export const siteName = (url: unknown) => { try { return new URL(String(url)).hostname.replace(/^www\./, ""); } catch { return ""; } };

const MENU = "home|about(?: us)?|our (?:products|services|team|clients?)|products?|services|capabilities|industries|contact(?: us)?|whatsapp|(?:carton )?cost calculator|menu|blog|news|gallery|careers|faqs?|login|sign in|register|cart|search|privacy policy|terms(?: (?:&|and) conditions)?|get a quote|request a quote";
const MENU_RUN = new RegExp(`(?:\\b(?:${MENU})\\b[\\s|·>›/-]*){3,}`, "gi");

/** A website quote without its menu words. Only a run of three or more menu words goes, so sentences stay whole. */
export function cleanQuote(quote: unknown): string {
  const text = String(quote ?? "").replace(/\s+/g, " ").trim();
  const clean = text.replace(/skip to (?:main )?content/gi, " ").replace(MENU_RUN, " … ").replace(/(?:\s*…\s*)+/g, " … ").replace(/\s+/g, " ").trim();
  return clean.replace(/[…\s]/g, "") ? clean : text;
}
