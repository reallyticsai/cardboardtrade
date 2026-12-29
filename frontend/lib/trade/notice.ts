import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/*
 * A message that travels in a page link after a form is saved. It carries a signature, so nobody can send staff or
 * customers a link to our own site that shows made-up text. The key lives only in this server's memory: after a
 * restart an old link shows the general message instead.
 */
const store = globalThis as typeof globalThis & { cardboardNoticeKey?: Buffer };
const key = (store.cardboardNoticeKey ??= randomBytes(32));
const sign = (text: string) => createHmac("sha256", key).update(text).digest("base64url");

export function sealNotice(text: string) {
  const short = text.slice(0, 280);
  return `${sign(short)}.${short}`;
}

/** The text if this server wrote it, the fallback if the link was changed or is old, or null when there is no message. */
export function readNotice(value: unknown, fallback = "The request could not be completed. Check the information and try again."): string | null {
  if (typeof value !== "string" || !value) return null;
  const text = value.slice(44), given = Buffer.from(value.slice(0, 43)), expected = Buffer.from(sign(text));
  return value[43] === "." && given.length === expected.length && timingSafeEqual(given, expected) ? text : fallback;
}
