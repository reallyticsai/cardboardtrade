import "server-only";
import { isIP } from "node:net";
import { headers } from "next/headers";

/** How many proxies in front of Next add their own hop to x-forwarded-for. 0 (the default) means "trust nothing". */
export function trustedProxyHops(env: string | undefined = process.env.TRUSTED_PROXY_HOPS): number {
  const n = Number(env);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** Pure part, easy to test: the client address that many hops from the right of x-forwarded-for, or null. */
export function pickClientIp(forwardedFor: string | null | undefined, hops: number): string | null {
  if (hops <= 0 || !forwardedFor) return null;
  const parts = forwardedFor.split(",").map((p) => p.trim()).filter(Boolean);
  const ip = parts[parts.length - hops];
  return ip ? ip.slice(0, 64) : null;
}

/**
 * The part of an address that one visitor controls, so limits cannot be escaped by changing the rest: all of an IPv4
 * address, or the first half (/64) of an IPv6 address. Null when the text is not an address.
 */
export function visitorNetwork(ip: string | null): string | null {
  if (!ip || isIP(ip) !== 6) return ip && isIP(ip) ? ip : null;
  const [start, end] = new URL(`http://[${ip.replace(/%.*/, "")}]`).hostname.slice(1, -1).split("::").map((part) => part.split(":").filter(Boolean));
  const groups = end ? [...start, ...Array<string>(8 - start.length - end.length).fill("0"), ...end] : start;
  if (groups.slice(0, 6).join(":") === "0:0:0:0:0:ffff") { // an IPv4 address written as IPv6
    return groups.slice(6).flatMap((group) => [parseInt(group, 16) >> 8, parseInt(group, 16) & 255]).join(".");
  }
  return groups.slice(0, 4).join(":") + "::";
}

/**
 * Real client address (see visitorNetwork), or null when we cannot trust one. x-forwarded-for is written by the caller, so it is
 * only used when TRUSTED_PROXY_HOPS says how many of our own proxies appended to it.
 */
export async function trustedClientIp(): Promise<string | null> {
  const hops = trustedProxyHops();
  if (!hops) return null;
  return visitorNetwork(pickClientIp((await headers()).get("x-forwarded-for"), hops));
}
