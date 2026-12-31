/**
 * Passes one signed webhook from the public website to the backend. The backend has no public address, and it checks
 * the signature against the exact bytes, so the body goes through unchanged. This file never decides who is allowed.
 * Import-free, so the tests can load it directly.
 */
export const MAX_WEBHOOK_BYTES = 256 * 1024; // the same limit as StockBodyLimit in the backend
/** The only headers that go on: no cookies, no addresses, nothing else from outside. */
const HEADERS = ["content-type", "svix-id", "svix-timestamp", "svix-signature"];

const answer = (detail: string, status: number) => Response.json({ detail }, { status, headers: { "Cache-Control": "no-store" } });

/** The whole body, or null as soon as it is over the limit. The length header is not trusted. */
async function readBody(req: Request): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_WEBHOOK_BYTES) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_WEBHOOK_BYTES) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { body.set(chunk, at); at += chunk.byteLength; }
  return body;
}

export async function forwardWebhook(req: Request, url: string, timeoutMs = 45000): Promise<Response> {
  if (!HEADERS.slice(1).every((name) => req.headers.get(name))) return answer("Webhook signature required", 401);
  const body = await readBody(req).catch(() => null);
  if (!body) return answer("Webhook is too large", 413);
  const headers = new Headers();
  for (const name of HEADERS) { const value = req.headers.get(name); if (value) headers.set(name, value); }
  try {
    const reply = await fetch(url, { method: "POST", headers, body, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
    if (reply.ok) return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    // The sender needs only the status: 401 is a wrong signature, 5xx means "send it again later".
    return answer(reply.status === 401 ? "Webhook authentication failed" : "Webhook was not accepted", reply.status >= 400 ? reply.status : 502);
  } catch {
    return answer("Webhook service is unavailable", 503);
  }
}
