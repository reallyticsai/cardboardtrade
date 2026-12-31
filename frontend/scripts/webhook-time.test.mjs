/* The public webhook route and Pakistan time. Run: node --test scripts/webhook-time.test.mjs */
process.env.TZ = "UTC"; // like the live server
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MAX_WEBHOOK_BYTES, forwardWebhook } from "../lib/trade/webhook-forward.ts";
import { fmtDate, fmtDateTime, fmtDateTimeYear, fmtDay } from "../lib/trade/time.ts";

/** A stand-in backend that remembers what arrived. */
async function backend(status, run) {
  const seen = [];
  const server = createServer((req, res) => {
    const parts = [];
    req.on("data", (part) => parts.push(part)).on("end", () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(parts) });
      res.writeHead(status, { "content-type": "application/json", location: "http://example.invalid/" }).end('{"detail":"inside detail","id":7}');
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try { await run(`http://127.0.0.1:${server.address().port}/api/v1/stock-hooks/resend`, seen); } finally { server.close(); }
}
const signed = { "content-type": "application/json", "svix-id": "msg_1", "svix-timestamp": "1798700000", "svix-signature": "v1,abc= v1,def=" };
const hook = (body, headers = signed) => new Request("https://site.invalid/api/v1/stock-hooks/resend", { method: "POST", headers, body, duplex: "half" });

test("the exact bytes and the signature headers reach the backend, and nothing else does", async () => {
  // Odd spacing, an escaped and a real non-English letter, and bytes that are not valid text.
  const raw = Buffer.concat([Buffer.from('{ "type":"email.delivered",\r\n  "data" : {"x":"\\u0041é"}}\n'), Buffer.from([0xff, 0x00, 0xfe])]);
  await backend(200, async (url, seen) => {
    const reply = await forwardWebhook(hook(raw, { ...signed, cookie: "cp_session=secret", authorization: "Bearer x", "x-forwarded-for": "1.2.3.4" }), url);
    assert.deepEqual([reply.status, await reply.json()], [200, { ok: true }]);
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0].body, raw);
    for (const [name, value] of Object.entries(signed)) assert.equal(seen[0].headers[name], value);
    for (const name of ["cookie", "authorization", "x-forwarded-for"]) assert.equal(seen[0].headers[name], undefined);
  });
});

test("the backend's refusal is passed on without its details", async () => {
  for (const [status, expected] of [[401, 401], [400, 400], [503, 503], [302, 502]]) await backend(status, async (url) => {
    const reply = await forwardWebhook(hook("{}"), url);
    assert.equal(reply.status, expected);
    assert.doesNotMatch(await reply.text(), /inside detail/);
  });
});

test("a request without a signature, or over the size limit, never reaches the backend", async () => {
  await backend(200, async (url, seen) => {
    for (const missing of ["svix-id", "svix-timestamp", "svix-signature"]) {
      const headers = { ...signed }; delete headers[missing];
      assert.equal((await forwardWebhook(hook("{}", headers), url)).status, 401);
    }
    assert.equal((await forwardWebhook(hook("x".repeat(MAX_WEBHOOK_BYTES + 1)), url)).status, 413);
    // Sent in pieces, with no length given up front.
    const piece = new Uint8Array(64 * 1024); let sent = 0;
    const endless = new ReadableStream({ pull(control) { sent += 1; control.enqueue(piece); } });
    assert.equal((await forwardWebhook(hook(endless), url)).status, 413);
    assert.ok(sent < 12, "reading must stop at the limit");
    assert.equal(seen.length, 0);
    assert.equal((await forwardWebhook(hook("x".repeat(MAX_WEBHOOK_BYTES)), url)).status, 200);
  });
});

test("a stopped backend gives 503, so Resend sends the event again", async () => {
  assert.equal((await forwardWebhook(hook("{}"), "http://127.0.0.1:1/api/v1/stock-hooks/resend")).status, 503);
});

test("the route has only POST", () => {
  const route = readFileSync(new URL("../app/api/v1/stock-hooks/resend/route.ts", import.meta.url), "utf8");
  assert.deepEqual([...route.matchAll(/export (?:const|async function|function) (\w+)/g)].map((m) => m[1]), ["POST"]);
});

test("times are Pakistan time on a server that runs in UTC", () => {
  assert.equal(new Date(0).getTimezoneOffset(), 0);
  for (const saved of ["2026-12-31 07:35:00", "2026-12-31T07:35:00.123Z", "2026-12-31T07:35:00", "2026-12-31T08:35:00+01:00"]) {
    assert.equal(fmtDateTime(saved), "31 Dec, 12:35");
    assert.equal(fmtDateTimeYear(saved), "31 Dec 2026, 12:35");
  }
  // After 19:00 UTC it is already the next day in Pakistan.
  assert.deepEqual([fmtDate("2026-12-31 20:00:00"), fmtDay("2026-12-31T20:00:00Z")], ["1 Jan 2027", "1 Jan"]);
  assert.equal(fmtDate("2026-12-31"), "31 Dec 2026"); // a plain date stays that date
  for (const nothing of [null, undefined, ""]) assert.equal(fmtDateTime(nothing), "—");
  assert.equal(fmtDateTime("not a time"), "not a time");
});
