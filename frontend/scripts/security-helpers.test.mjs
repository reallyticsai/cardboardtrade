/* Password, page message and web link rules. Run: node --test scripts/security-helpers.test.mjs */
import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import { registerHooks } from "node:module";
import test from "node:test";

// "server-only" is a build-time guard of Next; outside Next it has nothing to do.
registerHooks({ resolve: (name, context, next) => name === "server-only" ? { url: "data:text/javascript,", shortCircuit: true }
  : name === "next/headers" ? next("next/headers.js", context) : next(name, context) });
const { hashPassword, needsRehash, verifyPassword, MAX_PASSWORD } = await import("../lib/trade/password.ts");
const { readNotice, sealNotice } = await import("../lib/trade/notice.ts");
const { webUrl } = await import("../lib/trade/web-url.ts");
const { pickClientIp, visitorNetwork } = await import("../lib/trade/client-ip.ts");
const secret = "a-testing-password-2026";

test("passwords are salted, and old hashes still work until they are replaced", async () => {
  const stored = hashPassword(secret), salt = "0123456789abcdef".repeat(2);
  assert.match(stored, /^scrypt:32768:8:3:/);
  assert.notEqual(stored, hashPassword(secret));
  assert.equal(await verifyPassword(secret, stored), true);
  assert.equal(await verifyPassword(secret + "x", stored), false);
  const old = `${salt}:${scryptSync(secret, salt, 32).toString("hex")}`;
  assert.equal(await verifyPassword(secret, old), true);
  assert.deepEqual([needsRehash(old), needsRehash(stored)], [true, false]);
  for (const bad of [null, undefined, "", ":", "disabled", "a:b:c", stored.slice(0, -2)]) assert.equal(await verifyPassword(secret, bad), false);
  assert.equal(await verifyPassword("x".repeat(MAX_PASSWORD + 1), hashPassword("x".repeat(MAX_PASSWORD + 1))), false);
});

test("a page message is shown only when this server wrote it", () => {
  assert.equal(readNotice(sealNotice("Saved. It's done.")), "Saved. It's done.");
  assert.equal(readNotice("Call this number now", "General message"), "General message");
  assert.equal(readNotice(sealNotice("Saved") + "!", "General message"), "General message");
  assert.equal(readNotice(sealNotice("x".repeat(900))), "x".repeat(280));
  for (const empty of [undefined, "", ["a"]]) assert.equal(readNotice(empty), null);
});

test("a visitor cannot escape the limits by changing the free part of the address", () => {
  assert.equal(visitorNetwork("203.0.113.7"), "203.0.113.7");
  assert.equal(visitorNetwork("2001:db8:1:2:aaaa::1"), "2001:db8:1:2::");
  assert.equal(visitorNetwork("2001:0DB8:0001:0002:ffff:ffff:ffff:ffff"), "2001:db8:1:2::");
  assert.equal(visitorNetwork("2001:db8::1"), "2001:db8:0:0::");
  assert.notEqual(visitorNetwork("2001:db8:1:3::1"), visitorNetwork("2001:db8:1:2::1"));
  assert.equal(visitorNetwork("fe80::1%eth0"), "fe80:0:0:0::");
  assert.equal(visitorNetwork("::1"), "0:0:0:0::");
  for (const mapped of ["::ffff:203.0.113.7", "::FFFF:cb00:7107"]) assert.equal(visitorNetwork(mapped), "203.0.113.7");
  for (const bad of [null, "", "unknown", "203.0.113.7:443", "999.1.1.1", "[::1]"]) assert.equal(visitorNetwork(bad), null);
  assert.equal(pickClientIp("10.0.0.1, 203.0.113.7", 1), "203.0.113.7");
  assert.equal(pickClientIp("203.0.113.7", 0), null);
});

test("only normal web addresses become links", () => {
  assert.equal(webUrl(" https://example.test/a "), "https://example.test/a");
  for (const bad of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,x", "example.test", "", null, 5]) assert.equal(webUrl(bad), null);
});
