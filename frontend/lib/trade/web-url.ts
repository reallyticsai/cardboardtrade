/** The address if it is a normal web link, otherwise null. Supplier and buyer data can hold any text,
 *  so a value like "javascript:..." must never become a clickable link. */
export function webUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const url = URL.parse(value.trim());
  return url && (url.protocol === "https:" || url.protocol === "http:") ? url.href : null;
}
