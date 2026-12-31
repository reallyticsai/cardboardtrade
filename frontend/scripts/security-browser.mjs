/* Attacks a disposable QA server the way a stranger would, and fails if anything gets through.
 * Writes data: never use the real database. Env: BASE_URL (website), API_URL (backend), TRADE_DATA_DIR (the QA data).
 * Optional PROXY_URL: the same website on a second port with TRUSTED_PROXY_HOPS=1 and an https SUPPLIER_PUBLIC_URL.
 * The QA database needs the users <role>@qa.invalid with the password qa-<role>-pass. */
import assert from "node:assert/strict";
import path from "node:path";
import Database from "better-sqlite3";
import { chromium } from "playwright";

const { BASE_URL: base, API_URL: api, TRADE_DATA_DIR: data, PROXY_URL: proxied } = process.env;
assert.ok(base && api && data && new URL(base).port !== "3000", "Use a disposable QA server, not port 3000.");
const db = new Database(path.join(data, "trade.db"));
db.pragma("busy_timeout = 5000");
assert.ok(db.prepare("SELECT 1 FROM users WHERE email='admin@qa.invalid'").get(), "This is not the QA database.");
const one = (sql, ...values) => db.prepare(sql).get(...values);
const results = [], run = Date.now().toString(36); // the script can run again on the same database
async function check(name, test) {
  try { await test(); results.push(true); console.log("ok   " + name); }
  catch (error) { results.push(false); console.log("FAIL " + name + ": " + String(error.message).slice(0, 400)); }
}

const browser = await chromium.launch();
const violations = [], dialogs = [];
async function person() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) violations.push(`${page.url()} ${m.text().slice(0, 200)}`); });
  page.on("dialog", (d) => { dialogs.push(`${page.url()} ${d.message()}`); void d.dismiss(); });
  return { context, page };
}
async function signIn(page, email, password, account = "staff") {
  await page.goto(`${base}/login?account=${account}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await Promise.all([page.waitForURL((url) => url.pathname !== "/login" || url.searchParams.has("error"), { timeout: 20000 }), page.getByRole("button", { name: "Sign in" }).click()]);
  return !new URL(page.url()).searchParams.has("error");
}
/** Sends the sign-in form without a browser, so many tries can run at the same moment. */
async function rawSignIn(email, password, site = base, address = "") {
  const html = await (await fetch(`${site}/login?account=staff`)).text();
  const form = new FormData();
  for (const [tag] of html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const name = tag.match(/name="([^"]*)"/)?.[1];
    if (name) form.append(name, tag.match(/value="([^"]*)"/)?.[1] ?? "");
  }
  form.set("account", "staff"); form.set("email", email); form.set("password", password);
  const reply = await fetch(`${site}/login?account=staff`, { method: "POST", body: form, headers: { Origin: site, ...(address && { "X-Forwarded-For": address }) }, redirect: "manual" });
  return { status: reply.status, to: reply.headers.get("location") ?? "", cookie: reply.headers.get("set-cookie") ?? "" };
}

try {
  await check("security headers are on pages, files and API answers", async () => {
    for (const url of ["/", "/login", "/icon.svg", "/api/console/me", "/nothing-here"]) {
      const reply = await fetch(base + url, { redirect: "manual" });
      assert.equal(reply.headers.get("x-content-type-options"), "nosniff", url);
      assert.equal(reply.headers.get("x-frame-options"), "SAMEORIGIN", url);
      assert.equal(reply.headers.get("x-powered-by"), null, url);
    }
    const policy = async () => (await fetch(`${base}/login`)).headers.get("content-security-policy");
    const [first, second] = [await policy(), await policy()];
    assert.match(first, /script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
    assert.notEqual(first, second, "the nonce must change on every visit");
  });
  await check("signed-out visitors get no console page, API answer or backend data", async () => {
    for (const url of ["/console", "/console/buyers", "/console/admin/users", "/console/finance"]) {
      for (const cookie of ["", "cp_session=made-up"]) {
        const reply = await fetch(base + url, { redirect: "manual", headers: { cookie } });
        const text = await reply.text();
        assert.ok(reply.status === 307 || /login/.test(text), `${url} ${reply.status}`);
        assert.doesNotMatch(text, /@qa\.invalid/);
      }
    }
    for (const url of ["/api/v1/export-quotes/estimates", "/api/v1/buyer-rfq/summary", "/api/v1/buyer-portal/staff/accounts", "/api/v1/discovery/summary"]) {
      assert.ok([401, 403].includes((await fetch(api + url)).status), url);
    }
    for (const url of ["/docs", "/redoc", "/openapi.json"]) assert.equal((await fetch(api + url)).status, 404, url);
  });
  await check("private files are not served", async () => {
    for (const url of ["/.env", "/.env.local", "/.git/config", "/data/trade.db", "/package.json", "/.DS_Store", "/..%2f.env.local", "/_next/static/../../.env.local"]) {
      assert.equal((await fetch(base + url)).status, 404, url);
    }
  });
  await check("oversized forms are refused before they are read", async () => {
    const body = new Uint8Array(200_000);
    for (const url of ["/login", "/", "/buyer", "/supplier/login", "/console/buyers"]) assert.equal((await fetch(base + url, { method: "POST", body })).status, 413, url);
    // A small console form sent after the sign-in ran out reaches the page, which asks the visitor to sign in.
    assert.notEqual((await fetch(`${base}/console/buyers`, { method: "POST", body: new Uint8Array(100), redirect: "manual" })).status, 413);
    assert.equal((await fetch(`${api}/api/v1/buyer-portal/login`, { method: "POST", body: new Uint8Array(25 * 1024 * 1024), headers: { "content-type": "application/json" } })).status, 413);
  });

  const admin = await person(), sales = await person();
  await check("sign-in works and moves an old password hash to the stronger one", async () => {
    assert.ok(await signIn(admin.page, "admin@qa.invalid", "qa-admin-pass"));
    assert.match(one("SELECT password_hash h FROM users WHERE email='admin@qa.invalid'").h, /^scrypt:32768:8:3:/);
    assert.equal(one("SELECT count(*) n FROM sessions WHERE expires_at <= ?", new Date().toISOString()).n, 0);
    const again = await person();
    assert.ok(await signIn(again.page, "admin@qa.invalid", "qa-admin-pass"), "the new hash must work too");
    await again.context.close();
    const cookie = (await admin.context.cookies()).find((c) => c.name === "cp_session");
    assert.ok(cookie.httpOnly && cookie.secure && cookie.sameSite === "Lax");
    assert.equal(one("SELECT count(*) n FROM sessions WHERE token=?", cookie.value).n, 0, "the raw token must not be stored");
    assert.ok(await signIn(sales.page, "sales@qa.invalid", "qa-sales-pass"));
  });
  await check("password guesses are slowed down, but cannot keep the real user out", async () => {
    const email = `guess-${run}@qa.invalid`;
    for (let i = 0; i < 6; i++) assert.match((await rawSignIn(email, `wrong-password-${i}`)).to, /error=1/);
    const before = Date.now(); await rawSignIn(email, "wrong-again");
    assert.ok(Date.now() - before > 900, "guesses after the fifth must wait");
    assert.equal((await rawSignIn(email, "x".repeat(5000))).to.includes("error=1"), true);
    // While a stranger sends wrong passwords for this account, the right password still works.
    const attack = Promise.all(Array.from({ length: 20 }, (_, i) => rawSignIn("sales@qa.invalid", `wrong-password-${i}`)));
    await new Promise((done) => setTimeout(done, 1500));
    assert.match((await rawSignIn("sales@qa.invalid", "qa-sales-pass")).cookie, /cp_session=/, "the real user must get in");
    for (const guess of await attack) assert.ok(/error=1/.test(guess.to) && !/cp_session/.test(guess.cookie), JSON.stringify(guess));
  });

  if (proxied) await check("behind our own proxy, a guesser is locked out and the real user is not", async () => {
    const works = async (address, email = "sales@qa.invalid", password = "qa-sales-pass") => /cp_session=/.test((await rawSignIn(email, password, proxied, address)).cookie);
    assert.match((await fetch(`${proxied}/login`)).headers.get("strict-transport-security"), /max-age=\d{8}/);
    const unique = (Date.now() % 250) + 1, bad = `203.0.113.${unique}`, good = `198.51.100.${unique}`;
    await Promise.all([1, 2, 3, 4, 5].map((n) => rawSignIn("sales@qa.invalid", `wrong-${n}`, proxied, bad))); // all at once
    assert.equal(await works(bad), false, "five wrong tries must lock this address");
    assert.equal(await works(`${good}, ${bad}`), false, "a made-up first address must not help");
    assert.equal(await works(good), true, "the real user elsewhere must get in");
    const target = `guess-many-${run}@qa.invalid`, crowd = `203.0.115.${unique}`;
    await Promise.all(Array.from({ length: 30 }, (_, n) => rawSignIn(target, `wrong-password-${n}`, proxied, crowd)));
    const counted = one("SELECT failures n FROM login_attempts WHERE email=?", `slow|${target}`).n;
    assert.ok(counted <= 5, `${counted} of 30 guesses sent together were checked`);
    const block = `2001:db8:${unique.toString(16)}`;
    for (const n of [1, 2, 3, 4, 5]) await rawSignIn("sales@qa.invalid", `wrong-${n}`, proxied, `${block}:1::${n}`);
    assert.equal(await works(`${block}:1::99`), false, "a new address in the same IPv6 block must not help");
    assert.equal(await works(`${block}:2::1`), true, "another IPv6 block is another visitor");
    const many = `203.0.114.${unique}`;
    await Promise.all(Array.from({ length: 62 }, (_, n) => rawSignIn(`nobody-${run}-${n}@qa.invalid`, "some-long-password", proxied, many)));
    assert.equal(await works(many), false, "one address may not try many accounts");
  });

  await check("text in a link cannot pretend to be a message from us", async () => {
    const lie = "Pay to account 0000 today";
    for (const url of ["/console/buyers?saveError=", "/console/admin/users?saveError=", "/console/vendors?saveError=", "/console/admin/pricing?saveError=",
      "/console/uploads/new?error=failed&reason=", "/console/verification/suppliers?ok=", "/console/buyer-conversations/access?err="]) {
      await admin.page.goto(base + url + encodeURIComponent(lie));
      assert.ok(!(await admin.page.locator("main").innerText()).includes(lie), url);
    }
  });
  const script = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
  await check("script text saved in a form is shown as plain text", async () => {
    await admin.page.goto(`${base}/console/verification/suppliers`);
    const vendor = db.prepare("INSERT INTO vendors(code,name,city,website,sources,notes) VALUES(?,?,?,?,?,?)")
      .run(`QA-${run}`, script, "Lahore", "javascript:alert(3)", JSON.stringify(["javascript:alert(4)", "https://example.test/ok"]), script).lastInsertRowid;
    await admin.page.goto(`${base}/console/vendors/${vendor}`);
    await admin.page.getByText("onerror", { exact: false }).first().waitFor();
    assert.equal(await admin.page.locator('a[href^="javascript"], img[src="x"]').count(), 0);
    assert.equal(await admin.page.locator('a[href="https://example.test/ok"]').count(), 1);
    await admin.page.goto(`${base}/console/vendors`);
    await admin.page.waitForTimeout(400);
    assert.deepEqual(dialogs, []);
  });
  await check("the browser refuses an injected script", async () => {
    const ran = await admin.page.evaluate(() => {
      const holder = document.createElement("div");
      holder.innerHTML = '<img src="data:," onerror="window.hacked = true">';
      document.body.append(holder);
      return new Promise((done) => setTimeout(() => done(Boolean(window.hacked)), 400));
    });
    assert.equal(ran, false);
    assert.ok(violations.length, "the browser must report the blocked script");
    violations.length = 0;
  });
  await check("another website cannot sign staff out or send console requests", async () => {
    const cookie = `cp_session=${(await admin.context.cookies()).find((c) => c.name === "cp_session").value}`;
    const out = await fetch(`${base}/api/console/logout`, { method: "POST", redirect: "manual", headers: { cookie, origin: "https://evil.example" } });
    assert.equal(out.status, 403);
    const write = await fetch(`${base}/api/console/operations/policies`, { method: "POST", body: "{}", headers: { cookie, origin: "https://evil.example", "content-type": "application/json" } });
    assert.equal(write.status, 403);
    const cors = await fetch(`${api}/api/v1/buyer-rfq/summary`, { headers: { origin: "https://evil.example", cookie } });
    assert.equal(cors.headers.get("access-control-allow-origin"), null);
  });

  await check("a file over 10 MB still uploads whole", async () => {
    const page = admin.page, size = 12 * 1024 * 1024;
    const vendor = one("SELECT id FROM vendors WHERE code=?", `QA-${run}`).id;
    await page.goto(`${base}/console/uploads/new`);
    await page.locator("select#vendor").selectOption(String(vendor));
    await page.locator('input[name="raw"]').setInputFiles({ name: "big.csv", mimeType: "text/csv", buffer: Buffer.alloc(size, "a") });
    await page.locator('input[name="transformed"]').setInputFiles({ name: "template.csv", mimeType: "text/csv", buffer: Buffer.from("sku,name\nA,B\n") });
    await Promise.all([page.waitForURL(/uploads\/(\d+|new\?error)/, { timeout: 25000 }), page.locator("main form button").last().click()]);
    assert.match(page.url(), /uploads\/\d+$/);
    const saved = one("SELECT raw_files f FROM uploads ORDER BY id DESC LIMIT 1").f;
    assert.ok(JSON.parse(saved).some((f) => f.bytes === size || f.size === size), saved.slice(0, 200));
  });

  await check("a buyer sees only their own requests, and staff can turn access off", async () => {
    const buyers = [];
    for (const [i, email] of [`one-${run}@buyer.invalid`, `two-${run}@buyer.invalid`].entries()) {
      const { page, context } = await person();
      await admin.page.goto(`${base}/console/buyer-conversations/access`);
      await admin.page.getByLabel("Company name").fill(`Buyer ${i + 1}`); await admin.page.getByLabel("Business email").fill(email); await admin.page.getByLabel("Delivery country").fill("Oman");
      await admin.page.getByRole("button", { name: "Create invitation link" }).click();
      const link = await admin.page.getByLabel("Buyer invitation link").inputValue();
      await page.goto(base + new URL(link).pathname + new URL(link).search);
      await page.getByLabel("Password", { exact: true }).fill("buyer-test-password"); await page.getByLabel("Confirm password").fill("buyer-test-password");
      await page.getByRole("button", { name: "Set password" }).click(); await page.waitForURL(/ready=1/);
      assert.ok(await signIn(page, email, "buyer-test-password", "buyer"));
      buyers.push({ page, context, email });
    }
    const [first, second] = buyers;
    const form = first.page.locator("form").filter({ has: first.page.getByRole("button", { name: "Submit quote request" }) }).last();
    for (const input of await form.locator("input[required], textarea[required]").all()) {
      const [name, type] = [await input.getAttribute("name"), await input.getAttribute("type")];
      await input.fill(name === "delivery_location" ? "Street 1, Muscat, Oman" : type === "number" ? "500" : script.slice(0, 40));
    }
    for (const select of await form.locator("select[required]").all()) await select.selectOption({ index: 1 });
    await form.getByRole("button", { name: "Submit quote request" }).click();
    await first.page.getByRole("link", { name: /^RFQ-/ }).first().waitFor();
    const request = await first.page.getByRole("link", { name: /^RFQ-/ }).first().getAttribute("href");
    await first.page.goto(base + request);
    assert.match(await first.page.locator("body").innerText(), /RFQ-/);
    const stolen = await second.page.goto(base + request);
    assert.ok(stolen.status() === 404 || !/Muscat/.test(await second.page.locator("body").innerText()), "the other buyer opened it");
    assert.doesNotMatch(await second.page.locator("body").innerText(), /Muscat/);
    for (const url of ["/console", "/console/buyers"]) { await second.page.goto(base + url); assert.match(second.page.url(), /\/login/); }

    await admin.page.goto(`${base}/console/buyer-conversations/access`);
    const row = admin.page.getByRole("row").filter({ hasText: second.email });
    await row.getByText("Turn off access").click(); await row.getByRole("button", { name: "Turn off now" }).click();
    await admin.page.getByText("Access is off. The buyer has been signed out.").waitFor();
    await second.page.goto(`${base}/buyer`); assert.match(second.page.url(), /\/login/);
    assert.equal(await signIn(second.page, second.email, "buyer-test-password", "buyer"), false);
    await first.page.goto(`${base}/buyer`); assert.match(first.page.url(), /\/buyer$/);
  });
  await check("each staff role is kept out of admin pages", async () => {
    for (const url of ["/console/admin/users", "/console/admin/pricing", "/console/uploads/new"]) {
      await sales.page.goto(base + url);
      assert.match(sales.page.url(), /denied=1/, url);
    }
  });
  await check("no page broke the security policy and no script ran", async () => {
    for (const url of ["/", "/login?account=supplier", "/supplier/forgot-password"]) { await sales.page.goto(base + url); await sales.page.waitForTimeout(500); }
    assert.deepEqual(violations, []);
    assert.deepEqual(dialogs, []);
  });
} finally {
  await browser.close();
  db.close();
}
console.log(`${results.filter(Boolean).length} of ${results.length} checks passed`);
if (results.includes(false)) process.exitCode = 1;
