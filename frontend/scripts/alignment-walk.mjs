/* Opens every console page and every tab inside it, and reports controls in one row that do not line up.
 * Also lists links at the top of a page that lead nowhere new. Read only: it opens pages and switches tabs.
 * Use a disposable database with the same qa users as admin-redesign-walk.mjs: BASE_URL, and SHOTS_DIR for pictures. */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { SECTIONS } from "../lib/trade/navigation.ts";
const base = process.env.BASE_URL, shots = process.env.SHOTS_DIR;
if (!base || !["127.0.0.1", "localhost"].includes(new URL(base).hostname)) throw new Error("Set BASE_URL to a local QA server.");
if (shots) fs.mkdirSync(shots, { recursive: true });
const agent = (x) => `/console/admin/agents/${x}`;
const urls = [...SECTIONS.flatMap((s) => s.tabs.map((t) => t.href)),
  ...["supplier-discovery", "supplier-qualification", "buyer-discovery", "ops-pricing", "ops-compliance"].map(agent),
  "/console/buyers?add=1", "/console/sendouts/new", "/console/uploads/new", "/console/buyer-conversations/access"];
// The first record of each list, so detail pages are measured too.
const details = ["/console/buyers", "/console/vendors", "/console/enquiries", "/console/supplier-enquiries", "/console/sendouts", "/console/uploads",
  "/console/verification", "/console/buyer-conversations", "/console/finance", "/console/verified-inventory"];

/** Runs in the page: neighbours that share a row must share a height and a bottom edge. */
function measure() {
  const found = new Set(), main = document.querySelector("main");
  const control = 'a.btn, button, select, input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file])';
  const seen = [...main.querySelectorAll(control)].filter((e) => e.checkVisibility() && !e.closest('[role=tablist], nav') && e.getBoundingClientRect().width > 1);
  const name = (e) => `${e.tagName.toLowerCase()} "${(e.getAttribute("aria-label") || e.name || e.innerText || e.placeholder || "").trim().slice(0, 28)}"`;
  // Links that look like plain text, and round toggles, are not part of a control row.
  const boxed = seen.filter((e) => e.matches("select, input, .btn") || getComputedStyle(e).borderTopWidth !== "0px" || getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)");
  const rowOf = (e) => { let p = e.parentElement; while (p && p !== main && !(/flex|grid/.test(getComputedStyle(p).display) && p.getBoundingClientRect().width > e.getBoundingClientRect().width + 24)) p = p.parentElement; return p; };
  const rows = new Map();
  for (const e of boxed) { const r = rowOf(e); if (r) rows.set(r, [...(rows.get(r) ?? []), e]); }
  for (const list of rows.values()) for (let i = 1; i < list.length; i++) {
    const a = list[i - 1].getBoundingClientRect(), b = list[i].getBoundingClientRect();
    if (Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) < Math.min(a.height, b.height) * 0.4) continue; // on different lines
    if (Math.abs(a.bottom - b.bottom) > 1 || Math.abs(a.height - b.height) > 1) found.add(`${name(list[i - 1])} ${Math.round(a.height)}px / ${name(list[i])} ${Math.round(b.height)}px, bottoms differ ${Math.round(Math.abs(a.bottom - b.bottom))}px`);
  }
  return [...found];
}
/** Runs in the page: links above the first card that open the page you are already on. */
function topLinks() {
  const head = document.querySelector("main h2")?.closest("div")?.parentElement, here = location.pathname + location.search;
  return [...(head?.querySelectorAll("a.btn, button") ?? [])].map((e) => ({ text: e.innerText.trim() || e.getAttribute("aria-label"), href: e.getAttribute("href"), off: e.disabled === true, same: e.getAttribute("href") === here }));
}

const browser = await chromium.launch(), out = [], tops = [], queue = [];
const ctx = await browser.newContext({ viewport: { width: Number(process.env.WIDTH) || 1440, height: 950 } });
const first = await ctx.newPage(); first.setDefaultTimeout(45000);
await first.goto(`${base}/console/login`);
await first.getByLabel("Email").fill("admin@qa.invalid"); await first.getByLabel("Password").fill("qa-admin-pass");
await first.getByRole("button", { name: "Sign in" }).click(); await first.waitForURL(/\/console(?!\/login)/);
for (const list of details) {
  await first.goto(base + list);
  const href = await first.locator(`main table a[href^="${list}/"], main a[href^="${list}/"]:not(.btn)`).evaluateAll((a, l) => a.map((x) => x.getAttribute("href")).find((h) => new RegExp(`^${l}/[^/?]+$`).test(h) && !/\/(new|access|suppliers|onboarding)$/.test(h)), list).catch(() => null);
  if (href) urls.push(href);
}
await first.close(); queue.push(...new Set(urls));
let views = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  const page = await ctx.newPage(); page.setDefaultTimeout(45000);
  const settle = async () => { await page.waitForTimeout(250); await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {}); await page.waitForFunction(() => !/^Loading/m.test(document.querySelector("main").innerText) && !document.querySelector("main [aria-busy=true]"), null, { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(150); };
  for (let url; (url = queue.shift());) {
    await page.goto(base + url, { waitUntil: "load" }); await settle();
    const look = async (label) => {
      views++; for (const x of await page.evaluate(measure)) out.push(`${label}: ${x}`);
      if (shots) await page.screenshot({ path: path.join(shots, `${label.replace(/[^a-zA-Z0-9-]+/g, "_").slice(0, 110)}.png`) });
    };
    await look(url);
    for (const t of await page.evaluate(topLinks)) tops.push(`${url}: ${t.text}${t.href ? ` -> ${t.href}` : ""}${t.off ? " [switched off]" : ""}${t.same ? " [SAME PAGE]" : ""}`);
    const tabs = page.locator('main [role=tablist] [role=tab]');
    for (let i = 1; i < await tabs.count(); i++) { await tabs.nth(i).click(); await settle(); await look(`${url} tab ${(await tabs.nth(i).innerText()).trim()}`); }
  }
  await page.close();
}));
await browser.close();
console.log([...new Set(out)].sort().join("\n"));
if (process.env.TOPS) console.log("\nButtons at the top of each page\n" + tops.sort().join("\n"));
console.log(`${views} views, ${new Set(out).size} rows that do not line up`);
if (out.length) process.exitCode = 1;
