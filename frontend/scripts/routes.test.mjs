/* Rules for API routes behind the HTTPS proxy. Run: node --test scripts/routes.test.mjs */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const app = path.join(import.meta.dirname, "..", "app");
const routes = readdirSync(app, { recursive: true }).map(String).filter((name) => name.endsWith("route.ts"));
const text = (name) => readFileSync(path.join(app, name), "utf8");

test("no route sends the browser to an address built from req.url", () => {
  assert.ok(routes.length > 5);
  // Behind the proxy, req.url is localhost:3000. Visitors cannot open that.
  assert.deepEqual(routes.filter((name) => /redirect\(\s*new URL\([^)]*req(uest)?\.url/.test(text(name))), []);
});

test("sign-out goes to the staff sign-in page", () => {
  assert.match(text(path.join("api", "console", "logout", "route.ts")), /Location: "\/login\?account=staff"/);
});
